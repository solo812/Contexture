// The 1.10 upgrade removes every lock the older system kept, so nobody upgrades
// into a lock they did not choose. A rule is locked again only by a person.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {workspace} from '../migrations/transforms.mjs';
import step from '../migrations/transforms/remove-old-locks.mjs';
import {ruleLocked} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';

test('the 1.10 step removes old locks, the protections lists and the private copy',t=>{
  const data=mkdtempSync(join(tmpdir(),'old locks '));
  t.after(()=>rmSync(data,{recursive:true,force:true}));
  const put=(path,value)=>{mkdirSync(dirname(join(data,path)),{recursive:true});writeFileSync(join(data,path),typeof value==='string'?value:JSON.stringify(value))};
  const get=path=>JSON.parse(readFileSync(join(data,path),'utf8'));
  const rule=(key,fields,extra={})=>put('products/shop/business-rules/'+key+'.json',{id:'business-rule:'+key,kind:'business-rule',key,fields,history:[],...extra});
  const manifest={format:'contexture/1',repo:'demo',products:['shop']};
  put('manifest.json',manifest);
  put('products/shop/index.json',{revision:'r',rule_locks:{'business-rule:named':{digest:'a'.repeat(64),history:[]}}});
  rule('named',{'Protected paths':'src/a.js'});
  rule('chosen',{'Protected paths':'src/b.js',Locked:'yes'});
  rule('open',{'Protected paths':'!src/c.js'});
  rule('plain',{});
  rule('made',{'Protected paths':'src/d.js'},{generated:true});
  put('business_protections.yaml','rules: []\n');
  put('business_protections_declined.yaml','declined: []\n');
  const before=get('products/shop/business-rules/named.json');
  const files=step.outdated.guide({exists:p=>existsSync(join(data,p)),read:get,list:p=>[...new Set(['chosen','made','named','open','plain'].map(k=>k+'.json'))],products:['shop']});
  assert.deepEqual(files.sort(),['business_protections.yaml','business_protections_declined.yaml','products/shop/business-rules/named.json','products/shop/index.json']);
  const {guide,commit}=workspace(data,{manifest,from:'1.9',to:'1.10',writes:step.writes});
  step.up.guide(guide);
  commit();
  assert.equal(existsSync(join(data,'business_protections.yaml')),false);
  assert.equal(existsSync(join(data,'business_protections_declined.yaml')),false);
  assert.deepEqual(get('products/shop/index.json'),{revision:'r'});
  const named=get('products/shop/business-rules/named.json');
  assert.equal(named.fields.Locked,'no');
  assert.equal(ruleLocked(named),false);
  assert.deepEqual({...named,fields:{...named.fields,Locked:undefined}},{...before,fields:{...before.fields,Locked:undefined}},'history and the rest stay as written');
  assert.equal(get('products/shop/business-rules/chosen.json').fields.Locked,'yes','a choice made in the new way stays');
  for(const key of ['open','plain','made'])assert.equal(get('products/shop/business-rules/'+key+'.json').fields.Locked,undefined,key);
  const value={rule_locks:{x:1},protections:{keep:1}};
  assert.deepEqual(step.up.private({value}),{protections:{keep:1}});
  assert.equal(step.outdated.private({value:{protections:{}}}),false);
});
