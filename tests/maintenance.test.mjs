import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {scan,check,history} from '../plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs';
import {coverage,transition,csv} from './fixtures/owner-model.mjs';
import {apply,entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {createHash} from 'node:crypto';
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

test('unlocked rule edits keep Git history without asking for a decision',t=>{
  const {root,git,write}=fixture(t);
  assert.deepEqual(check(root).confirmations,[]);
  git('commit','-qm','fixture baseline');
  assert.equal(check(root).blocked,false);
  const edit={...rule,text:'Guests see a preview.',approved:true};
  write(rulePath,edit);
  assert.equal(check(root).blocked,false); // unstaged
  git('add',rulePath);
  const changed=check(root);
  assert.equal(changed.blocked,false);
  assert.deepEqual(changed.confirmations,[]);
  write(rulePath,{...edit,text:'Another proposal.'});
  git('add',rulePath);
  assert.deepEqual(check(root).confirmations,[]);
  git('commit','-qm','second fixture state');
  git('rm','-q',rulePath);
  assert.deepEqual(check(root).confirmations,[]);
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

function branches({git},left,right){
  const save=label=>{git('add','.');git('commit','-qm',label)};
  save('base');
  git('checkout','-qb','topic');
  right();save('topic edit');
  git('checkout','-q','fixture');
  left();save('first edit');
}

test('a clean merge still needs both edits reviewed against the exact staged snapshot',t=>{
  const host=fixture(t),{root,git,feature}=host;
  const write=value=>writeFileSync(join(root,featurePath),JSON.stringify(value,null,2));
  const base={...feature,notes:'Old note'};
  write(base);
  branches(host,()=>write({...base,title:'Account'}),()=>write({...base,notes:'Check guests'}));
  git('merge','-q','--no-commit','topic');
  const first=check(root);
  assert.equal(first.blocked,true);
  const [row]=first.merge.records;
  assert.equal(row.path,featurePath);
  assert.deepEqual(row.left,{changed:['title'],differentInResult:[]});
  assert.deepEqual(row.right,{changed:['notes'],differentInResult:[]});
  const reviewed=[row.reviewKey];
  write({...base,title:'Unstaged'});
  assert.equal(check(root,{reviewed}).blocked,false);
  git('add',featurePath);
  const lost=check(root,{reviewed});
  assert.equal(lost.blocked,true);
  assert.deepEqual(lost.merge.records[0].right.differentInResult,['notes']);
  git('commit','-qm','discard one side');
  const merged=check(root);
  assert.equal(merged.blocked,true);
  assert.deepEqual(merged.merge.records,lost.merge.records);
  git('commit','--allow-empty','-qm','later commit');
  assert.equal(check(root).blocked,false);
  assert.equal(check(root,{merge:'HEAD^'}).blocked,true);
  assert.throws(()=>check(root,{merge:'HEAD'}),/two-parent/);
});

test('an unlocked rule overlap still needs merge validation without a separate approval',t=>{
  const host=fixture(t),{root,git,write}=host;
  branches(host,()=>write(rulePath,{...rule,text:'First'}),()=>write(rulePath,{...rule,text:'Second'}));
  assert.equal(check(root,{against:'topic'}).merge.records[0].path,rulePath);
  assert.throws(()=>git('merge','--no-commit','topic'));
  assert.deepEqual(check(root).conflicts,[rulePath]);
  git('checkout','--ours','--',rulePath);git('add',rulePath);
  const chosen=check(root);
  assert.equal(chosen.blocked,true);
  assert.deepEqual(chosen.confirmations,[]);
  assert.deepEqual(chosen.merge.records[0].right.differentInResult,['text']);
  write(rulePath,{...rule,text:'Combined'});git('add',rulePath);
  const reviewed=[check(root).merge.records[0].reviewKey];
  const held=check(root,{reviewed});
  assert.equal(held.merge.records[0].reviewed,true);
  assert.deepEqual(held.confirmations,[]);
  assert.equal(held.blocked,false);
  git('commit','-qm','unlocked rule resolution');
  const committed=check(root,{reviewed});
  assert.deepEqual(committed.confirmations,[]);
  assert.equal(committed.blocked,false);
});

test('add/add and modify/delete stay visible alongside identical and one-sided changes',t=>{
  const host=fixture(t),{root,git,write,feature}=host;
  const path=key=>'contexture/products/demo/features/'+key+'.json';
  const side=title=>{
    write(path('both'),{...feature,id:'both',title});
    write(path('same'),{...feature,id:'same'});
  };
  branches(host,()=>{side('One');git('rm','-q',rulePath)},()=>{
    side('Two');write(rulePath,{...rule,text:'Amended'});write(featurePath,{...feature,title:'Renamed'});
  });
  assert.throws(()=>git('merge','--no-commit','topic'));
  git('rm','-q',rulePath);git('checkout','--theirs','--',path('both'));git('add',path('both'));
  const {records}=check(root).merge;
  assert.deepEqual(records.map(r=>r.path),[rulePath,path('both')]);
  assert.equal(records[0].deleted,true);
  assert.equal(check(root,{reviewed:[records[0].reviewKey]}).blocked,true);
});

function native(t){
  const host=fixture(t),{root,git,write}=host;
  git('rm','-qrf','contexture');
  const refresh=()=>apply({root,product:'demo',repo:'example',staged:true});
  refresh();
  const dir='contexture/products/demo/';
  const change=(path,value)=>{write(path,value);git('add',path);refresh()};
  return {...host,dir,change,refresh};
}

test('overlapping generated indexes must match the combined sources even after a clean resolution',t=>{
  const host=native(t),{root,git,change,refresh,dir,write}=host;
  branches(host,()=>change('first.js',1),()=>change('second.js',2));
  git('merge','--no-commit','-s','ours','topic');
  git('checkout','topic','--','second.js');
  const result=check(root);
  assert.equal(result.blocked,true);
  assert.ok(result.stale.some(row=>row.path===dir+'index.json'));
  assert.ok(result.stale.some(row=>row.path===dir+'frontend.json'));
  assert.ok(result.stale.some(row=>row.path===dir+'reference.json'));
  assert.deepEqual(result.merge.records,[]);
  refresh();git('add','contexture');
  write('first.js',10);
  const clean=check(root);
  assert.equal(clean.blocked,false,JSON.stringify(clean));
  assert.ok(clean.merge.regenerate.includes(dir+'trace-work.json'));
});

test('criteria are compared by key and a moved assertion stays blocked until it matches staged source',t=>{
  const host=native(t),{root,git,write,dir}=host;
  const path=dir+'tests/verify-stakeholder.json';
  mkdirSync(join(root,dir,'tests'));
  const criterion={key:'denial',then:'Denied',path:'app.js',line:1,end:1,assertion:'1'};
  const save=c=>write(path,entry('test','verify-stakeholder','Stakeholder','Review',[],{Criteria:JSON.stringify([c])}));
  const moved={...criterion,line:2,end:2};
  save(criterion);
  branches(host,()=>save(moved),()=>save({...criterion,then:'Still denied'}));
  git('merge','--no-commit','-s','ours','topic');
  const first=check(root);
  const [item]=first.merge.records;
  assert.deepEqual(item.left.changed,['Criteria[denial].line','Criteria[denial].end']);
  assert.deepEqual(item.right.differentInResult,['Criteria[denial].then']);
  assert.equal(first.stale[0].reason,'assertion changed or moved');
  assert.equal(check(root,{reviewed:[item.reviewKey]}).blocked,true);
  save({...criterion,then:'Still denied'});git('add',path);
  const fixed=check(root);
  assert.deepEqual(fixed.stale,[]);
  assert.equal(check(root,{reviewed:[fixed.merge.records[0].reviewKey]}).blocked,false);
});

test('committed protected rule edits still need a decision after merge review',t=>{
  const host=native(t),{root,git,write,dir}=host;
  mkdirSync(join(root,dir,'business-rules'));
  const set=text=>write(rulePath,entry('business-rule','access','Access',text,[],{'Protected paths':'app.js'}));
  set('Original');
  branches(host,()=>set('First'),()=>set('Second'));
  git('merge','--no-commit','-s','ours','topic');
  set('Combined');git('add',rulePath);git('commit','-qm','unapproved change');
  const reviewed=[check(root).merge.records[0].reviewKey];
  const result=check(root,{reviewed});
  assert.equal(result.merge.unsigned[0].file,rulePath);
  assert.equal(result.blocked,true);
});

test('discarded trace findings stay visible and the report omits their content',t=>{
  const host=native(t),{root,git,write,dir}=host;
  const file=dir+'trace-work.json';
  git('add',file);
  const queue=JSON.parse(git('show',':'+file));
  const item=queue.items[0];
  const change=reason=>write(file,{...queue,items:[{...item,state:'blocked',reason}]});
  branches(host,()=>change('Private reason A'),()=>change('Private reason B'));
  git('merge','--no-commit','-s','ours','topic');
  const result=check(root);
  assert.equal(result.blocked,true);
  assert.deepEqual(result.merge.records[0].right.differentInResult,[item.id]);
  assert.doesNotMatch(JSON.stringify(result),/Private reason/);
});

test('a new merged source digest still needs its rule and linked test checked after refresh',t=>{
  const host=native(t),{root,git,write,dir,refresh}=host;
  for(const folder of ['tests','business-rules'])mkdirSync(join(root,dir,folder));
  const source=value=>writeFileSync(join(root,'app.js'),value);
  const code=(days,fee)=>['// Booking','const days = '+days+';','','// Conditions','// Payment','',
    'const fee = '+fee+';',''].join('\n');
  source(code(7,1));
  const testPath=dir+'tests/refund.json';
  const testRecord=line=>entry('test','refund','Refund','Check the fee.',['business-rule:access'],{
    Criteria:JSON.stringify([{key:'fee',path:'fee.test.js',line,end:line,assertion:'assert.equal(fee, 2);'}])});
  writeFileSync(join(root,'fee.test.js'),'// Updated expectation\nassert.equal(fee, 2);\n');
  write(testPath,testRecord(1));
  write(rulePath,entry('business-rule','access','Access','Refund policy.',[],{'Implemented in':'app.js'}));
  git('add','.');refresh();
  branches(host,()=>source(code(14,1)),()=>source(code(7,2)));
  git('merge','--no-commit','topic');
  refresh();git('add','contexture');
  source('Unstaged work');
  const result=check(root);
  assert.deepEqual(result.merge.records,[]);
  const [file]=result.merge.sources;
  assert.equal(file.resolution,'combined');
  assert.equal(file.sha256,createHash('sha256').update(code(14,2)).digest('hex'));
  assert.ok(file.records.includes('business-rule:access'));
  assert.ok(file.records.includes('test:refund'));
  assert.equal(result.stale[0].path,testPath);
  assert.equal(check(root,{reviewed:[file.reviewKey]}).blocked,true);
  write(testPath,testRecord(2));git('add',testPath);
  const fixed=check(root,{reviewed:[file.reviewKey]});
  assert.deepEqual(fixed.stale,[]);
  assert.equal(fixed.blocked,true);
  assert.equal(check(root,{reviewed:[fixed.merge.sources[0].reviewKey]}).blocked,false);
  git('commit','-qm','new combined result');
  assert.equal(check(root).blocked,true);
});

test('a discarded source change needs review for each product even when no guide file changed',t=>{
  const host=native(t),{root,git,write,refresh}=host;
  apply({root,repo:'example',product:'other',staged:true});
  branches(host,()=>write('app.js',2),()=>write('app.js',3));
  git('merge','--no-commit','-s','ours','topic');
  refresh();apply({root,product:'other',staged:true});git('add','contexture');
  const result=check(root);
  assert.deepEqual(result.stale,[]);
  assert.deepEqual(result.merge.sources.map(s=>[s.product,s.resolution]),[['demo','left'],['other','left']]);
  assert.equal(check(root,{reviewed:[result.merge.sources[0].reviewKey]}).blocked,true);
});

test('a rebuilt reference cannot settle conflicting canonical wording on a merged rule page',t=>{
  const host=native(t),{root,git,write,refresh,dir}=host;
  write('contexture/manifest.json',{format:'contexture/1',repo:'example',products:['demo'],roots:{demo:['.']},
    agent:{rules:{demo:['docs/rules']}}});
  mkdirSync(join(root,'docs/rules'),{recursive:true});
  mkdirSync(join(root,dir,'business-rules'));
  const path='docs/rules/access.md';
  const change=wording=>writeFileSync(join(root,path),'# Access\n\n### ACCESS-001: Access\n'+wording+'\n');
  change('Sign in.');
  write(rulePath,entry('business-rule','access','Access','Sign in.',[],{'Rule ID':'ACCESS-001'}));
  git('add','.');refresh();
  branches(host,()=>change('Guests may preview.'),()=>change('Sign in with a code.'));
  git('merge','--no-commit','-s','ours','topic');
  refresh();git('add','contexture');
  const first=check(root);
  assert.ok(first.merge.sources[0].records.includes('business-rule:access'));
  const result=check(root,{reviewed:[first.merge.sources[0].reviewKey]});
  assert.ok(result.stale.some(row=>row.id==='business-rule:access'&&row.path===path));
  assert.equal(result.blocked,true);
});

test('staged checks and merge reviews follow standalone rule citations',t=>{
  const host=native(t),{root,git,write,dir,refresh}=host;
  mkdirSync(join(root,dir,'business-rules'));
  write(rulePath,entry('business-rule','access','Access','Members only.',[],{'Rule ID':'ACCESS-1'}));
  const source=(days,fee)=>writeFileSync(join(root,'app.js'),
    ['// ACCESS-1','const days = '+days+';','','// Conditions','// Payment','','const fee = '+fee+';',''].join('\n'));
  source(7,1);
  git('add','.');refresh();
  branches(host,()=>source(14,1),()=>source(7,2));
  git('merge','--no-commit','topic');
  refresh();git('add','contexture');
  const result=check(root);
  assert.ok(result.merge.sources[0].records.includes('business-rule:access'));
  assert.deepEqual(result.stale,[]);
  const file=dir+'reference.json';
  const reference=JSON.parse(git('show',':'+file));
  delete reference.ruleEvidence;
  write(file,reference);git('add',file);
  assert.ok(check(root).stale.some(r=>r.path===file&&r.reason==='reference changed'));
});
