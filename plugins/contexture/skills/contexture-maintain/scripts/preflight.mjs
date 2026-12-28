// Gate supported client tools. A direct edit is judged by the checkout that owns
// the file, wherever the session runs. A command runs, then its effect on
// protected files is checked. Never evaluate a command here.
import {execFile,execFileSync} from 'node:child_process';
import {chmodSync,cpSync,existsSync,lstatSync,mkdirSync,mkdtempSync,readdirSync,readFileSync,readlinkSync,realpathSync,renameSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,join,relative,resolve,sep} from 'node:path';
import {digestOf,read,save,sha,workspacePortal} from './apply.mjs';
import {compare} from './audit.mjs';
import {allow,inSettings,isNamed,namesRules,refusal,reword,rewordEdit} from './named.mjs';
import {unauthorized,unconfirmed,watched} from './protection.mjs';
import {honest} from './signatures.mjs';

const shells=new Set(['Bash','run_shell_command','PowerShell','exec_command']);
const home=()=>join(resolve(process.env.XDG_CONFIG_HOME||join(homedir(),'.config')),'contexture');
const registrations=()=>join(home(),'agents');
export const registration=root=>join(registrations(),digestOf(root)+'.json');
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_'))),...honest};
const git=(root,args,input)=>execFileSync('git',['-C',root,...args],{env,input,encoding:'utf8',stdio:['pipe','pipe','ignore'],maxBuffer:64*1024*1024}).trimEnd();
// Checkouts are independent, so ask Git about all of them at once.
const gitAll=(root,args,input='')=>new Promise((done,fail)=>{
  const child=execFile('git',['-C',root,...args],{env,encoding:'utf8',maxBuffer:64*1024*1024},(error,out)=>error?fail(error):done(out));
  child.stdin.on('error',()=>{});
  child.stdin.end(input);
});
// Missing also covers a path whose parent is a file.
function entry(path){
  try{return lstatSync(path,{throwIfNoEntry:false})}catch(error){if(error.code==='ENOTDIR')return undefined;throw error}
}
const folder=path=>{try{return statSync(path).isDirectory()}catch{return false}};
const inside=(root,path)=>path===root||path.startsWith(root+sep);

export function deny(name, reason) {
  return name==='BeforeTool' ? {decision:'deny',reason,systemMessage:reason} :
    {hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:reason},systemMessage:reason};
}
// The tool already ran. Each client has its own way to hand the agent a correction.
function correct(name,reason){
  if(name==='AfterTool')return {decision:'deny',reason,systemMessage:reason};
  if(name==='PostToolUseFailure')return {hookSpecificOutput:{hookEventName:name,additionalContext:reason},systemMessage:reason};
  return {decision:'block',reason,systemMessage:reason};
}

function registered(){
  if(!existsSync(registrations()))return [];
  return readdirSync(registrations()).filter(n=>/^[a-f0-9]{64}\.json$/.test(n))
    .map(n=>read(join(registrations(),n))).filter(r=>typeof r?.root==='string');
}
function real(path){
  let existing=path;
  while(!entry(existing)&&dirname(existing)!==existing)existing=dirname(existing);
  try{return resolve(realpathSync(existing),relative(existing,path))}catch{return path}
}
function checkout(path){
  let dir=path;
  while(!folder(dir)&&dirname(dir)!==dir)dir=dirname(dir);
  // An ordinary checkout root needs no Git call.
  if(entry(join(dir,'.git'))?.isDirectory()&&existsSync(join(dir,'.git/HEAD'))&&!existsSync(join(dir,'.git/commondir')))
    return {root:realpathSync(dir),common:realpathSync(join(dir,'.git'))};
  try{
    const [root,common]=git(dir,['rev-parse','--show-toplevel','--git-common-dir']).split('\n');
    return {root:realpathSync(root),common:realpathSync(resolve(dir,common))};
  }catch{return null}
}

