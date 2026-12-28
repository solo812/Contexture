// A person can always get out of a lock from their own terminal. An agent cannot.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {audit} from '../plugins/contexture/skills/contexture-maintain/scripts/audit.mjs';
import * as original from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';
import * as copy from '../distribution/cli/locks.mjs';

const cli=resolve('distribution/cli/cli.mjs'),plugin=resolve('plugins/contexture');
const agent=join(plugin,'skills/contexture-maintain/scripts/agent.mjs'),handbook=join(dirname(agent),'handbook.mjs');
const refund='src/refund.js',caller='src/checkout.js',tax='src/tax.js',ship='lib/ship.js';
const file=(product,key)=>'contexture/products/'+product+'/business-rules/'+key+'.json';
const sha=text=>createHash('sha256').update(text).digest('hex');

function fixture(t,{installed=false}={}){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture locks ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'host'),state=join(dir,'state'),home=join(dir,'home');
  // No service, no release files and, unless asked for, no installed plugin.
  const env={...process.env,HOME:home,XDG_CONFIG_HOME:join(dir,'settings'),CONTEXTURE_STATE_DIR:state,
    GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'};
  // The tests play the person. One of them puts the mark of an agent back.
  for(const key of ['CI','CLAUDECODE','CODEX_SANDBOX','CODEX_THREAD_ID','GEMINI_CLI','CONTEXTURE_PORT','CLAUDE_CONFIG_DIR','CODEX_HOME'])delete env[key];
  const write=(path,data)=>{const at=join(root,path);mkdirSync(dirname(at),{recursive:true});writeFileSync(at,typeof data==='string'?data:JSON.stringify(data,null,2)+'\n')};
  const read=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
  const git=(...args)=>execFileSync('git',args,{cwd:root,env,encoding:'utf8',stdio:'pipe'}).trim();
  const rule=(product,key,fields)=>write(file(product,key),{id:'business-rule:'+key,key,kind:'business-rule',title:key,summary:'Text.',
    links:[],evidence:[],history:[],version:1,fields});
  for(const path of [refund,caller,tax,ship,'src/free.js','lib/free.js'])write(path,'export const ok=1;');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop','depot'],roots:{shop:['src'],depot:['lib']},agent:{enabled:true}});
  rule('shop','refund',{'Rule ID':'SHOP-REFUND','Protected paths':refund,'Implemented in':refund+'\n'+caller+' · Checkout caller'});
  rule('shop','tax',{'Protected paths':tax+'\n'+refund});
  rule('shop','open',{});
  rule('depot','ship',{'Protected paths':ship});
  git('init','-q','-b','main');
  git('config','user.name','Pat');git('config','user.email','pat@example.invalid');
  for(const product of ['shop','depot'])apply({root,product,workingTree:true});
  git('add','.');git('commit','-qm','baseline');
  if(installed){
    const cache=join(home,'.claude/plugins/cache/any/contexture');
    mkdirSync(cache,{recursive:true});symlinkSync(plugin,join(cache,'1.10.0'));
  }
  execFileSync(process.execPath,[agent,'enable'],{cwd:root,env,stdio:'pipe'});
  const denied=(path,cwd=root)=>{
    const out=execFileSync(process.execPath,[agent,'hook'],{cwd,env,encoding:'utf8',stdio:'pipe',
      input:JSON.stringify({hook_event_name:'PreToolUse',session_id:'s',cwd,tool_name:'Edit',tool_input:{file_path:path}})});
    return !!out&&JSON.parse(out).hookSpecificOutput?.permissionDecision==='deny';
  };
  const run=(args,{cwd=root,extra={}}={})=>{
    const {status,stdout,stderr}=spawnSync(process.execPath,[cli,...args],{cwd,env:{...env,...extra},encoding:'utf8'});
    return {status,out:stdout.trim(),err:stderr.trim()};
  };
  const ok=(...args)=>{const result=run(args);assert.equal(result.status,0,result.err);return result.out};
  const store=product=>join(state,sha('/api/v1/workspaces/demo/local-'+sha(root).slice(0,24)+'/'+product),'private.json');
  const secret=product=>JSON.parse(readFileSync(store(product),'utf8'));
  // The lock is a field of the rule, with its changes in the rule's history.
  const lockOf=(product,key)=>read(file(product,key)).fields.Locked;
  const lockHistory=(product,key)=>read(file(product,key)).history.filter(e=>e.field==='Locked');
  const settings=join(dir,'settings/contexture/agents'),registration=join(settings,sha(JSON.stringify(root))+'.json');
  return {dir,root,env,write,read,git,denied,run,ok,store,secret,lockOf,lockHistory,registration};
}

