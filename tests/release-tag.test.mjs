import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {migrate,hash,read,save,route,compare,registry} from '../migrations/engine.mjs';

function fixture(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'ctx-release-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const data=join(root,'contexture'),state=join(root,'state');
  const priv=join(state,hash('/api/v1/workspaces/app/work/app'));
  let count=0;
  const run=(target,opts={})=>migrate({data,state,repo:'app',worktree:'work',target,backup:join(root,'b'+count++),...opts});
  return {root,data,priv,run,product:join(data,'products/app')};
}

test('major.minor follows numeric order and every step has a reverse',()=>{
  assert.ok(compare('1.10','1.9')>0);
  for(const v of ['1','1.0.0','01.0','latest','2.-1'])assert.throws(()=>compare(v,'1.0'));
  assert.throws(()=>route('0.14','1.0',[{...registry[0],down:null}]),/bidirectional/);
  assert.throws(()=>route('1.0','3.0',[{...registry[0],from:'1.0',to:'3.0'}]),/Invalid migration/);
  assert.throws(()=>route('1.0','3.0',[]),/Missing/);
  execFileSync(process.execPath,['distribution/package.mjs','--check']);
});

test('fresh installation skips migrations, repeated install is stable and state skew fails closed',t=>{
  const {run,data,priv}=fixture(t);
  assert.deepEqual(run('1.0',{entries:[]}).steps,[]);
  assert.equal(run('1.0').fresh,false);
  assert.equal(read(join(data,'manifest.json')).schemaVersion,'1.0');
  save(join(priv,'schema.json'),{version:'2.0'});
  assert.throws(()=>run('1.0'),/version mismatch/);
  rmSync(join(data,'manifest.json'));
  assert.throws(()=>run('1.0'),/Missing manifest/);
});

test('legacy upgrade retains owner data, queues each gap once and restores inspector on downgrade',t=>{
  const {run,data,priv,product}=fixture(t);
  run('0.14');
  const manifest=join(data,'manifest.json'),legacy=read(manifest);
  delete legacy.schemaVersion;
  save(manifest,legacy);
  rmSync(join(priv,'schema.json'));
  const inspector=join(data,'inspector/app');
  save(join(inspector,'package.json'),{version:'0.14.2'});
  save(join(inspector,'inspector.json'),{enabled:false});
  const f=join(product,'features/a.json');
  const record={id:'feature:a',fields:{approved:true},version:4};
  save(f,record);
  const state=join(priv,'private.json');
  save(state,{decisions:[1,2]});
  assert.equal(run('1.0',{plan:true}).steps.length,1);
  assert.deepEqual(read(manifest),legacy);
  run('1.0');
  assert.equal(read(join(inspector,'package.json')).version,read('web/package.json').version);
  run('0.14');
  assert.equal(read(join(inspector,'package.json')).version,'0.14.2');
  run('1.0');
  assert.deepEqual(read(f),record);
  assert.deepEqual(read(state),{decisions:[1,2]});
  assert.equal(read(join(product,'migration-tasks.json')).length,1);
  assert.equal(read(join(inspector,'inspector.json')).enabled,false);
  writeFileSync(join(inspector,'contexture.css'),'local changes');
  assert.throws(()=>run('0.14'),/Edited inspector/);
  assert.equal(read(manifest).schemaVersion,'1.0');
});

test('multi-major forward and reverse transformations include private state and roll back on collision',t=>{
  const {run,priv,product}=fixture(t);
  run('1.0');
  const f=join(product,'features/a.json'),p=join(priv,'private.json');
  save(f,{id:'feature:a',fields:{},a:1});
  save(p,{a:2,c:3});
  const mapping=(old,key)=>({products:{rename:{[old]:key},analyze:[]},private:{rename:{[old]:key}},inspector:'preserve'});
  const entries=['a','b'].map((a,i)=>{
    const b='bc'[i];
    return {from:(i+1)+'.0',to:(i+2)+'.0',up:mapping(a,b),down:mapping(b,a)};
  });
  assert.throws(()=>run('3.0',{entries}),/collision/);
  assert.equal(read(f).a,1);
  save(p,{a:2});
  assert.deepEqual(run('3.0',{entries}).steps.map(s=>s.to),['2.0','3.0']);
  assert.equal(read(f).c,1);
  assert.equal(read(p).c,2);
  assert.deepEqual(run('1.0',{entries}).steps.map(s=>s.to),['2.0','1.0']);
  assert.equal(read(f).a,1);
  assert.equal(read(p).a,2);
});

