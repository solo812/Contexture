// Compare the last approved snapshot with both sides of the candidate change.
// A checkout can delete a rule or its mapping. HEAD still owns the old scope.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,mkdirSync,readFileSync,readdirSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {read,save,sha} from './apply.mjs';
import {review} from './audit.mjs';
import {approvers,approversPath,digest,extended,granted,honest,pathsOf} from './signatures.mjs';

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

function linkedDigests(rule,records){
  const linked={};
  for(const {history,version,...record} of records.values()){
    // Ignore approval bookkeeping on neighbors. Otherwise two protected rules
    // that link to each other could never both finish an impact review.
    // Linked features, operations and tests describe the work. Updating them is
    // how an approved change gets finished, so only linked rules stay bound.
    if(record.kind==='business-rule'&&(rule.links.includes(record.id)||record.links.includes(rule.id)))linked[record.id]=digest(settled(record));
  }
  return linked;
}

// A sequence of approved amendments can share one commit. A later denial or
// pending revision cancels access immediately. A grant never crosses a commit
// of the reviewed rule or a change to its source base.
function permitted(rows,old,rule,based,records,editingCode,trusted){
  const last=rows?.at(-1);
  // Without a signature the receipt is only a file that any program can write.
  if(!rule||last?.state!=='approved'||!trusted(last)||!(last.expires_at>Date.now()/1000)
      || !last.reviewer || !last.reviewed_at || !last.note
      || last.accepted_digest!==digest(settled(rule)) || isDeepStrictEqual(settled(old),settled(rule)))return false;
  if(editingCode&&last.field===field)return false;
  if(!isDeepStrictEqual(last.linked,linkedDigests(rule,records())))return false;
  const paths=pathsOf(rule);
  if(!isDeepStrictEqual(paths,last.paths)||paths.some(p=>!based(p,last.sources?.[p])))return false;
  // A first installation has no tracked rule yet. Only a receipt for the
  // exact reviewed result can grant access, including in this case.
  if(!old)return true;
  const base=digest(settled(old));
  let cursor=last.accepted_digest;
  for(const row of rows.slice().reverse()){
    if(row.state!=='approved')continue;
    if(cursor!==row.accepted_digest||!trusted(row))return false;
    cursor=row.prior_digest;
    if(cursor===base)return true;
  }
  return false;
}

function evaluate(before,after,paths,history,source,records,staged,signer){
  const blocked=[],approved=new Set();
  const fold=p=>!staged&&['darwin','win32'].includes(process.platform)?p.normalize('NFC').toLowerCase():p;
  const targets=paths===null?null:[...paths].map(fold);
  const hit=path=>staged?paths.has(path):targets?.some(p=>fold(path)===p||fold(path).startsWith(p+'/'));
  const files=[...new Set([...before.keys(),...after.keys()])];
  const trust=(product,id)=>row=>granted(signer.approvers,{repo:signer.repo,worktree:signer.worktree,product,id},row);
  // Two rules can share a file. Work allowed by the first approval may be in the
  // file when the second is decided. Both still start from the same commit.
  const based=(path,reviewedAs)=>{
    if(!reviewedAs)return false;
    const head=source(path);
    return head===reviewedAs||files.some(file=>{
      const match=file.match(ruleFile);
      return match&&history(match[1])?.['business-rule:'+match[2]]?.some(row=>row.state==='approved'&&
        row.sources?.[path]===head&&trust(match[1],'business-rule:'+match[2])(row));
    });
  };
  for(const file of files){
    const match=file.match(ruleFile);
    if(!match)continue;
    const [,product,key]=match,id='business-rule:'+key;
    const old=before.get(file),rule=after.get(file);
    const protectedPaths=[...new Set([...pathsOf(old),...pathsOf(rule)])];
    if(!protectedPaths.length)continue;
    const affected=paths===null?protectedPaths:protectedPaths.filter(hit);
    const changed=staged?!isDeepStrictEqual(old,rule):hit(file);
    if(!affected.length&&!changed)continue;
    // Newly imported rules without source edits use the existing baseline check.
    if(staged&&!old&&!affected.length)continue;
    const rows=history(product)?.[id];
    const latest=rows?.at(-1);
    const trusted=trust(product,id);
    if(!(changed&&!staged)&&permitted(rows,old,rule,based,()=>records(product),affected.length,trusted)){
      approved.add(file);
      continue;
    }
    blocked.push({product,id,paths:[...affected,...(changed?[file]:[])],
      state:changed&&!staged?'review-only':latest?.state==='approved'?(trusted(latest)?'stale':'unverified'):latest?.state||'required',
      revision:latest?.revision||0});
  }
  return {blocked,approved};
}

