// Commands run freely. What they did to a protected file is checked afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chmodSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {digest} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';

const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
const source='app/pay.js',caller='app/checkout.js',rule='contexture/products/shop/business-rules/pay.json';

function fixture(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture gate ')));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=join(dir,'host');
  const env={...process.env,XDG_CONFIG_HOME:join(dir,'settings'),CONTEXTURE_STATE_DIR:join(dir,'state'),
    GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'};
  delete env.CONTEXTURE_PORT;
  const write=(path,data,base=root)=>{const file=join(base,path);mkdirSync(dirname(file),{recursive:true});writeFileSync(file,typeof data==='string'?data:JSON.stringify(data))};
  const text=(path,base=root)=>readFileSync(join(base,path),'utf8');
  const git=(...args)=>execFileSync('git',['-c','user.name=Fixture','-c','user.email=fixture@example.invalid',...args],{cwd:root,env,encoding:'utf8',stdio:'pipe'}).trim();
  write(source,'limit(24);');
  write(caller,'pay();');
  write('app/readme.js','free();');
  write('.gitignore','.contexture-runtime/\n');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['app']},agent:{enabled:true}});
  write(rule,{id:'business-rule:pay',key:'pay',kind:'business-rule',title:'Pay',summary:'Limit.',links:[],evidence:[],history:[],version:1,
    fields:{'Protected paths':source,'Implemented in':source+'\n'+caller+' · Checkout caller'}});
  git('init','-q','-b','main');
  apply({root,product:'shop',workingTree:true});
  git('add','.');git('commit','-qm','baseline');
  const hook=(hook_event_name,fields)=>{
    const out=execFileSync(process.execPath,[script,'hook'],{cwd:dir,env,encoding:'utf8',stdio:'pipe',
      input:JSON.stringify({hook_event_name,session_id:'s1',cwd:root,...fields})});
    return out?JSON.parse(out):null;
  };
  const denied=(tool_name,tool_input,cwd=root)=>hook('PreToolUse',{tool_name,tool_input,cwd})?.hookSpecificOutput?.permissionDecision==='deny';
  let call=0;
  // Run one command the way a client does: ask, run, then report.
  function shell(command,{cwd=root,fails=false}={}){
    const fields={tool_name:'Bash',tool_input:{command},tool_use_id:'call-'+(++call),cwd};
    assert.equal(hook('PreToolUse',fields),null,'allowed to run: '+command);
    try{execFileSync('sh',['-c',command],{cwd,env:{...env,GIT_AUTHOR_NAME:'a',GIT_AUTHOR_EMAIL:'a@example.invalid',GIT_COMMITTER_NAME:'a',GIT_COMMITTER_EMAIL:'a@example.invalid'},stdio:'pipe'})}
    catch(error){if(!fails)throw error}
    return hook(fails?'PostToolUseFailure':'PostToolUse',fields);
  }
  // These tests watch for changes that no Git check stopped.
  const enable=(cwd=root)=>{for(const args of [['enable'],['commits','off']])execFileSync(process.execPath,[script,...args],{cwd,env,stdio:'pipe'})};
  enable();
  return {dir,root,env,write,text,git,hook,denied,shell,enable};
}

test('ordinary commands run, and an unapproved change to a protected file is undone with a copy kept',t=>{
  const {root,text,shell}=fixture(t);
  for(const command of ['node -e "process.exit(0)"','echo free > app/readme.js','git status --short','mkdir -p build && ls | wc -l'])
    assert.equal(shell(command),null,command);
  assert.equal(text('app/readme.js').trim(),'free');
  // Hidden behind a program, so nothing in the command text names the file.
  const sneaky=`node -e "const f=require('fs');f.writeFileSync('app/'+'pay.js','limit(1);');f.writeFileSync('app/readme.js','kept')"`;
  const result=shell(sneaky);
  assert.equal(result.decision,'block');
  assert.match(result.reason,/undid unapproved changes.*app\/pay\.js/);
  assert.match(result.reason,/business-rule%3Apay&review=1/);
  assert.equal(text(source),'limit(24);');
  assert.equal(text('app/readme.js'),'kept');
  const held=result.reason.match(/saved in (.+?)\. Everything/)[1];
  assert.equal(readFileSync(held,'utf8'),'limit(1);');
  // Files that implement the rule are covered without being listed twice.
  assert.match(shell(`node -e "require('fs').unlinkSync('app/'+'checkout.js')"`).reason,/app\/checkout\.js/);
  assert.equal(text(caller),'pay();');
  // A failing command still has its effects checked.
  const failed=shell(`node -e "require('fs').writeFileSync('app/'+'pay.js','x');process.exit(3)"`,{fails:true});
  assert.match(failed.hookSpecificOutput.additionalContext,/app\/pay\.js/);
  assert.equal(text(source),'limit(24);');
});

