import {createHash,randomUUID} from 'node:crypto';
import {constants,cpSync,existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,renameSync,rmSync,rmdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';

export const read=file=>JSON.parse(readFileSync(file,'utf8'));
export const hash=value=>createHash('sha256').update(value).digest('hex');
export function save(file,value){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
  renameSync(tmp,file);
}
function digest(path){
  const info=lstatSync(path,{throwIfNoEntry:false});
  if(!info)return null;
  if(info.isFile())return hash(readFileSync(path));
  if(!info.isDirectory())throw Error('Unexpected link or special file '+path);
  return hash(JSON.stringify(readdirSync(path).sort().map(name=>[name,digest(join(path,name))])));
}
export function scopeDirectory(state,repo,worktree,product){
  return join(state,hash('/api/v1/workspaces/'+repo+'/'+worktree+'/'+product));
}
// Names an upgrade adds come last, so the numbered copies of older snapshots keep their meaning.
function locations({data,state,worktree},manifest,names=[]){
  if(lstatSync(data,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Unexpected handbook link');
  return ['manifest.json','config.json','products','inspector','tasks'].map(name=>join(data,name))
    .concat(manifest.products.map(product=>scopeDirectory(state,manifest.repo,worktree,product)))
    .concat(names.map(name=>join(data,name)));
}
export function snapshot(options,manifest){
  const {backup,worktree,names=[]}=options;
  const paths=locations(options,manifest,names);
  mkdirSync(backup,{mode:0o700});
  const digests=paths.map((path,i)=>{
    const before=digest(path);
    const copy=join(backup,String(i));
    // On file systems that support it, a backup shares disk space until something changes.
    if(before!==null)cpSync(path,copy,{recursive:true,mode:constants.COPYFILE_FICLONE});
    if(digest(copy)!==before||digest(path)!==before)throw Error('Concurrent change during backup');
    return before;
  });
  save(join(backup,'snapshot.json'),{worktree,repo:manifest.repo,products:manifest.products,names,
    version:manifest.schemaVersion??'0.14',created:new Date().toISOString(),digests});
  const lock=join(dirname(backup),'install.lock');
  if(existsSync(lock))save(join(lock,'snapshot.json'),{backup});
  return ()=>restoreSnapshot(options);
}
// Take one file out of every saved snapshot of a checkout. Restoring one later leaves that
// file out and still verifies the rest.
export function forget(base,name){
  for(const entry of existsSync(base)?readdirSync(base,{withFileTypes:true}).filter(e=>e.isDirectory()):[]){
    const backup=join(base,entry.name),file=join(backup,'snapshot.json');
    if(!existsSync(file))continue;
    const meta=read(file),at=(meta.names??[]).indexOf(name);
    if(at<0)continue;
    const i=meta.digests.length-meta.names.length+at;
    if(meta.digests[i]===null)continue;
    rmSync(join(backup,String(i)),{recursive:true,force:true});
    meta.digests[i]=null;
    save(file,meta);
  }
}
export function restoreSnapshot(options){
  const {backup,worktree}=options;
  const meta=read(join(backup,'snapshot.json'));
  const paths=locations(options,meta,meta.names);
  if(meta.worktree!==worktree||paths.length!==meta.digests.length||
    paths.some((_,i)=>digest(join(backup,String(i)))!==meta.digests[i]))
    throw Error('Snapshot belongs to another checkout or failed integrity verification');
  paths.forEach((path,i)=>{
    rmSync(path,{recursive:true,force:true});
    const original=join(backup,String(i));
    if(existsSync(original))cpSync(original,path,{recursive:true});
  });
  // The folder of a release that only ever held conversion errors goes with them.
  for(const name of meta.names??[])if(name.includes('/')){
    const parent=dirname(join(options.data,name));
    if(existsSync(parent)&&!readdirSync(parent).length)rmdirSync(parent);
  }
  return meta;
}

export async function locked(base,action,{recover=false}={}){
  mkdirSync(base,{recursive:true,mode:0o700});
  const lock=join(base,'install.lock');
  try{mkdirSync(lock)}catch(error){
    if(error.code!=='EEXIST')throw error;
    const owner=read(join(lock,'owner.json'));
    let abandoned=false;
    if(recover&&Number.isSafeInteger(owner.pid)&&owner.pid>0){
      try{process.kill(owner.pid,0)}catch(check){abandoned=check.code==='ESRCH'}
    }
    if(!abandoned)throw Error('Installation locked by PID '+owner.pid+'. Inspect '+lock+' before restoring');
    renameSync(lock,join(base,'interrupted-'+randomUUID()));
    mkdirSync(lock);
  }
  try{
    save(join(lock,'owner.json'),{pid:process.pid,started:new Date().toISOString()});
    return await action();
  }finally{rmSync(lock,{recursive:true})}
}
