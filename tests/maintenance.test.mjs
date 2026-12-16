import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {scan,check,history} from '../plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs';
import {coverage,transition,csv} from './fixtures/owner-model.mjs';

const featurePath='contexture/products/demo/features/profile.json';
const rulePath='contexture/products/demo/business-rules/access.json';
const rule={id:'access',feature:'profile',text:'Guests must sign in.'};
function fixture(t) {
  const root=mkdtempSync(join(tmpdir(),'contexture-fixture-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture',
    '-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  const write=(path,value)=>writeFileSync(join(root,path),JSON.stringify(value));
  git('init','-q','-b','fixture');
  write('app.js',1);
  git('add','app.js');
  git('commit','-qm','source');
  const {feature}=scan(root,{id:'profile',title:'Profile',summary:'Open profile.',
    evidence:[{path:'app.js',role:'handler'}]});
  for (const dir of ['features','business-rules']) mkdirSync(join(root,'contexture/products/demo',dir),{recursive:true});
  write('contexture/manifest.json',{format:'contexture/1',products:['demo']});
  write(featurePath,feature);
  write(rulePath,rule);
  git('add','contexture');
  return {root,git,write,feature};
}

test('a new, edited or removed rule always requires a distinct decision',t=>{
  const {root,git,write}=fixture(t);
  assert.equal(check(root).confirmations[0].before,null);
  git('commit','-qm','fixture baseline');
  assert.equal(check(root).blocked,false);
  const edit={...rule,text:'Guests see a preview.',approved:true};
  write(rulePath,edit);
  assert.equal(check(root).blocked,false); // unstaged
  git('add',rulePath);
  const changed=check(root);
  assert.equal(changed.blocked,true);
  assert.deepEqual(changed.confirmations[0].before,rule);
  assert.deepEqual(changed.confirmations[0].after,edit);
  write(rulePath,{...edit,text:'Another proposal.'});
  git('add',rulePath);
  assert.notEqual(check(root).confirmations[0].decisionKey,changed.confirmations[0].decisionKey);
  git('commit','-qm','second fixture state');
  git('rm','-q',rulePath);
  assert.equal(check(root).confirmations[0].after,null);
  git('commit','-qm','third fixture state');
  const versions=history(root,'demo','profile');
  assert.deepEqual(versions.map(v=>v.state.rules[0]?.text),[undefined,'Another proposal.',rule.text]);
});

test('a changed or deleted staged source flags its feature independently of rule text',t=>{
  const {root,git,write,feature}=fixture(t);
  git('commit','-qm','fixture baseline');
  write('app.js',2);
  git('add','app.js');
  assert.deepEqual(scan(root,feature).changed,[]);
  const candidate=scan(root,feature,true);
  assert.deepEqual(candidate.changed,['app.js']);
  assert.equal(check(root).stale[0].reason,'changed');
  write(featurePath,candidate.feature);
  git('add',featurePath);
  assert.equal(check(root).blocked,false);
  git('rm','--cached','app.js');
  assert.equal(check(root).stale[0].reason,'missing');
});

test('unchanged rule with stale evidence still blocks after the feature map is refreshed',t=>{
  const {root,git,write,feature}=fixture(t);
  write(rulePath,{...rule,evidence:feature.evidence});
  git('add',rulePath);git('commit','-qm','rule with evidence');
  write('app.js',5);git('add','app.js');
  write(featurePath,scan(root,feature,true).feature);git('add',featurePath);
  const result=check(root);
  assert.equal(result.blocked,true);
  assert.equal(result.stale[0].path,rulePath);
  assert.deepEqual(result.confirmations,[]);
});

test('reject invalid scope, secret paths and parent traversal',t=>{
  const {root,git,write,feature}=fixture(t);
  for (const path of ['../file.js','.env','credentials.js','/root/app.js','src/.local/app.js']) {
    assert.throws(()=>scan(root,{...feature,evidence:[{path,role:'handler'}]}),/relative/);
  }
  write(rulePath,{...rule,feature:'missing'});
  git('add',rulePath);
  assert.throws(()=>check(root),/same product/);
});

test('only an approved scope can queue, evidence precedes acceptance, reopening resets authority',()=>{
  const scoped={stage:'Scoping',worker:'Codex',version:1,scope:'Fix the redirect',thread:[]};
  assert.throws(()=>transition(scoped,'Ready'),/approve/);
  const queued=transition({...scoped,approved:true},'Ready');
  assert.equal(transition(queued,'Ready'),queued);
  const working=transition(queued,'In progress');
  assert.throws(()=>transition(working,'Ready'));
  assert.throws(()=>transition(working,'Review'),/evidence/);
  const review=transition({...working,proof:'Unit test'},'Review');
  const done=transition(review,'Done');
  assert.throws(()=>transition(done,'Ready'));
  const reopened=transition(done,'Scoping');
  assert.equal(reopened.approved,false);
  assert.equal(reopened.proof,'');
});

test('coverage keeps skipped and unknown levels distinct and CSV escapes formulas',()=>{
  const cases=[{id:'first',level:'UI',target:'profile',test:'a',skip:true},
    {id:'second',level:'UI',target:'profile',test:'b'}];
  const [row]=coverage([{id:'profile',title:'Profile',kind:'feature',
    fields:{'Behavior scenarios':JSON.stringify(cases),'Integration applicability':'None'}}]);
  assert.equal(row.status,'Gap');
  assert.deepEqual(row.levels.map(l=>l.display),['Unknown','N/A','1 / 2']);
  assert.equal(csv([['=1+1']]),'"\'=1+1"');
});
