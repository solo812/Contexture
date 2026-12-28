import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,renameSync,rmSync,utimesSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {savedFingerprint} from '../plugins/contexture/skills/contexture-maintain/scripts/drift.mjs';
import {load} from '../plugins/contexture/skills/contexture-maintain/scripts/reference-parts.mjs';
import {savedDiagrams} from './fixtures/saved-diagrams.mjs';

const plugin=resolve('plugins/contexture');
const script=join(plugin,'skills/contexture-maintain/scripts/agent.mjs');
const {hooks}=JSON.parse(readFileSync(join(plugin,'hooks/hooks.json')));
function fixture(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture hooks ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'host');
  const write=(path,data)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data))};
  const read=path=>JSON.parse(readFileSync(join(root,path)));
  const env={...process.env,XDG_CONFIG_HOME:join(dir,'settings'),CONTEXTURE_NODE:process.execPath,CLAUDE_PLUGIN_ROOT:'',CODEX_PLUGIN_ROOT:'',PLUGIN_ROOT:''};
  const run=(cmd,args,input)=>execFileSync(cmd,args,{cwd:root,env,input,encoding:'utf8',stdio:'pipe'});
  const agent=(...args)=>JSON.parse(run(process.execPath,[script,...args]));
  const event=(name,options={})=>{
    const {command}=hooks[name].flatMap(group=>group.hooks).find(h=>h.command.includes('agent.mjs'));
    return JSON.parse(run('sh',['-c',command],JSON.stringify({cwd:join(root,'app'),hook_event_name:name,session_id:'fixture',...options}))||'null');
  };
  const manifest={format:'contexture/1',repo:'demo',products:['shop','desk'],roots:{shop:['app','shared'],desk:['office','shared']},
    agent:{enabled:true,shared:'desk',rules:{shop:['app/docs'],desk:['office/docs']},
      workbooks:{shop:'shop_workbook',desk:'desk_workbook'},when:{'Every request':'Read Start','Planning or coding':'Read design'}}};
  const source='app/Features/Orders/Pay.cs';
  write('contexture/manifest.json',manifest);
  write(source,'// Rule: PAY-001\nProcess();');
  write('app/docs/checkout.md','### PAY-001: Choose how to pay\nDo not expose this body');
  write('office/docs/desk.html','<h3>ADMIN-001: Edit orders</h3>');
  write('shared/Features/Cost/Cost.cs','First();');
  write('app/.local/skip.cs','// Rule: PRIVATE-001');
  run('git',['init','-q']);
  for(const product of manifest.products)apply({root,product,workingTree:true});
  const lookup=(...args)=>agent('lookup','--product','shop',...args);
  const screen={kind:'screen',id:'screen:order',title:'Order',review:{paths:['app/Features/Orders/','app/docs/checkout.md']},
    decisions:[{key:'pay',category:'Choice',rule:'PAY-001',stage:'Checkout',title:'Payment',note:'Choose a method.'}]};
  const map=()=>write('contexture/inspector/shop/inspector.json',{routes:{'/order':[screen]}});
  map();
  const verify=()=>{screen.review.digest=lookup('--id',screen.id).results[0].review.fingerprint;map()};
  verify();
  env.PLUGIN_ROOT=plugin;
  return {agent,event,read,write,lookup,source,manifest,env,root,verify,screen,map};
}

test('agent opt-in is local and binds task-specific context to both clients, including compaction',t=>{
  const {agent,event,root,env,write,manifest}=fixture(t);
  // Say that the checks are off. Never switch them on or keep files for it.
  assert.match(event('SessionStart').systemMessage,/checks are off in this checkout/);
  assert.equal(event('UserPromptSubmit'),null);
  assert.equal(event('Stop'),null);
  assert.equal(existsSync(join(root,'.contexture-runtime')),false);
  agent('enable');
  env.PLUGIN_ROOT='';
  for(const client of ['CODEX_PLUGIN_ROOT','CLAUDE_PLUGIN_ROOT']){
    env[client]=plugin;
    const {hookSpecificOutput:result}=event('SessionStart',{source:'compact'});
    assert.equal(result.hookEventName,'SessionStart');
    assert.match(result.additionalContext,/Planning or coding — Read design/);
    assert.match(result.additionalContext,/shop_workbook/);
    assert.doesNotMatch(result.additionalContext,/PAY-001|Do not expose/);
    env[client]='';
  }
  env.PLUGIN_ROOT=plugin;
  write('contexture/manifest.json',{...manifest,agent:{...manifest.agent,shared:'shop'}});
  assert(event('UserPromptSubmit').systemMessage);
  agent('disable');
  assert.equal(event('UserPromptSubmit'),null);
});

test('the working directory resolves a single rule, feature and screen without copying prose or cross-product records',t=>{
  const {agent,lookup,source}=fixture(t);
  assert.deepEqual(lookup('--when','Planning or coding').read,['Read Start','Read design']);
  const [rule]=lookup('--id','PAY-001').results;
  assert.equal(rule.id,'business-rule:pay-001');
  assert.equal(rule.title,'Choose how to pay');
  assert.equal(rule.feature,'feature:checkout');
  assert.equal(rule.path,'app/docs/checkout.md');
  assert.equal(rule.fields['Canonical source'],'app/docs/checkout.md#PAY-001');
  assert.equal(rule.fields['Implemented in'],source);
  assert.deepEqual(lookup('--kind','rule').results.map(item=>item.id),['business-rule:pay-001']);
  assert.deepEqual(lookup('--kind','screen').results.map(item=>item.id),['screen:order']);
  assert.deepEqual(lookup('--id','feature:orders').results[0].files,[source]);
  assert.deepEqual(lookup('--id','feature:checkout').results[0].rules,['PAY-001']);
  // "What governs this": the file's feature, the rules it cites and the rule's feature.
  const governs=lookup('--path',source);
  assert.equal(governs.feature.id,'feature:orders');
  assert.deepEqual(governs.rules.cited.map(r=>r.ruleId),['PAY-001']);
  assert.equal(lookup('--query','how do I choose to pay').results[0].id,'business-rule:pay-001');
  assert.match(lookup('--query','choose pay').results[0].why,/title/);
  assert.equal(lookup('--id','screen:order').results[0].review.stale,false);
  assert.equal(lookup('--id','ADMIN-001').results.length,0);
  assert.equal(agent('lookup','--product','desk','--id','ADMIN-001').results.length,1);
  assert.doesNotMatch(JSON.stringify(lookup('--query','pay')),/Do not expose|PRIVATE/);
});

