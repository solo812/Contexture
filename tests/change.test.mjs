// A change judged as a whole, and edits made without an agent, in throwaway projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {broken,fee,mail,newFee,project,refund,sha} from './fixtures/change-project.mjs';

test('a protected rule broken by hand is reported whether or not it was committed',t=>{
  const {root,write,git,event,commit}=project(t);
  // An earlier install has no Git check yet.
  rmSync(join(root,'.git/hooks/pre-commit'));
  event('SessionStart');
  write(refund,broken);
  const first=event('SessionStart',{session_id:'two'});
  assert.match(first.systemMessage,/protected rule was changed without its owner’s decision\.\nBusiness rule SHOP-REFUND - Refund approval \(shop\) · "src\/refund\.js", not committed yet · the rule says "Refunds over \$50 need a manager\."/);
  assert.match(first.hookSpecificOutput.additionalContext,/^Protected files were changed outside an agent.*Tell the user this first/);
  assert.match(first.hookSpecificOutput.additionalContext,/offer once to stop such a commit next time/);
  // An agent does not save it for them.
  assert.match(commit(),/would save a change to a protected rule/);
  assert.equal(git('commit','-qam','By hand').status,0);
  const later=event('UserPromptSubmit',{session_id:'three',prompt:'Add gift cards.'});
  assert.match(later.systemMessage,/Business rule SHOP-REFUND - Refund approval.*in commit [a-f0-9]{12}/);
  // Said once in a session, and again in the next.
  assert.equal(event('UserPromptSubmit',{session_id:'three',prompt:'Go on.'}).systemMessage,undefined);
  write(mail,'// Rule: SHOP-MAIL\nexport const send = to => [to];\n');git('commit','-qam','Something else');
  assert.match(event('SessionStart',{session_id:'four'}).systemMessage,/Business rule SHOP-REFUND/);
  write(refund,'export const needsManager = amount => amount > 50;\n');git('commit','-qam','Put back');
  assert.doesNotMatch(event('SessionStart',{session_id:'five'}).systemMessage??'',/protected rule/);
});

test('setup adds the Git check, and a commit waits for a decision that only a person can give',t=>{
  const {root,env,write,git,agent,event}=project(t),hook=join(root,'.git/hooks/pre-commit');
  event('SessionStart');
  assert.equal(agent('commits').commits,'on');
  write(refund,broken);
  for(const args of [['commit','-qam','x'],['commit','-qm','x',refund]]){
    const {status,stderr}=git(...args);
    assert.equal(status,1);assert.match(stderr,/Refunds over \$50 need a manager.*\nContexture is not running, so a protected rule cannot be approved.*\nThis commit was stopped/);
  }
  // An agent has nobody in front of a browser here.
  env.CLAUDECODE='1';
  assert.match(git('commit','-qam','x').stderr,/propose the change to the rule’s owner/);
  delete env.CLAUDECODE;
  // Half a file is not what a review would show.
  git('add',refund);write(refund,broken+'// more\n');
  assert.match(git('commit','-qm','x').stderr,/Only part of src\/refund\.js is staged/);
  git('reset','-q');write(refund,broken);
  // Other work is not held for it. An ordinary rule informs when nobody can be asked.
  write(fee,newFee);
  const other=git('commit','-qm','Fee',fee);
  assert.equal(other.status,0);assert.match(other.stderr,/“Fee” still says 100\. The code no longer does/);
  assert.equal(git('commit','--no-verify','-qam','Anyway').status,0);
  assert.match(event('SessionStart',{session_id:'two'}).systemMessage,/Business rule SHOP-REFUND/);
  // A no is remembered when setup runs again.
  assert.equal(agent('commits','off').commits,'off');assert(!existsSync(hook));
  agent('enable');assert(!existsSync(hook));
  // A hook someone else wrote is left alone.
  writeFileSync(hook,'#!/bin/sh\necho theirs\n',{mode:0o755});
  assert.match(agent('commits','on').next,/Add this line to its pre-commit hook/);
  agent('commits','off');
  assert.equal(readFileSync(hook,'utf8'),'#!/bin/sh\necho theirs\n');
});

