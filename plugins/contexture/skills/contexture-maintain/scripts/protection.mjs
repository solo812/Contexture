// Compare the last approved snapshot with both sides of the candidate change.
// A checkout can delete a rule or its mapping. HEAD still owns the old scope.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {read,save,sha} from './apply.mjs';
import {digest,honest,pathsOf,ruleLocked} from './signatures.mjs';

const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('GIT_'))),...honest};
const field='Protected paths';
const ruleFile=/^contexture\/products\/([a-z0-9-]+)\/business-rules\/([A-Za-z0-9_-]+)\.json$/;
const worktreeOf=root=>'local-'+sha(root).slice(0,24);

export function privateReviews(root,repo,product){
  const worktree=worktreeOf(root);
  const config=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const hosting=join(config,'hosting',worktree.slice(6)+'.json');
  const state=process.env.CONTEXTURE_STATE_DIR||read(hosting)?.state||join(config,'state');
  const scope='/api/v1/workspaces/'+repo+'/'+worktree+'/'+product;
  return read(join(state,sha(scope),'private.json'))||{};
}

// Evidence hashes follow the code. The staged checker validates each one
// against the Git index, so a refreshed hash is not a change to a decision.
// Keep in step with `settled` in src/api/protection.rs.
function settled(record){
  if(!Array.isArray(record?.evidence))return record;
  return {...record,evidence:record.evidence.map(({sha256,...e})=>e)};
}

// An approval lasts until the reviewed rule is committed. Only a change to the
// rule itself, or a later denial or pending revision, cancels it sooner.
// The receipt is written by the local service, outside the checkout.
function permitted(rows,old,rule,editingCode){
  const last=rows?.at(-1);
  if(!rule||last?.state!=='approved'||!last.reviewer||!last.reviewed_at
      || last.accepted_digest!==digest(settled(rule)) || isDeepStrictEqual(settled(old),settled(rule)))return false;
  if(editingCode&&last.field===field)return false;
  if(Array.isArray(last.paths)&&!isDeepStrictEqual(pathsOf(rule),last.paths))return false;
  // A first installation has no tracked rule yet. Only a receipt for the
  // exact reviewed result can grant access, including in this case.
  if(!old)return true;
  const base=digest(settled(old));
  let cursor=last.accepted_digest;
  for(const row of rows.slice().reverse()){
    if(row.state!=='approved')continue;
    if(cursor!==row.accepted_digest)return false;
    cursor=row.prior_digest;
    if(cursor===base)return true;
  }
  return false;
}

// Whether a rule needs a person's decision, and which files that covers.
// The owner's lock decides. An index edited by hand can add a lock but cannot
// remove one: an unlock counts once the owner's own choice matches it, or once
// it is committed. A rule without a lock entry is locked when it lists files.
export function lockState(old,rule,{prior,now,choice}={}){
  const id=(rule??old)?.id;
  const lock=now?.[id],chosen=lock!==undefined&&isDeepStrictEqual(lock,choice?.[id]);
  const nowLocked=ruleLocked(rule??old,lock);
  const wasLocked=ruleLocked(old,prior?.[id])&&!chosen;
  const paths=[...new Set([...(wasLocked?pathsOf(old):[]),...(nowLocked?pathsOf(rule??old):[])])];
  return {locked:nowLocked||wasLocked,paths};
}

function evaluate(before,after,paths,history,locks,staged){
  const blocked=[],approved=new Set();
  const fold=p=>!staged&&['darwin','win32'].includes(process.platform)?p.normalize('NFC').toLowerCase():p;
  const targets=paths===null?null:[...paths].map(fold);
  const hit=path=>staged?paths.has(path):targets?.some(p=>fold(path)===p||fold(path).startsWith(p+'/'));
  const files=[...new Set([...before.keys(),...after.keys()])];
  for(const file of files){
    const match=file.match(ruleFile);
    if(!match)continue;
    const [,product,key]=match,id='business-rule:'+key;
    const old=before.get(file),rule=after.get(file);
    const {locked,paths:protectedPaths}=lockState(old,rule,locks(product));
    if(!locked)continue;
    // A locked rule that lists no files still guards its own record here. The
    // staged check covers that case through the rule lock digest.
    if(staged&&!protectedPaths.length)continue;
    const affected=paths===null?protectedPaths:protectedPaths.filter(hit);
    const changed=staged?!isDeepStrictEqual(old,rule):hit(file);
    if(!affected.length&&!changed)continue;
    // Newly imported rules without source edits use the existing baseline check.
    if(staged&&!old&&!affected.length)continue;
    const rows=history(product)?.[id];
    const latest=rows?.at(-1);
    if(!(changed&&!staged)&&permitted(rows,old,rule,affected.length)){
      approved.add(file);
      continue;
    }
    blocked.push({product,id,paths:[...affected,...(changed?[file]:[])],
      state:changed&&!staged?'review-only':latest?.state==='approved'?'stale':latest?.state||'required',
      revision:latest?.revision||0});
  }
  return {blocked,approved};
}

