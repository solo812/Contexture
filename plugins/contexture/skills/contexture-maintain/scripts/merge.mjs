// Git may have resolved a path cleanly or the result may be identical to one
// parent. Find overlaps from the original tips, independently of the resolution.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {digest,honest} from './signatures.mjs';
import {sourceCandidate} from './apply.mjs';
import {mappedPaths} from './directory.mjs';

export function git(root,allowUnborn=false) {
  const run=(...args)=>execFileSync('git',['--literal-pathspecs','-C',root,...args],
    {env:{...process.env,...honest},stdio:['ignore','pipe','pipe'],maxBuffer:64*1024*1024});
  const text=(...args)=>run(...args).toString().trimEnd();
  if(text('rev-parse','--show-prefix'))throw Error('Choose the Git checkout root.');
  let head=null;
  try{head=text('rev-parse','--verify','--quiet','HEAD')}
  catch(error){if(!allowUnborn||error.status!==1)throw error}
  // Many files in one process. A path that is not in this version has no entry.
  const blobs=(rev,paths)=>{
    const out=execFileSync('git',['-C',root,'cat-file','--batch'],{env:{...process.env,...honest},input:paths.map(p=>rev+':'+p+'\n').join(''),
      stdio:['pipe','pipe','pipe'],maxBuffer:512*1024*1024}),found=new Map();
    let at=0;
    for(const path of paths){
      const end=out.indexOf(10,at),size=/ blob (\d+)$/.exec(out.toString('utf8',at,end))?.[1];
      at=end+1;
      if(size===undefined)continue;
      found.set(path,out.toString('utf8',at,at+Number(size)));
      at+=Number(size)+1;
    }
    return found;
  };
  return {head,text,blobs,blob:(rev,path)=>run('cat-file','blob',rev+':'+path)};
}

export function pendingMerge(repo){
  const file=join(repo.text('rev-parse','--absolute-git-dir'),'MERGE_HEAD');
  try{return readFileSync(file,'utf8').trim().split('\n')}
  catch(error){if(error.code==='ENOENT')return [];throw error}
}

// Everything in these folders is rebuilt from the source and the written records. A check
// compares it with a fresh build, so nobody has to weigh one branch against the other.
export const rebuiltPath=path=>/^contexture\/(?:diagrams|reference)\//.test(path);

export function mergeScope(repo,{against,merge}={}){
  const commit=ref=>repo.text('rev-parse','--verify','--end-of-options',ref+'^{commit}');
  const pending=pendingMerge(repo);
  if([pending.length>0,against!==undefined,merge!==undefined].filter(Boolean).length>1)
    throw Error('Check one merge at a time. Finish the current merge before selecting another.');
  let parents,revision;
  if(pending.length)parents=[repo.head,...pending.map(commit)];
  else if(against!==undefined)parents=[repo.head,commit(against)];
  else{
    revision=merge===undefined?repo.head:commit(merge);
    // Read the actual headers so a shallow boundary cannot hide a merge.
    const header=repo.text('cat-file','commit',revision).split('\n\n',1)[0];
    parents=[...header.matchAll(/^parent ([a-f0-9]+)$/gm)].map(m=>m[1]);
    if(parents.length<2&&merge===undefined)return;
    if(merge!==undefined)repo.text('merge-base','--is-ancestor',revision,repo.head);
  }
  if(parents.length!==2)throw Error('Expected a two-parent merge. Review other merges pairwise.');
  if(repo.text('rev-parse','--is-shallow-repository')==='true')throw Error('Fetch full history before checking a merge.');
  const bases=repo.text('merge-base','--all',...parents).split('\n');
  if(bases.length!==1)throw Error('Multiple common bases. Review the branch histories together.');
  const base=bases[0];
  // Compare changed paths only. Git object IDs establish identity, while
  // the SHA-256 for the candidate comes from the staged source inventory.
  const changes=ref=>{
    const rows=repo.text('diff','--raw','--no-abbrev','--no-ext-diff','--no-renames','-z',base,ref,'--').split('\0');
    const files=new Map();
    for(let i=0;i+1<rows.length;i+=2){
      const [,mode,prior,oid]=rows[i].split(' ');
      files.set(rows[i+1],{mode,prior,oid});
    }
    return files;
  };
  const [left,right]=parents.map(changes);
  const paths=[],sources=[],rebuilt=[];
  for(const path of [...left.keys()].sort()){
    const a=left.get(path),b=right.get(path);
    if(!b||a.mode===b.mode&&a.oid===b.oid)continue;
    if(rebuiltPath(path))rebuilt.push(path);
    else if(path.startsWith('contexture/')&&path.endsWith('.json'))paths.push(path);
    else if(sourceCandidate(path)&&a.oid!==a.prior&&b.oid!==b.prior&&a.oid!==b.oid)
      sources.push({path,original:a.prior,left:a.oid,right:b.oid});
  }
  return {base,parents,revision,paths,sources,rebuilt,read:(ref,path)=>{
    const oid=ref===base?left.get(path).prior:ref===parents[0]?left.get(path).oid:right.get(path).oid;
    return /^0+$/.test(oid)?null:JSON.parse(repo.blob(ref,path));
  }};
}

