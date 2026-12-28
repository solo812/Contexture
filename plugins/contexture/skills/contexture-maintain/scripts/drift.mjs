// A disposable per-worktree cache for working-copy discovery only. Never
// consult it for approvals, evidence confirmation, apply or staged checks.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {parseArgs} from 'node:util';
import {pathToFileURL} from 'node:url';
import {digestOf,diskBytes,sha} from './apply.mjs';
import {directory,fileChanges,guideRecords,localJson,mappedPaths} from './directory.mjs';
import {readReference} from './reference.mjs';
import {honest} from './signatures.mjs';

const layers=['frontend','backend','tests','documentation'];
const folder=product=>'contexture/products/'+product+'/';
// The digest of the last generated source lists. A refresh of the working tree does not save it.
export function savedFingerprint(root,product){
  const index=localJson(root,folder(product)+'index.json');
  if(!index||index.fingerprint!==undefined)return index?.fingerprint;
  const saved=Object.fromEntries(layers.map(layer=>[layer,localJson(root,folder(product)+layer+'.json')]));
  return layers.every(layer=>Array.isArray(saved[layer]))?digestOf(saved):undefined;
}

function stamp(file){
  const s=lstatSync(file,{bigint:true,throwIfNoEntry:false});
  if(!s?.isFile()||s.size>512*1024||realpathSync.native(file)!==file)return;
  return [s.dev,s.ino,s.size,s.mtimeNs,s.ctimeNs].join(':');
}

export function workingState(root,manifest,products,{full=process.env.CONTEXTURE_FULL_SCAN==='1'}={}){
  const dir=execFileSync('git',['-C',root,'rev-parse','--absolute-git-dir'],{encoding:'utf8'}).trimEnd();
  const file=join(dir,'contexture-file-hashes-v1.json');
  const stats={hashed:0,reused:0};
  let prior={};
  try{
    if(lstatSync(file,{throwIfNoEntry:false})?.isFile()){
      const cache=JSON.parse(readFileSync(file,'utf8'));
      if(cache.root===root&&cache.files&&cache.checksum===digestOf(cache.files))prior=cache.files;
    }
  }catch{} // A missing or damaged cache costs a fresh read.
  const files=Object.create(null);
  function workingDigest(path){
    if(files[path])return files[path].digest;
    const absolute=join(root,path);
    const key=stamp(absolute);
    if(!key)return;
    const old=prior[path];
    if(!full&&old?.key===key&&/^[a-f0-9]{64}$/.test(old.digest)){
      stats.reused++;
      files[path]=old;
      return old.digest;
    }
    const bytes=diskBytes(root,path);
    if(key!==stamp(absolute))throw Error('File changed during the scan. Retry the working tree check.');
    if(!bytes||bytes.includes(0))return;
    stats.hashed++;
    const digest=sha(bytes);
    files[path]={key,digest};
    return digest;
  }
  const snapshots=Object.fromEntries(products.map(product=>
    [product,directory(root,manifest,product,true,{workingDigest})]));
  // A scoped check should not evict shared or unrelated product entries.
  const partial=products.length!==manifest.products.length;
  if(stats.hashed||(!partial&&stats.reused!==Object.keys(prior).length)){
    const temp=file+'.'+randomUUID();
    try{
      const entries=partial?{...prior,...files}:files;
      const checksum=digestOf(entries);
      if(checksum!==digestOf(prior)){
        writeFileSync(temp,JSON.stringify({root,files:entries,checksum}),{flag:'wx',mode:0o600});
        renameSync(temp,file);
      }
    }catch{rmSync(temp,{force:true});stats.cacheSaved=false}
  }
  return {snapshots,stats};
}

