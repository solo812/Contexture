// A run with nobody at the screen, such as an agent in a pipeline. The person or
// pipeline that starts the run names the protected rules it may change. That list
// is an environment variable of the coding client. The client starts the hooks, so
// they read the list from there. An agent's own commands run below the client and
// cannot change it.
import {execFileSync,spawn} from 'node:child_process';
import {existsSync,mkdirSync,readFileSync,realpathSync} from 'node:fs';
import {constants,homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {isDeepStrictEqual,parseArgs} from 'node:util';
import {read,save,sha,withLock} from './apply.mjs';
import {parse} from './commands.mjs';
import {guard} from './protection.mjs';
import {digest,honest,pathsOf,ruleLocked} from './signatures.mjs';

const rulesKey='CONTEXTURE_ALLOW_PROTECTED',reasonKey='CONTEXTURE_ALLOW_REASON';
const identity='named at launch, nobody at the screen';
// Which config files Git reads stays as given. Everything else about the repository comes from root.
const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_')||/^GIT_CONFIG_(?:GLOBAL|NOSYSTEM)$/.test(k))),...honest};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{env,stdio:['ignore','pipe','ignore'],maxBuffer:512*1024*1024});
const ruleFile=/^contexture\/products\/([a-z0-9-]+)\/business-rules\/([A-Za-z0-9_-]+)\.json$/;
const fileOf=(product,id)=>'contexture/products/'+product+'/business-rules/'+id.slice(14)+'.json';
const lines=value=>String(value??'').split('\n').map(v=>v.trim()).filter(Boolean);
const list=text=>String(text??'').split(/[,\n]/).map(v=>v.trim()).filter(Boolean);
const line=text=>String(text??'').replace(/[\x00-\x1f\x7f]+/g,' ').trim();

/** Set at launch, even when it names no rule. */
export const launched=(vars=process.env)=>vars[rulesKey]!==undefined;

/** Who works in this checkout, as Git knows them. A build may only set the author variables. */
export function gitPerson(root,vars=process.env){
  const config=key=>{try{return git(root,'config','--get',key).toString().trim()}catch{return ''}};
  const email=config('user.email')||(vars.GIT_AUTHOR_EMAIL??'').trim();
  if(!/^[^\s@]+@[^\s@]+$/.test(email)||email.length>254)return null;
  const name=line(config('user.name')||vars.GIT_AUTHOR_NAME).slice(0,120);
  return {email,...(name?{name}:{})};
}

// What someone changed in a rule's own record: one field, or more than one decision can hold.
export function reworded(old,now){
  const plain=({version,history,evidence,...r})=>({...r,evidence:evidence?.map(({sha256,...e})=>e)});
  if(isDeepStrictEqual(plain(old),plain(now)))return null;
  const changed=[...new Set([...Object.keys(old.fields??{}),...Object.keys(now.fields??{})])].filter(k=>old.fields?.[k]!==now.fields?.[k]);
  const field=changed[0]??(old.summary!==now.summary?old.summary_field:old.title!==now.title?old.title_field:null);
  if(changed.length>1||!field)return {many:true};
  const value=changed.length?now.fields[field]??'':field===old.summary_field?now.summary:now.title;
  // A half-finished edit, such as a new summary beside the old field, still means one new text.
  if(typeof value!=='string'||field===old.summary_field&&now.summary!==old.summary&&now.summary!==value)return {many:true};
  return {field,value};
}

// Match each name to exactly one protected rule. Say which ones do not match.
function match(root,text){
  const products=read(join(root,'contexture/manifest.json'))?.products??[],named=new Set(),problems=[];
  for(const name of list(text)){
    const [,scope,key]=/^(?:([a-z0-9-]+)\/)?(?:business-rule:)?([A-Za-z0-9_-]+)$/.exec(name)??[];
    const found=key?products.filter(p=>(!scope||p===scope)&&existsSync(join(root,fileOf(p,'business-rule:'+key)))):[];
    if(!found.length)problems.push('There is no rule '+name+' here.');
    else if(found.length>1)problems.push('More than one product has '+name+'. Write '+found.map(p=>p+'/business-rule:'+key).join(' or ')+'.');
    else named.add(found[0]+' business-rule:'+key);
  }
  return {named,problems};
}
export function isNamed(root,row,vars=process.env){
  return launched(vars)&&match(root,vars[rulesKey]).named.has(row.product+' '+row.id);
}

/** What an agent does with a rule that this run may not change. */
export const unnamed='Nobody is at the screen in this run, and it was not started with permission to change this rule. Leave these files as they are. '+
  'Record the change you would make with agent.mjs protect --product PRODUCT --input FILE so the owner can decide later, then carry on with the rest of the work. '+
  'If Contexture is not running here, list the proposal in your final answer instead.';

// These match `settled` and `privateReviews` in protection.mjs, which judges
// what is written here. The test for this file fails if they differ.
const settled=record=>Array.isArray(record?.evidence)?{...record,evidence:record.evidence.map(({sha256,...e})=>e)}:record;
function privateFile(root,repo,product){
  const key=sha(root).slice(0,24),config=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const state=process.env.CONTEXTURE_STATE_DIR||read(join(config,'hosting',key+'.json'))?.state||join(config,'state');
  return join(state,sha('/api/v1/workspaces/'+repo+'/local-'+key+'/'+product),'private.json');
}

// These fields say who may see a rule and what it protects. They stay with a person.
const kept=new Set(['Protected paths','Implemented in','Related records','Access','Source access','Studio schema','Approved by','Lifecycle','Candidate decisions','Rule mapping status']);

// Write the same decision the service writes: an entry in the rule's own history,
// which Git keeps, and a private receipt that opens its files until the change is committed.
function record(root,{product,id},change,reason){
  const config=read(join(root,'contexture/manifest.json')),file=join(root,fileOf(product,id)),disk=read(file),rule=change?.from??disk;
  const person=gitPerson(root);
  if(!person)throw Error('Set git config user.email for this checkout. The decision is recorded under that address.');
  if(!reason)throw Error('The run was started without '+reasonKey+'. Whoever starts it has to give the reason.');
  const field=change?.field??rule.summary_field,previous=rule.fields?.[field]??'',value=change?.value??previous;
  if(!field||!value.trim()||change&&(kept.has(field)||!rule.editable?.includes(field)||rule.fields['Studio schema']==='1'))
    throw Error((field||'This part of the rule')+' can only be changed by a person in Contexture.');
  const now=new Date(),at=now.toISOString();
  const implications='Nobody was at the screen. The person or pipeline that started the run named this rule and gave the reason. Check the change when you review the commit.';
  const base_digest=digest(rule),paths=pathsOf(rule);
  const store=privateFile(root,config.repo,product),state=read(store),rows=structuredClone(state?.protections?.[id]??[]);
  if(rows.at(-1)?.state==='pending')rows.at(-1).state='superseded';
  const row={revision:rows.length+1,state:'approved',author:'Agent',created_at:at,field,before:previous,after:value,reason,implications,paths,
    open:lines(rule.fields['Protected paths']).filter(p=>p[0]==='!').map(p=>p.slice(1).trim()),related:[],base_digest};
  row.snapshot=digest([config.repo,product,id,base_digest]);
  row.fingerprint=digest(row);
  const next=structuredClone(rule);
  next.fields[field]=value;
  if(rule.summary_field===field)next.summary=value;
  if(rule.title_field===field)next.title=value;
  next.version=(rule.version??0)+1;
  const actor=person.name??person.email;
  next.history=[{action:'approved',actor,at,base_digest,email:person.email,field,fingerprint:row.fingerprint,identity,implications,previous,reason,review_revision:row.revision,value},...rule.history??[]];
  const sources={};
  for(const path of paths){
    // A file that is not committed yet is recorded without a version.
    try{sources[path]=sha(git(root,'cat-file','blob','HEAD:'+path))}catch{/* New file. */}
  }
  Object.assign(row,{reviewer:actor,email:person.email,identity,note:reason,reviewed_at:at,sources,
    prior_digest:digest(settled(rule)),accepted_digest:digest(settled(next))});
  save(file,next,disk);
  // An owner's lock follows the record it covers.
  const index=join(root,'contexture/products/'+product+'/index.json'),meta=read(index),lock=meta?.rule_locks?.[id];
  if(lock?.digest)save(index,{...meta,rule_locks:{...meta.rule_locks,[id]:{...lock,digest:digest(next)}}},meta);
  save(store,{...state,protections:{...state?.protections,[id]:[...rows,row]}},state);
}

const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
// Two tool calls can reach the same rule together. Take turns and look again.
function inTurn(root,product,work){
  const folder=dirname(privateFile(root,read(join(root,'contexture/manifest.json')).repo,product));
  mkdirSync(folder,{recursive:true,mode:0o700});
  for(let i=0;;i++)try{return withLock(root,work,'record a decision',folder)}
  catch(error){if(i>=60||!error.message.startsWith('Another Contexture writer'))throw error;pause(50)}
}

/**
 * Record a decision for each rule behind these files, when the launch named every one of them.
 * Returns the rows that still block and, if a decision could not be recorded, why.
 */
export function allow(root,paths,vars=process.env){
  let blocked=guard(root,paths);
  if(!blocked.length||!launched(vars))return {blocked};
  const {named,problems}=match(root,vars[rulesKey]),waiting=row=>!named.has(row.product+' '+row.id);
  if(blocked.some(waiting))return {blocked:blocked.filter(waiting),why:[unnamed,...problems].join('\n')};
  const reason=line(vars[reasonKey]).slice(0,2000);
  try{
    // A decision on one rule can touch what a linked rule was judged by, so look twice.
    for(let round=0;round<2&&blocked.length;round++){
      for(const row of blocked)if(row.state!=='review-only')inTurn(root,row.product,()=>{
        if(guard(root,paths).some(b=>b.product===row.product&&b.id===row.id&&b.state!=='review-only'))record(root,row,undefined,reason);
      });
      blocked=guard(root,paths);
    }
    return {blocked};
  }catch(error){return {blocked,why:'This rule was named at launch, but the decision could not be recorded. '+error.message}}
}

/** Record new wording for a named rule. from is the record before the edit. */
export function reword(root,path,from,now,vars=process.env){
  const [,product,key]=ruleFile.exec(path)??[],id='business-rule:'+key;
  if(!product||!from||!now||now.id!==from.id||!isNamed(root,{product,id},vars))return false;
  const change=reworded(from,now);
  if(!change)return false;
  if(change.many)throw Error('Change one part of a rule at a time. Version, history and links follow by themselves.');
  inTurn(root,product,()=>record(root,{product,id},{...change,from},line(vars[reasonKey]).slice(0,2000)));
  return true;
}

// The text a rule file would have after a direct edit, or null when the tool does not say.
function edited(input,text){
  if(typeof input?.content==='string')return input.content;
  for(const step of Array.isArray(input?.edits)?input.edits:[input]){
    const {old_string:a,new_string:b,replace_all}=step??{};
    if(typeof a!=='string'||typeof b!=='string'||!a||!text.includes(a))return null;
    text=replace_all?text.replaceAll(a,()=>b):text.replace(a,()=>b);
  }
  return text;
}
/**
 * A direct edit to the record of a named rule. The decision holds the new wording and is
 * written here, so the tool's own write is not needed. Returns what to tell the agent.
 */
export function rewordEdit(root,path,input,vars=process.env){
  const file=join(root,path);
  let now;
  try{now=JSON.parse(edited(input,readFileSync(file,'utf8'))??'')}
  catch{return 'This rule was named at launch, but this edit does not give its new text. Change one field of '+path+' with a shell command instead. Contexture records the decision when the command ends.'}
  try{
    return reword(root,path,read(file),now,vars)?'Done. This rule was named when the run was started, so Contexture saved the new wording in '+path+' with the decision. Do not edit that file again. Carry on with the code it describes.':
      'The wording of this rule is already as you want it. Carry on with the code it describes.';
  }catch(error){return error.message}
}

export const refusal='Only the person or pipeline that starts a run can name the protected rules it may change. Do not set '+rulesKey+' or use run --allow-protected from inside a session. '+
  'Record a proposal with agent.mjs protect --product PRODUCT --input FILE and carry on with other work.';
const sets=/CONTEXTURE_ALLOW_(?:PROTECTED|REASON)["'\]]*\s*[=:](?!=)/i;
const reads=new Set(['echo','printf','grep','egrep','rg','git','gh','cat','head','tail','sed','awk','jq','diff']);
const interpreter=/(?:^|[;&|\s/])(?:python[\d.]*|node|deno|bun|ruby|perl|php|(?:ba|z|da|k)?sh)\b[^\n]*<<[^\n]*\n/;
function names(text,depth=0){
  if(interpreter.test(text)&&sets.test(text))return true;
  if(/\$env:CONTEXTURE_ALLOW_\w+\s*=|(?:Set-Item|New-Item|SetEnvironmentVariable)[^\n;]*CONTEXTURE_ALLOW_/i.test(text))return true;
  for(const words of parse(text)){
    if(typeof words==='string')continue;
    let i=0;
    for(;i<words.length&&/^\w+=/.test(words[i]??'');i++)if(sets.test(words[i]))return true;
    const [head,...rest]=words.slice(i),name=String(head??'').split(/[\\/]/).at(-1);
    if(reads.has(name))continue;
    if(rest.some(w=>w&&sets.test(w))||name==='setx'&&rest.some(w=>/^CONTEXTURE_ALLOW_/i.test(w??'')))return true;
    if(rest.some((w,at)=>/(?:^|[\\/])agent\.mjs$/.test(w??'')&&rest.slice(at+1).some(v=>v?.startsWith('--allow-protected'))))return true;
    const flag=rest.findIndex(w=>/^-[a-z]*c$/.test(w??'')),script=flag>=0&&rest[flag+1];
    if(depth<3&&script&&/^(?:(?:ba|z|da|k)?sh|env|sudo|exec|nohup|time)$/.test(name)&&names(script,depth+1))return true;
    if(depth<3&&name==='eval'&&names(rest.filter(Boolean).join(' '),depth+1))return true;
  }
  return false;
}
/** A command that would name rules for a run it starts. */
export function namesRules(input){
  const raw=input?.command??input?.cmd;
  const text=Array.isArray(raw)?raw.map(w=>"'"+String(w).replaceAll("'","'\\''")+"'").join(' '):raw;
  return typeof text==='string'&&names(text);
}
/** The settings of a coding client can hold variables too. */
export const inSettings=(path,input)=>/(?:^|[\\/])\.(?:claude|codex|gemini)[\\/][^\\/]+$/.test(path)&&/CONTEXTURE_ALLOW_(?:PROTECTED|REASON)/.test(JSON.stringify(input??''));

const usage='Use: node agent.mjs run --allow-protected business-rule:KEY --reason "why" -- COMMAND ...';
/** Start a coding client with the rules it may change. Resolves to its exit code. */
export async function run(argv,vars=process.env){
  const cut=argv.indexOf('--'),[command,...args]=cut<0?[]:argv.slice(cut+1);
  if(!command)throw Error('Say which command to start after --. '+usage);
  // The clients mark the commands they run for an agent.
  if(vars.CLAUDECODE||vars.CODEX_SANDBOX||vars.CODEX_THREAD_ID||vars.GEMINI_CLI)throw Error(refusal);
  const {values}=parseArgs({args:argv.slice(0,cut),options:{'allow-protected':{type:'string',multiple:true},reason:{type:'string'}}});
  const rules=(values['allow-protected']??[]).flatMap(list),reason=line(values.reason);
  if(rules.length){
    let root;
    try{root=realpathSync(git(process.cwd(),'rev-parse','--show-toplevel').toString().trim())}catch{throw Error('Start this inside the Git checkout that holds the rules.')}
    const {named,problems}=match(root,rules.join(','));
    for(const row of named){
      const [product,id]=row.split(' ');
      const rule=read(join(root,fileOf(product,id))),lock=read(join(root,'contexture/products/'+product+'/index.json'))?.rule_locks?.[id];
      if(!pathsOf(rule).length&&!ruleLocked(rule,lock))problems.push(id+' is not protected, so it does not need to be named.');
    }
    if(problems.length)throw Error(problems.join('\n'));
    if(!reason||reason.length>2000)throw Error('Add --reason with up to 2000 characters. It is kept in the history of each rule that changes.');
    if(!gitPerson(root,vars))throw Error('Set git config user.email first. The decision is recorded under that address.');
  }
  const child=spawn(command,args,{stdio:'inherit',env:{...vars,[rulesKey]:rules.join(','),[reasonKey]:reason}});
  const pass=signal=>child.kill(signal);
  process.on('SIGINT',pass);process.on('SIGTERM',pass);
  return new Promise((done,fail)=>{
    child.once('error',error=>fail(Error('Could not start '+command+' ('+(error.code??error.message)+').')));
    child.once('close',(code,signal)=>done(code??128+(constants.signals[signal]??0)));
  });
}