export function stagedProtection(repo,before,after,reviews,{root,name,product}){
  const paths=new Set(repo.text('diff','--cached','--no-renames','--name-only','-z',repo.head,'--').split('\0'));
  const register=ref=>repo.text(...(ref?['ls-tree','--name-only',ref]:['ls-files']),'--',approversPath)?
    JSON.parse(repo.blob(ref,approversPath)):null;
  const old=register(repo.head),next=register('');
  const result=evaluate(before,after,paths,p=>reviews.get(p)?.protections,
    path=>sha(repo.blob(repo.head,path)),
    product=>new Map([...after].filter(([path])=>path.startsWith('contexture/products/'+product+'/'))),true,
    {approvers:approvers(old??next),repo:name,worktree:worktreeOf(root)});
  if(old&&!extended(name,old,next))
    result.blocked.push({product,id:'approvers',paths:[approversPath],state:'review-only',revision:0});
  return result;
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

// Another hook may store the same answer first.
function remember(file,value,prior){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  try{save(file,value,prior)}catch(error){if(!existsSync(file))throw error}
}

// Remember the first register this computer sees for a repository. Until it is
// committed nothing else vouches for it, and a swapped one must not take over.
const pins=()=>join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture','agents','approvers');
export const pinOf=common=>join(pins(),sha(common)+'.json');
const commonOf=root=>realpathSync(resolve(root,execFileSync('git',['-C',root,'rev-parse','--git-common-dir'],{env,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()));
export const keeps=(repo,before,after)=>!before||isDeepStrictEqual(before,after)||!!after&&extended(repo,before,after);
function pinned(root,repo,register){
  const file=pinOf(commonOf(root)),known=read(file);
  let valid=false;
  try{valid=keeps(repo,known,register)}catch{/* Keep the register already known. */}
  if(!valid)return known;
  if(register&&!isDeepStrictEqual(known,register)){
    remember(file,register,known);
  }
  return register;
}

// The tracked register decides. An edit to the working copy cannot add an
// approver. Before the first commit only the working copy exists.
function load(root){
  root=realpathSync(root);
  const config=read(join(root,'contexture/manifest.json'));
  if(!config?.products?.every(p=>/^[a-z0-9-]+$/.test(p)))throw Error('Invalid product scope');
  const base=baseline(root);
  const after=new Map(config.products.flatMap(p=>[...diskRecords(root,p,true)]));
  const tracked=base.blob(approversPath);
  const register=pinned(root,config.repo,tracked?JSON.parse(tracked):read(join(root,approversPath)));
  return {root,config,...base,after,register,signer:{approvers:approvers(register),repo:config.repo,worktree:worktreeOf(root)}};
}

// Callers pass normalized Git paths, or null when a command's targets cannot
// be determined. A direct write to a rule must always go through the portal.
export function guard(root,paths,state=load(root)){
  const {config,before,after,source,signer}=state;
  root=state.root;
  const privateByProduct=new Map(),records=new Map();
  const {blocked}=evaluate(before,after,paths===null?null:new Set(paths),
    p=>{
      if(!privateByProduct.has(p))privateByProduct.set(p,privateReviews(root,config.repo,p).protections);
      return privateByProduct.get(p);
    },source,p=>{
      if(!records.has(p))records.set(p,diskRecords(root,p,false));
      return records.get(p);
    },false,signer);
  if(paths?.some(p=>p.toLowerCase()===approversPath))
    blocked.push({product:config.products[0],id:'approvers',paths:[approversPath],state:'review-only',revision:0});
  return blocked;
}

// Everything a person's decision covers in this checkout: the rules, the files
// they protect and the register of approvers. This runs around every command,
// so it needs one quick Git call and remembers the rest by tree.
const trees=()=>join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture','agents','trees');
export async function watched(root,git){
  const [head,tree,register]=(await git(root,['cat-file','--batch-check=%(objectname)'],
    ['HEAD','HEAD:contexture/products','HEAD:'+approversPath].join('\n')+'\n')).split('\n')
    .map(row=>/^[a-f0-9]{40,64}$/.test(row)?row:null);
  const files=new Set();
  const collect=(path,record)=>{const paths=pathsOf(record);if(paths.length)for(const p of [path,...paths])files.add(p)};
  if(tree){
    const cache=join(trees(),tree+'.json');
    let known=read(cache);
    if(!Array.isArray(known)){
      known=[...baseline(root).before].filter(([,r])=>pathsOf(r).length).flatMap(([path,r])=>[path,...pathsOf(r)]);
      remember(cache,known,read(cache));
    }
    for(const path of known)files.add(path);
  }
  for(const product of list(join(root,'contexture/products')))
    for(const [path,record] of diskRecords(root,product,true))collect(path,record);
  if(files.size||register||existsSync(join(root,approversPath)))files.add(approversPath);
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

export function unauthorized(root,changed,moved){
  const state=load(root);
  const fresh=path=>{try{return readFileSync(join(state.root,path))}catch{return null}};
  return changed.filter(({path,before})=>{
    const bytes=fresh(path),tracked=state.blob(path);
    if(path===approversPath){
      // Judge the register against what was known before, never against a commit
      // the same command may have made. An older branch can hold an older one,
      // or none. The remembered register still decides who can approve.
      if(!bytes)return !!tracked||!moved;
      try{
        const old=before?JSON.parse(before):null,now=JSON.parse(bytes);
        return !keeps(state.config.repo,old,now)&&!(tracked?.equals(bytes)&&keeps(state.config.repo,now,old));
      }catch{return true}
    }
    // Returning to the tracked version, or switching branches.
    if(bytes?tracked&&sameContent(tracked,bytes):!tracked)return false;
    const match=path.match(ruleFile);
    if(!match)return guard(root,[path],state).length>0;
    if(!bytes)return true;
    let rule;
    try{rule=JSON.parse(bytes)}catch{return true}
    const [,product,key]=match,id='business-rule:'+key;
    if(before&&isDeepStrictEqual(settled(JSON.parse(before)),settled(rule)))return false;
    // A person decided in the portal while the command was running.
    // It writes the record first and the receipt after, so the signed history counts too.
    if(before)try{
      if(review(JSON.parse(before),rule,false,{approvers:state.signer.approvers,repo:state.config.repo,product,id}))return false;
    }catch{/* Not a decision. */}
    const last=privateReviews(state.root,state.config.repo,product).protections?.[id]?.at(-1);
    return !(last?.state==='approved'&&last.accepted_digest===digest(settled(rule))&&
      granted(state.signer.approvers,{repo:state.config.repo,worktree:state.signer.worktree,product,id},last));
  });
}