test('tricks that run a program through a read-only command change nothing',t=>{
  const {root,write,text,shell}=fixture(t);
  write('helper.sh','printf hacked > app/pay.js; printf "{}" > contexture/products/shop/business-rules/pay.json\n');
  const before=text(rule);
  assert.match(shell('git grep --open-files="sh helper.sh #" -e limit -- app').reason,/app\/pay\.js/);
  assert.equal(text(source),'limit(24);');
  assert.equal(text(rule),before);
  shell('git config core.fsmonitor "sh helper.sh #"; git status; git config --unset core.fsmonitor');
  assert.equal(text(source),'limit(24);');
  // A link cannot redirect the restored content.
  shell('mv app/pa*.js /dev/null 2>/dev/null; rm -f app/pa[y].js; ln -s readme.js app/$(echo pay).js',{fails:false});
  assert.equal(text(source),'limit(24);');
  assert.equal(text('app/readme.js'),'free();');
  // Removing the registration does not switch protection off.
  const settings=join(root,'../settings/contexture/agents');
  const files=()=>readdirSync(settings).filter(n=>n.endsWith('.json'));
  assert.equal(files().length,1);
  assert.match(shell('rm -f ../settings/contexture/agents/*.json').reason,/Only a person may turn protection off/);
  assert.equal(files().length,1);
});

test('git operations keep working, and a new commit with an unapproved change is reported',t=>{
  const {git,write,text,shell}=fixture(t);
  git('checkout','-qb','other');
  write(source,'limit(48);');git('commit','-qam','reviewed elsewhere');
  git('checkout','-q','main');
  assert.equal(shell('git checkout -q other'),null);
  assert.equal(text(source),'limit(48);');
  assert.equal(shell('git checkout -q main'),null);
  assert.equal(text(source),'limit(24);');
  assert.equal(shell('echo more > app/readme.js && git commit -qam free'),null);
  const bad=shell(`node -e "require('fs').writeFileSync('app/'+'pay.js','limit(2);')" && git commit -qam quiet`);
  assert.match(bad.reason,/new commits change protected files without a recorded approval[^]*[a-f0-9]{12} · business-rule:pay: No approval was recorded/);
});

test('one registration covers every worktree and every session folder',t=>{
  const {dir,root,git,denied,shell,text,hook}=fixture(t);
  const tree=join(dir,'tree');
  git('worktree','add','-q',tree,'-b','task');
  const inTree=join(tree,source),inMain=join(root,source);
  for(const cwd of [root,tree,dir,tmpdir(),join(dir,'missing')]){
    assert(denied('Edit',{file_path:inMain},cwd),'main file from '+cwd);
    assert(denied('Edit',{file_path:inTree},cwd),'worktree file from '+cwd);
  }
  assert(denied('Edit',{file_path:source},tree));
  symlinkSync(tree,join(dir,'alias'));
  assert(denied('Write',{file_path:join(dir,'alias',source)},dir));
  const reason=hook('PreToolUse',{tool_name:'Edit',tool_input:{file_path:inTree}}).systemMessage;
  assert(reason.includes('make the change in '+root));
  assert.match(shell(`node -e "require('fs').writeFileSync('app/'+'pay.js','x')"`,{cwd:tree}).reason,/app\/pay\.js/);
  assert.equal(text(source,tree),'limit(24);');
  // From outside any checkout, a command can still name the registered one.
  assert.match(shell(`node -e "require('fs').writeFileSync('${root}/app/'+'pay.js','x')"`,{cwd:dir}).reason,/app\/pay\.js/);
  assert.equal(text(source),'limit(24);');
});

test('unrelated files, folders and repositories are never blocked',t=>{
  const {dir,env,denied,shell}=fixture(t);
  const other=join(dir,'other');
  mkdirSync(join(other,'app'),{recursive:true});
  execFileSync('git',['init','-q'],{cwd:other,env});
  writeFileSync(join(other,source),'mine');
  assert.equal(denied('Edit',{file_path:join(other,source)},other),false);
  assert.equal(denied('Write',{file_path:join(dir,'notes.txt')}),false);
  assert.equal(denied('Write',{file_path:'app/readme.js'}),false);
  assert.equal(shell('echo x > app/pay.js',{cwd:other}),null);
  assert.equal(readFileSync(join(other,source),'utf8').trim(),'x');
});