test('the copies in the command agree with the plugin',()=>{
  const records=[{fields:{}},{fields:{'Protected paths':' a.js\r\n!b.js\nc/d.ts','Implemented in':'b.js\ne.js · Caller\nhttps://x.y/z\n../up.js\nfolder'}},
    {b:1,a:[{é:'ü',z:null}],fields:{'Protected paths':'!a.js','Implemented in':'a.js'}},
    {fields:{'Protected paths':'a.js',Locked:'no'}},{fields:{Locked:' Yes '}},{fields:{Locked:'TRUE'}},{fields:{Locked:''}},
    {kind:'business-rule',generated:true,fields:{Locked:'yes'}},{kind:'feature',fields:{Locked:'yes'}},{fields:{'Protected paths':'a.js',Locked:'maybe'}}];
  for(const record of records){
    assert.deepEqual(copy.pathsOf(record),original.pathsOf(record));
    assert.equal(copy.ruleLocked(record),original.ruleLocked(record),JSON.stringify(record));
  }
});

test('a rule is unlocked by its id, key or Rule ID, and can be locked again',t=>{
  const {denied,ok,lockOf,lockHistory,read,write,git,root,env}=fixture(t);
  assert(denied(caller));
  assert.equal(ok('unlock','business-rule:refund','--reason','Locked by mistake.'),
    'Unlocked business-rule:refund (SHOP-REFUND). Agents can now edit src/refund.js, src/checkout.js without a review. Undo: contexture lock business-rule:refund\n'+
    'Commit contexture/products/shop/business-rules/refund.json with your work so the pull request shows this.');
  assert.equal(denied(caller),false);
  assert.equal(denied(file('shop','refund')),false,'its own text is free too');
  assert(denied(refund),'another locked rule still covers this file');
  const [entry]=read(file('shop','refund')).history;
  assert.deepEqual({...entry,at:null},{field:'Locked',previous:'',value:'no',reason:'Locked by mistake.',actor:'pat@example.invalid',email:'pat@example.invalid',at:null});
  assert(Number.isFinite(Date.parse(entry.at)));
  assert.equal(read(file('shop','refund')).version,2);
  assert.deepEqual(Object.keys(read(file('shop','refund')).fields),['Rule ID','Protected paths','Locked','Implemented in'],'the field sits beside the files it locks');
  assert.equal(ok('unlock','refund'),'business-rule:refund (SHOP-REFUND) is already unlocked.');
  // The commit check accepts it, together with a change to a file it covered.
  write(caller,'export const ok=2;');
  apply({root,product:'shop',workingTree:true});
  git('add','.');
  assert.equal(JSON.parse(execFileSync(process.execPath,[handbook,'check','--root',root],{cwd:root,env,encoding:'utf8',stdio:'pipe'})).blocked,false);
  assert.match(ok('lock','shop-refund'),/^Locked business-rule:refund \(SHOP-REFUND\)\. Agents now need a review before they edit src\/refund\.js, src\/checkout\.js\. Undo: contexture unlock business-rule:refund\n/);
  assert(denied(caller));
  assert.equal(lockOf('shop','refund'),'yes');
  assert.equal(ok('lock','refund'),'business-rule:refund (SHOP-REFUND) is already locked.');
  assert.match(ok('unlock','Shop-Refund'),/^Unlocked/);
  assert.equal(denied(caller),false);
  assert.deepEqual(lockHistory('shop','refund').map(e=>e.value),['no','yes','no']);
  // A rule that covers no files can be locked and unlocked as well.
  assert.match(ok('lock','open'),/before they edit the text of this rule\./);
  assert(denied(file('shop','open')));
  ok('unlock','open');
  assert.equal(denied(file('shop','open')),false);
});

