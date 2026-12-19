// The release audit trusts signatures, never the text of a history entry.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {generateKeyPairSync,sign} from 'node:crypto';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {audit} from '../plugins/contexture/skills/contexture-maintain/scripts/audit.mjs';
import {digest,extended,pathsOf} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';

const person=name=>{
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  return {name,key:publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'),
    sign:(label,value)=>sign(null,Buffer.from(label+'\n'+digest(value)),privateKey).toString('hex')};
};
const entry=({name,key},extra={})=>({name,key,salt:'00'.repeat(16),iterations:600000,added_at:'2026-12-17T00:00:00Z',...extra});
const register=(...approvers)=>({format:'contexture-approvers/1',approvers});

test('the audit rejects forged, borrowed and altered approvals, and accepts a signed one',t=>{
  const root=mkdtempSync(join(tmpdir(),'contexture-audit-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-c','user.name=F','-c','user.email=f@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  const write=(path,data)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data))};
  const owner=person('Owner'),stranger=person('Owner');
  const file='contexture/products/shop/business-rules/pay.json',id='business-rule:pay';
  const old={id,kind:'business-rule',key:'pay',title:'Pay',summary:'24',summary_field:'Canonical text',links:[],history:[],version:1,
    fields:{'Canonical text':'24','Protected paths':'app/pay.js','Implemented in':'app/pay.js\napp/checkout.js'}};
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop']});
  write('contexture/approvers.json',register(entry(owner)));
  write(file,old);write('app/pay.js','24');write('app/checkout.js','pay()');
  git('init','-q');git('add','.');git('commit','-qm','baseline');
  const base=git('rev-parse','HEAD');
  const attempt=(label,change)=>{
    git('checkout','-q','--detach',base);
    change();
    git('add','.');git('commit','-qm',label);
    return audit(root,base).ok;
  };
  const decided=(signer,alter=e=>e)=>{
    const event={actor:'Owner',at:'2026-12-17T01:00:00Z',field:'Canonical text',previous:'24',value:'12',reason:'Sooner.',
      implications:'Check both.',action:'approved',review_revision:1,fingerprint:'a'.repeat(64),base_digest:digest(old),identity:'approval passcode'};
    if(signer){event.key=signer.key;event.signature=signer.sign('contexture-approval/1',{repo:'demo',product:'shop',id,event})}
    return ()=>{
      const final=alter(event);
      write(file,{...old,summary:final.value,fields:{...old.fields,'Canonical text':final.value},version:2,history:[final]});
      write('app/pay.js',final.value);
    };
  };
  assert.equal(attempt('signed',decided(owner)),true);
  assert.equal(attempt('unsigned',decided(null)),false);
  assert.equal(attempt('another key',decided(stranger)),false);
  assert.equal(attempt('altered after signing',decided(owner,e=>({...e,value:'6'}))),false);
  assert.equal(attempt('claimed key',decided(stranger,e=>({...e,key:owner.key}))),false);
  assert.equal(attempt('implementing file only',()=>write('app/checkout.js','skip()')),false);
  assert.equal(attempt('replaced approver',()=>{write('contexture/approvers.json',register(entry(stranger)));decided(stranger)()}),false);
  assert.equal(attempt('removed approvers',()=>git('rm','-q','contexture/approvers.json')),false);
});

test('only an existing approver can add another',()=>{
  const owner=person('Owner'),second=person('Second'),body=entry(second,{sponsor:'Owner'});
  const before=register(entry(owner));
  const signature=owner.sign('contexture-approver/1',{repo:'demo',approver:body});
  assert.equal(extended('demo',before,register(entry(owner),{...body,signature})),true);
  assert.equal(extended('elsewhere',before,register(entry(owner),{...body,signature})),false);
  assert.equal(extended('demo',before,register(entry(owner),body)),false);
  assert.equal(extended('demo',before,register(entry(owner),{...body,signature:second.sign('contexture-approver/1',{repo:'demo',approver:body})})),false);
  assert.equal(extended('demo',before,null),false);
});

test('a protected rule covers its implementing files unless a reviewed line leaves one open',()=>{
  const rule=(paths,implementing)=>pathsOf({fields:{'Protected paths':paths,'Implemented in':implementing}});
  assert.deepEqual(rule('a.js','a.js\nb.js · Caller\nlib/c.ts'),['a.js','b.js','lib/c.ts']);
  assert.deepEqual(rule('a.js\n!b.js','a.js\nb.js'),['a.js']);
  assert.deepEqual(rule('','a.js'),[]);
  assert.deepEqual(rule('a.js','The checkout service\nhttps://example.com/x.js\n../out.js\n/abs.js'),['a.js']);
  // Unusual blanks stay in the path on both sides, so it matches no file.
  assert.deepEqual(rule('a.js\u0085','\ufeffb.js'),['a.js\u0085','\ufeffb.js']);
  assert.deepEqual(rule(' a.js\t\r\n! b.js','b.js'),['a.js']);
  assert.deepEqual(rule('a.js',['b.js']),['a.js']);
});
