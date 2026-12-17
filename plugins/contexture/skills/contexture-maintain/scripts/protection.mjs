// Compare the last approved snapshot with both sides of the candidate change.
// A checkout can delete a rule or its mapping. HEAD still owns the old scope.
import {execFileSync} from 'node:child_process';
import {existsSync,lstatSync,readdirSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {read,sha} from './apply.mjs';

const field='Protected paths';
const ruleFile=/^contexture\/products\/([a-z0-9-]+)\/business-rules\/([A-Za-z0-9_-]+)\.json$/;
const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']':
  value&&typeof value==='object'?'{'+Object.keys(value).sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)))
    .map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}':JSON.stringify(value);
const digest=value=>sha(stable(value));

export function privateReviews(root,repo,product){
  const worktree='local-'+sha(root).slice(0,24);
  const config=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const hosting=join(config,'hosting',worktree.slice(6)+'.json');
  const state=process.env.CONTEXTURE_STATE_DIR||read(hosting)?.state||join(config,'state');
  const scope='/api/v1/workspaces/'+repo+'/'+worktree+'/'+product;
  return read(join(state,sha(scope),'private.json'))||{};
}

function pathsOf(record){
  const value=record?.fields?.[field]??'';
  if(typeof value!=='string')throw Error('Invalid protected paths');
  return value.split('\n').map(v=>v.trim()).filter(Boolean);
}

// Compare reviewed bytes at unchanged evidence locations. The staged checker
// separately validates every current SHA against the actual Git index.
function reviewed(record,sources){
  if(!Array.isArray(record.evidence))return record;
  return {...record,evidence:record.evidence.map(e=>Object.hasOwn(sources,e.path)?{...e,sha256:sources[e.path]}:e)};
}

function linkedDigests(rule,records,sources){
  const linked={};
  for(const {history,version,...record} of records.values()){
    // Ignore approval bookkeeping on neighbors. Otherwise two protected rules
    // that link to each other could never both finish an impact review.
    if(rule.links.includes(record.id)||record.links.includes(rule.id))linked[record.id]=digest(reviewed(record,sources));
  }
  return linked;
}

// A sequence of approved amendments can share one commit. A later denial or
// pending revision cancels access immediately. A grant never crosses a commit
// of the reviewed rule or a change to its source base.
function permitted(rows,old,rule,source,records,editingCode){
  const last=rows?.at(-1);
  if(!rule||last?.state!=='approved'||!(last.expires_at>Date.now()/1000)
      || !last.reviewer || !last.reviewed_at || !last.note
      || last.accepted_digest!==digest(reviewed(rule,last.sources??{})) || isDeepStrictEqual(old,rule))return false;
  if(editingCode&&last.field===field)return false;
  if(!isDeepStrictEqual(last.linked,linkedDigests(rule,records(),last.sources??{})))return false;
  const paths=pathsOf(rule);
  if(!isDeepStrictEqual(paths,last.paths)||paths.some(p=>!last.sources?.[p]||source(p)!==last.sources[p]))return false;
  // A first installation has no tracked rule yet. Only a receipt for the
  // exact reviewed result can grant access, including in this case.
  if(!old)return true;
  const base=digest(old);
  let cursor=last.accepted_digest;
  for(const row of rows.slice().reverse()){
    if(row.state!=='approved')continue;
    if(cursor!==row.accepted_digest)return false;
    cursor=row.base_digest;
    if(cursor===base)return true;
  }
  return false;
}

function evaluate(before,after,paths,history,source,records,staged){
  const blocked=[],approved=new Set();
  const fold=p=>!staged&&['darwin','win32'].includes(process.platform)?p.normalize('NFC').toLowerCase():p;
  const targets=paths===null?null:[...paths].map(fold);
  const hit=path=>staged?paths.has(path):targets?.some(p=>fold(path)===p||fold(path).startsWith(p+'/'));
  for(const file of new Set([...before.keys(),...after.keys()])){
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
    if(!(changed&&!staged)&&permitted(rows,old,rule,source,()=>records(product),affected.length)){
      approved.add(file);
      continue;
    }
    blocked.push({product,id,paths:[...affected,...(changed?[file]:[])],
      state:changed&&!staged?'review-only':latest?.state==='approved'?'stale':latest?.state||'required',
      revision:latest?.revision||0});
  }
  return {blocked,approved};
}

export function stagedProtection(repo,before,after,reviews){
  const paths=new Set(repo.text('diff','--cached','--no-renames','--name-only','-z',repo.head,'--').split('\0'));
  return evaluate(before,after,paths,p=>reviews.get(p)?.protections,
    path=>sha(repo.blob(repo.head,path)),
    product=>new Map([...after].filter(([path])=>path.startsWith('contexture/products/'+product+'/'))),true);
}

// One Git batch even for hundreds of rules. Skip all other file bodies.
function baseline(root){
  const git=(args,input)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],
    {input,stdio:['pipe','pipe','pipe'],maxBuffer:128*1024*1024});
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
  return {before,source:path=>head?sha(git(['cat-file','blob',head+':'+path])):null};
}

function diskRecords(root,product,rulesOnly){
  const dir='contexture/products/'+product;
  const records=new Map();
  if(!existsSync(join(root,dir)))return records;
  if(realpathSync(join(root,dir))!==join(root,dir))throw Error('Unexpected product link');
  for(const kind of rulesOnly?['business-rules']:readdirSync(join(root,dir))){
    const folder=dir+'/'+kind;
    const stat=lstatSync(join(root,folder),{throwIfNoEntry:false});
    if(stat?.isSymbolicLink())throw Error('Unexpected handbook link');
    if(!stat?.isDirectory())continue;
    for(const name of readdirSync(join(root,folder)).filter(n=>n.endsWith('.json'))){
      const path=folder+'/'+name;
      const record=read(join(root,path));
      if(!record||record.id!==kind.slice(0,-1)+':'+name.slice(0,-5))throw Error('Invalid handbook identity');
      records.set(path,record);
    }
  }
  return records;
}

// Callers pass normalized Git paths, or null when a command's targets cannot
// be determined. A direct write to a rule must always go through the portal.
export function guard(root,paths){
  root=realpathSync(root);
  const config=read(join(root,'contexture/manifest.json'));
  if(!config?.products?.every(p=>/^[a-z0-9-]+$/.test(p)))throw Error('Invalid product scope');
  const {before,source}=baseline(root);
  const after=new Map(config.products.flatMap(p=>[...diskRecords(root,p,true)]));
  const privateByProduct=new Map(),records=new Map();
  return evaluate(before,after,paths===null?null:new Set(paths),
    p=>{
      if(!privateByProduct.has(p))privateByProduct.set(p,privateReviews(root,config.repo,p).protections);
      return privateByProduct.get(p);
    },source,p=>{
      if(!records.has(p))records.set(p,diskRecords(root,p,false));
      return records.get(p);
    },false).blocked;
}