test('a file is freed from every rule that covers it',t=>{
  const {denied,run,ok,root,git}=fixture(t);
  const out=ok('unlock',refund);
  assert.match(out,/^Unlocked business-rule:refund \(SHOP-REFUND\)\.[^\n]*\nUnlocked business-rule:tax\. Agents can now edit src\/tax\.js, src\/refund\.js without/);
  assert.equal(denied(refund),false);
  assert(denied(ship),'other rules stay locked');
  assert.equal(ok('unlock',refund),'Nothing to unlock. src/refund.js is covered by business-rule:refund (SHOP-REFUND), business-rule:tax, which are already unlocked.');
  // From a subfolder, by a full path, and for a file that is gone.
  ok('lock','refund');ok('lock','tax');
  assert.match(run(['unlock','tax.js'],{cwd:join(root,'src')}).out,/^Unlocked business-rule:tax/);
  git('rm','-q','-f',caller);
  assert.match(run(['unlock',join(root,caller)],{cwd:join(root,'lib')}).out,/^Unlocked business-rule:refund/);
  assert.match(run(['unlock',ship],{cwd:join(root,'lib')}).out,/^Unlocked business-rule:ship/);
});

test('--all frees every product, and locks lists what is locked',t=>{
  const {denied,ok,read}=fixture(t);
  const listed=ok('locks');
  assert.match(listed,/^shop\n  locked    business-rule:refund \(SHOP-REFUND\) · refund\n            src\/refund\.js\n            src\/checkout\.js\n/);
  assert.match(listed,/\ndepot\n  locked    business-rule:ship/);
  assert(!listed.includes('business-rule:open'));
  assert.deepEqual(JSON.parse(ok('locks','--json','--product','depot')),
    [{product:'depot',id:'business-rule:ship',ruleId:'',title:'ship',locked:true,files:[ship]}]);
  const before=read('contexture/products/shop/index.json');
  assert.equal(ok('unlock','--all').match(/^Unlocked /gm).length,3);
  for(const path of [refund,caller,tax,ship])assert.equal(denied(path),false,path);
  assert.deepEqual(read('contexture/products/shop/index.json'),before,'the index is not touched');
  assert.equal(ok('unlock','--all'),'Nothing to unlock. No rule is locked.');
  assert.match(ok('locks'),/^No rule is locked\.\n[^]*unlocked  business-rule:ship/);
});

test('an agent or a build cannot use them, and may only look at the list',t=>{
  const {denied,run,registration}=fixture(t);
  for(const extra of [{CLAUDECODE:'1'},{CI:'true'},{CODEX_SANDBOX:'seatbelt'},{CODEX_THREAD_ID:'x'},{GEMINI_CLI:'1'}])
    for(const args of [['unlock','--all'],['lock','open'],['checks','off'],['checks','on']]){
      const result=run(args,{extra});
      assert.equal(result.status,1);
      assert.equal(result.err,'Only a person can do this, from their own terminal. Ask the user to run: contexture '+args.join(' '));
    }
  assert(denied(refund));
  assert(existsSync(registration));
  assert.equal(run(['locks'],{extra:{CLAUDECODE:'1'}}).status,0);
});

test('checks go off and on again, with the commit check',t=>{
  const {root,denied,ok,registration}=fixture(t,{installed:true});
  const hook=join(root,'.git/hooks/pre-commit');
  assert(existsSync(hook));
  assert.equal(ok('checks','off'),'Contexture’s agent checks are off for '+root+'. Agents can edit every file without a review. Undo: contexture checks on');
  assert(!existsSync(registration)&&!existsSync(hook)&&existsSync(registration+'.off'));
  assert.equal(denied(refund),false);
  assert.match(ok('checks','off'),/already off/);
  assert.equal(ok('checks','on'),'Contexture’s agent checks are on for '+root+'. Locked rules need a review again. Undo: contexture checks off');
  assert(existsSync(registration)&&existsSync(hook)&&!existsSync(registration+'.off'));
  assert(denied(refund));
  assert.match(ok('checks','on'),/already on/);
});