test('Stop catches shell writes and added files, opens one review, preserves curated text and refreshes only affected products',t=>{
  const {agent,event,root,source,write,read,verify,lookup}=fixture(t);
  const index=p=>'contexture/products/'+p+'/index.json';
  const digests=()=>['shop','desk'].map(p=>savedFingerprint(root,p)),untouched=read(index('desk')),old=digests();
  const rule='contexture/products/shop/business-rules/pay.json';
  write(rule,{id:'business-rule:pay',summary:'Owner wording'});
  agent('enable');
  event('UserPromptSubmit',{prompt:'private content'});
  write(source,'Changed();');
  write('app/Features/Orders/Extra.cs','New();');
  event('UserPromptSubmit',{prompt:'Another message during this turn'});
  const stop=event('Stop');
  assert.equal(stop.decision,'block');
  assert.match(stop.reason,/shop changed workflow: \/order/);
  assert.doesNotMatch(stop.reason,/private content|desk/);
  assert.notEqual(digests()[0],old[0]);assert.equal(digests()[1],old[1]);
  assert.deepEqual(read(index('desk')),untouched);
  assert.equal(read(rule).summary,'Owner wording');
  assert(lookup('--id','screen:order').results[0].review.stale);
  // The agent reviewed these matches. They are not shown to the person again.
  assert.equal(event('Stop',{stop_hook_active:true}),null);
  event('UserPromptSubmit');
  verify();
  assert.equal(event('Stop'),null);
  const updated=read(index('shop'));
  event('UserPromptSubmit');
  assert.equal(event('Stop'),null);
  assert.deepEqual(read(index('shop')),updated);
});

test('shared inputs refresh both products and unrelated prior drift does not force a continuation',t=>{
  const {agent,event,root,write}=fixture(t);
  agent('enable');
  write('contexture/products/shop/screens/unrelated.json',{id:'screen:unrelated',evidence:[{path:'missing.cs',sha256:'old'}]});
  const indices=()=>['shop','desk'].map(product=>savedFingerprint(root,product));
  const old=indices();
  event('UserPromptSubmit');
  write('shared/Features/Cost/Cost.cs','Updated();');
  // The changed file itself has no record, so it is named once. The older drift is not.
  const said=event('Stop');
  assert.match(said.reason,/1 changed file \(1 line\) has no guide record/);
  assert.doesNotMatch(said.reason,/unrelated/);
  indices().forEach((hash,i)=>assert.notEqual(hash,old[i]));
  assert.equal(event('Stop',{stop_hook_active:true}),null);
});

test('Stop can reconcile a changed guide record from the checkout without MCP',t=>{
  const {agent,event,env,lookup,read,source,write}=fixture(t);
  env.CONTEXTURE_URL='http://127.0.0.1:1';
  const guidePath='contexture/products/shop/operations/answer.json';
  const record={kind:'operation',id:'operation:answer',title:'Answer',summary:'Reviewed wording',
    evidence:[{path:source,sha256:createHash('sha256').update('// Rule: PAY-001\nProcess();').digest('hex')},
      {path:'office/docs/desk.html',sha256:'outside'}]};
  write(guidePath,record);
  write('contexture/products/shop/screens/order.json',{...record,kind:'screen',id:'screen:order'});
  agent('enable');
  event('UserPromptSubmit');
  write(source,'Changed();');
  const stop=event('Stop');
  assert.equal(stop.decision,'block');
  assert.match(stop.reason,/operation:answer/);
  assert.match(stop.reason,/lookup --product PRODUCT --id ID/);
  assert.match(stop.reason,/guidePath/);
  assert.doesNotMatch(stop.reason,/Reviewed wording|office\/docs|Changed\(\)/);
  for(const id of [record.id,'screen:order']){
    const [entry]=lookup('--id',id).results;
    assert.equal(entry.guidePath,id===record.id?guidePath:'contexture/products/shop/screens/order.json');
    assert.deepEqual(entry.changedEvidence,[source]);
    assert.equal(entry.unavailableEvidence,1);
    // A lookup by ID answers with the record's own words, never source or another product's paths.
    assert.equal(entry.summary,'Reviewed wording');
    assert.doesNotMatch(JSON.stringify(entry),/office\/docs|Changed\(\)/);
  }
  assert.equal(lookup('--query','answer').results[0].guidePath,undefined);
  const followup=event('Stop',{stop_hook_active:true});
  assert.notEqual(followup.decision,'block');
  assert.match(followup.systemMessage,/operation:answer/);
  assert.deepEqual(read(guidePath),record);
});

test('both clients put impact before updates and keep the old backlog out of prompts',t=>{
  const {agent,event,env,write,source}=fixture(t);
  agent('enable');
  write(source,'Already changed();');
  env.PLUGIN_ROOT='';
  for(const client of ['CODEX_PLUGIN_ROOT','CLAUDE_PLUGIN_ROOT']){
    env[client]=plugin;
    const start=event('SessionStart').hookSpecificOutput.additionalContext;
    const prompt=event('UserPromptSubmit').hookSpecificOutput.additionalContext;
    assert.match(prompt,/first.*business rules.*features.*operations.*screens.*then.*update only/i);
    assert.match(prompt,/no impact/i);
    assert.match(start,/shared/i);
    assert.match(start,/owner/i);
    assert.match(start,/todo --product PRODUCT --feature feature:KEY/);
    assert.match(prompt,/agent.mjs todo/);
    assert.doesNotMatch(prompt,/stale page|\/order|PAY-001/);
    assert.equal(event('Stop'),null);
    env[client]='';
  }
});

test('a deferral without source edits creates one scoped to-do, preserves owner work and leaves Stop quiet',t=>{
  const {agent,event,read,write,root}=fixture(t);
  const feature='feature:orders',title='Offer a printable receipt',summary='Let the operator print after checkout.';
  const path='contexture/products/shop/';
  const parent={kind:'feature',id:feature,fields:{},links:[]};
  write(path+'features/orders.json',parent);
  write(path+'operations/pay.json',{kind:'operation',id:'operation:pay',links:[feature]});
  const save=(...more)=>agent('todo','--product','shop','--feature',feature,'--title',title,'--summary',summary,...more);
  assert.throws(save,/enabled host scope/);
  agent('enable');
  event('UserPromptSubmit',{prompt:'No'});
  assert.equal(event('Stop'),null);
  assert(!existsSync(join(root,path,'todos')));
  event('UserPromptSubmit',{prompt:'No, add it to my to-dos'});
  const result=save('--id','operation:pay');
  assert(result.created);
  const todo=read(result.guidePath);
  assert.deepEqual(todo.links,[feature,'operation:pay']);
  assert.equal(todo.fields.Scope,feature);
  assert.equal(todo.fields.Status,'Requested');
  assert.equal(todo.fields['Blade title'],title);
  assert.deepEqual(read(path+'features/orders.json'),parent);
  assert.match(result.portal,/repo=demo&worktree=local-\w+&product=shop&section=work&id=todo%3A/);
  assert.equal(event('Stop'),null);
  todo.fields.Status='Done';
  write(result.guidePath,todo);
  assert.equal(save().created,false);
  assert.deepEqual(read(result.guidePath),todo);
  todo.summary='Owner edit';
  write(result.guidePath,todo);
  assert.throws(save,/edited to-do/);
  assert.deepEqual(read(result.guidePath),todo);
});

