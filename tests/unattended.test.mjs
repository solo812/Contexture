// A run with nobody at the screen. Whoever starts it names the protected rules it may
// change. No service runs in any of these tests, as in a plain pipeline.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {broken,project,refund,script} from './fixtures/change-project.mjs';
import {namesRules} from '../plugins/contexture/skills/contexture-maintain/scripts/named.mjs';
import {audit} from '../plugins/contexture/skills/contexture-maintain/scripts/audit.mjs';

const module=resolve('plugins/contexture/skills/contexture-maintain/scripts/named.mjs');
const id='business-rule:refund',reason='Finance approved faster refunds.';
const named=(t,rules=id,why=reason)=>{
  const host=project(t);
  host.env.CONTEXTURE_ALLOW_PROTECTED=rules;
  if(why)host.env.CONTEXTURE_ALLOW_REASON=why;
  return host;
};
// Run a command the way a client does: ask, run, then report.
function shell({root,env,event},command){
  const fields={tool_name:'Bash',tool_use_id:command,tool_input:{command}};
  const before=event('PreToolUse',fields)?.hookSpecificOutput;
  if(before?.permissionDecision==='deny')return {denied:before.permissionDecisionReason};
  execFileSync('sh',['-c',command],{cwd:root,env,stdio:'pipe'});
  return {after:event('PostToolUse',fields)?.reason};
}

test('an edit behind a rule named at launch is allowed, and the decision is in its history',t=>{
  const host=named(t),{root,git,read,edit,place,env}=host,base=git('rev-parse','HEAD').stdout.trim();
  assert.notEqual(edit(refund,broken)?.permissionDecision,'deny');
  const rule=read(place(id)),[last]=rule.history;
  assert.equal(rule.version,2);
  assert.equal(rule.summary,'Refunds over $50 need a manager.');
  assert.deepEqual([last.action,last.actor,last.email,last.identity,last.reason],
    ['approved','Fixture','fixture@example.invalid','named at launch, nobody at the screen',reason]);
  // One decision covers the next edits too.
  assert.notEqual(edit(refund,broken+'\n')?.permissionDecision,'deny');
  assert.equal(read(place(id)).history.length,1);
  // The commit check and the audit treat it like any other decision.
  git('add','-A');
  const check=spawnSync(process.execPath,[resolve('plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs'),'check','--root',root],{env,encoding:'utf8'});
  assert.deepEqual(JSON.parse(check.stdout).protection,[]);
  git('commit','--no-verify','-qm','Faster refunds');
  const result=audit(root,base);
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.findings[0].email,'fixture@example.invalid');
  assert.equal(result.findings[0].identity,'named at launch, nobody at the screen');
});

test('a rule that was not named stays closed, and the agent is told what to do instead',t=>{
  for(const rules of ['','business-rule:fee','business-rule:missing']){
    const {edit,read,place}=named(t,rules),said=edit(refund,broken);
    assert.equal(said.permissionDecision,'deny',rules);
    assert.match(said.permissionDecisionReason,/Nobody is at the screen[^]*protect --product PRODUCT --input FILE[^]*carry on/);
    assert.deepEqual(read(place(id)).history,[]);
  }
});