test('checks off works in a worktree, without the plugin and with a broken guide',t=>{
  const {root,dir,git,denied,run,write,registration}=fixture(t);
  const tree=join(dir,'tree');
  git('worktree','add','-q',tree,'-b','task');
  assert(denied(join(tree,refund),tree));
  write('contexture/manifest.json','<<<<<<< broken');
  const off=run(['checks','off'],{cwd:tree});
  assert.equal(off.status,0,off.err);
  assert(off.out.startsWith('Contexture’s agent checks are off for '+tree+' and '+root+'.'));
  assert(!existsSync(registration)&&!existsSync(join(root,'.git/hooks/pre-commit')));
  assert.equal(denied(join(tree,refund),tree),false);
  assert.equal(denied(join(root,refund)),false);
  const on=run(['checks','on']);
  assert.equal(on.status,1);
  assert.match(on.err,/files are not on this computer\. Run "contexture up" to get them/);
});

test('a running agent command does not put the checks back',t=>{
  const {root,env,ok,registration}=fixture(t);
  const hook=name=>execFileSync(process.execPath,[agent,'hook'],{cwd:root,env,encoding:'utf8',stdio:'pipe',
    input:JSON.stringify({hook_event_name:name,session_id:'s',cwd:root,tool_name:'Bash',tool_use_id:'one',tool_input:{command:'node build.js'}})});
  hook('PreToolUse');
  ok('checks','off');
  hook('PostToolUse');
  assert(!existsSync(registration));
});

test('a committed unlock passes the release check as the owner’s choice',t=>{
  const {root,git,ok,write,read}=fixture(t);
  const base=git('rev-parse','HEAD');
  ok('unlock','tax','--reason','Ours to change.');
  write(tax,'export const ok=2;');
  // The person's commit check lets the unlock and the work through together.
  git('commit','-qam','unlock');
  const result=audit(root,base);
  assert.equal(result.ok,true);
  const [{at,commit,...finding}]=result.findings;
  assert.deepEqual(finding,{file:file('shop','tax'),id:'business-rule:tax',edits:[tax],recorded:true,unlocked:true,
    reviewer:'pat@example.invalid',note:'Unlocked in this commit. Reason: Ours to change.'});
  assert.equal(at,read(file('shop','tax')).history[0].at);
  // A change while it is unlocked needs nothing more.
  write(tax,'export const ok=3;');
  git('commit','-qam','more');
  assert.equal(audit(root,base).ok,true);
});