test('a to-do can carry a handoff over several lines',t=>{
  const {agent,read}=fixture(t);
  agent('enable');
  const save=(...more)=>agent('todo','--product','shop','--feature','feature:checkout','--title','Check the development site',
    '--summary','Problem:\r\nan old picture fails.','--next-action','1. Refresh the data.\n2. Ask first.',...more);
  const result=save('--verification','Open the page.\nThe picture loads.');
  const todo=read(result.guidePath);
  assert.equal(todo.summary,'Problem:\nan old picture fails.');
  assert.equal(todo.fields['Next action'],'1. Refresh the data.\n2. Ask first.');
  assert.equal(todo.fields.Verification,'Open the page.\nThe picture loads.');
  // A list can start the text.
  const list=agent('todo','--product','shop','--feature','feature:checkout','--title','List first','--summary','- One\n- Two','--next-action','- Refresh','--verification','-1 is refused');
  assert.deepEqual([read(list.guidePath).summary,read(list.guidePath).fields['Next action'],read(list.guidePath).fields.Verification],['- One\n- Two','- Refresh','-1 is refused']);
  // Leaving a field out keeps what is saved. A different text is not dropped silently.
  assert.equal(save().created,false);
  assert.throws(()=>save('--verification','Something else'),/edited to-do/);
  assert.throws(()=>save('--verification','a\u0007b'),/--verification/);
  assert.throws(()=>save('--verification','x'.repeat(4001)),/4000/);
});

test('saving a deferred item refuses unknown, private, unrelated or unsafe targets',t=>{
  const {agent,write}=fixture(t);
  agent('enable');
  const save=(feature,title='Propose a reminder',...more)=>agent('todo','--product','shop','--feature',feature,'--title',title,'--summary','Send before arrival',...more);
  assert.throws(()=>save('feature:../unsafe'),/--feature/);
  assert.throws(()=>save('feature:unknown'),/existing active/);
  // A feature that exists only in the generated reference can take to-dos.
  assert(save('feature:checkout').created);
  const path='contexture/products/shop/';
  const parent={kind:'feature',id:'feature:orders',fields:{Access:'Owner'},links:[]};
  write(path+'features/orders.json',parent);
  assert.throws(()=>save(parent.id),/shareable/);
  write(path+'features/orders.json',{...parent,fields:{}});
  assert.throws(()=>save(parent.id,'Email a@example.com'),/blade-safe/);
  write(path+'screens/other.json',{kind:'screen',id:'screen:other',links:['feature:other']});
  assert.throws(()=>save(parent.id,undefined,'--id','screen:other'),/linked/);
});

test('batch impact isolates net changes, even when one record has older stale evidence',t=>{
  const {agent,event,read,write,source}=fixture(t);
  const path='contexture/products/shop/operations/payment.json';
  const old='app/Features/Orders/Old.cs';
  write(old,'Earlier();');
  const record={id:'operation:payment',kind:'operation',evidence:[{path:source,sha256:'previous'},{path:old,sha256:'old'}]};
  write(path,record);
  agent('enable');
  const prompt=event('UserPromptSubmit').hookSpecificOutput.additionalContext;
  const turn=prompt.match(/impact --turn ([a-f0-9]+)/)?.[1];
  assert.ok(turn);
  const impact=(...args)=>agent('impact','--turn',turn,...args);
  const index='contexture/products/shop/index.json',baseline=read(index);
  write(source,'Next();');
  write('app/.local/skip.cs','private content');
  event('UserPromptSubmit');
  const result=impact();
  assert(result.results.some(r=>r.id===record.id&&r.path===source&&r.guidePath===path));
  assert(result.results.some(r=>r.route==='/order'&&r.path===source));
  assert.doesNotMatch(JSON.stringify(result),/Old\.cs|Earlier|\.local|private content|Next\(\)/);
  assert.deepEqual(read(index),baseline);
  const stop=event('Stop');
  assert.match(stop.reason,/Pay\.cs/);
  assert.doesNotMatch(stop.reason,/Old\.cs|for each affected record/);
  // Fix only this turn's evidence. Older stale inputs must not demand follow-up.
  agent('resolve','--product','shop','--id',record.id,'--path',source,'--reason','The renamed call has the same result.');
  assert.equal(read(path).evidence[0].sha256,createHash('sha256').update('Next();').digest('hex'));
  assert.equal(read(path).evidence[1].sha256,'old');
  assert(!impact().results.some(r=>r.id===record.id));
  assert.doesNotMatch(event('Stop',{stop_hook_active:true}).systemMessage,/operation:payment/);
  assert.throws(()=>impact());
  assert.throws(()=>agent('impact','--turn','../other'));
});

test('resolving one stale path does not reopen a different stale path on the same record',t=>{
  const {agent,event,write}=fixture(t);
  const path='shared/Features/Cost/Cost.cs';
  write('contexture/products/shop/operations/cost.json',{id:'operation:cost',kind:'operation',
    evidence:[{path,sha256:createHash('sha256').update('Fixed();').digest('hex')},{path:'app/Other.cs',sha256:'old'}]});
  agent('enable');
  event('UserPromptSubmit');
  write(path,'Fixed();');
  assert.equal(event('Stop'),null);
});

test('shared changes, additions and removals stay discoverable beyond the size of a Stop message',t=>{
  const {agent,event,root,write}=fixture(t);
  const path='shared/Features/Cost/Cost.cs';
  for(const product of ['desk','shop'])for(let i=0;i<7;i++){
    write('contexture/products/'+product+'/jobs/job-'+i+'.json',{id:'job:job-'+i,kind:'job',evidence:[{path,sha256:'old'}]});
  }
  agent('enable');
  event('UserPromptSubmit');
  rmSync(join(root,path));
  write('app/Features/New/Run.cs','Run();');
  const stop=event('Stop');
  assert.equal(stop.decision,'block');
  const turn=stop.reason.match(/impact --turn ([a-f0-9]+)/)?.[1];
  assert.ok(turn);
  let offset=0;
  const all=[];
  do{
    const page=agent('impact','--turn',turn,'--offset',String(offset));
    assert(page.results.length<=8);
    all.push(...page.results);
    offset=page.next_offset;
  }while(offset!==undefined);
  assert.equal(all.filter(r=>r.change==='removed'&&r.path===path&&r.id?.startsWith('job:')).length,14);
  assert(all.some(r=>r.change==='added'&&r.path==='app/Features/New/Run.cs'&&r.product==='shop'));
  assert.equal(all.length,15);
  // Said once. Then let the turn end and say what is open.
  assert.match(event('Stop',{stop_hook_active:true}).systemMessage,/14 guide record\(s\).*They stay open/);
});

test('an added feature without evidence gets a single assessment and a revert restores the index',t=>{
  const {agent,event,root,write}=fixture(t),saved=()=>savedFingerprint(root,'shop'),original=saved();
  const path='app/Features/Shipping/New.cs';
  agent('enable');
  event('UserPromptSubmit');
  write(path,'Deliver();');
  const first=event('Stop');
  assert.match(first.reason,/unmapped.*Shipping/);
  assert.notEqual(saved(),original);
  rmSync(join(root,path));
  assert.equal(event('Stop',{stop_hook_active:true}),null);
  assert.equal(saved(),original);
  event('UserPromptSubmit');
  write(path,'Deliver();');
  assert.equal(event('Stop').decision,'block');
  // Clients which omit stop_hook_active also get at most one continuation.
  // Matches the agent already reviewed are not repeated to the person.
  assert.equal(event('Stop'),null);
  assert.equal(event('Stop'),null);
});

