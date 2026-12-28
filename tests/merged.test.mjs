// Two branches change the same feature. The agent writes its record again from the
// merged source, in throwaway projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {diagrams} from '../plugins/contexture/skills/contexture-maintain/scripts/diagrams.mjs';
import {workingState} from '../plugins/contexture/skills/contexture-maintain/scripts/drift.mjs';
import {combine} from '../plugins/contexture/skills/contexture-maintain/scripts/merged.mjs';

const scripts=resolve('plugins/contexture/skills/contexture-maintain/scripts');
const script=join(scripts,'agent.mjs');
const sha=text=>createHash('sha256').update(text).digest('hex');
const pay='app/Pay.cs',ship='app/Ship.cs';
function project(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture upkeep ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'host');
  const env={...process.env,XDG_CONFIG_HOME:join(dir,'settings'),CONTEXTURE_STATE_DIR:join(dir,'state')};
  for(const k of Object.keys(env))if(k.startsWith('GIT_'))delete env[k];
  const write=(path,data,at=root)=>{mkdirSync(dirname(join(at,path)),{recursive:true});writeFileSync(join(at,path),typeof data==='string'?data:JSON.stringify(data,null,2)+'\n')};
  const read=(path,at=root)=>JSON.parse(readFileSync(join(at,path)));
  const run=(cmd,args,{input,cwd=root}={})=>execFileSync(cmd,args,{cwd,env,input,encoding:'utf8',stdio:'pipe'});
  const git=(...args)=>run('git',['-c','core.hooksPath=/dev/null','-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',...args]).trim();
  const gitIn=(cwd,...args)=>git('-C',cwd,...args);
  const agent=(...args)=>JSON.parse(run(process.execPath,[script,...args]));
  const event=(name,options={})=>JSON.parse(run(process.execPath,[script,'hook'],
    {cwd:options.cwd??root,input:JSON.stringify({cwd:root,hook_event_name:name,session_id:'one',...options})})||'null');
  const file=id=>{const [kind,key]=id.split(':');return 'contexture/products/shop/'+kind+'s/'+key+'.json'};
  const record=(id,paths,more={})=>write(file(id),{kind:id.split(':')[0],id,title:id,summary:'How '+id+' works.',links:[],
    evidence:paths.map(path=>({path,role:'implementation',sha256:sha(readFileSync(join(root,path)))})),...more});
  const edit=(path,text,session='one')=>{
    event('PreToolUse',{session_id:session,tool_name:'Edit',tool_input:{file_path:join(root,path)}});
    write(path,text);
  };
  const correct=(id,summary,at=root)=>{
    const old=read(file(id),at);
    write(file(id),{...old,summary,evidence:old.evidence.map(e=>({...e,sha256:sha(readFileSync(join(at,e.path)))}))},at);
  };
  // Run a command between its two hooks, as a client does.
  let calls=0;
  const shell=(command,{session='one',cwd=root}={})=>{
    const call={session_id:session,cwd,tool_name:'Bash',tool_input:{command},tool_use_id:'call-'+calls++};
    const before=event('PreToolUse',call);
    if(before?.hookSpecificOutput?.permissionDecision==='deny')return {denied:before.hookSpecificOutput.permissionDecisionReason};
    let failed=false;
    try{run('sh',['-c',command],{cwd})}catch{failed=true}
    return {before,failed,after:event(failed?'PostToolUseFailure':'PostToolUse',call)};
  };
  mkdirSync(root);git('init','-q','-b','main');
  for(const [k,v] of [['user.name','Fixture'],['user.email','fixture@example.invalid'],['commit.gpgsign','false'],['core.hooksPath','/dev/null']])git('config',k,v);
  write('.gitignore','.contexture-runtime/\n');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['app']},agent:{enabled:true}});
  write(pay,'class Pay { void Run() { Charge(1); } }\n');
  write(ship,'class Ship { void Run() { Send(1); } }\n');
  record('operation:pay',[pay]);
  record('operation:ship',[ship]);
  apply({root,product:'shop',workingTree:true});
  git('add','.');git('commit','-qm','Base');
  agent('enable');
  return {dir,root,env,write,read,run,git,gitIn,agent,event,file,record,edit,correct,shell,
    prompt:(session='one')=>event('UserPromptSubmit',{session_id:session,prompt:'Go on'}).hookSpecificOutput.additionalContext,
    stop:(options={})=>event('Stop',options)};
}