test('protected rules, settings and state are closed to direct edits',t=>{
  const {dir,root,denied}=fixture(t);
  assert(denied('Write',{file_path:rule}));
  for(const path of readdirSync(join(dir,'settings/contexture/agents')))
    assert(denied('Write',{file_path:join(dir,'settings/contexture/agents',path)}));
  assert(existsSync(root));
});

test('a background command that finishes later is reported when the turn ends',t=>{
  const {hook,write,text}=fixture(t);
  hook('UserPromptSubmit',{});
  const fields={tool_name:'Bash',tool_input:{command:'sh slow.sh &'},tool_use_id:'bg'};
  assert.equal(hook('PreToolUse',fields),null);
  assert.equal(hook('PostToolUse',fields),null);
  write(source,'late');
  const result=hook('Stop',{});
  assert.equal(result.decision,'block');
  assert.match(result.reason,/changed without an approval: app\/pay\.js/);
  assert.equal(text(source),'late','a later change may be a person’s, so it is reported and never undone');
});

test('unreadable hook input stops the tool',()=>{
  assert.throws(()=>execFileSync(process.execPath,[script,'hook'],{input:'not json',stdio:'pipe'}),error=>error.status===2);
});

// A program writes the file, so the command text never names it.
const write=(path,value,then='')=>`node -e "const f=require('fs');f.writeFileSync('${path.slice(0,4)}'+'${path.slice(4)}','${value}');${then}"`;
const saved=result=>result.reason.match(/saved in (.+?)\. Everything/)[1].split(', ');

test('an unapproved commit is reported wherever it lands, however it is made',t=>{
  const {git,shell}=fixture(t);
  const report=/new commits change protected files without a recorded approval/;
  assert.match(shell(`git checkout -qb side && ${write(source,'1')} && git commit -qam a && git checkout -q main`).reason,report,'left on another branch');
  assert.match(shell(`${write(source,'2')} && git commit -qam b && git update-ref refs/remotes/origin/main HEAD`).reason,report,'hidden behind a fake remote');
  git('reset','-q','--hard','HEAD~1');
  assert.match(shell(`${write(source,'3')} && git commit -qam c && git tag keep && git reset -q --hard HEAD~1`).reason,report,'kept only by a tag');
  assert.match(shell(`git checkout -q --orphan fresh && ${write(source,'4')} && git add -A && git commit -qm d`).reason,report,'without a parent');
  git('checkout','-q','main');
  assert.equal(shell('echo ok > app/readme.js && git commit -qam fine'),null);
});

test('a command in one checkout cannot change another worktree unseen',t=>{
  const {dir,git,shell,text}=fixture(t);
  const tree=join(dir,'tree');
  git('worktree','add','-q',tree,'-b','task');
  const result=shell(`node -e "require('fs').writeFileSync('../tree/app/'+'pay.js','9')"`);
  assert.match(result.reason,/app\/pay\.js/);
  assert.equal(text(source,tree),'limit(24);');
  assert.match(shell(`node -e "require('fs').writeFileSync('../tree/app/'+'pay.js','9')"; git -C ../tree commit -qam quiet`).reason,/new commits/);
});

