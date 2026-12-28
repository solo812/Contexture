// What an upgrade could not finish by itself: guide files it could not convert, and tasks
// that need a person or an agent. Reported at session start and closed here once checked.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,rmdirSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {read,save,withLock} from './apply.mjs';
import {localJson} from './directory.mjs';
import {guide} from './reference.mjs';
import {pathsOf,ruleLocked} from './signatures.mjs';

export const errorFolder='conversion_errors',releaseName=/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const format='contexture-conversion-error/1',self=fileURLToPath(import.meta.url);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const folders=dir=>lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()?readdirSync(dir,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name):[];
const disk=file=>lstatSync(file,{throwIfNoEntry:false})?.isFile()?readFileSync(file):null;

// One name per file or step, so a second upgrade meets the same problem under the same name.
export const errorId=(file,step)=>{
  const about=file??'step/'+step;
  return about.replace(/^contexture\/(?:products\/)?/,'').replace(/\.json$/,'').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80)+'-'+sha(about).slice(0,8);
};
export function openErrors(data){
  return folders(data).filter(v=>releaseName.test(v)).flatMap(version=>{
    const dir=join(data,version,errorFolder);
    return (folders(join(data,version)).includes(errorFolder)?readdirSync(dir):[]).filter(f=>f.endsWith('.json')).sort().map(name=>{
      const at={at:version,path:'contexture/'+version+'/'+errorFolder+'/'+name};
      try{
        const row=JSON.parse(readFileSync(join(dir,name)));
        if(row?.format!==format||typeof row.id!=='string'||typeof row.reason!=='string'||row.id+'.json'!==name||!releaseName.test(row.from))throw Error();
        return {...row,...at};
      }catch{return {id:name.slice(0,-5),damaged:true,reason:'This error file cannot be read.',todo:'Restore it from Git.',...at}}
    });
  });
}
function prune(data,version){
  for(const dir of [join(data,version,errorFolder),join(data,version)])
    if(lstatSync(dir,{throwIfNoEntry:false})?.isDirectory()&&!readdirSync(dir).length)rmdirSync(dir);
}
// Leave exactly these problems, all under the new version. The folder of an earlier one goes.
// A damaged error file still holds somebody's payload, so it moves along unchanged.
export function saveErrors(data,version,rows){
  const dir=join(data,version,errorFolder),names=new Set();
  if(rows.length)mkdirSync(dir,{recursive:true});
  for(const row of rows){
    const {at,path,damaged,...body}=row,name=row.id+'.json';
    names.add(name);
    const text=damaged?readFileSync(join(data,at,errorFolder,name)):JSON.stringify({format,...body},null,2)+'\n';
    if(disk(join(dir,name))?.equals(Buffer.from(text)))continue;
    writeFileSync(join(dir,name+'.tmp'),text,{flag:'wx'});
    renameSync(join(dir,name+'.tmp'),join(dir,name));
  }
  for(const row of openErrors(data))if(row.at!==version||!names.has(row.id+'.json'))rmSync(join(data,row.path.slice('contexture/'.length)));
  for(const old of folders(data).filter(v=>releaseName.test(v)))prune(data,old);
}

const later=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true})>0;
const gone=record=>!record||/^(retired|archived|draft|deleted)$/i.test(String(record.fields?.Lifecycle??'').trim());
const queueOf=(root,product)=>join(root,'contexture/products',product,'migration-tasks.json');
export function openTasks(root,manifest){
  return manifest.products.flatMap(product=>(read(queueOf(root,product))??[])
    .filter(t=>t.status==='pending'&&!later(t.version,manifest.schemaVersion??'0.14')).map(task=>({product,...task})));
}
const plural=(n,word)=>n.toLocaleString('en-US')+' '+word+(n===1?'':'s');