test('a plan names every rule on the files before the first edit',t=>{
  const {agent,edit,event,write}=project(t);
  write('src/loose.js','export const loose = 1;\n');
  const plan=agent('plan','src');
  assert.deepEqual(plan.protected.map(r=>[r.id,r.files]),[['business-rule:refund',[refund]]]);
  assert.match(plan.protected[0].review,/review=1/);
  assert.match(plan.next,/Propose the whole change to their owner once/);
  // The mail rule cites no file. Its ID in the code links it.
  assert.deepEqual(plan.rules.map(r=>[r.id,r.files]).sort(),[['business-rule:fee',[fee]],['business-rule:mail',[mail]]]);
  assert.deepEqual(plan.unmapped,['src/loose.js']);
  assert.throws(()=>agent('plan'),/Name the files/);
  assert.match(event('UserPromptSubmit',{prompt:'Go'}).hookSpecificOutput.additionalContext,/plan FILE_OR_FOLDER/);
  const denied=edit(refund,broken);
  assert.equal(denied.permissionDecision,'deny');
  assert.match(denied.permissionDecisionReason,/every file you still expect to change/);
});

test('an ordinary rule is shown at the first edit of its file, once a session',t=>{
  const {edit,event,root}=project(t);
  const said=edit(fee,newFee);
  assert.equal(said.permissionDecision,undefined);
  assert.match(said.additionalContext,/business-rule:fee · "The fee is 100 cents\."/);
  assert.equal(edit(fee,newFee),undefined);
  assert.match(edit(fee,newFee,{session_id:'two'}).additionalContext,/business-rule:fee/);
  // Gemini CLI has no documented field for this.
  assert.equal(event('BeforeTool',{session_id:'g',tool_name:'write_file',tool_input:{file_path:join(root,fee)}}),null);
});

test('records are settled in one step, and wrong or copied answers are refused',t=>{
  const {agent,answer,edit,read,place,write}=project(t);
  edit(fee,newFee);
  const list=agent('settle');
  assert.equal(list.total,3);
  assert.deepEqual(list.groups.map(g=>[g.feature,g.records.map(r=>r.id)]).sort(),[['feature:money',['operation:charge','operation:receipt']],['other',['business-rule:fee']]]);
  assert.deepEqual(list.groups.flatMap(g=>g.records).find(r=>r.id==='operation:charge').code_no_longer_says,['100']);
  const reason='Compared with the new fee.';
  const first=answer('settle',{records:[{id:'operation:receipt',reason},{id:'operation:charge',reason:'Nothing changed for this one.'},{id:'business-rule:fee',reason}]});
  assert.equal(first.settled,1);
  assert.match(first.failed.find(f=>f.id==='operation:charge').problem,/still says "100"/);
  assert.match(first.failed.find(f=>f.id==='business-rule:fee').problem,/already given for operation:receipt/);
  const second=answer('settle',{records:[{id:'operation:charge',reason:'The constant is 200 now.',text:'Adds a fee of 200 cents.'},
    {id:'business-rule:fee',reason:'The constant is 200 now, so 100 is old.'},{id:'business-rule:fee',reason:'Rewording the fee rule.',text:'The fee is 200 cents.'}]});
  assert.equal(second.settled,1);
  assert.match(second.failed[0].problem,/The rule still says "100".*Do not settle this alone/);
  assert.match(second.failed[1].problem,/does not reword a rule/);
  const saved=read(place('operation:charge'));
  assert.equal(saved.fields[saved.summary_field]??saved.summary,'Adds a fee of 200 cents.');
  assert.equal(saved.evidence[0].sha256,sha(newFee));
  assert.equal(saved.history[0].reason,'The constant is 200 now.');
  // Writing the same reason into two files by hand does not get past the commit either.
  assert.equal(agent('settle').total,1);
  assert.throws(()=>answer('settle',{records:[]}),/Give a list/);
  write('src/fee.js','export const FEE = 100;\n');
});

test('a copied reason written by hand still holds the commit',t=>{
  const {edit,read,write,place,commit}=project(t);
  edit(fee,'export const FEE = 100; // cents\n');
  const digest=sha('export const FEE = 100; // cents\n');
  for(const id of ['operation:charge','operation:receipt','business-rule:fee']){
    const old=read(place(id));
    write(place(id),{...old,evidence:[{...old.evidence[0],sha256:digest}],history:[{field:'Evidence',reason:'Only a comment was added.'},...(old.history??[])]});
  }
  assert.match(commit(),/2 guide records out of date.*\n.*reason copied from another record/s);
});