test('downgrade preserves unsupported fields and re-upgrade restores them without overwriting edits',t=>{
  const {product,run}=fixture(t);
  run('2.0');
  const path=join(product,'features/keep.json');
  save(path,{id:'feature:keep',fields:{},newData:{proof:'owner'}});
  const profile={private:{rename:{}},inspector:'preserve'};
  const up={...profile,products:{rename:{},analyze:[],restore:['newData']}};
  const down={...profile,products:{rename:{},analyze:[],archive:['newData']}};
  const entries=[{from:'1.0',to:'2.0',up,down}];
  run('1.0',{entries});
  assert.equal(read(path).newData,undefined);
  save(path,{...read(path),summary:'updated on 1.0'});
  run('2.0',{entries});
  assert.equal(read(path).newData.proof,'owner');
  assert.equal(read(path).summary,'updated on 1.0');
});

test('pulling a newer team manifest upgrades only the older private state',t=>{
  const {data,priv,run}=fixture(t);
  run('0.14');
  const file=join(data,'manifest.json');
  save(file,{...read(file),schemaVersion:'1.0'});
  assert.deepEqual(run('1.0',{localVersion:'0.14'}).steps,[]);
  assert.equal(read(join(priv,'schema.json')).version,'1.0');
});

test('restore refuses a corrupt copy and only reclaims abandoned locks on explicit recovery',async t=>{
  const {snapshot,restoreSnapshot,locked}=await import('../migrations/recovery.mjs');
  const {root,data,run}=fixture(t);
  run('1.0');
  const file=join(data,'manifest.json');
  const expected=read(file);
  const options={data,state:join(root,'state'),worktree:'work',backup:join(root,'recovery')};
  snapshot(options,expected);
  save(join(options.backup,'0'),{...expected,repo:'other'});
  assert.throws(()=>restoreSnapshot(options),/integrity/);
  assert.deepEqual(read(file),expected);
  const lock=join(root,'install.lock/owner.json');
  save(lock,{pid:process.pid});
  await assert.rejects(locked(root,()=>true,{recover:true}),/locked/);
  save(lock,{pid:2147483647});
  await assert.rejects(locked(root,()=>true),/locked/);
  assert.equal(await locked(root,()=>true,{recover:true}),true);
});

test('release packaging requires an explicit request on the pushed main commit',async()=>{
  const {requireMainPush}=await import('../distribution/package.mjs');
  const head='a'.repeat(40);
  const env={GITHUB_ACTIONS:'true',GITHUB_REPOSITORY:'solo812/Contexture',GITHUB_EVENT_NAME:'push',
    GITHUB_REF:'refs/heads/main',GITHUB_SHA:head};
  assert.doesNotThrow(()=>requireMainPush(env,head));
  for(const change of [{GITHUB_ACTIONS:''},{GITHUB_EVENT_NAME:'pull_request'},{GITHUB_REF:'refs/heads/topic'},
    {GITHUB_REPOSITORY:'fork/Contexture'},{GITHUB_SHA:'b'.repeat(40)}]){
    assert.throws(()=>requireMainPush({...env,...change},head),/require a GitHub Actions push/);
  }
  assert.throws(()=>execFileSync(process.execPath,['distribution/package.mjs','--release'],{
    env:{...process.env,GITHUB_ACTIONS:'false'},stdio:'pipe'
  }),/require a GitHub Actions push/);
  assert.match(readFileSync('.github/workflows/release.yml','utf8'),/node distribution\/package\.mjs --release/);
});