const code=(name,first,last)=>'class '+name+' {\n  '+first+'\n  // b\n  // c\n  // d\n  // e\n  // f\n  '+last+'\n}\n';
const order='feature:order';
// One feature described by two files, with a second worktree on its own branch.
function twoBranches(t){
  const p=project(t);
  p.write(pay,code('Pay','Charge(1);','Log();'));p.write(ship,code('Ship','Send(1);','Log();'));
  p.correct('operation:pay','Charges once.');p.correct('operation:ship','Sends once.');
  p.record(order,[pay,ship]);
  apply({root:p.root,product:'shop',workingTree:true});
  p.git('add','.');p.git('commit','-qm','Order');
  const tree=join(p.dir,'other');
  p.git('worktree','add','-q','-b','other',tree);
  const change=(at,path,text,ids,summary)=>{
    p.write(path,text,at);
    for(const id of ids)p.correct(id,summary,at);
    p.gitIn(at,'commit','-qam',summary);
  };
  const merged=(...args)=>JSON.parse(p.run(process.execPath,[script,'merged',...args]));
  const settle=(id,more=[])=>merged('--product','shop','--id',id,'--reason','Describes both changes in the merged code.',...more);
  const refuse=(id,pattern)=>assert.throws(()=>settle(id),error=>pattern.test(String(error.stderr)+error.stdout));
  const rewrite=(id,summary)=>p.write(p.file(id),{...p.read(p.file(id)),summary});
  return {...p,tree,change,merged,settle,refuse,rewrite};
}
const clean=p=>assert.doesNotMatch(readFileSync(join(p.root,p.file(order)),'utf8'),/<<<<<<<|>>>>>>>/);

test('two worktrees change one feature in different files, and the agent writes its record again',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay',order],'Charges twice.');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship',order],'Sends twice.');
  p.prompt();
  const {failed,after}=p.shell('git merge -q --no-edit other');
  assert(failed);
  // The hook fires on the merge itself and asks the agent, not the person.
  const told=after.hookSpecificOutput.additionalContext;
  assert.match(told,/shop feature:order was changed on both branches/);
  assert.match(told,/Do not keep one branch's text, splice the two or ask the user to compare versions/);
  assert.doesNotMatch(told,/operation:/);
  assert.match(p.stop().reason,/feature:order was changed on both branches/);
  const list=p.merged();
  clean(p);
  assert.deepEqual(list.records.map(r=>[r.id,r.read.toSorted()]),[[order,[pay,ship]]]);
  assert(!list.conflicts);
  assert.match(list.next,/A draft only removes the conflict and is still wrong/);
  p.git('add','.');
  // Neither branch's text, the draft, nor a plain resolve is enough.
  assert.match(p.shell('git commit -qm Merged').denied,/before its guide records describe the merged code/);
  p.refuse(order,/still comes from the branches/);
  p.rewrite(order,'Charges twice.');p.refuse(order,/still comes from the branches/);
  p.rewrite(order,'Sends twice.');p.refuse(order,/still comes from the branches/);
  assert.throws(()=>p.agent('resolve','--product','shop','--id',order,'--reason','It looks right to me.'),e=>/use merged instead/.test(String(e.stderr)+e.stdout));
  p.rewrite(order,'Charges twice, then sends twice.');
  const done=p.settle(order);
  assert.equal(done.remaining,0);
  assert.deepEqual(done.refreshed,['shop']);
  const now=p.read(p.file(order));
  assert.equal(now.summary,'Charges twice, then sends twice.');
  assert.equal(now.history[0].reason,'Describes both changes in the merged code.');
  assert.deepEqual(now.evidence.map(e=>e.sha256),[pay,ship].map(path=>sha(readFileSync(join(p.root,path)))));
  p.git('add','.');
  const saved=p.shell('git commit -qm Merged');
  assert(!saved.denied&&!saved.failed);
  assert.match(now.history[0].previous,/^[0-9a-f]{12}: Sends twice\.\n[0-9a-f]{12}: Charges twice\.$/);
  assert.equal(now.history[0].value,'Charges twice, then sends twice.');
  assert.match(done.next,/Stage the contexture folder/);
  // The first attempt to finish succeeds, with nothing left for a person to check.
  assert.equal(p.stop(),null);
  p.prompt();
  assert.notEqual(p.stop()?.decision,'block');
});