// One registration covers every worktree of that repository. The worktree's own
// rules and approvals still apply: a grant never moves between checkouts.
function governed(found,rows,verify){
  if(!found)return null;
  const {root,common}=found;
  const exact=rows.some(r=>r.root===root);
  const via=exact?null:rows.find(r=>[dirname(common),...worktrees(common)].includes(r.root)||existsSync(r.root)&&checkout(r.root)?.common===common)?.root;
  if(!exact&&!via)return null;
  // A branch from before the product guide has nothing to protect.
  if(!existsSync(join(root,'contexture'))&&!tracksGuide(root))return null;
  if(exact){verify(root);return {root}}
  return {root,via};
}
function worktrees(common){
  const dir=join(common,'worktrees');
  return existsSync(dir)?readdirSync(dir).flatMap(name=>{
    try{return [realpathSync(dirname(readFileSync(join(dir,name,'gitdir'),'utf8').trim()))]}catch{return []}
  }):[];
}
function tracksGuide(root){
  try{return !!git(root,['ls-tree','--name-only','HEAD','--','contexture'])}catch{return false}
}

function links(root,via,blocked){
  const {repo}=read(join(root,'contexture/manifest.json'));
  const rows=blocked.map(({product,id,state})=>{
    const {portal}=workspacePortal(root,repo,product,{section:'business-rules',id,review:'1'});
    return product+' · '+id+' ('+state+') '+portal;
  });
  if(via&&!process.env.CONTEXTURE_PORT&&!existsSync(join(home(),'ports',sha(root).slice(0,24))))
    rows.push('This worktree has no Contexture service of its own, so these links may not open. Start one here, or make the change in '+via+'.');
  return rows;
}
const ask='Show these links to the user. Propose the exact change, reason and implications. Wait for their decision. Never decide for them.';
// A person's way out of any lock, from their own terminal. An agent must not run it.
const escape=/(?:^|[\s;&|(/'"])(?:contexture|cli\.mjs)(?:@[\w.^~-]+)?['"]?\s+(?:unlock|lock|checks)\b/;
const personOnly='Only a person may unlock, lock or switch off Contexture checks. Ask the user to run that command in their own terminal, or propose the change for review.';
// Who decides for the rules behind these paths. A run started with named rules
// records its own decision. Otherwise the agent has to wait for a person.
const launchedFor=(root,path)=>{const product=path.split('/')[2];
  return isNamed(root,{product,id:'business-rule:'+path.split('/').at(-1).slice(0,-5)})};
function hold(root,via,paths){
  const {blocked,why}=allow(root,paths);
  return blocked.length?['Protected rule. Human review required before this edit.',why??ask,...links(root,via,blocked)].join('\n'):null;
}

function edits(event){
  const input=event.tool_input??{};
  if(event.tool_name==='apply_patch'){
    const patch=typeof input==='string'?input:input.command??input.patch??input.input;
    const files=typeof patch==='string'?[...patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map(m=>m[1].trim()):[];
    return files.length?files:null;
  }
  const file=input.file_path??input.path??input.notebook_path;
  return typeof file==='string'&&file.trim()?[file]:null;
}

// These cannot change a file, so skip the check. Everything else is watched,
// including Git, whose settings can start other programs.
function readOnly(command){
  return typeof command==='string'&&!/[;&|$()`<>\\\n\r]/.test(command)&&
    (/^\s*(?:pwd|ls|cat|head|tail|wc|stat|which|whoami|grep|uname|diff)(?:\s|$)/.test(command)||
      /^\s*rg\s/.test(command)&&!/--pre|--hostname-bin|--search-zip|\s-\w*z/.test(command));
}
// Catch a plain write to a named file early, so the review link comes first.
// Anything this misses is still found after the command.
function writes(command,names){
  const targets=new Set(names.map(n=>n.replace(/^\.\//,'')));
  const hit=word=>targets.has(word.replace(/^["']|["']$/g,'').replace(/^\.\//,''));
  return String(command).slice(0,20000).replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\2(?=\n|$)/g,' ')
    .match(/(?:"[^"]*"|'[^']*'|[^"';|&\n]|(?<=>)&|&(?=>)|["'])+/g)?.some(part=>{
    const words=(part.replace(/(?<![<])<\s*[^\s<]+/g,' ').replace(/(\d?>{1,2}\|?)\s*/g,' $1').match(/"[^"]*"|'[^']*'|[^\s]+/g)||[]);
    if(words.some(w=>/^\d?>/.test(w)&&hit(w.replace(/^\d?>{1,2}\|?/,''))))return true;
    if(words[0]==='sudo')words.shift();
    const [verb]=words,args=words.slice(1).filter(w=>!/^(?:-|\d?>)/.test(w));
    if(['rm','mv','tee','truncate','unlink','shred','patch'].includes(verb))return args.some(hit);
    if(['cp','install','ln'].includes(verb))return args.length>1&&hit(args.at(-1));
    if(verb==='dd')return args.some(w=>w.startsWith('of=')&&hit(w.slice(3)));
    if(verb==='sed'||verb==='perl')return words.some(w=>/^-\w*i/.test(w))&&args.some(hit);
    return verb==='git'&&['rm','mv'].includes(words[1])&&args.some(hit);
  });
}

export function before(event,verify){
  const rows=registered();
  if(!rows.length)return;
  const cwd=real(resolve(event.cwd||process.cwd()));
  const name=event.hook_event_name;
  if(shells.has(event.tool_name))return command(event,rows,cwd,verify);
  const files=edits(event);
  if(!files){
    const scope=governed(checkout(cwd),rows,verify);
    const held=scope&&hold(scope.root,scope.via,null);
    return held?deny(name,'Contexture could not read which files this edit changes. Use an edit with explicit paths.\n'+held):undefined;
  }
  const byRoot=new Map();
  for(const file of files){
    const lexical=resolve(cwd,file);
    for(const path of new Set([lexical,real(lexical)])){
      if(inSettings(path,event.tool_input))return deny(name,refusal);
      if(inside(home(),path)||inside(real(home()),path))
        return deny(name,'This file holds Contexture’s own settings and approvals. Only a person may change it.');
      const scope=governed(checkout(path),rows,verify);
      if(!scope)continue;
      const entry=byRoot.get(scope.root)??byRoot.set(scope.root,{...scope,paths:new Set()}).get(scope.root);
      entry.paths.add(relative(scope.root,inside(scope.root,path)?path:real(path)));
    }
  }
  for(const {root,via,paths} of byRoot.values()){
    // A rule named at launch can take new wording through a direct edit of its record.
    for(const path of paths)if(/^contexture\/products\/[a-z0-9-]+\/business-rules\/[A-Za-z0-9_-]+\.json$/.test(path)&&launchedFor(root,path))
      return deny(name,rewordEdit(root,path,event.tool_input));
    const held=hold(root,via,[...paths]);
    if(held)return deny(name,held);
  }
}

const slots=()=>join(registrations(),'watch');
const slot=(event,turn)=>join(slots(),digestOf([event.session_id??'',turn?'turn':event.tool_use_id??event.tool_input])+'.json');
// A command can name any path, so look at the checkout in use, every registered
// one and all of their worktrees. Trouble in another checkout must not stop work here.
function scopes(rows,cwd,verify){
  const found=new Map(),here=checkout(cwd);
  const current=governed(here,rows,verify);
  if(current)found.set(current.root,{...current,common:here.common});
  for(const row of rows){
    const main=existsSync(row.root)&&checkout(row.root);
    if(!main)continue;
    for(const root of new Set([main.root,dirname(main.common),...worktrees(main.common)])){
      if(found.has(root)||!existsSync(join(root,'contexture/products')))continue;
      found.set(root,{root,via:root===row.root?undefined:row.root,common:main.common});
    }
  }
  return Promise.all([...found.values()].map(async scope=>{
    try{return {...scope,...await watched(scope.root,gitAll)}}
    catch(error){if(scope.root===current?.root)throw error;return null}
  })).then(list=>list.filter(s=>s?.files.length));
}
const refs=async common=>(await gitAll(common,['for-each-ref','--format=%(objectname) %(refname)'])).split('\n').filter(Boolean);
function state(path){
  const stat=entry(path);
  if(!stat)return {data:null};
  if(stat.isSymbolicLink())return {data:null,link:readlinkSync(path)};
  if(!stat.isFile())return {data:null,other:true};
  const bytes=readFileSync(path);
  if(bytes.length<=8*1024*1024)return {data:bytes.toString('base64'),mode:stat.mode&0o777};
  // Keep large files beside the check, once per content, never inside its JSON.
  const id=sha(bytes),copy=join(slots(),'blobs',id);
  if(!existsSync(copy)){mkdirSync(dirname(copy),{recursive:true,mode:0o700});writeFileSync(copy,bytes,{mode:0o600})}
  return {data:'sha256:'+id,big:copy,mode:stat.mode&0o777};
}
const bytesOf=s=>s.big?readFileSync(s.big):Buffer.from(s.data,'base64');
const same=(a,b)=>a.data===b.data&&a.link===b.link&&!!a.other===!!b.other;

async function snapshot(event,list,turn){
  if(!list.length)return;
  const file=slot(event,turn);
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const open=prune(dirname(file),file);
  const byRepo=new Map();
  for(const {common} of list)if(!byRepo.has(common))byRepo.set(common,refs(common));
  const repos={};
  for(const [common,wait] of byRepo)repos[common]=await wait;
  const checkouts=list.map(({root,via,common,head,files})=>({root,via,common,head,
    files:files.map(path=>{
      const seen=state(join(root,path));
      // Another command is still open. If it changed this file, its version has
      // not been checked yet, so remember the one from before it as well.
      const prior=turn?null:open.map(s=>{
        const f=s.checkouts.find(c=>c.root===root)?.files.find(f=>f.path===path);
        return f&&{...f,slot:s.slot};
      }).find(f=>f&&!same(f,seen));
      return {path,...seen,...(prior?{earlier:{data:prior.data,big:prior.big,mode:prior.mode,link:prior.link,slot:prior.slot}}:{})};
    }),
    registration:existsSync(registration(root))?readFileSync(registration(root),'utf8'):null}));
  try{save(file,{at:Date.now(),turn,checkouts,repos,reported:[]},read(file))}
  catch(error){throw Error('Contexture cannot save its file check in '+dirname(file)+' ('+(error.code??error.message)+'). Ask the user to free space or make that folder writable.')}
}
// Forget abandoned checks. Return the ones for commands that may still be running.
function prune(dir,own){
  const open=[];
  for(const name of readdirSync(dir)){
    const file=join(dir,name),age=Date.now()-(statSync(file,{throwIfNoEntry:false})?.mtimeMs??0);
    if(name==='blobs'){
      for(const id of readdirSync(file))if(Date.now()-(statSync(join(file,id),{throwIfNoEntry:false})?.mtimeMs??0)>7*86400000)rmSync(join(file,id),{force:true});
    }else if(age>7*86400000)rmSync(file,{force:true});
    else if(age<600000&&file!==own&&name.endsWith('.json'))try{
      const saved=read(file);
      if(saved?.repos&&!saved.turn)open.push({...saved,slot:name});
    }catch{/* Being written. */}
  }
  return open.sort((a,b)=>a.at-b.at);
}

async function command(event,rows,cwd,verify){
  if(namesRules(event.tool_input))return deny(event.hook_event_name,refusal);
  const text=event.tool_input?.command??event.tool_input?.cmd;
  const flat=Array.isArray(text)?text.join(' '):text;
  if(typeof flat==='string'&&escape.test(flat))return deny(event.hook_event_name,personOnly);
  if(readOnly(text))return;
  const list=await scopes(rows,cwd,verify);
  for(const {root,via,files} of list){
    const named=files.filter(path=>writes(text,[join(root,path),...(inside(root,cwd)?[path,relative(cwd,join(root,path))]:[])]));
    const held=named.length&&hold(root,via,named);
    if(held)return deny(event.hook_event_name,held);
  }
  await snapshot(event,list,false);
}

function gitDir(root){return resolve(root,git(root,['rev-parse','--git-dir']))}
function busy(root){
  const dir=gitDir(root);
  return ['MERGE_HEAD','CHERRY_PICK_HEAD','REVERT_HEAD','rebase-merge','rebase-apply','BISECT_LOG'].some(n=>existsSync(join(dir,n)));
}
// Put a file back. Whatever is in its place moves aside whole, so nothing is
// ever deleted: not a folder, a link, a read-only file or another person's save.
function undo(root,file,dir){
  const held=[];
  const aside=path=>{
    const to=join(mkdtempSync(join(dir,'attempt-')),basename(path));
    try{renameSync(path,to)}
    catch(error){if(error.code!=='EXDEV')throw error;cpSync(path,to,{recursive:true,verbatimSymlinks:true,preserveTimestamps:true});rmSync(path,{recursive:true})}
    held.push(to);
  };
  const parts=file.path.split('/');
  for(let i=1;i<parts.length;i++){
    const parent=join(root,...parts.slice(0,i)),stat=entry(parent);
    if(!stat)break;
    if(!stat.isDirectory()){aside(parent);break}
  }
  const target=join(root,file.path),good=file.earlier??file;
  if(entry(target))aside(target);
  if(file.earlier?.data&&file.data&&file.data!==file.earlier.data){
    const seen=join(mkdtempSync(join(dir,'before-')),basename(file.path));
    writeFileSync(seen,bytesOf(file),{mode:0o600});
    held.push(seen);
  }
  if(good.data===null&&good.link===undefined)return held;
  mkdirSync(dirname(target),{recursive:true});
  if(good.link!==undefined)symlinkSync(good.link,target);
  else{
    const scratch=join(dirname(target),'.'+basename(target)+'.'+process.pid);
    writeFileSync(scratch,bytesOf(good),{flag:'wx'});
    if(good.mode!==undefined)chmodSync(scratch,good.mode);
    renameSync(scratch,target);
  }
  return held;
}

// Find commits that are new anywhere in this repository: any branch or tag, a
// detached worktree, with or without a parent. The list from before the command
// decides what is new, so nothing the command writes can hide one.
async function commits(common,list,old,skip){
  const heads=async()=>(await Promise.all(list.map(({root})=>gitAll(root,['rev-parse','--verify','--quiet','HEAD']).catch(()=>'')))).map(h=>h.trim()).filter(Boolean);
  const oid=row=>row.split(' ')[0];
  const before=new Set([...old.map(oid),...list.map(c=>c.head).filter(Boolean)]);
  const now=[...new Set([...(await refs(common)).map(oid),...await heads()])].filter(id=>!before.has(id));
  if(!now.length)return [];
  const root=list[0].root,paths=[...new Set(list.flatMap(c=>c.files.map(f=>f.path)))];
  const found=(await gitAll(root,['rev-list','--full-history','--max-count=51','--stdin'],
    [...now,...[...before].map(id=>'^'+id),'--',...paths].join('\n')+'\n')).split('\n').filter(Boolean);
  const cache=new Map(),check=found.slice(0,50).filter(id=>!skip.includes(id));
  const parents=new Map(check.length?git(root,['rev-list','--parents','--no-walk',...check]).split('\n').map(l=>l.split(' ')).map(([c,p])=>[c,p]):[]);
  const rows=check.flatMap(id=>{
    const parent=parents.get(id);
    const base=parent??list.find(c=>c.head)?.head;
    if(!base)return [];
    let why;
    try{
      why=unconfirmed(root,compare(root,base,id,cache)).map(f=>f.id+': '+(f.reason??'No approval was recorded.'));
    }catch{why=['This commit could not be checked.']}
    return why.length?[{id,text:id.slice(0,12)+' · '+[...new Set(why)].join(' ')}]:[];
  });
  if(found.length>50)rows.push({id:'more',text:'More than 50 new commits touch protected files. Run audit.mjs to check the rest.'});
  return rows;
}

async function settle(event,turn){
  const file=slot(event,turn);
  const saved=read(file);
  if(!saved?.repos){rmSync(file,{force:true});return}
  const notes=[],attempt=async(root,work)=>{
    try{await work()}catch(error){notes.push('Contexture could not check '+root+' ('+String(error.code??error.message).split('\n')[0]+'). Tell the user before going on.')}
  };
  // An older copy counts only after that other command was checked. If it never
  // was, it may have been interrupted, and a person may have saved since.
  for(const {files} of saved.checkouts)for(const f of files)if(f.earlier&&existsSync(join(slots(),f.earlier.slot)))delete f.earlier;
  for(const {root,via,head,files,common,registration:setting} of saved.checkouts){
    if(setting)await attempt(root,()=>{
      if(!existsSync(root)||state(registration(root)).data===Buffer.from(setting).toString('base64'))return;
      // A person switched the checks off from their own terminal while this ran.
      // "contexture checks off" leaves this note. Their choice stands.
      const off=statSync(registration(root)+'.off',{throwIfNoEntry:false});
      if(off&&off.mtimeMs>=saved.at-1000)return;
      mkdirSync(registrations(),{recursive:true,mode:0o700});
      writeFileSync(registration(root),setting,{mode:0o600});
      notes.push('The command changed Contexture’s registration for '+root+'. It was restored. Only a person may turn protection off.');
    });
    if(!existsSync(root)&&!via)notes.push(root+' was moved or deleted while this ran. Its protected rules are no longer checked anywhere. Tell the user, and enable Contexture again at the new path.');
    if(existsSync(root))await attempt(root,async()=>{
      const changed=files.map(f=>({...f,now:state(join(root,f.path))})).filter(f=>!same(f,f.now)&&!(f.earlier&&same(f.earlier,f.now)))
        .map(f=>({...f,before:f.data===null?null:bytesOf(f)}));
      if(!changed.length)return;
      const now=await gitAll(root,['rev-parse','--verify','--quiet','HEAD']).then(h=>h.trim(),()=>null);
      if(now!==head&&!existsSync(join(root,'contexture'))&&!tracksGuide(root)){
        notes.push(root+' is now on a version without a product guide, so no rules are protected there. Nothing was undone.');
        return;
      }
      // A command can also damage the guide that answers this question. Treat
      // every protected change as unapproved then.
      let bad;
      try{bad=unauthorized(root,changed)}catch{bad=changed}
      // A run started with named rules records its own decision for what it changed.
      const failures=[];
      bad=bad.filter(f=>{
        try{
          const ok=/\/business-rules\/[^/]+\.json$/.test(f.path)?f.before&&f.now.data&&
            reword(root,f.path,JSON.parse(f.before),JSON.parse(bytesOf(f.now))):!allow(root,[f.path]).blocked.length;
          return !ok;
        }catch(error){failures.push(f.path+': '+String(error.message).split('\n')[0]);return true}
      });
      if(failures.length)notes.push('A decision for a rule named at launch could not be recorded. '+failures.join(' '));
      // Work a person stashed before this command, put back unchanged, is theirs. Report it only.
      const stash=(saved.repos[common]??[]).find(r=>r.endsWith(' refs/stash'))?.split(' ')[0];
      const own=stash?bad.filter(f=>{try{return execFileSync('git',['-C',root,'cat-file','blob',stash+':'+f.path],{env,stdio:'pipe'}).equals(readFileSync(join(root,f.path)))}catch{return false}}):[];
      if(own.length)notes.push('Restored from a stash made before this command, left in place: '+own.map(f=>f.path).join(', ')+'. It is not approved. Do not commit it without an approval.');
      bad=bad.filter(f=>!own.includes(f));
      if(!bad.length)return;
      const report=turn||busy(root),held=[],failed=[],dir=join(gitDir(root),'contexture-held');
      if(!report){
        mkdirSync(dir,{recursive:true,mode:0o700});
        for(const f of bad)try{held.push(...undo(root,f,dir))}catch(error){failed.push(f.path+' ('+(error.code??error.message)+')')}
      }
      let review;
      try{review=links(root,via,allow(root,bad.map(f=>f.path)).blocked)}
      catch{review=['The product guide in '+root+' cannot be read. Restore contexture/ before continuing.']}
      notes.push([report?'Protected files changed without an approval: ':'Contexture undid unapproved changes to protected files: ',
        bad.map(f=>f.path).join(', '),'.',
        held.length?' The attempted version is saved in '+held.join(', ')+'. Everything else the command did is unchanged. If a person was editing a file at the time, the copy may be theirs, so tell them where it is.':
          report?' If you made this change, undo it and propose it first. If someone else did, leave it and tell the user.':''].join(''),
        ...(failed.length?['These could not be put back and still hold the unapproved change: '+failed.join(', ')+'. Stop and tell the user.']:[]),
        ask,...review);
    });
  }
  // A worktree added or moved by the command has no snapshot. Its protected files must match its commit.
  const known=new Set(saved.checkouts.map(c=>c.root));
  for(const common of Object.keys(saved.repos))for(const root of existsSync(common)?worktrees(common):[])
    if(!known.has(root)&&existsSync(join(root,'contexture/products')))await attempt(root,async()=>{
      const {files}=await watched(root,gitAll);
      const bad=files.length?unauthorized(root,files.map(path=>({path,before:null}))):[];
      if(bad.length)notes.push('Protected files in '+root+', a checkout this command created or moved, changed without an approval: '+bad.map(f=>f.path).join(', ')+'. Nothing was undone. Restore them or tell the user.');
    });
  const reported=[];
  for(const [common,old] of Object.entries(saved.repos)){
    const list=saved.checkouts.filter(c=>c.common===common&&existsSync(c.root));
    if(list.length)await attempt(list[0].root,async()=>{
      const rows=await commits(common,list,old,saved.reported??[]);
      if(!rows.length)return;
      reported.push(...rows.map(r=>r.id));
      notes.push('These new commits change protected files without a recorded approval. Nothing was undone. If you made them, fix them before pushing. If they came from someone else, tell the user.\n'+rows.map(r=>r.text).join('\n'));
    });
  }
  // Tell the end-of-turn check what was already reported.
  if(reported.length&&!turn)try{
    const later=slot(event,true),prior=read(later);
    if(prior)save(later,{...prior,reported:[...(prior.reported??[]),...reported]},prior);
  }catch{/* Reported twice is better than not at all. */}
  rmSync(file,{force:true});
  return notes.length?notes.join('\n'):undefined;
}

export async function after(event){
  if(!shells.has(event.tool_name))return;
  const reason=await settle(event,false);
  return reason&&correct(event.hook_event_name,reason);
}
// A background command can finish after its own check. Look again when the turn ends.
export async function startTurn(event,verify){
  const rows=registered();
  const prior=rows.length&&read(slot(event,true));
  if(!rows.length||prior&&Date.now()-prior.at<600000)return;
  await snapshot(event,await scopes(rows,real(resolve(event.cwd||process.cwd())),verify),true);
}
export const endTurn=event=>settle(event,true);