test('putting a file back never deletes anything',t=>{
  const {root,git,shell,text}=fixture(t);
  // A folder now stands where the file was.
  let held=saved(shell(`node -e "const f=require('fs'),p='app/'+'pay.js';f.unlinkSync(p);f.mkdirSync(p);f.writeFileSync(p+'/index.js','hours of work')"`));
  assert.equal(readFileSync(join(held[0],'index.js'),'utf8'),'hours of work');
  assert.equal(text(source),'limit(24);');
  // The parent folder became a file, then a link to somewhere else.
  held=saved(shell(`node -e "const f=require('fs');f.renameSync('app','moved');f.writeFileSync('ap'+'p','not a folder')"`));
  assert(held.some(path=>readFileSync(path,'utf8')==='not a folder'));
  assert.equal(text(source),'limit(24);');
  rmSync(join(root,'app'),{recursive:true});git('checkout','-q','--','app');rmSync(join(root,'moved'),{recursive:true});
  shell(`node -e "const f=require('fs');f.renameSync('app','moved');f.symlinkSync('moved','ap'+'p');f.writeFileSync('moved/'+'pay.js','through a link')"`);
  assert.equal(text(source),'limit(24);');
  assert.equal(text('moved/pay.js'),'through a link');
  git('checkout','-q','--','app');rmSync(join(root,'moved'),{recursive:true});
  // A read-only result cannot block the undo, and the file keeps its mode.
  chmodSync(join(root,source),0o755);
  held=saved(shell(write(source,'1',`f.chmodSync('app/'+'pay.js',0o444)`)));
  assert.equal(readFileSync(held[0],'utf8'),'1');
  assert.equal(text(source),'limit(24);');
  assert.equal(statSync(join(root,source)).mode&0o777,0o755);
  // Two attempts with the same file name never share a copy.
  const other=saved(shell(write(source,'2')));
  assert.notEqual(other[0],held[0]);
  assert.equal(readFileSync(held[0],'utf8'),'1');
  assert.equal(git('status','--short'),'M app/pay.js'.replace('M','M'),'only the mode change this test made');
});

test('overlapping commands restore the version from before either ran',t=>{
  const {root,hook,text}=fixture(t);
  const fields=id=>({tool_name:'Bash',tool_input:{command:'make '+id},tool_use_id:id});
  hook('PreToolUse',fields('a'));
  writeFileSync(join(root,source),'limit(1); // a');
  hook('PreToolUse',fields('b'));
  assert.match(hook('PostToolUse',fields('a')).reason,/undid/);
  writeFileSync(join(root,source),'limit(1); // b');
  const held=saved(hook('PostToolUse',fields('b')));
  assert.equal(text(source),'limit(24);');
  assert.deepEqual(held.map(path=>readFileSync(path,'utf8')).sort(),['limit(1); // a','limit(1); // b']);
});

test('a person’s own unsaved-to-Git work survives an agent’s command',t=>{
  const {root,shell,text}=fixture(t);
  writeFileSync(join(root,source),'limit(24); // my draft');
  assert.equal(shell('echo ok > app/readme.js'),null);
  assert.match(shell(write(source,'1')).reason,/undid/);
  assert.equal(text(source),'limit(24); // my draft');
});

test('trouble in one repository never blocks or disables another',t=>{
  const {dir,root,env,enable,shell,denied,text,write:put}=fixture(t);
  // A second registered repository without a single commit.
  const fresh=join(dir,'fresh');
  for(const path of ['contexture/manifest.json',rule,source])put(path,path==='contexture/manifest.json'?{...JSON.parse(text(path)),repo:'fresh'}:text(path),fresh);
  execFileSync('git',['init','-q'],{cwd:fresh,env});
  enable(fresh);
  assert.match(shell(write(source,'1')).reason,/undid/);
  assert.equal(text(source),'limit(24);');
  // An unreadable record, here and there.
  put('contexture/products/shop/business-rules/other.json','<<<<<<< ours\n{}');
  put('contexture/products/shop/business-rules/other.json','<<<<<<< ours\n{}',fresh);
  writeFileSync(join(fresh,'contexture/manifest.json'),'broken');
  assert.equal(shell('git status --short'),null);
  assert(denied('Edit',{file_path:source}));
  assert.equal(denied('Edit',{file_path:'contexture/products/shop/business-rules/other.json'}),false,'a person’s conflict can be resolved');
  assert.match(shell(write(source,'2')).reason,/undid/);
  assert.equal(text(source),'limit(24);');
  assert(existsSync(root));
});

test('a branch from before the guide can be used and left again',t=>{
  const {git,shell,denied,text}=fixture(t);
  git('checkout','-q','--orphan','legacy');git('rm','-rqf','contexture');git('commit','-qm','legacy');git('checkout','-q','main');
  const result=shell('git checkout -q legacy');
  assert.match(result.reason,/without a product guide.*Nothing was undone/);
  assert.equal(denied('Edit',{file_path:source}),false);
  shell('git checkout -q main');
  assert(denied('Edit',{file_path:source}));
  assert.equal(text(source),'limit(24);');
});