// On a computer where it can be checked, an unlock found in a commit counts only
// if the owner's own choice beside the checkout matches it. A build has no such
// choice and relies on the review of the pull request.
export function unlockedHere(root,finding){
  if(!finding.recorded||!finding.unlock)return finding.recorded;
  const repo=read(join(root,'contexture/manifest.json'))?.repo,product=finding.file.split('/')[2];
  return isDeepStrictEqual(privateReviews(root,repo,product).rule_locks?.[finding.id],finding.unlock);
}
const notHere='This unlock was not made by the owner on this computer. Only a person can unlock a rule, with contexture unlock in their own terminal or in Contexture.';
export const unconfirmed=(root,findings)=>findings.filter(f=>!unlockedHere(root,f)).map(f=>f.recorded?{...f,recorded:false,reason:notHere}:f);

export function stagedProtection(repo,before,after,reviews){
  const paths=new Set(repo.text('diff','--cached','--no-renames','--name-only','-z',repo.head,'--').split('\0'));
  return evaluate(before,after,paths,p=>reviews.get(p)?.protections,
    p=>{const r=reviews.get(p);return {prior:r?.priorLocks,now:r?.locks,choice:r?.choices}},true);
}

// One Git batch even for hundreds of rules. Skip all other file bodies.
function baseline(root){
  const git=(args,input)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],
    {env,input,stdio:['pipe','pipe','pipe'],maxBuffer:512*1024*1024});
  let head;
  try{head=git(['rev-parse','--verify','--quiet','HEAD']).toString().trim()}
  catch(error){if(error.status!==1)throw error}
  const before=new Map();
  if(head){
    const rules=git(['ls-tree','-rz',head,'--','contexture/products']).toString().split('\0')
      .map(item=>item.split('\t')).filter(([,path])=>ruleFile.test(path));
    if(rules.length){
      const blobs=git(['cat-file','--batch'],rules.map(([meta])=>meta.split(' ')[2]+'\n').join(''));
      let start=0;
      for(const [,path] of rules){
        const end=blobs.indexOf(10,start);
        const size=Number(blobs.toString('utf8',start,end).split(' ')[2]);
        before.set(path,JSON.parse(blobs.toString('utf8',end+1,end+1+size)));
        start=end+size+2;
      }
    }
  }
  const blob=path=>{
    if(!head||!git(['ls-tree','--name-only',head,'--',path]).length)return null;
    return git(['cat-file','blob',head+':'+path]);
  };
  return {before,head,blob,source:path=>{const bytes=blob(path);return bytes&&sha(bytes)}};
}

// Skip what cannot be read, such as a record with conflict markers. HEAD still
// supplies every protected rule, and the staged checker stays strict.
function diskRecords(root,product,rulesOnly){
  const dir='contexture/products/'+product;
  const records=new Map();
  for(const kind of rulesOnly?['business-rules']:list(join(root,dir))){
    const folder=dir+'/'+kind;
    if(!lstatSync(join(root,folder),{throwIfNoEntry:false})?.isDirectory())continue;
    for(const name of list(join(root,folder)).filter(n=>n.endsWith('.json'))){
      const path=folder+'/'+name;
      try{
        const record=read(join(root,path));
        if(record?.id===kind.slice(0,-1)+':'+name.slice(0,-5))records.set(path,record);
      }catch{/* Covered by HEAD. */}
    }
  }
  return records;
}
function list(dir){
  try{return realpathSync(dir)===dir?readdirSync(dir):[]}catch{return []}
}

// Lock entries from the last commit and from the working copy, plus the owner's
// own choices kept by the local service. An unreadable index falls back to HEAD.
function locksOf(root,repo,blob){
  const known=new Map();
  return product=>{
    if(known.has(product))return known.get(product);
    const index='contexture/products/'+product+'/index.json';
    let prior={},now;
    try{const bytes=blob(index);prior=bytes?JSON.parse(bytes).rule_locks??{}:{}}catch{/* No usable lock list in HEAD. */}
    try{now=read(join(root,index))?.rule_locks}catch{/* Conflict markers or a partial write. */}
    const value={prior,now:now??prior,choice:privateReviews(root,repo,product).rule_locks??{}};
    known.set(product,value);
    return value;
  };
}

// Another hook may store the same answer first.
function remember(file,value,prior){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  try{save(file,value,prior)}catch(error){if(!existsSync(file))throw error}
}