test('generated files that both branches changed are written again from the merged source, never merged by hand',t=>{
  const p=twoBranches(t),lines=(first,last)=>code('Pay',first,last);
  p.agent('diagrams');p.git('add','.');p.git('commit','-qm','Diagrams');p.gitIn(p.tree,'merge','-q','--ff-only','main');
  const regenerate=at=>{
    apply({root:at,product:'shop',workingTree:true});
    const manifest=p.read('contexture/manifest.json',at);
    diagrams(at,manifest,workingState(at,manifest,manifest.products,{full:true}).snapshots);
  };
  const branch=(at,text)=>{p.write(pay,text,at);p.correct('operation:pay','Changed.',at);regenerate(at);p.gitIn(at,'add','.');p.gitIn(at,'commit','-qm','Change')};
  branch(p.tree,lines('Charge(2); Audit();','Log();'));
  branch(p.root,lines('Charge(1);','Log(); Close();'));
  p.prompt();
  assert(p.shell('git merge -q --no-edit other').failed);
  const unmerged=p.git('diff','--name-only','--diff-filter=U').split('\n');
  assert(unmerged.some(f=>f.startsWith('contexture/diagrams/parts/')),unmerged.join());
  assert(unmerged.every(f=>f.startsWith('contexture/')));
  const list=p.merged();
  assert(!list.conflicts&&!list.note,JSON.stringify(list));
  assert.deepEqual(list.refreshed,['shop']);
  assert.match(list.next,/git add -A contexture/);
  const files=()=>Object.fromEntries(p.git('ls-files','--cached','--others','--exclude-standard','contexture').split('\n').filter(f=>existsSync(join(p.root,f))).map(f=>[f,readFileSync(join(p.root,f),'utf8')]));
  const made=files();
  for(const [path,text] of Object.entries(made))assert.doesNotMatch(text,/^(?:<{7}|>{7}|={7})/m,path);
  assert.match(made[Object.keys(made).find(f=>f.startsWith('contexture/diagrams/parts/'))],/Audit.*Close/s,'Both changes are in it');
  regenerate(p.root);
  assert.deepEqual(files(),made,'It is exactly what a refresh of the merged source writes');
});

test('a merge that Git completes cleanly still needs the record written again',t=>{
  const p=twoBranches(t);
  // Each branch changed only its code and one operation, so no text conflicts.
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay'],'Charges twice.');
  p.change(p.root,pay,code('Pay','Charge(1);','Audit();'),['operation:ship'],'Sends once.');
  p.prompt();
  const {failed,after}=p.shell('git merge -q --no-edit other');
  assert(!failed);
  assert.equal(after.decision,'block');
  assert.match(after.reason,/operation:pay/);
  assert.match(after.reason,/feature:order/);
  assert.match(p.stop().reason,/changed on both branches/);assert.match(p.stop({stop_hook_active:true}).systemMessage,/changed on both branches/);
  p.rewrite('operation:pay','Charges twice and audits.');p.settle('operation:pay');
  p.rewrite(order,'Charges twice, audits, then sends.');
  assert.equal(p.settle(order).remaining,0);
  p.git('commit','-qam','Describe the merged code');
  assert.equal(p.stop({stop_hook_active:true}),null);
});

test('conflicts in the code are resolved before a record can describe it',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay',order],'Charges twice.');
  p.change(p.root,pay,code('Pay','Charge(3);','Log();'),['operation:pay',order],'Charges three times.');
  p.prompt();
  const {after}=p.shell('git merge -q --no-edit other');
  assert.match(after.hookSpecificOutput.additionalContext,/Resolve the conflicts in the source first/);
  assert.deepEqual(p.merged().conflicts,[pay]);
  clean(p);
  p.rewrite(order,'Charges five times.');
  p.refuse(order,/Resolve the conflict in app\/Pay\.cs first/);
  p.write(pay,code('Pay','Charge(5);','Log();'));
  // Work already done is not replaced by a second run.
  p.merged();
  assert.equal(p.read(p.file(order)).summary,'Charges five times.');
  p.settle(order);
  p.rewrite('operation:pay','Charges five times.');
  assert.equal(p.settle('operation:pay').remaining,0);
  p.git('add','.');
  assert(!p.shell('git merge --continue --no-edit').denied);
  assert.equal(p.stop(),null);
});

for(const how of ['rebase','squash'])test('a '+how+' is treated like a merge',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay'],'Charges twice.');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship'],'Sends twice.');
  p.prompt();
  const {failed,after}=p.shell(how==='rebase'?'git rebase -q other':'git merge -q --squash other && git commit -qm Squashed');
  assert(!failed);
  assert.match(after.reason,/feature:order was changed on both branches/);
  assert.match(p.stop().reason,/feature:order was changed on both branches/);
  p.rewrite(order,'Charges twice, then sends twice.');
  assert.equal(p.settle(order).remaining,0);
});

test('a squash is held until its records are written again, and an abandoned one is forgotten',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay'],'Charges twice.');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship'],'Sends twice.');
  p.prompt();
  assert.match(p.shell('git merge -q --squash other').after.reason,/feature:order/);
  p.shell('git reset -q --hard');
  p.git('commit','-q','--allow-empty','-m','Other work');
  assert.equal(p.merged().total,0);
  p.shell('git merge -q --squash other');
  assert.match(p.shell('git commit -qm Squashed').denied,/feature:order/);
  p.rewrite(order,'Charges twice, then sends twice.');p.settle(order);
  p.git('add','.');
  assert(!p.shell('git commit -qm Squashed').denied);
});