test('removing a watched page alerts only for that mapping even without a source edit',t=>{
  const {agent,event,write}=fixture(t);
  agent('enable');
  event('UserPromptSubmit');
  write('contexture/inspector/shop/inspector.json',{routes:{}});
  const stop=event('Stop');
  assert.match(stop.reason,/\/order.*mapping removed/);
  assert.doesNotMatch(stop.reason,/desk/);
});

test('Claude, Codex and Gemini block mapped edits before writes and give the human a scoped review link',t=>{
  const {root,source,manifest,write,agent,event,env}=fixture(t);
  const file='contexture/products/shop/business-rules/notice.json';
  write(file,{id:'business-rule:notice',kind:'business-rule',links:[],fields:{'Protected paths':source}});
  env.CONTEXTURE_PORT='24982';
  const edit=(tool_name,tool_input)=>event('PreToolUse',{tool_name,tool_input});
  assert.equal(edit('Edit',{file_path:join(root,source)}),null);
  agent('enable');
  for(const [tool,input] of [
    ['Edit',{file_path:join(root,source)}],['Write',{file_path:'../'+source}],
    ['apply_patch',{command:'*** Begin Patch\n*** Update File: shared.js\n*** Move to: Features/Orders/Pay.cs\n*** End Patch'}],
    ['apply_patch',{command:'*** Begin Patch\n*** Delete File: Features/Orders/Pay.cs\n*** End Patch'}],
    ['Write',{file_path:join(root,file)}],
    ['Bash',{command:'echo update > '+source}],['Bash',{command:'cat file && rm '+source}]
  ]){
    const r=edit(tool,input);
    assert.equal(r.hookSpecificOutput.permissionDecision,'deny');
    const url=new URL(r.systemMessage.match(/http:\/\/\S+/)[0]);
    assert.equal(url.port,'24982');
    const params=new URLSearchParams(url.hash.split('?')[1]);
    assert.equal(params.get('review'),'1');
    assert.equal(params.get('product'),'shop');
    assert.equal(params.get('id'),'business-rule:notice');
  }
  // event() runs from app/, so a path is also matched relative to that folder.
  assert.equal(edit('Bash',{command:'rm Features/Orders/Pay.cs'}).hookSpecificOutput.permissionDecision,'deny');
  for(const command of ['git status --short','npm test','node --test app 2>&1 | tail -5','cd app && ls','cat '+source+' > /tmp/copy.txt'])
    assert.equal(edit('Bash',{command}),null,command);
  assert.equal(edit('Write',{file_path:'another.js'}),null);
  const gemini=JSON.parse(readFileSync(join(plugin,'hooks/gemini.json'))).hooks.BeforeTool[0];
  for(const tool_name of ['replace','write_file','run_shell_command']){
    assert.match(tool_name,new RegExp(gemini.matcher));
    const result=JSON.parse(execFileSync('sh',['-c',gemini.hooks[0].command.replace('$'+'{extensionPath}',plugin)],
      {cwd:root,env,input:JSON.stringify({hook_event_name:'BeforeTool',cwd:root,tool_name,tool_input:{file_path:source,command:'rm '+source}})}));
    assert.equal(result.decision,'deny');
    assert.match(result.reason,/business-rule%3Anotice/);
  }
  write('contexture/manifest.json',{...manifest,repo:'changed'});
  assert.equal(edit('Edit',{file_path:source}).hookSpecificOutput.permissionDecision,'deny');
});

test('Stop surfaces a guide-only merge even when the result keeps the first parent',t=>{
  const {root,agent,event,write}=fixture(t);
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null','-c','user.name=Fixture',
    '-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',...args],{encoding:'utf8',stdio:'pipe'}).trim();
  const path='contexture/products/shop/features/guest.json';
  const edit=title=>{
    write(path,{id:'feature:guest',kind:'feature',key:'guest',title,summary:'Private details',links:[]});
    git('add','contexture');git('commit','-qm',title);
  };
  edit('Base');
  const branch=git('branch','--show-current');
  git('checkout','-qb','incoming');edit('Incoming');
  git('checkout','-q',branch);edit('First');
  agent('enable');
  event('UserPromptSubmit');
  git('merge','-qm','Combined','-s','ours','incoming');
  const stop=event('Stop');
  assert.equal(stop.decision,'block');
  assert.match(stop.reason,/handbook\.mjs" check/);
  assert.ok(stop.reason.includes(path));
  assert.doesNotMatch(stop.reason,/Private details/);
  // Keeping one branch's record is not an answer. It has to be written again.
  assert.match(event('Stop',{stop_hook_active:true}).systemMessage,/feature:guest was changed on both branches/);
  write(path,{id:'feature:guest',kind:'feature',key:'guest',title:'Combined',summary:'Private details',links:[]});
  assert.equal(agent('merged','--product','shop','--id','feature:guest','--reason','Describes the merged guest flow.').remaining,0);
  assert.equal(event('Stop',{stop_hook_active:true}),null);
  event('UserPromptSubmit');
  assert.equal(event('Stop'),null);
});

function driftReport(root,status,...args){
  const script=join(plugin,'skills/contexture-maintain/scripts/handbook.mjs');
  let result,code=0;
  try{result=execFileSync(process.execPath,[script,'drift','--root',root,...args],{stdio:'pipe'})}
  catch(e){code=e.status;result=e.stdout;if(code!==status)throw e}
  assert.equal(code,status);
  return JSON.parse(result);
}

test('manual edits with restored times, touch, replacement, deletion and revert use the saved inventory',t=>{
  const {root,source,write,read,agent,event}=fixture(t);
  const original=readFileSync(join(root,source),'utf8');
  const changed=original.replace('Process','Confirm');
  const stamp=seconds=>utimesSync(join(root,source),seconds,seconds);
  const index='contexture/products/shop/index.json',saved=read(index);
  const id='business-rule:access';
  write('contexture/products/shop/business-rules/access.json',{id,kind:'business-rule',fields:{'Implemented in':source}});
  stamp(10000);
  const cold=driftReport(root,0);
  assert.equal(cold.stats.hashed,4); // the two products share one file
  assert.equal(driftReport(root,0).stats.hashed,0);
  stamp(20000);
  assert.equal(driftReport(root,0).stats.hashed,1);
  write(source,changed);stamp(20000);
  const report=driftReport(root,2);
  const [shop,desk]=report.products;
  assert.equal(report.stats.hashed,1);
  assert.deepEqual(shop.changes.map(c=>c.path),[source]);
  assert.ok(shop.changes[0].records.includes(id));
  assert.ok(shop.changes[0].records.includes('screen:order'));
  assert.deepEqual(desk.changes,[]);
  assert.doesNotMatch(JSON.stringify(report),/Confirm\(\)|private content/);
  agent('enable');
  const prompt=event('UserPromptSubmit').hookSpecificOutput.additionalContext;
  assert.match(prompt,/drift --root/);
  assert.equal(event('Stop'),null);
  assert.deepEqual(read(index),saved);
  write('tmp.txt',original);renameSync(join(root,'tmp.txt'),join(root,source));stamp(20000);
  assert.equal(driftReport(root,0).stats.hashed,1);
  rmSync(join(root,source));
  assert.equal(driftReport(root,2).products[0].changes[0].change,'removed');
  write(source,original);write('app/New.jsx','export default 1');
  assert.equal(driftReport(root,2).products[0].changes[0].change,'added');
  rmSync(join(root,'app/New.jsx'));
  assert.deepEqual(driftReport(root,0).products[0].changes,[]);
});