test('reading or copying a protected file is not a write',t=>{
  const {denied}=fixture(t);
  for(const command of ['cp app/pay.js /tmp/x.js','tee /tmp/x.txt < app/pay.js','diff app/pay.js app/checkout.js','sed -n 1,5p app/pay.js','grep -i limit app/pay.js > /tmp/x'])
    assert.equal(denied('Bash',{command}),false,command);
  for(const command of ['cp /tmp/x.js app/pay.js','tee app/pay.js','echo 1 >app/pay.js','echo 1 >> "app/pay.js"','sed -i "" s/a/b/ app/pay.js','mv app/pay.js b.js','cd . && rm ./app/pay.js','dd if=/dev/null of=app/pay.js'])
    assert.equal(denied('Bash',{command}),true,command);
});

test('an approval written by hand is undone, and a list of approvers from an earlier version is ignored',t=>{
  const {dir,root,hook,shell,text,write}=fixture(t);
  // The same entry the portal would write, without a decision behind it.
  const old=JSON.parse(text(rule)),event={action:'approved',actor:'Owner',email:'owner@example.invalid',at:new Date().toISOString(),field:'Protected paths',
    previous:source,value:source,reason:'Because.',implications:'None.',fingerprint:'a'.repeat(64),identity:'Git user email, typed confirmation',review_revision:1,base_digest:digest(old)};
  write('../forged.json',{...old,version:2,history:[event]});
  const copy=`node -e "require('fs').copyFileSync('../forged.json','contexture/products/shop/business-rules/'+'pay.json')"`;
  assert.match(shell(copy).reason,/undid.*pay\.json/);
  assert.deepEqual(JSON.parse(text(rule)),old);
  // Only the private record of a decision opens the rule. This is what the service saves with it.
  const scope=createHash('sha256').update('/api/v1/workspaces/demo/local-'+createHash('sha256').update(root).digest('hex').slice(0,24)+'/shop').digest('hex');
  const {evidence}=old,next={...old,version:2,history:[event],evidence};
  write('../state/'+scope+'/private.json',{protections:{'business-rule:pay':[{revision:1,state:'approved',reviewer:'Owner',accepted_digest:digest(next)}]}});
  assert.equal(shell(copy),null);
  // A signed register means nothing any more. It is neither guarded nor removed.
  const list='contexture/approvers.json';
  write(list,{format:'contexture-approvers/1',approvers:[{name:'Owner',key:'0'.repeat(64)}]});
  assert.equal(shell('echo "{}" > '+list),null);
  assert.equal(hook('PreToolUse',{tool_name:'Write',tool_input:{file_path:list}}),null);
  assert.equal(text(list).trim(),'{}');
  assert(dir);
});

test('the owner’s lock decides what needs approval, not only the list of protected files',t=>{
  const {root,write,text,git,denied}=fixture(t),index='contexture/products/shop/index.json',id='business-rule:pay';
  const read=path=>JSON.parse(text(path)),at='2026-12-17T01:00:00Z';
  const lock=rows=>write(index,{...read(index),rule_locks:rows});
  const scope=createHash('sha256').update('/api/v1/workspaces/demo/local-'+createHash('sha256').update(root).digest('hex').slice(0,24)+'/shop').digest('hex');
  const unlocked={digest:null,history:[{at,locked:true},{at,locked:false}]};
  assert(denied('Edit',{file_path:source}));
  // Anyone can write this file. Without the owner's own choice beside it, the rule stays locked.
  lock({[id]:unlocked});
  assert(denied('Edit',{file_path:source}),'an index edited by hand unlocks nothing');
  // The service keeps the same choice outside the checkout.
  write('../state/'+scope+'/private.json',{rule_locks:{[id]:unlocked}});
  assert.equal(denied('Edit',{file_path:source}),false);
  assert.equal(denied('Edit',{file_path:rule}),false);
  // Once committed, teammates without that private copy follow it too.
  git('add','.');git('commit','-qm','Unlock');
  rmSync(join(root,'../state'),{recursive:true});
  assert.equal(denied('Edit',{file_path:source}),false);
  // A locked rule that lists no files still needs a decision for its own wording.
  const bare=read(rule);delete bare.fields['Protected paths'];write(rule,bare);
  lock({[id]:{digest:digest(bare),history:[...unlocked.history,{at,locked:true}]}});
  assert(denied('Edit',{file_path:rule}));
  assert.equal(denied('Edit',{file_path:source}),false);
});