test('an aborted merge and a change on one branch ask for nothing',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay',order],'Charges twice.');
  p.write('app/Other.cs','class Other {}\n');p.git('add','.');p.git('commit','-qm','Unrelated');
  p.prompt();
  assert.doesNotMatch(JSON.stringify(p.shell('git merge -q --no-edit other').after)??'',/both branches/);
  assert.equal(p.merged().total,0);
  p.git('reset','-q','--hard','HEAD~1');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship',order],'Sends twice.');
  p.shell('git merge -q --no-edit other');
  assert.equal(p.merged().total,1);
  p.git('merge','--abort');
  assert.equal(p.merged().total,0);
});

test('a merge from a terminal or from the server reaches the next session',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay'],'Charges twice.');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship'],'Sends twice.');
  p.event('SessionStart');
  // The server merges the branch of a worktree on this computer. Main then pulls it.
  p.git('checkout','-q','--detach');p.git('merge','-q','--no-edit','other');
  p.git('update-ref','refs/remotes/origin/main','HEAD');p.git('checkout','-q','main');
  p.merged();
  p.git('merge','-q','--ff-only','origin/main');
  assert.match(p.event('SessionStart',{session_id:'two'}).hookSpecificOutput.additionalContext,/feature:order was changed on both branches/);
  assert.match(p.prompt('two'),/feature:order was changed on both branches/);
  assert.equal(p.stop({session_id:'two'}).decision,'block');
});

test('a worktree that takes in the main branch answers there',t=>{
  const p=twoBranches(t);
  p.change(p.tree,pay,code('Pay','Charge(2);','Log();'),['operation:pay'],'Charges twice.');
  p.change(p.root,ship,code('Ship','Send(2);','Log();'),['operation:ship'],'Sends twice.');
  const {after}=p.shell('git merge -q --no-edit main',{cwd:p.tree});
  assert.match(after.reason,/feature:order was changed on both branches/);
  assert.match(p.stop({cwd:p.tree}).reason,/feature:order/);
  const at=(...args)=>JSON.parse(p.run(process.execPath,[script,'merged',...args],{cwd:p.tree}));
  p.write(p.file(order),{...p.read(p.file(order),p.tree),summary:'Charges twice, then sends twice.'},p.tree);
  const done=at('--product','shop','--id',order,'--reason','Describes both changes in the merged code.');
  // The shared index is left to the checkout that merges this branch.
  assert.deepEqual([done.remaining,done.refreshed],[0,undefined]);
  p.gitIn(p.tree,'commit','-qam','Describe the merged code');
  p.shell('git merge -q --ff-only other');
  assert.equal(p.merged().total,0);
});

test('a protected rule waits for its owner and never for a comparison of versions',t=>{
  const p=twoBranches(t),rule='business-rule:limit';
  p.record(rule,[pay],{summary:'One charge.',fields:{'Protected paths':pay}});
  p.git('add','.');p.git('commit','-qm','Rule');p.gitIn(p.tree,'merge','-q','main');
  for(const [at,n] of [[p.tree,'Two'],[p.root,'Three']]){
    p.write(p.file(rule),{...p.read(p.file(rule),at),summary:n+' charges.'},at);p.gitIn(at,'commit','-qam',n);
  }
  p.prompt();
  const told=p.shell('git merge -q --no-edit other').after.hookSpecificOutput.additionalContext;
  assert.match(told,/only its owner can change: business-rule:limit/);
  assert.match(told,/in plain words what each branch wanted/);
  const list=p.merged();
  assert.equal(list.records[0].owner_decides,true);
  assert.equal(p.read(p.file(rule)).summary,'Three charges.');
  p.write(p.file(rule),{...p.read(p.file(rule)),summary:'Five charges.'});
  p.refuse(rule,/needs its owner/);
});

test('one-sided changes are kept, and history and links from both branches survive',()=>{
  const base={summary:'a',title:'t',version:1,links:['x','y'],evidence:[{path:'p',sha256:'1'}],history:[]};
  const ours={...base,summary:'b',version:3,links:['x','y','o'],evidence:[{path:'p',sha256:'2'}],history:[{at:'2026-01-02',reason:'o'}]};
  const theirs={...base,title:'u',version:2,links:['y','z'],evidence:[{path:'p',sha256:'1'},{path:'q',sha256:'3'}],history:[{at:'2026-01-03',reason:'t'}]};
  assert.deepEqual(combine(base,ours,theirs),{summary:'b',title:'u',version:3,links:['y','o','z'],
    evidence:[{path:'p',sha256:'2'},{path:'q',sha256:'3'}],history:[{at:'2026-01-03',reason:'t'},{at:'2026-01-02',reason:'o'}]});
});