// Say what a stale claim was checked against and what changed since. The stored
// digest identifies the reviewed bytes, so the commit that held them is a fact
// and not a guess. Read history only. Commit subjects are left out as untrusted text.
const HISTORY=200;
export function evidenceHistory(root){
  const git=(...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],
    {stdio:'pipe',maxBuffer:32*1024*1024,env:{...process.env,...honest}});
  const paths=new Map(),found=new Map();
  // Git can check a file out with CRLF line ends, so its bytes on disk differ from the stored ones.
  const forms=bytes=>[sha(bytes),...(bytes.includes(10)&&!bytes.includes('\r\n')&&!bytes.includes(0)?[sha(Buffer.from(bytes.toString('latin1').replaceAll('\n','\r\n'),'latin1'))]:[])];
  // Read several versions in one process. A version without the file has no forms.
  function versions(commits,path){
    const out=[];
    const data=execFileSync('git',['--literal-pathspecs','-C',root,'cat-file','--batch'],{stdio:'pipe',maxBuffer:256*1024*1024,
      env:{...process.env,...honest},input:commits.map(c=>c+':'+path+'\n').join('')});
    for(let at=0;out.length<commits.length&&at<data.length;){
      const end=data.indexOf(10,at),size=/^[0-9a-f]+ blob (\d+)$/.exec(data.toString('utf8',at,end))?.[1];
      at=end+1;
      if(size===undefined){out.push([]);continue}
      out.push(forms(data.subarray(at,at+Number(size))));
      at+=Number(size)+1;
    }
    return out;
  }
  const list=(path,...range)=>git('log','-'+HISTORY,'--no-show-signature','--full-history','--format=%H %cI',...range,'--',path)
    .toString().split('\n').filter(Boolean).map(row=>{const [commit,date]=row.split(' ');return {commit,date}});
  function log(path){
    if(!paths.has(path)){
      let rows=[],edited=true;
      try{rows=list(path,'HEAD')}catch{} // No commit yet.
      if(rows.length)try{git('diff','--quiet','--no-ext-diff','--no-textconv','HEAD','--',path);edited=false}catch{}
      paths.set(path,{rows,edited});
    }
    return paths.get(path);
  }
  return (path,reviewed,current)=>{
    const key=JSON.stringify([path,reviewed,current??null]);
    if(found.has(key))return found.get(key);
    const {rows,edited}=log(path);
    let at=-1;
    for(let i=0;at<0&&i<rows.length;i+=20){
      const some=rows.slice(i,i+20);
      if(!some[0].shas)try{versions(some.map(r=>r.commit),path).forEach((shas,n)=>{some[n].shas=shas})}catch{}
      const n=some.findIndex(row=>row.shas?.includes(reviewed));
      if(n>=0)at=i+n;
    }
    const pick=({commit,date})=>({commit,date});
    const result={reason:current?'changed':'missing',reviewed:at<0?null:pick(rows[at]),changedBy:[]};
    if(at>=0)result.changedBy=list(path,rows[at].commit+'..HEAD');
    if(edited)result.uncommitted=true;
    if(at>=0&&current)try{
      const [added,removed]=git('diff','--no-ext-diff','--no-textconv','--numstat',rows[at].commit,'--',path).toString().split('\t').map(Number);
      if(Number.isInteger(added)&&Number.isInteger(removed))result.lines={added,removed};
    }catch{}
    found.set(key,result);
    return result;
  };
}

// Compare a manual save with the last generated inventory, even if it
// predates the current coding turn. An index refresh cannot certify evidence.
export function drift(root,{product,full}={}){
  root=realpathSync(root);
  const manifest=localJson(root,'contexture/manifest.json');
  const products=product===undefined?manifest?.products:[product];
  if(manifest?.format!=='contexture/1'||!Array.isArray(products)||!products.length||
      !products.every(p=>/^[a-z0-9][a-z0-9-]*$/.test(p)&&manifest.products.includes(p)&&
        manifest.roots?.[p]?.length&&manifest.roots[p].every(r=>r==='.'||/^[\w-]+(?:\/[\w-]+)*$/.test(r))))
    throw Error('Select an applied checkout and registered product with valid source roots.');
  const {snapshots,stats}=workingState(root,manifest,products,{full});
  const explain=evidenceHistory(root);
  const reports=products.map(product=>{
    const current=snapshots[product];
    const saved=Object.fromEntries(layers.map(layer=>[layer,localJson(root,folder(product)+layer+'.json')]));
    const fingerprint=savedFingerprint(root,product);
    if(layers.some(layer=>!Array.isArray(saved[layer]))||digestOf(saved)!==fingerprint)
      throw Error('Missing or inconsistent source index for '+product+'. Inspect the guide and refresh the product.');
    const inputs=Object.fromEntries(Object.values(saved).flat().map(f=>[f.path,f.digest]));
    const edits=fileChanges(product,{inputs,fingerprint},current);
    const staleEvidence=[],records=new Map([...edits.keys()].map(path=>[path,new Set()]));
    const reference=edits.size?readReference(join(root,folder(product)),product):null;
    const match=record=>{
      for(const path of mappedPaths(record,reference))records.get(path)?.add(record.id);
    };
    for(const {record} of guideRecords(root,product)){
      if(edits.size)match(record);
      for(const {path,sha256} of record.evidence??[]){
        if(!current.inputs[path]||current.inputs[path]!==sha256)
          staleEvidence.push(current.inputs[path]||inputs[path]?
            {id:record.id,path,...explain(path,sha256,current.inputs[path])}:{id:record.id,unavailable:true});
      }
    }
    if(edits.size){
      for(const record of reference?.records??[])match(record);
      for(const page of current.pages)for(const [path,ids] of records){
        if(page.paths.some(p=>p.endsWith('/')?path.startsWith(p):p===path))ids.add(page.review.id);
      }
    }
    const changes=[...edits].map(([path,{change}])=>({path,change,records:[...records.get(path)].sort()}));
    const stalePages=current.pages.filter(p=>p.review.stale).map(p=>({id:p.review.id,route:p.route}));
    return {product,files:Object.keys(current.inputs).length,changes,staleEvidence,stalePages};
  });
  return {stats,products:reports,blocked:reports.some(r=>r.changes.length||r.staleEvidence.length||r.stalePages.length)};
}

// The same report as handbook.mjs drift. A silent exit 0 here would read as a pass.
if(process.argv[1]&&existsSync(process.argv[1])&&import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href){
  try{
    const {values}=parseArgs({options:{root:{type:'string',default:'.'},product:{type:'string'},full:{type:'boolean'}}});
    const result=drift(values.root,values);
    console.log(JSON.stringify(result,null,2));
    if(result.blocked)process.exitCode=2;
  }catch(error){
    console.error(error.code||error.stderr?'Cannot read the selected checkout.':error.message);
    process.exitCode=1;
  }
}