// Nothing left means no message. A damaged queue is said, never thrown.
export function conversionNotice(root,manifest=localJson(root,'contexture/manifest.json')){
  if(manifest?.format!=='contexture/1')return;
  const user=[],agent=[],run='node "'+self+'"';
  const errors=openErrors(join(root,'contexture'));
  if(errors.length){
    const [first]=errors,where=[...new Set(errors.map(e=>'contexture/'+e.at+'/'+errorFolder+'/'))].join(' and ');
    user.push('Contexture: the last upgrade could not convert '+plural(errors.length,'guide item')+'. '+(errors.length===1?'It is':'They are')+' unchanged and listed in '+where+'. Ask your agent to work through '+(errors.length===1?'it':'them')+'.');
    agent.push('The last upgrade could not convert '+plural(errors.length,'guide item')+', listed in '+where+'. The first is '+(first.file??first.id)+': '+first.reason.replace(/[.!?]?$/,'.')+
      ' Offer the user to work through them. Run '+run+' errors to see each reason and what to do. Correct the live file, then run resolve ID from the same script. That checks for a changed, complete record and removes the problem. Running the upgrade again also converts what it can. Never delete an error file by hand. A protected rule still needs its owner. Commit the folder until it is empty.');
  }
  try{
    const tasks=openTasks(root,manifest);
    if(tasks.length){
      const back=[...new Set(tasks.filter(t=>t.rebuilt).map(t=>t.product))];
      const again=back.length?' The list for '+back.join(' and ')+' was missing, so the upgrade put back '+plural(tasks.filter(t=>t.rebuilt).length,'open task')+'.':'';
      const drafts=tasks.filter(t=>t.proposal).length,by=manifest.products.map(p=>[p,tasks.filter(t=>t.product===p).length]).filter(([,n])=>n).map(([p,n])=>p+' '+n.toLocaleString('en-US')).join(', ');
      user.push('Contexture: '+plural(tasks.length,'upgrade task')+' still open ('+by+').'+(drafts?' '+plural(drafts,'draft')+' waiting for review.':'')+again);
      agent.push(plural(tasks.length,'upgrade task')+' still open ('+by+'). They cover what a script cannot do, such as fresh business wording. Offer to work on them when the user has time. They never block other work. Run '+run+' tasks to list them and complete from the same script to close the ones that are already done. Only if the user asks to keep the current wording, run accept --product NAME --kind business-rule. It closes them all at once except protected rules.'+again);
    }
  }catch(error){
    user.push('Contexture could not read the upgrade tasks ('+String(error.message).split('\n')[0].slice(0,160)+').');
    agent.push('A migration-tasks.json file cannot be read. Restore it from Git and tell the user.');
  }
  return user.length?{user:user.join('\n'),agent:agent.join('\n')}:undefined;
}

export function resolveError(root,id,{checked=false}={}){
  const data=join(root,'contexture'),row=openErrors(data).find(e=>e.id===id);
  if(!row)throw Error('No open conversion error '+id+'. Run errors to list them.');
  if(row.damaged)throw Error(row.path+' cannot be read. Restore it from Git first.');
  if(row.file){
    const bytes=disk(resolve(root,row.file));
    if(!bytes&&!checked)throw Error(row.file+' is gone. If that is intended, repeat with --checked.');
    if(bytes){
      if(row.sha256&&sha(bytes)===row.sha256)throw Error(row.file+' is still exactly what the upgrade could not convert. '+row.todo);
      let value;
      try{value=JSON.parse(bytes)}catch{throw Error(row.file+' is not valid JSON yet.')}
      if(row.record&&value?.id!==row.record)throw Error(row.file+' must keep the ID '+row.record+'.');
      // The parts without which the guide would not read the record at all.
      if(row.product&&(['id','kind'].some(k=>typeof value?.[k]!=='string'||!value[k])||!value.fields||typeof value.fields!=='object'))
        throw Error(row.file+' is not a complete guide record yet. It needs an ID, a kind and its fields.');
    }
  }else if(!checked)throw Error('This problem has no single file to check. Do what it says, then repeat with --checked. '+row.todo);
  rmSync(join(root,row.path));
  prune(data,row.at);
  return {resolved:id,left:openErrors(data).length};
}

// Close only what the saved guide proves. A record that no longer exists needs no wording.
export function completeTasks(root,manifest,id){
  const closed=[],open=[];
  for(const product of manifest.products){
    const file=queueOf(root,product),tasks=read(file)??[];
    const mine=openTasks(root,{...manifest,products:[product]}).filter(t=>!id||t.id===id);
    if(!mine.length)continue;
    const records=new Map(guide(root,product).records.map(r=>[r.id,r])),done=new Map();
    for(const task of mine){
      const record=records.get(task.entity),value=record?.[task.field]??record?.fields?.[task.field];
      if(task.action==='organize-feature-folders'){open.push({id:task.id,why:'The next refresh closes this after it builds the folders.'});continue}
      if(gone(record))done.set(task.id,'The record is no longer active.');
      else if(task.action==='drop-and-regenerate')open.push({id:task.id,why:'Save the new wording, then close it with document-product.mjs --verify-regeneration.'});
      else if(value!=null&&value!=='')done.set(task.id,'The field is filled in.');
      else open.push({id:task.id,why:task.entity+' still has no '+task.field+'.'});
    }
    if(done.size)save(file,tasks.map(t=>done.has(t.id)&&t.status==='pending'?{...t,status:'completed',closed:done.get(t.id)}:t),tasks);
    closed.push(...[...done].map(([task,why])=>({id:task,why})));
  }
  if(id&&!closed.length&&!open.length)throw Error('No open upgrade task '+id);
  if(id&&open.length)throw Error(open[0].why);
  return {closed:closed.length,open:open.length,...(id?{}:{tasks:closed})};
}