function load(root){
  root=realpathSync(root);
  const config=read(join(root,'contexture/manifest.json'));
  if(!config?.products?.every(p=>/^[a-z0-9-]+$/.test(p)))throw Error('Invalid product scope');
  const base=baseline(root);
  const after=new Map(config.products.flatMap(p=>[...diskRecords(root,p,true)]));
  return {root,config,...base,after,locks:locksOf(root,config.repo,base.blob)};
}

// Callers pass normalized Git paths, or null when a command's targets cannot
// be determined. A direct write to a rule must always go through the portal.
export function guard(root,paths,state=load(root)){
  const {config,before,after,locks}=state;
  root=state.root;
  const privateByProduct=new Map();
  const {blocked}=evaluate(before,after,paths===null?null:new Set(paths),
    p=>{
      if(!privateByProduct.has(p))privateByProduct.set(p,privateReviews(root,config.repo,p).protections);
      return privateByProduct.get(p);
    },locks,false);
  return blocked;
}

// Everything a person's decision covers in this checkout: the rules, the files
// they protect. This runs around every command,
// so it needs one quick Git call and remembers the rest by tree.
const trees=()=>join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture','agents','trees');
export async function watched(root,git){
  const [head,tree]=(await git(root,['cat-file','--batch-check=%(objectname)'],
    ['HEAD','HEAD:contexture/products'].join('\n')+'\n')).split('\n')
    .map(row=>/^[a-f0-9]{40,64}$/.test(row)?row:null);
  const files=new Set();
  // A rule with a lock entry is watched even when it lists no files.
  const locked=(product,index)=>{try{return Object.keys(read(join(root,index(product)))?.rule_locks??{})}catch{return []}};
  const collect=(path,record,ids)=>{const paths=pathsOf(record);if(paths.length||ids.includes(record?.id))for(const p of [path,...paths])files.add(p)};
  if(tree){
    const cache=join(trees(),tree+'-locks.json');
    let known=read(cache);
    if(!Array.isArray(known)){
      const base=baseline(root),heads=new Map();
      const ids=path=>{const product=path.split('/')[2];if(!heads.has(product)){
        try{heads.set(product,Object.keys(JSON.parse(base.blob('contexture/products/'+product+'/index.json')??'{}').rule_locks??{}))}
        catch{heads.set(product,[])}}return heads.get(product)};
      known=[...base.before].filter(([path,r])=>pathsOf(r).length||ids(path).includes(r?.id)).flatMap(([path,r])=>[path,...pathsOf(r)]);
      remember(cache,known,read(cache));
    }
    for(const path of known)files.add(path);
  }
  for(const product of list(join(root,'contexture/products'))){
    const ids=locked(product,p=>'contexture/products/'+p+'/index.json');
    for(const [path,record] of diskRecords(root,product,true))collect(path,record,ids);
  }
  return {head,files:[...files]};
}

// After a command ran, decide whether each changed file had authority to change.
// Git can convert line endings or fetch a large file on checkout. Compare the
// content itself. Its own filters can be set by the command being checked.
function sameContent(tracked,bytes){
  if(tracked.equals(bytes))return true;
  const pointer=tracked.length<1024&&/^version https:\/\/git-lfs[^]*\noid sha256:([a-f0-9]{64})\n/.exec(tracked.toString());
  if(pointer)return pointer[1]===sha(bytes);
  if(tracked.includes(0)||bytes.includes(0))return false;
  const plain=b=>b.toString('latin1').replaceAll('\r\n','\n');
  return plain(tracked)===plain(bytes);
}

const pause=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);

export function unauthorized(root,changed){
  const state=load(root);
  const fresh=path=>{try{return readFileSync(join(state.root,path))}catch{return null}};
  return changed.filter(({path,before})=>{
    const bytes=fresh(path),tracked=state.blob(path);
    // Returning to the tracked version, or switching branches.
    if(bytes?tracked&&sameContent(tracked,bytes):!tracked)return false;
    if(!guard(root,[path],state).length)return false;
    const match=path.match(ruleFile);
    if(!match)return true;
    if(!bytes)return true;
    let rule;
    try{rule=JSON.parse(bytes)}catch{return true}
    const [,product,key]=match,id='business-rule:'+key;
    if(before)try{if(isDeepStrictEqual(settled(JSON.parse(before)),settled(rule)))return false}catch{/* Not JSON before. */}
    // A person decided in the portal while the command was running. The service
    // writes the record first and the receipt just after. A history entry alone
    // is text anyone can write, so only the receipt counts.
    const receipt=()=>{
      const last=privateReviews(state.root,state.config.repo,product).protections?.[id]?.at(-1);
      return last?.state==='approved'&&last.accepted_digest===digest(settled(rule));
    };
    for(let i=0;i<10;i++){if(receipt())return false;pause(100)}
    return !receipt();
  });
}