test('odd situations: damaged rule, deleted rule, waiting review, an agent that flips the field',t=>{
  const {denied,run,ok,store,secret,write,read,git,lockHistory,root,env}=fixture(t);
  // A review that was waiting is closed.
  mkdirSync(dirname(store('depot')),{recursive:true});
  writeFileSync(store('depot'),JSON.stringify({keep:1,protections:{'business-rule:ship':[{state:'approved'},{state:'pending'}]}}));
  ok('unlock','ship');
  assert.deepEqual(secret('depot').protections['business-rule:ship'].map(r=>r.state),['approved','superseded']);
  assert.equal(secret('depot').keep,1);
  assert.equal(ok('unlock','ship'),'business-rule:ship is already unlocked.');
  assert.equal(lockHistory('depot','ship').length,1,'the same unlock is not written twice');
  assert.deepEqual(readdirSync(join(root,'contexture/products/depot/business-rules')).filter(n=>n.endsWith('.tmp')),[]);
  // Without a private file there is nothing to close.
  ok('unlock','tax');
  assert(!existsSync(store('shop')));
  // A deleted rule still counts in the last commit, and says how to put it back.
  git('rm','-q',file('shop','refund'));
  assert(denied(caller));
  const gone=run(['unlock','refund']);
  assert.equal(gone.status,1);
  assert.match(gone.err,/was deleted\. Put it back with "git restore --source=HEAD --staged --worktree -- contexture\/products\/shop\/business-rules\/refund\.json" and run this again, or run "contexture checks off"/);
  git('restore','--source=HEAD','--staged','--worktree','--',file('shop','refund'));
  ok('unlock','refund');
  assert.equal(denied(caller),false);
  ok('lock','refund');
  write(file('shop','refund'),'<<<<<<< ours');
  const stuck=run(['unlock','refund']);
  assert.equal(stuck.status,1);
  assert.match(stuck.err,/cannot be read\. It may hold merge conflict markers\. Fix that file and run this again, or run "contexture checks off"/);
  // An agent that writes "Locked": "no" itself has not unlocked anything.
  git('checkout','-q','--',file('shop','refund'));
  const rule=read(file('shop','refund'));
  const command=name=>execFileSync(process.execPath,[agent,'hook'],{cwd:root,env,encoding:'utf8',stdio:'pipe',
    input:JSON.stringify({hook_event_name:name,session_id:'s',cwd:root,tool_name:'Bash',tool_use_id:'flip',tool_input:{command:'node flip.js'}})});
  command('PreToolUse');
  write(file('shop','refund'),{...rule,fields:{...rule.fields,Locked:'no'}});
  assert.match(command('PostToolUse'),/refund/);
});

test('a wrong target says so and changes nothing',t=>{
  const {dir,run,write,read}=fixture(t);
  const rules=read(file('shop','tax'));
  const fails=(args,pattern,options)=>{const result=run(args,options);assert.equal(result.status,1,args.join(' '));assert.match(result.err,pattern)};
  fails(['unlock','nothing'],/^There is no rule called nothing, and no rule covers a file with that name\. Run "contexture locks"/);
  fails(['unlock','src/free.js'],/no rule covers a file with that name/);
  fails(['lock','src/tax.js'],/^There is no rule called src\/tax\.js\./);
  fails(['unlock'],/contexture unlock RULE_OR_FILE/);
  fails(['unlock','tax','--force'],/Unknown option '--force'/);
  fails(['unlock','tax','--product','nope'],/^There is no product nope here\. Choose from shop, depot\./);
  fails(['checks','maybe'],/^Use "contexture checks off" or "contexture checks on"\./);
  fails(['unlock','tax'],/^Run this inside your application’s Git repository\./,{cwd:dir});
  assert.deepEqual(read(file('shop','tax')),rules,'nothing was written');
  // Two products can use one name.
  write(file('depot','tax'),{id:'business-rule:tax',key:'tax',kind:'business-rule',title:'t',fields:{'Protected paths':ship}});
  fails(['unlock','tax'],/^More than one rule is called tax\. Use one of these:\n  business-rule:tax --product shop\n  business-rule:tax --product depot$/);
  assert.match(run(['unlock','tax','--product','depot']).out,/Undo: contexture lock business-rule:tax --product depot\n/);
});

test('two products with the same rule ID are told apart at a commit',t=>{
  const {root,git,write}=fixture(t);
  const same=(product,path)=>write(file(product,'same'),{id:'business-rule:same',key:'same',kind:'business-rule',title:'Same',summary:'Text.',
    links:[],evidence:[],history:[],version:1,fields:{'Protected paths':path}});
  same('shop','src/free.js');same('depot','lib/free.js');
  git('add','.');git('commit','-qm','same rule ID in both products');
  write('lib/free.js','export const ok=2;');
  const found=JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',
    'import {uncommitted} from '+JSON.stringify(new URL('../plugins/contexture/skills/contexture-maintain/scripts/outside.mjs',import.meta.url).href)+
    ';process.stdout.write(JSON.stringify(uncommitted(process.argv[1])))',root],{encoding:'utf8',env:{...process.env,CONTEXTURE_PORT:''}}));
  assert.deepEqual(found.map(({product,id,file:at,files})=>({product,id,file:at,files})),
    [{product:'depot',id:'business-rule:same',file:file('depot','same'),files:['lib/free.js']}]);
});