// A person may decide that the wording is good as it is. Only an open rewrite can be accepted
// this way. The decision is kept in the list, so a later upgrade does not ask again.
export function acceptWording(root,manifest,{product,kind},{by,at=new Date().toISOString()}){
  if(!manifest.products.includes(product)||!/^[a-z][a-z0-9-]*$/.test(kind??''))throw Error('Name one product and one kind, for example accept --product '+manifest.products[0]+' --kind business-rule.');
  if(!by)throw Error('Git has no user.email here, so nobody can be named for this decision. Set it, then try again.');
  const file=queueOf(root,product),tasks=read(file)??[],locks=read(join(root,'contexture/products',product,'index.json'))?.rule_locks;
  const records=new Map(guide(root,product).records.map(r=>[r.id,r])),taken=new Set(),skipped=[];
  const held=record=>{
    if(record.kind!=='business-rule')return false;
    // Protection that cannot be read counts as protection.
    try{return ruleLocked(record,locks?.[record.id])||pathsOf(record).length>0}catch{return true}
  };
  for(const task of openTasks(root,{...manifest,products:[product]}).filter(t=>t.entity.startsWith(kind+':'))){
    const record=records.get(task.entity);
    const why=task.action!=='drop-and-regenerate'?'Something is missing here, so there is no wording to accept.':
      gone(record)?'The record is no longer active. Run complete.':
      held(record)?'This rule is protected. Its owner decides on it.':
      task.fields.some(f=>typeof record.fields[f]!=='string'||!record.fields[f].trim())?'A field this task names is empty.':null;
    if(why)skipped.push({id:task.id,entity:task.entity,why});else taken.add(task.id);
  }
  if(taken.size)save(file,tasks.map(t=>taken.has(t.id)&&t.status==='pending'?{...t,status:'completed',closed:'The existing wording was accepted in bulk.',accepted:{by,at,bulk:true}}:t),tasks);
  return {product,kind,accepted:taken.size,by,skipped,open:openTasks(root,manifest).length};
}

function main(){
  const {values,positionals:[action,id]}=parseArgs({allowPositionals:true,options:{checked:{type:'boolean'},product:{type:'string'},kind:{type:'string'},offset:{type:'string'}}});
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd());
  const manifest=localJson(root,'contexture/manifest.json');
  if(manifest?.format!=='contexture/1')throw Error('Open a checkout with contexture/manifest.json.');
  if(action==='errors')return openErrors(join(root,'contexture')).map(({payload,sha256,format,at,...row})=>row);
  if(action==='resolve'&&id)return withLock(root,()=>resolveError(root,id,values),'resolve conversion error');
  if(action==='complete')return withLock(root,()=>completeTasks(root,manifest,id),'complete upgrade tasks');
  if(action==='accept'){
    // Git and coding agents set these for their hooks. No hook may take this decision.
    if(['GIT_INDEX_FILE','GIT_DIR','CLAUDE_PROJECT_DIR','GEMINI_PROJECT_DIR'].some(name=>process.env[name]))throw Error('A hook cannot accept wording. Run this yourself.');
    let by='';
    try{by=execFileSync('git',['-C',root,'config','user.email'],{encoding:'utf8'}).trim()}catch{/* Reported below. */}
    return withLock(root,()=>acceptWording(root,manifest,values,{by}),'accept existing wording');
  }
  if(action==='tasks'){
    const rows=openTasks(root,manifest).filter(t=>!values.product||t.product===values.product),offset=Number(values.offset??0);
    if(!Number.isSafeInteger(offset)||offset<0)throw Error('Invalid offset');
    return {open:rows.length,tasks:rows.slice(offset,offset+20),...(offset+20<rows.length?{next:offset+20}:{})};
  }
  throw Error('Use errors, resolve ID [--checked], tasks [--product NAME] [--offset N], complete [ID] or accept --product NAME --kind KIND.');
}
if(process.argv[1]&&lstatSync(process.argv[1],{throwIfNoEntry:false})&&realpathSync(process.argv[1])===realpathSync(self)){
  try{console.log(JSON.stringify(main(),null,2))}
  catch(error){console.error(error.message);process.exitCode=1}
}