export function sourceOverlaps(scope,roots){
  return scope.sources.filter(({path})=>roots.some(r=>r==='.'||path.startsWith(r+'/')));
}

// Tests store the criteria array as a string. Compare its members by stable
// key so a moved assertion and a changed expectation remain distinguishable.
function criteria(record){
  const value=record?.fields?.Criteria;
  if(typeof value==='string'){
    try{const rows=JSON.parse(value);if(Array.isArray(rows))return rows}catch{}
  }
  return [];
}
function fields(record){
  const values=new Map();
  if(!record)return values;
  for(const [key,value] of Object.entries(record)){
    if(key!=='fields')values.set(key,value);
  }
  for(const [name,value] of Object.entries(record.fields??{})){
    const rows=name==='Criteria'?criteria(record):[];
    if(rows.length&&rows.every(row=>row?.key)&&new Set(rows.map(r=>r.key)).size===rows.length){
      for(const row of rows)for(const [field,v] of Object.entries(row))values.set('Criteria['+row.key+'].'+field,v);
    }else values.set('fields.'+name,value);
  }
  return values;
}

export function checkAssertions(repo,path,record,inventory,stale,revision=''){
  const sources=new Map();
  for(const {key,path:source,line,end,assertion} of criteria(record)){
    if(assertion===undefined)continue;
    if(!inventory.has(source)||!Number.isInteger(line)||!Number.isInteger(end)||line<1||end<line||
        typeof assertion!=='string'||!assertion.trim()){
      stale.push({path,key,source,reason:'missing assertion source or range'});
      continue;
    }
    if(!sources.has(source))sources.set(source,repo.blob(revision,source).toString().split('\n'));
    const lines=sources.get(source);
    if(end>lines.length||lines.slice(line-1,end).join('\n').trim()!==assertion)
      stale.push({path,key,source,line,end,reason:'assertion changed or moved'});
  }
}

// The queue also stores claims and findings. A refresh alone cannot tell
// which of those were discarded during conflict resolution.
function work(queue){
  return new Map((queue?.items??[]).filter(i=>i.claim||i.results?.length||i.history?.length||i.reason)
    .map(({id,claim,results,history,reason,state})=>[id,{claim,results,history,reason,state}]));
}
const generated=/^contexture\/products\/([a-z0-9-]+)\/(frontend|backend|tests|documentation|reference|index|trace-work)\.json$/;