test('full scans bypass cached digests and refresh cannot clear stale evidence',t=>{
  const {root,source,write,read}=fixture(t);
  const cache='.git/contexture-file-hashes-v1.json';
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null','-c','user.name=Fixture','-c','user.email=test@example.invalid',
    '-c','commit.gpgsign=false',...args],{encoding:'utf8'});
  git('add','-A');git('commit','-qm','first');
  const id='operation:pay';
  write('contexture/products/shop/operations/pay.json',{id,kind:'operation',key:'pay',links:[],fields:{},
    evidence:[{path:source,sha256:createHash('sha256').update(readFileSync(join(root,source))).digest('hex')}]});
  driftReport(root,0);
  const before=read(cache).files[source].digest;
  write(source,'Updated();');
  driftReport(root,2);
  const data=read(cache);
  data.files[source].digest=before;
  data.checksum=createHash('sha256').update(JSON.stringify(data.files)).digest('hex');
  write(cache,data);
  const full=driftReport(root,2,'--full');
  assert.equal(full.stats.reused,0);
  const [stale]=full.products[0].staleEvidence;
  const head=git('log','-1','--format=%H %cI').trim().split(' ');
  // The digest identifies the reviewed commit. The edit since then is not committed.
  assert.deepEqual(stale,{id,path:source,reason:'changed',reviewed:{commit:head[0],date:head[1]},changedBy:[],uncommitted:true,lines:stale.lines});
  assert(stale.lines.added>=1&&stale.lines.removed>=1);
  write(cache,'malformed');
  assert.equal(driftReport(root,2).stats.hashed,4);
  apply({root,product:'shop',workingTree:true});
  const after=driftReport(root,2,'--product','shop');
  assert.deepEqual(after.products[0].changes,[]);
  assert.deepEqual(after.products[0].staleEvidence,[stale]);
  git('commit','-qam','private subject');
  const committed=driftReport(root,2,'--product','shop').products[0].staleEvidence[0];
  assert.deepEqual(committed.changedBy.map(c=>c.commit),[git('rev-parse','HEAD').trim()]);
  assert.equal(committed.reviewed.commit,head[0]);
  assert.equal(committed.uncommitted,undefined);
  assert.doesNotMatch(JSON.stringify(committed),/private subject|Updated/);
  // Bytes that were never committed have no baseline. Say so instead of guessing.
  write('contexture/products/shop/operations/pay.json',{id,kind:'operation',key:'pay',links:[],fields:{},evidence:[{path:source,sha256:'0'.repeat(64)}]});
  const unknown=driftReport(root,2,'--product','shop').products[0].staleEvidence[0];
  assert.deepEqual([unknown.reviewed,unknown.changedBy,unknown.lines],[null,[],undefined]);
});

test('a stale record is traced through CRLF checkouts and merged side branches',t=>{
  const {root,write}=fixture(t);
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null','-c','user.name=Fixture','-c','user.email=test@example.invalid',
    '-c','commit.gpgsign=false',...args],{encoding:'utf8',stdio:'pipe'}).trim();
  const file='app/Crlf.cs',disk=()=>readFileSync(join(root,file));
  write('.gitattributes','*.cs text eol=crlf');
  write(file,'one();\r\ntwo();\r\n');
  git('add','-A');git('commit','-qm','first');
  const reviewed=git('rev-parse','HEAD'),main=git('branch','--show-current');
  write('contexture/products/shop/operations/crlf.json',{id:'operation:crlf',kind:'operation',key:'crlf',links:[],fields:{},
    evidence:[{path:file,sha256:createHash('sha256').update(disk()).digest('hex')}]});
  git('checkout','-qb','side');
  write(file,'one();\r\ntwo(2);\r\n');
  git('commit','-qam','side');
  const side=git('rev-parse','HEAD');
  git('checkout','-q',main);
  write('app/Other.cs','other();\r\n');
  git('add','-A');git('commit','-qm','other');
  git('merge','-q','--no-ff','-m','merge','side');
  assert.equal(git('status','--short','--',file),'');
  const stale=driftReport(root,2,'--product','shop').products[0].staleEvidence.find(e=>e.id==='operation:crlf');
  assert.equal(stale.reviewed.commit,reviewed);
  assert(stale.changedBy.some(c=>c.commit===side));
  assert.equal(stale.uncommitted,undefined);
});

test('drift.mjs run by itself gives the handbook report and its exit code',t=>{
  const {root,source,write}=fixture(t);
  const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/drift.mjs');
  const direct=(...args)=>spawnSync(process.execPath,[script,'--root',root,...args],{encoding:'utf8'});
  const clean=direct();
  assert.equal(clean.status,0,clean.stderr);
  assert.equal(JSON.parse(clean.stdout).blocked,false);
  write(source,'Updated();');
  const changed=direct('--product','shop');
  assert.equal(changed.status,2);
  assert.deepEqual(JSON.parse(changed.stdout).products[0].changes.map(c=>c.path),[source]);
  assert.equal(direct('--product','unknown').status,1);
});

test('a path lookup explains files Contexture does not read and still lists records that name them',t=>{
  const {root,agent,write}=fixture(t);
  agent('enable');
  write('app/Makefile','deploy:\n\techo private');
  write('app/.env','TOKEN=private');
  write('contexture/products/shop/operations/deploy.json',{id:'operation:deploy',kind:'operation',key:'deploy',title:'Deploy the shop',links:[],fields:{},
    evidence:[{path:'app/Makefile',sha256:'0'.repeat(64)}]});
  const look=path=>agent('lookup','--product','shop','--path',path);
  const result=look('app/Makefile');
  assert.match(result.note,/does not index this kind of file/);
  assert.deepEqual(result.records.map(r=>r.id),['operation:deploy']);
  write('contexture/products/shop/operations/ship.json',{id:'operation:ship',kind:'operation',key:'ship',title:'Ship the shop',links:[],fields:{'Implemented in':'app/Makefile'}});
  assert.deepEqual(look('app/Makefile').records.map(r=>r.id).sort(),['operation:deploy','operation:ship']);
  assert.throws(()=>look('app/Makefile/x'),/No regular file/);
  assert.doesNotMatch(JSON.stringify(result),/private/);
  assert.throws(()=>look('app/.env'),/credential-like/);
  assert.throws(()=>look('../outside'),/relative to the checkout root/);
  assert.throws(()=>look('app/Missing'),/No regular file/);
});