test('one review of the whole change stands between a rule and its commit',t=>{
  const {agent,answer,edit,commit,write,place,read}=project(t);
  edit(fee,newFee);
  answer('settle',{records:[{id:'operation:charge',reason:'The constant is 200 now.',text:'Adds a fee of 200 cents.'},{id:'operation:receipt',reason:'It prints whatever the fee is.'},
    {id:'business-rule:fee',reason:'The user confirmed 100 is the net fee.'}]});
  assert.match(commit(),/needs one review as a whole.*3 guide records, 1 of them rules.*start a fresh agent/);
  const packet=agent('review');
  assert(packet.needed);
  const ids=packet.records.map(r=>r.id);
  assert.deepEqual([...ids].sort(),['business-rule:fee','operation:charge','operation:receipt']);
  const good=ids.map(id=>({id,verdict:'match',quote:'export const FEE = 200;'}));
  const reply=(records,more={})=>answer('review',{records,conflicts:[],...more});
  assert.throws(()=>answer('review',{records:good}),/Include conflicts/);
  assert.match(reply(good.slice(1)).problems[0],/has no answer/);
  assert.match(reply(good.map(r=>({...r,quote:'export const FEE = 100;'}))).problems[0],/quote copied exactly/);
  // The settled rule matches today's file, and its words still belong to the old one.
  assert.match(reply(good).mismatched.join(),/business-rule:fee: it still says 100/);
  const told=good.map(r=>r.id==='business-rule:fee'?{...r,note:'The user confirmed 100 is the net fee.'}:r);
  assert.deepEqual(reply(told,{conflicts:['The rule says 100 and the operation says 200.']}).conflicts.length,1);
  assert.match(commit(),/needs one review/);
  assert.equal(reply(told).accepted,true);
  assert.equal(commit(),undefined);
  // The receipt covers these words and these bytes only.
  const old=read(place('operation:receipt'));
  write(place('operation:receipt'),{...old,summary:'Prints the fee twice.'});
  assert.match(commit(),/needs one review.*: 1 guide record\./);
  write(place('operation:receipt'),old);
  assert.equal(commit(),undefined);
});

test('a small change without a rule needs no review, and a wide one explains its unmapped files',t=>{
  const {agent,answer,write,commit}=project(t);
  const plain=(...files)=>agent('set-aside',...files,'--reason','Only constants, without behavior.');
  write('src/one.js','export const one = 1;\n');
  assert.match(commit(),/1 changed file \(1 line\) has no guide record/);
  plain('src/one.js');
  assert.equal(commit(),undefined);
  assert.equal(agent('review').needed,false);
  for(const n of [2,3,4,5])write('src/n'+n+'.js','export const n = '+n+';\n');
  write('src/n6.js','export const n = 6;\n');write('src/n.test.js','test();\n');
  assert.match(commit(),/5 changed files \(5 lines\) have no guide record[\s\S]*5 changed files that no record describes/);
  const files=agent('review').unmapped;
  // The one set aside before already has its reason.
  assert.deepEqual(files,['src/n2.js','src/n3.js','src/n4.js','src/n5.js','src/n6.js']);
  assert.match(answer('review',{records:[],conflicts:[],unmapped:[{files:files.slice(1),reason:'Constants without behavior.'}]}).problems[0],/described nowhere/);
  assert.equal(answer('review',{records:[],conflicts:[],unmapped:[{files,reason:'Constants without behavior.'}]}).accepted,true);
  assert.doesNotMatch(commit(),/needs one review/);
  plain(...files);
  assert.equal(commit(),undefined);
});

test('what one session leaves open is the first thing the next one hears about',t=>{
  const {edit,event,commit}=project(t);
  event('UserPromptSubmit',{prompt:'Change the fee'});
  edit(fee,newFee);
  assert.equal(event('Stop').decision,'block');
  assert.match(event('Stop',{stop_hook_active:true}).systemMessage,/stay open for the next session/);
  const next=event('SessionStart',{session_id:'two'}).hookSpecificOutput.additionalContext;
  assert.match(next,/3 of them describe code that is changed but not committed yet, so they hold the commit/);
  event('UserPromptSubmit',{session_id:'two',prompt:'Commit it'});
  assert.match(event('PreToolUse',{session_id:'two',tool_name:'Bash',tool_use_id:'c',tool_input:{command:'git commit -qam x'}}).hookSpecificOutput.permissionDecisionReason,/3 guide records out of date/);
  assert.match(commit(),/3 guide records out of date/);
});

test('money and long numbers count the same in a rule and in code',t=>{
  const {agent,edit,record,write,git}=project(t);
  write('src/cap.js','export const CAP = 1_000;\n');
  record('business-rule:cap','Cap','An order stops at $1,000.',['src/cap.js']);
  git('add','.');git('commit','--no-verify','-qm','Cap');
  edit('src/cap.js','export const CAP = 2_000;\n');
  assert.deepEqual(agent('settle').groups[0].records[0].code_no_longer_says,['1000']);
});