test('one unnamed rule on a shared file keeps it closed, and nothing is recorded',t=>{
  const host=named(t),{record,git,edit,read,place,env}=host;
  record('business-rule:limit','Refund limit','The limit is $50.',[refund],[],{'Rule ID':'SHOP-LIMIT','Protected paths':refund});
  git('add','.');git('commit','--no-verify','-qm','More');
  const said=edit(refund,broken);
  assert.equal(said.permissionDecision,'deny');
  assert.match(said.permissionDecisionReason,/business-rule:limit/);
  assert.doesNotMatch(said.permissionDecisionReason,/business-rule:refund \(/);
  assert.deepEqual(read(place(id)).history,[]);
  env.CONTEXTURE_ALLOW_PROTECTED='shop/business-rule:limit, '+id;
  assert.notEqual(edit(refund,broken)?.permissionDecision,'deny');
  for(const rule of [id,'business-rule:limit'])assert.equal(read(place(rule)).history.length,1,rule);
});

test('a launch without a reason or a Git email changes nothing',t=>{
  const bare=named(t,id,'');
  assert.match(bare.edit(refund,broken).permissionDecisionReason,/CONTEXTURE_ALLOW_REASON/);
  const host=named(t);
  Object.assign(host.env,{GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'});
  host.git('config','--unset','user.email');
  assert.match(host.edit(refund,broken).permissionDecisionReason,/user\.email/);
  assert.deepEqual(host.read(host.place(id)).history,[]);
});

test('new wording for a named rule is saved with its decision',t=>{
  const host=named(t),{root,read,event,place,edit,env}=host,file=join(root,place(id));
  const old=read(place(id)),next={...old,summary:'Refunds never need a manager.',fields:{...old.fields,[old.summary_field]:'Refunds never need a manager.'}};
  const said=event('PreToolUse',{tool_name:'Write',tool_input:{file_path:file,content:JSON.stringify(next)}}).hookSpecificOutput;
  assert.equal(said.permissionDecision,'deny');
  assert.match(said.permissionDecisionReason,/^Done\..*saved the new wording/);
  const saved=read(place(id));
  assert.equal(saved.summary,'Refunds never need a manager.');
  assert.deepEqual([saved.history[0].previous,saved.history[0].value],[old.summary,saved.summary]);
  assert.notEqual(edit(refund,broken)?.permissionDecision,'deny');
  // The same through a command, which is judged when it ends.
  const change=`node -e "const f=require('fs'),p='contexture/products/shop/business-rules/'+'refund.json',r=JSON.parse(f.readFileSync(p));r.fields[r.summary_field]=r.summary='Staff refund alone.';f.writeFileSync(p,JSON.stringify(r))"`;
  assert.equal(shell(host,change).after,undefined);
  assert.equal(read(place(id)).summary,'Staff refund alone.');
  assert.equal(read(place(id)).history.length,2);
  // What the rule protects is not the run's to change.
  const wider=change.replace("r.fields[r.summary_field]=r.summary='Staff refund alone.'","r.fields['Protected paths']=''");
  assert.match(shell(host,wider).after,/can only be changed by a person/);
  assert.equal(read(place(id)).fields['Protected paths'],refund);
  // Without the name, the same command is undone.
  env.CONTEXTURE_ALLOW_PROTECTED='';
  assert.match(shell(host,change.replace('Staff refund alone.','Anything goes.')).after,/undid/);
  assert.equal(read(place(id)).summary,'Staff refund alone.');
});

test('a script that changes a named rule’s file is allowed, and an unnamed one is undone',t=>{
  const host=named(t),{read,place,env,root,git}=host;
  const hidden=`node -e "require('fs').writeFileSync('src/'+'refund.js','changed')"`;
  assert.equal(shell(host,hidden).after,undefined);
  assert.equal(readFileSync(join(root,refund),'utf8'),'changed');
  assert.equal(read(place(id)).history.length,1);
  git('checkout','--','.');
  env.CONTEXTURE_ALLOW_PROTECTED='';
  assert.match(shell(host,hidden).after,/undid/);
});

test('a session cannot name rules for itself',t=>{
  const agent='node "/plugins/contexture/agent.mjs"';
  for(const command of [
    'CONTEXTURE_ALLOW_PROTECTED=business-rule:refund claude -p go','export CONTEXTURE_ALLOW_REASON="x"; claude -p go','env -i CONTEXTURE_ALLOW_PROTECTED=x codex exec go',
    "bash -c 'CONTEXTURE_ALLOW_PROTECTED=x claude -p go'",agent+' run --allow-protected business-rule:refund --reason x -- claude -p go',
    'docker run -e CONTEXTURE_ALLOW_PROTECTED=x image','$env:CONTEXTURE_ALLOW_PROTECTED="x"; claude -p go',
    `python3 -c "import os;os.environ['CONTEXTURE_ALLOW_PROTECTED']='x'"`,"python3 - <<'EOF'\nimport os\nos.environ['CONTEXTURE_ALLOW_PROTECTED']='x'\nEOF"])
    assert.equal(namesRules({command}),true,command);
  for(const command of ['grep -rn "CONTEXTURE_ALLOW_PROTECTED=" docs','echo $CONTEXTURE_ALLOW_PROTECTED','git commit -m "Document CONTEXTURE_ALLOW_PROTECTED=x"',agent+' protect --product shop --input x.json','npm test'])
    assert.equal(namesRules({command}),false,command);
  const {event,root}=project(t);
  const denied=(tool_name,tool_input)=>event('PreToolUse',{tool_name,tool_input})?.hookSpecificOutput;
  assert.match(denied('Bash',{command:'CONTEXTURE_ALLOW_PROTECTED='+id+' claude -p go'}).permissionDecisionReason,/Only the person or pipeline that starts a run/);
  assert.match(denied('Write',{file_path:join(root,'.claude/settings.local.json'),content:'{"env":{"CONTEXTURE_ALLOW_PROTECTED":"x"}}'}).permissionDecisionReason,/Only the person or pipeline/);
});

test('run checks the names, passes them on and returns the exit code',t=>{
  const host=project(t),{root,env,read,place}=host;
  const run=(args,{input,more={}}={})=>spawnSync(process.execPath,['--input-type=module','-e',
    `import {run} from ${JSON.stringify(module)};try{process.exitCode=await run(process.argv.slice(1))}catch(e){console.error(e.message);process.exitCode=1}`,'--',...args],{cwd:root,env:{...env,...more},input,encoding:'utf8'});
  const show=[process.execPath,'-e','console.log(process.env.CONTEXTURE_ALLOW_PROTECTED+"|"+process.env.CONTEXTURE_ALLOW_REASON);process.exit(7)'];
  const ok=run(['--allow-protected',id,'--reason',reason,'--',...show]);
  assert.equal(ok.stdout,id+'|'+reason+'\n',ok.stderr);
  assert.equal(ok.status,7);
  assert.equal(run(['--',...show]).stdout,'|\n');
  for(const [args,said] of [[['--allow-protected','business-rule:nope','--reason','x','--',...show],/There is no rule business-rule:nope/],
    [['--allow-protected','business-rule:fee','--reason','x','--',...show],/fee is not protected/],[['--allow-protected',id,'--',...show],/Add --reason/],[['--allow-protected',id],/after --/]]){
    const bad=run(args);
    assert.equal(bad.status,1);assert.match(bad.stderr,said);assert.equal(bad.stdout,'');
  }
  // From inside a session it is refused, whatever it names.
  assert.match(run(['--allow-protected',id,'--reason','x','--',...show],{more:{CLAUDECODE:'1'}}).stderr,/Only the person or pipeline/);
  // The hook of the client that it starts sees the names.
  const input=JSON.stringify({hook_event_name:'PreToolUse',session_id:'one',cwd:root,tool_name:'Edit',tool_input:{file_path:join(root,refund)}});
  const hook=run(['--allow-protected',id,'--reason',reason,'--',process.execPath,script,'hook'],{input});
  assert.equal(hook.status,0,hook.stderr);
  assert.doesNotMatch(hook.stdout,/deny/);
  assert.equal(read(place(id)).history[0].reason,reason);
});

test('asking for an answer returns at once in a run without a person',t=>{
  const {dir,agent}=named(t),input=join(dir,'ask.json');
  writeFileSync(input,JSON.stringify({rules:[{id,reason:'Finance wants faster refunds.',implications:'Staff refund any amount alone.'}]}));
  const result=agent('ask','--input',input);
  assert.equal(result.answered,false);
  assert.match(result.next,/named when the run was started/);
});