test('steering an agent adds no records, a question about the product still does, once per shared record',t=>{
  const {agent,event,write}=fixture(t);
  agent('enable');
  for(const [key,title] of [['one','Commit the order once it looks right'],['two','a list that hangs is fixed after a push'],['three','OK does it and tests pass']])
    write('contexture/products/shop/tests/'+key+'.json',{id:'test:'+key,key,kind:'test',title,summary:title,links:[],fields:{}});
  const ask=prompt=>{const text=event('UserPromptSubmit',{prompt}).hookSpecificOutput.additionalContext;event('Stop');return text};
  for(const prompt of ['hang tight','ok do it','yes','commit this please','looks good, push it','did it pass?','can you fix that?','run the tests again'])
    assert.match(ask(prompt),/No matching evidence supplied/,prompt);
  for(const product of ['shop','desk'])write('contexture/products/'+product+'/business-rules/refunds.json',{id:'business-rule:refunds',key:'refunds',kind:'business-rule',
    title:'Refund window',summary:'Refund an order within thirty days.',links:[],fields:{'Canonical text':'Refund an order within thirty days.'}});
  // A steering word still counts when it names a feature. Coding chatter does not.
  for(const [key,title] of [['purchases','Purchases'],['messages','Messages'],['product-reviews','Product reviews'],['reports','Reports'],['sessions','Sessions'],['branches','Branches']])
    write('contexture/products/shop/features/'+key+'.json',{id:'feature:'+key,key,kind:'feature',title,summary:title+' in the shop.',links:[],fields:{}});
  for(const [prompt,id] of [['How do purchases work?','purchases'],['release the purchases','purchases'],['How do messages work?','messages'],['how do reviews work','product-reviews'],
    ['how long do sessions last','sessions'],['add a filter to reports','reports']])assert.match(ask(prompt),new RegExp('"id":"feature:'+id+'"'),prompt);
  for(const prompt of ['review this please','merge both branches here','report back','commit this message'])assert.match(ask(prompt),/No matching evidence supplied/,prompt);
  // Two products can each have a feature with the same name. Both are sent.
  for(const product of ['shop','desk'])write('contexture/products/'+product+'/features/orders.json',{id:'feature:orders',key:'orders',kind:'feature',title:'Orders',
    summary:'Not documented yet.',links:[],fields:{'Implemented in':product+'/Orders.cs'}});
  assert.equal(ask('how do orders work').match(/"id":"feature:orders"/g)?.length,2);
  const found=ask('fix the refund window');
  assert.equal(found.match(/"id":"business-rule:refunds"/g)?.length,1,found);
});

test('Stop reads the bytes independently of the cache and preserves prior manual drift',t=>{
  const {agent,event,source,write,read,root}=fixture(t);
  const cache='.git/contexture-file-hashes-v1.json';
  agent('enable');
  event('UserPromptSubmit');
  const old=read(cache).files[source].digest;
  write(source,'Manually changed();');
  driftReport(root,2);
  const saved=read(cache);
  saved.files[source].digest=old;
  saved.checksum=createHash('sha256').update(JSON.stringify(saved.files)).digest('hex');
  write(cache,saved);
  assert.match(event('Stop').reason,/Pay\.cs/);
  event('Stop',{stop_hook_active:true});
  const baseline=read('contexture/products/shop/index.json');
  write('app/docs/checkout.md','Manual change outside a session');
  event('UserPromptSubmit');
  write(source,'A separate edit();');
  assert.match(event('Stop').reason,/did not update the shop guide index this turn[^]*No action is needed/);
  assert.deepEqual(read('contexture/products/shop/index.json'),baseline);
  const changes=driftReport(root,2,'--full').products[0].changes;
  assert.deepEqual(changes.map(c=>c.path).sort(),[source,'app/docs/checkout.md'].sort());
});

test('Stop pauses a source-only merge even if neither branch refreshed the guide',t=>{
  const {root,agent,event,write,source}=fixture(t);
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null','-c','user.name=Fixture',
    '-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',...args],{encoding:'utf8',stdio:'pipe'}).trim();
  git('add','.');git('commit','-qm','base');
  const branch=git('branch','--show-current');
  git('checkout','-qb','other');
  write(source,'Other();');git('commit','-qam','second edit');
  git('checkout','-q',branch);
  write(source,'First();');git('commit','-qam','first edit');
  agent('enable');
  event('UserPromptSubmit');
  git('merge','-qm','Keep first','-s','ours','other');
  const result=event('Stop');
  assert.equal(result.decision,'block');
  assert.ok(result.reason.includes(source));
  assert.match(result.reason,/Automatic refresh paused/);
  assert.equal(git('diff','--name-only','--','contexture'),'');
});

test('removing sheet guidance mid-turn heals without a registration write or a weaker scope',t=>{
  const {agent,event,write,manifest,env,root}=fixture(t);
  agent('enable');
  const receipt=join(env.XDG_CONFIG_HOME,'contexture/agents',createHash('sha256').update(JSON.stringify(root)).digest('hex')+'.json');
  const original=readFileSync(receipt,'utf8');
  event('UserPromptSubmit');
  delete manifest.agent.workbooks;
  delete manifest.agent.when;
  write('contexture/manifest.json',manifest);
  const check=()=>event('PreToolUse',{tool_name:'Bash',tool_input:{command:'git status'}});
  assert.equal(check(),null);
  assert.equal(event('PostToolUse',{tool_name:'Bash',tool_input:{command:'git status'}}),null);
  assert.equal(event('Stop'),null);
  assert.equal(readFileSync(receipt,'utf8'),original);
  assert.equal(agent('reconcile').accepted,true);
  assert.doesNotMatch(event('SessionStart').hookSpecificOutput.additionalContext,/shop_workbook|reconcile --guidance/);
  manifest.agent.rules.shop=[];
  write('contexture/manifest.json',manifest);
  assert.match(JSON.stringify(check()),/scope changed/);
  assert.throws(()=>agent('reconcile'),/scope changed/);
});

test('old hash-only receipt recovers from verified index, quarantines new prompts and rejects new roots',t=>{
  const {agent,event,write,manifest,env,root}=fixture(t);
  agent('enable');
  const receipt=join(env.XDG_CONFIG_HOME,'contexture/agents',createHash('sha256').update(JSON.stringify(root)).digest('hex')+'.json');
  const {policy,repo}=JSON.parse(readFileSync(receipt));
  writeFileSync(receipt,JSON.stringify({root,repo,policy}));
  execFileSync('git',['add','contexture/manifest.json'],{cwd:root});
  delete manifest.agent.when;
  delete manifest.agent.workbooks;
  write('contexture/manifest.json',manifest);
  assert.equal(agent('reconcile').accepted,true);
  event('SessionStart');
  assert.ok(JSON.parse(readFileSync(receipt)).scope);
  manifest.agent.when={Planning:'Unapproved prompt'};
  manifest.agent.workbooks={shop:'new_workbook'};
  write('contexture/manifest.json',manifest);
  const {guidance,accepted}=agent('reconcile');
  assert.equal(accepted,false);
  const start=()=>event('SessionStart').hookSpecificOutput.additionalContext;
  assert.doesNotMatch(start(),/Unapproved prompt|new_workbook/);
  assert.match(start(),/reconcile --guidance/);
  assert.throws(()=>agent('reconcile','--guidance','old'),/changed again/);
  agent('reconcile','--guidance',guidance);
  assert.match(start(),/Unapproved prompt/);
  manifest.roots.shop=['office'];
  write('contexture/manifest.json',manifest);
  assert.throws(()=>agent('reconcile','--guidance',guidance),/scope changed/);
});