// A fresh inventory can match the staged file perfectly while the claims
// describing it still reflect only one branch. Keep that review independent.
function sourceReviews(scope,{contexts,staged,stale,reviewed},tracked,snapshot,assertions){
  const sources=[];
  for(const [product,{roots,authored,reference}] of contexts){
    const overlaps=sourceOverlaps(scope,roots);
    if(!overlaps.length)continue;
    const mapped=new Map(overlaps.map(({path})=>[path,new Set()]));
    const neighbors=new Map();
    for(const record of [...authored,...reference.records]){
      for(const path of mappedPaths(record,reference))mapped.get(path)?.add(record.id);
      for(const linked of [...record.links,...(reference.links[record.id]??[])]){
        if(!neighbors.has(linked))neighbors.set(linked,new Set());
        if(!neighbors.has(record.id))neighbors.set(record.id,new Set());
        neighbors.get(linked).add(record.id);
        neighbors.get(record.id).add(linked);
      }
    }
    for(const {path,original,left,right} of overlaps){
      const oid=tracked.get(path);
      const sha256=staged.get(product).get(path)??null;
      const resolution=!oid?'deleted':!sha256?'excluded':oid===left?'left':oid===right?'right':oid===original?'base':'combined';
      const ids=mapped.get(path);
      for(const item of reference.drift)if(item.source.split('#')[0]===path||ids.has(item.id)){
        ids.add(item.id);
        stale.push({product,path,id:item.id,reason:'rule wording differs from its canonical source'});
      }
      const rules=new Set();
      for(const id of ids){
        if(id.startsWith('business-rule:'))rules.add(id);
        for(const link of neighbors.get(id)??[])if(link.startsWith('business-rule:'))rules.add(link);
      }
      for(const id of rules){
        ids.add(id);
        for(const link of neighbors.get(id)??[])if(link.startsWith('test:'))ids.add(link);
      }
      for(const id of ids)if(id.startsWith('test:'))assertions.add('contexture/products/'+product+'/tests/'+id.slice(5)+'.json');
      const reviewKey=digest([snapshot,product,path]);
      sources.push({product,path,sha256,resolution,records:[...ids].sort(),reviewKey,reviewed:reviewed.includes(reviewKey)});
    }
  }
  return sources;
}

export function reviewMerge(repo,scope,index,options){
  const {staged,stale,after,reviewed}=options;
  const {base,parents,revision,paths,read}=scope;
  const regenerate=[...scope.rebuilt],records=[],assertions=new Set();
  if(!paths.length&&!scope.sources.length&&!regenerate.length)return {base,parents,revision,regenerate,records,sources:[]};
  const tracked=new Map(index.split('\0').filter(Boolean).map(row=>{
    const tab=row.indexOf('\t');
    return [row.slice(tab+1),row.slice(0,tab).split(' ')[1]];
  }));
  const snapshot=digest([base,parents,index]);
  const sources=sourceReviews(scope,options,tracked,snapshot,assertions);
  for(const path of paths){
    const [,product,kind]=generated.exec(path)??[];
    const inventory=staged.get(product);
    if(inventory){
      regenerate.push(path);
      if(!tracked.has(path))stale.push({path,reason:'merged index missing'});
      if(kind!=='trace-work')continue;
    }
    const versions=[base,...parents].map(ref=>read(ref,path));
    const candidate=tracked.has(path)?JSON.parse(repo.blob('',path)):null;
    const values=[...versions,candidate];
    const [original,left,right,result]=values.map(inventory?work:fields);
    if(inventory&&[left,right,result].every(side=>isDeepStrictEqual(side,original)))continue;
    const changes=side=>{
      const changed=[...new Set([...original.keys(),...side.keys()])].filter(k=>!isDeepStrictEqual(original.get(k),side.get(k)));
      return {changed,differentInResult:changed.filter(k=>!isDeepStrictEqual(side.get(k),result.get(k)))};
    };
    const record=candidate??versions.find(Boolean);
    const inputs=staged.get(path.split('/')[2]);
    if(inputs&&candidate?.kind==='test')assertions.add(path);
    const evidence=values.flatMap(r=>[...criteria(r),...(r?.evidence??[])]).map(e=>e.path).filter(p=>inputs?.has(p));
    const reviewKey=digest([snapshot,path]);
    records.push({path,id:record?.id,deleted:!candidate,left:changes(left),right:changes(right),
      links:[...new Set(values.flatMap(r=>r?.links??[]))],sources:[...new Set(evidence)],
      reviewKey,reviewed:reviewed.includes(reviewKey)});
  }
  for(const path of assertions)if(after.has(path))checkAssertions(repo,path,after.get(path),staged.get(path.split('/')[2]),stale);
  return {base,parents,revision,regenerate,records,sources};
}