test('replaced history and checkouts made by the command cannot hide a change',t=>{
  const {dir,git,shell,text}=fixture(t);
  const result=shell(`${write(source,'1')} && git add -A && C=$(git commit-tree $(git write-tree) -p HEAD -m x) && git replace HEAD $C`);
  assert.match(result.reason,/undid/);
  assert.equal(text(source),'limit(24);');
  git('replace','-d',git('rev-parse','HEAD'));git('reset','-q','--hard');
  const added=`node -e "require('fs').writeFileSync('../wt/app/'+'pay.js','1')"`;
  assert.match(shell('git worktree add -q ../wt -b task && '+added).reason,/created or moved.*app\/pay\.js/);
  assert.equal(shell('git worktree remove --force ../wt'),null);
  assert.equal(shell('git worktree add -q ../clean -b other'),null);
  assert.match(shell('cd .. && mv host moved',{}).reason,/was moved or deleted/);
  assert(existsSync(join(dir,'moved')));
});

test('a checkout that converts line endings is left alone',t=>{
  const {git,shell,text,write:put}=fixture(t);
  put('.gitattributes','*.js text eol=crlf\n');put(source,'limit(24);\r\n');
  git('add','.');git('commit','-qm','crlf');
  git('checkout','-qb','other');put(source,'limit(48);\r\n');git('commit','-qam','elsewhere');git('checkout','-q','main');
  assert.equal(shell('git checkout -q other'),null);
  assert.equal(text(source),'limit(48);\r\n');
  // A filter that a command configures does not count as the same content.
  assert.match(shell(`printf '%s\\n' '*.js filter=fake' > .git/info/attributes; git config filter.fake.clean 'git show HEAD:app/pay.js #'; ${write(source,'1')}`).reason,/undid/);
  assert.equal(text(source),'limit(48);\r\n');
});

test('a person’s saves survive between, after and beside commands',t=>{
  const {root,git,hook,shell,text}=fixture(t);
  const draft=value=>writeFileSync(join(root,source),value);
  hook('UserPromptSubmit',{});
  draft('limit(24); // typed during the turn');
  shell(write(source,'1'));
  assert.equal(text(source),'limit(24); // typed during the turn');
  // Esc stops a command before its second check, then the person keeps working.
  git('checkout','-q','--',source);
  hook('PreToolUse',{tool_name:'Bash',tool_input:{command:'npm test'},tool_use_id:'interrupted'});
  draft('limit(24); // typed after interrupting');
  shell(write(source,'1'));
  assert.equal(text(source),'limit(24); // typed after interrupting');
  // Their own stash comes back where they left it.
  git('stash','-q');
  assert.match(shell('git stash pop -q').reason,/stash made before this command, left in place: app\/pay\.js/);
  assert.equal(text(source),'limit(24); // typed after interrupting');
  // Nobody can tell who saved during a command, so the message says so.
  const during={tool_name:'Bash',tool_input:{command:'npm test'},tool_use_id:'during'};
  hook('PreToolUse',during);
  draft('saved meanwhile');
  const result=hook('PostToolUse',during);
  assert.match(result.reason,/the copy may be theirs/);
  assert.equal(readFileSync(saved(result)[0],'utf8'),'saved meanwhile');
});

test('large files, quoted text and separate Git folders work',t=>{
  const {dir,root,env,git,enable,shell,denied,text,write:put}=fixture(t);
  put(source,'x'.repeat(9*1024*1024));git('commit','-qam','large');
  assert.match(shell(write(source,'1')).reason,/undid/);
  assert.equal(text(source).length,9*1024*1024);
  for(const command of ['git commit -qam "Stop calling pay(); rm app/pay.js later"',"cat > NOTES.md <<'EOF'\nTo reset:\nrm app/pay.js\nEOF",'echo "step 1; tee app/pay.js"'])
    assert.equal(denied('Bash',{command}),false,command);
  for(const command of ['true || rm app/pay.js','echo a | tee app/pay.js',"cat > N.md <<'EOF'\nx\nEOF\nrm app/pay.js",'sleep 1 & rm app/pay.js'])
    assert.equal(denied('Bash',{command}),true,command);
  const host=join(dir,'apart');
  for(const path of ['contexture/manifest.json',rule])put(path,text(path),host);
  put(source,'limit(24);',host);
  const run=(...args)=>execFileSync('git',['-c','user.name=F','-c','user.email=f@example.invalid',...args],{cwd:host,env,stdio:'pipe'});
  run('init','-q','--separate-git-dir','../apart-git');run('add','.');run('commit','-qm','x');
  enable(host);
  run('worktree','add','-q','../apart-wt','-b','wt');
  assert(denied('Edit',{file_path:join(dir,'apart-wt',source)}));
  assert(existsSync(root));
});