test('session discovery asks for new documents without leaking text or re-asking for saved dispositions',t=>{
  const {agent,event,write,root,env}=fixture(t);
  agent('enable');
  const start=()=>event('SessionStart').hookSpecificOutput.additionalContext;
  assert.match(start(),/consolidate, supplement/);
  for(const product of ['shop','desk'])execFileSync(process.execPath,
    [join(dirname(script),'legacy.mjs'),'--product',product,'--choose','review'],{cwd:root,env});
  assert.doesNotMatch(start(),/consolidate, supplement/);
  write('app/notes.md','Never repeat my private notes.');
  assert.match(start(),/1 existing document/);
  assert.doesNotMatch(start(),/private notes/);
});

test('a matching question supplies the feature, rule, linked assertion and safe detail excerpt before edits',t=>{
  const {agent,event,write,lookup}=fixture(t);
  agent('enable');
  const base='contexture/products/shop/';
  const key='pay-001';
  write(base+'business-rules/'+key+'_extended.html','<p>Offer payment options.</p><img src="data:image/jpeg;base64,/9j/AAAA" alt="">');
  for(const access of ['Owner','Reader']){
    const id=access.toLowerCase();
    write(base+'tests/'+id+'.json',{id:'test:'+id,key:id,kind:'test',title:'Verify '+id,summary:'Payment test',
      links:[],fields:{Access:access,Criteria:JSON.stringify([{rule:'business-rule:pay-001',then:'Accept '+id+' payments'}])}});
  }
  const {additionalContext}=event('UserPromptSubmit',{prompt:'How can I choose how to pay under PAY-001?'}).hookSpecificOutput;
  for(const text of ['feature:checkout','business-rule:pay-001','test:reader','Accept reader payments','Offer payment options.'])
    assert.ok(additionalContext.includes(text),additionalContext);
  assert.doesNotMatch(additionalContext,/test:owner|Accept owner|base64|ADMIN-001/);
  assert.equal(lookup('--id','PAY-001').results[0].detail.text,'Offer payment options.');
  assert.match(event('UserPromptSubmit',{prompt:'zzunknown'}).hookSpecificOutput.additionalContext,/No matching evidence/);
});

test('a legacy receipt still supplies prompt evidence after a committed guidance removal, but never accepts new scope',t=>{
  const {agent,event,write,manifest,env,root}=fixture(t);
  agent('enable');
  const receipt=join(env.XDG_CONFIG_HOME,'contexture/agents',createHash('sha256').update(JSON.stringify(root)).digest('hex')+'.json');
  const {policy,repo}=JSON.parse(readFileSync(receipt));
  const original=JSON.stringify({root,repo,policy});
  writeFileSync(receipt,original);
  const commit=()=>{
    execFileSync('git',['add','contexture/manifest.json'],{cwd:root});
    execFileSync('git',['-c','core.hooksPath=/dev/null','-c','user.name=Fixture','-c','user.email=test@example.invalid',
      '-c','commit.gpgsign=false','commit','-qm','fixture'],{cwd:root});
  };
  commit();
  delete manifest.agent.when;
  delete manifest.agent.workbooks;
  write('contexture/manifest.json',manifest);
  commit();
  assert.equal(agent('reconcile').accepted,true);
  assert.equal(readFileSync(receipt,'utf8'),original);
  const submit=()=>event('UserPromptSubmit',{prompt:'Explain PAY-001'});
  assert.match(submit().hookSpecificOutput.additionalContext,/business-rule:pay-001/);
  manifest.agent.rules.shop=[];
  write('contexture/manifest.json',manifest);
  commit();
  assert.throws(()=>agent('reconcile'),/scope changed/);
  assert.match(submit().systemMessage,/scope changed/);
});

test('the prompt hook restores only a missing derived reference with unchanged source, preserving deletions and authored work',t=>{
  const {agent,event,root,read,write,source}=fixture(t);
  agent('enable');
  const file='contexture/products/shop/reference.json',saved=()=>load(join(root,'contexture/products/shop')),prior=saved();
  rmSync(join(root,file));
  const submit=()=>event('UserPromptSubmit',{prompt:'Explain PAY-001'}).hookSpecificOutput.additionalContext;
  assert.match(submit(),/Restored the missing generated reference/);
  assert.deepEqual(saved(),prior);
  event('Stop');assert.equal(read(file).records,undefined,'The records go to the small files');
  execFileSync('git',['add',file],{cwd:root});
  rmSync(join(root,file));
  assert.match(submit(),/Inspect deletions/);
  assert.equal(existsSync(join(root,file)),false);
  event('Stop');
  write(source,'DoSomethingElse();');
  execFileSync('git',['rm','--cached','--quiet',file],{cwd:root});
  assert.match(submit(),/Missing reference/);
  assert.equal(existsSync(join(root,file)),false);
});

test('Codex health reports missing, disabled and untrusted handlers independently of plugin installation',async()=>{
  const {auditHooks}=await import('../plugins/contexture/skills/contexture-maintain/scripts/health.mjs');
  const pluginId='contexture@contexture-local';
  const hooks=['sessionStart','preToolUse','userPromptSubmit','postToolUse','stop']
    .map(eventName=>({eventName,pluginId,enabled:true,trustStatus:'trusted',command:'node agent.mjs hook'}));
  assert.deepEqual(auditHooks({hooks},pluginId).issues,[]);
  hooks[0].pluginId='another-plugin';
  hooks[1].trustStatus='modified';
  hooks[2].trustStatus='untrusted';
  hooks[3].enabled=false;
  const report=auditHooks({hooks},pluginId);
  assert.match(report.issues.join(' '),/Missing.*sessionStart.*disabled.*2 Contexture hooks need trust review/);
  assert.doesNotMatch(JSON.stringify(report),/node agent/);
});

test('a failed client probe and invalid scope give actionable diagnostics without granting permissions',t=>{
  const {agent,event,env,manifest,write}=fixture(t);
  agent('enable');
  env.CONTEXTURE_CODEX_BIN='/missing/contexture-test-codex';
  const report=agent('doctor');
  assert.equal(report.ready,false);
  assert.equal(report.registration,'verified');
  assert.match(report.issues.join(' '),/Could not verify Codex hooks/);
  manifest.agent.shared='shop';
  write('contexture/manifest.json',manifest);
  const issue=event('UserPromptSubmit',{prompt:'Help with checkout'});
  assert.match(issue.hookSpecificOutput.additionalContext,/scope changed.*doctor/);
  assert.match(issue.systemMessage,/owner/);
  assert.equal(event('Stop').decision,'block');
  assert.equal(event('Stop',{stop_hook_active:true}).decision,undefined);
  assert.throws(()=>agent('reconcile'),/scope changed/);
});

