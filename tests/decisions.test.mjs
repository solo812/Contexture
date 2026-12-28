// The release audit replays recorded decisions. It checks that they fit the change,
// and says who is recorded. It does not prove who decided.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {audit} from '../plugins/contexture/skills/contexture-maintain/scripts/audit.mjs';
import {digest,pathsOf} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';

test('the audit needs a recorded decision for the exact change, and notes a different author',t=>{
  const root=mkdtempSync(join(tmpdir(),'contexture-audit-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-c','user.name=F','-c','user.email=f@example.invalid',...args],{cwd:root,encoding:'utf8',stdio:'pipe'}).trim();
  const write=(path,data)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data))};
  const file='contexture/products/shop/business-rules/pay.json',id='business-rule:pay';
  const old={id,kind:'business-rule',key:'pay',title:'Pay',summary:'24',summary_field:'Canonical text',links:[],history:[],version:1,
    fields:{'Canonical text':'24','Protected paths':'app/pay.js','Implemented in':'app/pay.js\napp/checkout.js'}};
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop']});
  write(file,old);write('app/pay.js','24');write('app/checkout.js','pay()');
  // A register from an earlier version plays no part, even a broken one.
  write('contexture/approvers.json','not JSON');
  git('init','-q');git('add','.');git('commit','-qm','baseline');
  const base=git('rev-parse','HEAD');
  const attempt=(label,change)=>{
    git('checkout','-q','--detach',base);
    change();
    git('add','.');git('commit','-qm',label);
    return audit(root,base);
  };
  const decided=(more={},alter=e=>e)=>()=>{
    const event={actor:'Owner',at:'2026-12-17T01:00:00Z',field:'Canonical text',previous:'24',value:'12',reason:'Sooner.',
      implications:'Check both.',action:'approved',review_revision:1,fingerprint:'a'.repeat(64),base_digest:digest(old),email:'f@example.invalid',identity:'Git user email, typed confirmation',...more};
    const final=alter(event);
    write(file,{...old,summary:event.value,fields:{...old.fields,'Canonical text':event.value},version:2,history:[final]});
    write('app/pay.js',event.value);
  };
  const [mine]=attempt('same person',decided()).findings;
  assert.deepEqual([mine.recorded,mine.reviewer,mine.email,mine.note],[true,'Owner','f@example.invalid',undefined]);
  const other=attempt('someone else',decided({email:'boss@example.invalid'}));
  assert.equal(other.ok,true);
  assert.equal(other.findings[0].note,'Decided by boss@example.invalid. The commit was written by f@example.invalid.');
  // Decisions from earlier versions carry a key and a signature and name no email.
  const past=attempt('earlier version',decided({email:undefined,identity:'approval passcode',key:'0'.repeat(64),signature:'0'.repeat(128)}));
  assert.equal(past.ok,true);
  assert.deepEqual([past.findings[0].reviewer,past.findings[0].email,past.findings[0].note],['Owner',undefined,undefined]);
  for(const [label,alter] of [['another value',e=>({...e,value:'6'})],['another starting text',e=>({...e,previous:'36'})],['another version of the rule',e=>({...e,base_digest:'0'.repeat(64)})],
    ['no person',e=>({...e,actor:' '})],['no reason',e=>({...e,reason:''})]]){
    const result=attempt(label,decided({},alter));
    assert.equal(result.ok,false,label);
    assert.match(result.findings[0].reason,/does not match this change/,label);
  }
  const silent=attempt('implementing file only',()=>write('app/checkout.js','skip()'));
  assert.equal(silent.ok,false);
  assert.equal(silent.findings[0].reason,'No approval was recorded.');
  assert.equal(attempt('removed register',()=>git('rm','-q','contexture/approvers.json')).ok,true);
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