test('unpacked bundle includes license notices, pinned services and Docker MCP manifests',async t=>{
  const {stageBundle}=await import('../distribution/package.mjs');
  const {root}=fixture(t);
  const version=read('manifest.json').version;
  const folder=stageBundle(root);
  execFileSync(process.execPath,['--input-type=module','-e',`await import('./tools/rebuild.mjs');
    await import('./plugins/contexture/skills/contexture-maintain/scripts/deployment.mjs');`],{cwd:folder});
  assert.equal(folder,join(root,'contexture',version));
  const text=file=>readFileSync(join(folder,file),'utf8');
  assert.match(text('LICENSE'),/^\s*GNU AFFERO GENERAL PUBLIC LICENSE\s+Version 3, 19 November 2007/);
  assert.equal(text('LICENSE'),readFileSync('LICENSE','utf8'));
  for(const file of ['web/package.json','distribution/cli/package.json']){
    assert.equal(read(file).license,'AGPL-3.0-only');
  }
  assert.match(text('LICENSE-MIT-legacy'),/MIT License/);
  for(const image of Object.values(read('manifest.json').images))assert.ok(text('compose.yaml').includes(image+':'+version));
  for(const file of ['.mcp.json','gemini-extension.json']){
    const mcp=read(join(folder,'plugins/contexture',file)).mcpServers.contexture;
    assert.equal(mcp.command,'node');
    assert.match(mcp.args[1],/com.contexture.worktree/);
    assert.match(mcp.args[1],/const result=id\?spawnSync\('docker'/);
  }
});

test('1.6 asks for fresh business wording once, including rule pages, with live records left intact',t=>{
  const {run,product,data}=fixture(t);
  run('1.5');
  const f=join(product,'business-rules/price.json'),ref=join(product,'reference.json'),queue=join(product,'migration-tasks.json');
  const rule={id:'business-rule:price',kind:'business-rule',fields:{'Rule ID':'PRICE-01','Canonical text':'Return JSON.','Protected paths':'src/file.ts'},history:[{version:2}],version:2};
  save(f,rule);
  save(join(product,'features/price.json'),{id:'feature:price',fields:{Title:'Pricing'}});
  save(join(product,'business-rules/retired.json'),{id:'business-rule:retired',fields:{Lifecycle:'Retired'}});
  save(ref,{records:[{...rule,id:'business-rule:alias'},{...rule,id:'business-rule:other',fields:{'Rule ID':'OTHER-01'}}]});
  const before=readFileSync(f);
  const plan=run('1.6',{plan:true}).regenerate.app;
  assert.deepEqual(plan.map(t=>t.entity).sort(),['business-rule:other','business-rule:price']);
  assert(plan.every(t=>t.action==='drop-and-regenerate'&&t.status==='pending'&&t.version==='1.6'));
  assert.deepEqual(plan[0].fields,['Title','Canonical text']);
  assert.throws(()=>read(queue),/ENOENT/);
  assert.equal(read(join(data,'manifest.json')).schemaVersion,'1.5');
  const result=run('1.6');
  assert.deepEqual(read(queue),plan);
  assert.deepEqual(readFileSync(f),before);
  result.restore();
  assert.throws(()=>read(queue),/ENOENT/);
  run('1.6');
  plan[0].status='completed';
  save(queue,plan);
  run('1.5');
  run('1.6');
  assert.deepEqual(read(queue),plan);
  assert.deepEqual(readFileSync(f),before);
});

test('regeneration selectors narrow by kind, identity and field, and malformed filters never widen scope',t=>{
  const {run,product}=fixture(t);
  run('1.5');
  for(const key of ['a','b'])save(join(product,'features',key+'.json'),{id:'feature:'+key,fields:{Description:'Old'}});
  const entries=structuredClone(registry);
  const profile=entries.find(e=>e.to==='1.6').up.products;
  const selector={kind:'feature',ids:['feature:a'],fields:['Description']};
  for(const invalid of [true,{},[],{...selector,ids:[]},{...selector,ids:['test:a']},{...selector,fields:[]},{...selector,id:'feature:b'}]){
    profile.dropAndRegenerate=[invalid];
    assert.throws(()=>run('1.6',{entries}),/Invalid dropAndRegenerate/);
  }
  profile.dropAndRegenerate=[selector,selector];
  run('1.6',{entries});
  const tasks=read(join(product,'migration-tasks.json'));
  assert.deepEqual(tasks.map(t=>[t.entity,t.fields]),[['feature:a',['Description']]]);
});

test('1.7 includes short legacy keys with vague titles and uses readable names for folder links',async t=>{
  const {featureLinks}=await import('../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs');
  const {run,product}=fixture(t);
  run('1.6');
  const feature={id:'feature:a4',kind:'feature',key:'a4',title:'Check in a guest',fields:{},links:[]};
  const rule={id:'business-rule:d1',kind:'business-rule',key:'d1',title:'Verify the reservation',fields:{'Rule ID':'D1'},links:[feature.id]};
  for(const r of [rule,feature])save(join(product,r.kind+'s',r.key+'.json'),r);
  const plan=run('1.7',{plan:true});
  assert.deepEqual(plan.regenerate.app.map(t=>t.entity).sort(),[rule.id,feature.id]);
  const folder='features/check-in-a-guest--a4/';
  const links=featureLinks([feature,rule]);
  assert.equal(links.get(folder+'feature.json').detail,'../a4/a4_extended.html');
  assert.equal(links.get(folder+'business-rules/verify-the-reservation--d1.json').record,'../../../business-rules/d1.json');
  const result=run('1.7');
  const tasks=read(join(product,'migration-tasks.json'));
  assert.equal(tasks.length,3);
  run('1.7');
  assert.deepEqual(read(join(product,'migration-tasks.json')),tasks);
  result.restore();
  assert.deepEqual(read(join(product,'business-rules/d1.json')),rule);
  assert.throws(()=>read(join(product,'migration-tasks.json')),/ENOENT/);
});