test('the workspace check retries transient failures and reports incompatible or wrong workspaces',async()=>{
  const {workspaceIssue}=await import('../plugins/contexture/skills/contexture-maintain/scripts/health.mjs');
  const target={portal:'http://127.0.0.1:4780/',worktree:'local-example'};
  const manifest={repo:'shop',products:['billing']};
  const check=request=>workspaceIssue(target,manifest,request);
  const directory=worktree=>Response.json({workspaces:[{scope:{worktree,product:'billing',repo:'shop'}}]});
  let count=0;
  assert.equal(await check(async()=>++count===1?new Response('',{status:503}):directory(target.worktree)),'');
  assert.equal(count,2);
  assert.match(await check(async()=>new Response('',{status:409})),/HTTP 409.*local guide/);
  assert.match(await check(async()=>directory('different')),/port and worktree/);
  const other=await workspaceIssue(target,{...manifest,schemaVersion:'1.6'},async()=>Response.json({error:'conflict',message:'incompatible handbook version, install the team release'},{status:409}));
  assert.match(other,/port 4780 does not accept this guide’s version \(1\.6\)/);
  const gone=await workspaceIssue({...target,released:true,version:'1.9'},{...manifest,schemaVersion:'1.10'},async()=>{throw Error('refused')});
  assert.match(gone,/port 4780 is not answering\. It was installed as 1\.9 and this guide is on 1\.10, so it cannot start\./);
  assert.match(gone,/@solo812\/contexture@1\.10\.0 up/);
  assert.doesNotMatch(other+gone,/\n/);
});

test('a guide behind or ahead of the plugin is one line with both versions and the command for this install',async()=>{
  const {guideDrift}=await import('../plugins/contexture/skills/contexture-maintain/scripts/versions.mjs'),drift=(guide,service)=>guideDrift({schemaVersion:guide},service,'1.10.0');
  assert.equal(drift('1.10'),'');assert.equal(drift(undefined),'');
  // 1.6 and 1.9 are older than 1.10, although they sort after it as text.
  for(const guide of ['1.6','1.9'])assert.match(drift(guide,{released:true,registered:true}),new RegExp('^Contexture versions differ\\. This guide is on '+guide.replace('.','\\.')+' and the installed plugin is 1\\.10, .*migrate --dry-run 1\\.10".*update 1\\.10"'));
  assert.match(drift('1.9',{registered:true}),/manage\.mjs plan 1\.10".*manage\.mjs migrate 1\.10"/);
  assert.match(drift('1.9'),/contexture@1\.10\.0 install 1\.10"/);
  assert.match(drift('1.11'),/plugin needs an update\. Run "npx -y @solo812\/contexture@1\.11\.0 up"/);
  assert.doesNotMatch(drift('1.9')+drift('1.11'),/\n/);
});

test('session start and doctor report an older guide and a registered service that is down, and change neither',t=>{
  const f=fixture(t),manifest=JSON.parse(readFileSync(join(f.root,'contexture/manifest.json')));
  f.agent('enable');
  assert.doesNotMatch(JSON.stringify(f.event('SessionStart')),/versions differ|not answering/);
  const path=join(f.root,'contexture/manifest.json'),text=JSON.stringify({...manifest,schemaVersion:'1.6'});
  writeFileSync(path,text);
  // A source build keeps only its port, without the setup questions.
  const ports=join(f.env.XDG_CONFIG_HOME,'contexture/ports');
  mkdirSync(ports,{recursive:true});writeFileSync(join(ports,createHash('sha256').update(f.root).digest('hex').slice(0,24)),'1024');
  delete f.env.CONTEXTURE_PORT;
  const {systemMessage,hookSpecificOutput}=f.event('SessionStart');
  for(const said of [systemMessage,hookSpecificOutput.additionalContext]){
    assert.equal(said.match(/versions differ\. This guide is on 1\.6 and the installed plugin is \d+\.\d+,/g)?.length,1);
    assert.equal(said.match(/is not answering\./g)?.length,1);
  }
  const issues=JSON.parse(spawnSync(process.execPath,[script,'doctor'],{cwd:f.root,env:{...f.env,CONTEXTURE_CODEX_BIN:'/nowhere'},encoding:'utf8'}).stdout).issues.join('\n');
  assert.match(issues,/versions differ\./);assert.match(issues,/is not answering\./);
  assert.equal(readFileSync(path,'utf8'),text);
});

test('solution diagrams bootstrap every product, repair missing outputs, and follow shared edits and deletions',t=>{
  const {agent,event,root,read,write,source}=fixture(t);
  const dir='contexture/diagrams/',html=join(root,dir+'solution.html'),graph=key=>savedDiagrams(root).graph(key);
  write(source,'class Pay { void Run() { SharedCost(); } }');
  write('shared/Features/Cost/Cost.cs','class Cost { void SharedCost() {} }');
  write('office/Desk.cs','class Desk { void DeskOnly(){ SharedCost(); } }');
  event('SessionStart');
  assert(!existsSync(html));
  agent('enable');event('SessionStart');
  const initial=readFileSync(html,'utf8');
  for(const name of ['DeskOnly','SharedCost'])assert(graph().nodes.some(n=>n.name===name));
  assert.doesNotMatch(initial,/DeskOnly|SharedCost/,'The page holds no copy of the data beside it');
  assert.doesNotMatch(JSON.stringify(graph('shop')),/DeskOnly|PRIVATE/);
  assert(!agent('diagrams').changed);
  const part=dir+savedDiagrams(root).scripts.find(name=>readFileSync(join(root,dir,name),'utf8').includes('DeskOnly')),drawn=readFileSync(join(root,part),'utf8');
  rmSync(html);rmSync(join(root,part));
  event('UserPromptSubmit');
  assert.equal(readFileSync(html,'utf8'),initial);assert.equal(readFileSync(join(root,part),'utf8'),drawn);
  assert(graph('desk').nodes.some(n=>n.name==='DeskOnly'));
  write('shared/Features/Cost/Cost.cs','class Cost { void SharedCost() { db.SaveChanges(); } }');
  event('Stop');
  for(const p of ['desk','shop'])assert(graph(p).nodes.some(n=>n.kind==='Data store'));
  rmSync(join(root,'shared/Features/Cost/Cost.cs'));
  event('SessionStart');
  for(const p of ['desk','shop'])assert(!graph(p).nodes.some(n=>n.name==='SharedCost'));
  write(dir+'solution.html','A hand-written page');
  assert.match(event('SessionStart').systemMessage,/diagrams may be stale/);
  assert.equal(readFileSync(html,'utf8'),'A hand-written page');
});
