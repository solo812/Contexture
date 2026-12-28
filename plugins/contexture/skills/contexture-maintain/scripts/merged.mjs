// Two branches changed what one record describes. Neither version covers the
// merged code, so the agent writes the record again from the merged source.
// Picking a side or joining the two texts does not count as writing it again.
import {existsSync,lstatSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {isDeepStrictEqual} from 'node:util';
import {apply,digestOf,ineligible,read,save,sha,withLock} from './apply.mjs';
import {localJson,usable} from './directory.mjs';
import {diagrams} from './diagrams.mjs';
import {workingState} from './drift.mjs';
import {git as repository,pendingMerge,rebuiltPath} from './merge.mjs';
import {attempt,blobs,checkReason,diff,diskBytes,git,headOf,isAncestor,lost,mark,mergedAction,moves,names,ownerHeld,quoteStates,recordFile,seal} from './upkeep.mjs';

const store=dir=>join(dir,'merges.json');
const pairKey=(...tips)=>digestOf(tips.sort()).slice(0,16);
const gitPath=(root,name)=>resolve(root,git(root,'rev-parse','--git-path',name).trim());
const parse=bytes=>attempt(()=>JSON.parse(bytes),null);
const said=record=>record?seal(record).said:null;
const authored=record=>usable(record)&&!record.managed;
const conflicted=text=>/^<{7}(?: |$)/m.test(text)&&/^>{7}(?: |$)/m.test(text);
const rebasing=root=>['rebase-merge','rebase-apply'].some(name=>existsSync(gitPath(root,name)));

// Merges whose result is still being prepared.
function open(root,head){
  const found=attempt(()=>pendingMerge(repository(root)),[]).map(right=>({kind:'merge',left:head,right}));
  const squash=attempt(()=>/^commit ([0-9a-f]{40,64})$/m.exec(readFileSync(gitPath(root,'SQUASH_MSG'),'utf8'))?.[1],null);
  if(squash)found.push({kind:'squash',left:head,right:squash});
  return found;
}
const parents=(root,commit)=>git(root,'rev-list','--no-walk','--parents',commit,'--').trim().split(' ').slice(1);
// A merge made on the server still belongs here if the branch it took in does.
const branchedHere=(root,tip,merge)=>!!git(root,'for-each-ref','--count=1','--contains',tip,'--no-contains',merge,'refs/heads').trim();
function arrived(root,{from,to,action}){
  if(/^(?:pull|rebase)\b.*\(start\):/.test(action))return [{kind:'rebase',left:to,right:from}];
  if(mergedAction(action)){
    const [left,...others]=parents(root,to);
    return others.map(right=>({kind:'merge',left,right}));
  }
  if(!/: Fast-forward$/.test(action))return [];
  return git(root,'rev-list','--merges','--max-count=50','--parents',from+'..'+to,'--').trim().split('\n').filter(Boolean).flatMap(row=>{
    const [merge,left,...others]=row.split(' ');
    return others.filter(right=>branchedHere(root,right,merge)).map(right=>({kind:'merge',left,right}));
  });
}

// The records that each side changed, directly or through a file they cite.
function contested(root,manifest,{left,right}){
  const base=attempt(()=>git(root,'merge-base',left,right).trim(),null);
  if(!base||base===left||base===right)return [];
  const apart=new Set(diff(root,left,right)),since=tip=>new Set(diff(root,base,tip).filter(path=>apart.has(path)));
  const a=since(left),b=since(right);
  if(!a.size||!b.size)return [];
  const records=tip=>{
    const paths=names(root,'ls-tree','-r','--name-only','-z',tip,'--','contexture/products').filter(p=>manifest.products.includes(recordFile.exec(p)?.[1]));
    return new Map([...blobs(root,tip,paths)].map(([path,bytes])=>[path,parse(bytes)]).filter(([,record])=>authored(record)));
  };
  const [then,ours,theirs]=[base,left,right].map(records),rows=[];
  for(const guidePath of new Set([...ours.keys(),...theirs.keys()])){
    const l=ours.get(guidePath),r=theirs.get(guidePath),cited=[...new Set([l,r].flatMap(x=>(x?.evidence??[]).map(e=>e.path)))];
    if(![a,b].every(side=>side.has(guidePath)||cited.some(path=>side.has(path))))continue;
    const texts=[then.get(guidePath),l,r].map(said);
    rows.push({product:recordFile.exec(guidePath)[1],id:(l??r).id,guidePath,
      sources:cited.filter(path=>a.has(path)||b.has(path)),
      // Each side said something new and different, so neither text is enough.
      ...(texts[1]!==texts[0]&&texts[2]!==texts[0]&&texts[1]!==texts[2]?{texts:texts.slice(1).filter(Boolean)}:{})});
  }
  return rows;
}

// Note merges since the last look. The list belongs to the checkout, so a merge
// made in a terminal, or left by a session that ended, is still picked up.
export const tracking=dir=>existsSync(store(dir));
// A squash and its commit in one command leave nothing to find afterwards.
export function squashes(root,refs){
  const left=headOf(root);
  return refs.map(ref=>attempt(()=>git(root,'rev-parse','--verify','--quiet','--end-of-options',ref+'^{commit}').trim(),null)).filter(Boolean).map(right=>({kind:'squash',left,right}));
}
export function track(root,manifest,dir,by=null,more=[]){
  const file=store(dir),head=headOf(root);
  if(!head)return [];
  const prior=attempt(()=>read(file),null),known=prior?.format===1?prior:{format:1,seen:head,merges:[]};
  const pending=open(root,head),fresh=[];
  for(const pair of [...pending,...more.filter(m=>m.left!==head),...(moves(root,known.seen)??[]).flatMap(step=>attempt(()=>arrived(root,step),[]))]){
    const key=pairKey(pair.left,pair.right);
    if(pair.left===pair.right||[...known.merges,...fresh].some(m=>m.key===key))continue;
    const rows=contested(root,manifest,pair).map(row=>{
      if(!row.texts)return row;
      // Text that Git joined line by line was not written by anyone.
      const made=said(attempt(()=>read(join(root,row.guidePath)),null));
      return made?{...row,texts:[...new Set([...row.texts,made])]}:row;
    });
    fresh.push({key,...pair,...(by?{by}:{}),at:Date.now(),rows});
  }
  // A squash leaves no trace of the other branch. Forget one that was abandoned.
  const kept=known.merges.filter(m=>m.at>Date.now()-30*86400000&&
    !(m.kind==='squash'&&m.left===head&&!pending.some(p=>p.kind==='squash'&&p.right===m.right))).slice(-50);
  const next={format:1,seen:head,merges:[...kept,...fresh]};
  if(!isDeepStrictEqual(next,prior))save(file,next,prior);
  return fresh.filter(m=>m.rows.length).map(m=>m.key);
}
const written=(record,key)=>(record?.history??[]).some(h=>[h?.merged].flat().includes(key));
function holds(root,merge,head,pending){
  const {kind,left,right}=merge;
  if(pending.some(p=>p.left===left&&p.right===right))return true;
  if(kind==='rebase')return head!==right&&!rebasing(root)&&isAncestor(root,left,head);
  return kind==='squash'?head!==left&&isAncestor(root,left,head):isAncestor(root,left,head)&&isAncestor(root,right,head);
}
// Records that nobody has written again yet. any: include a rebase still under way.
export function unwritten(root,manifest,dir,{any=[],pendingOnly=false}={}){
  const merges=attempt(()=>read(store(dir))?.merges,null)??[],head=headOf(root),found=[];
  let pending;
  for(const merge of merges){
    const rows=merge.rows.filter(({product,guidePath})=>manifest.products.includes(product)&&existsSync(join(root,guidePath))&&
      !written(attempt(()=>read(join(root,guidePath)),null),merge.key));
    if(!rows.length)continue;
    pending??=open(root,head);
    const now=pending.some(p=>p.left===merge.left&&p.right===merge.right);
    if(pendingOnly?!now:!any.includes(merge.key)&&!holds(root,merge,head,pending))continue;
    found.push(...rows.map(row=>({...row,kind:'merged',path:row.sources[0]??row.guidePath,change:'changed on both branches',key:merge.key,left:merge.left,right:merge.right,by:merge.by})));
  }
  return found;
}

// What a finished merge no longer needs anyone to look at: the records written
// again, the source they describe and the files built from them.
export function finished(root,manifest,dir,tips){
  const key=pairKey(...tips),merge=attempt(()=>read(store(dir)).merges.find(m=>m.key===key),null);
  if(!merge?.rows.length||unwritten(root,manifest,dir,{any:[key]}).some(row=>row.key===key))return ()=>false;
  const done=new Set(merge.rows.flatMap(row=>[row.guidePath,...row.sources]));
  return path=>done.has(path)||rebuiltPath(path)||/^contexture\/products\/[^/]+\/[^/]+$/.test(path);
}

// Conflicted files with the object for each stage: base, ours, theirs.
export function conflicts(root){
  const files=new Map();
  for(const row of names(root,'ls-files','--unmerged','-z')){
    const [,oid,stage,path]=/^\d+ ([0-9a-f]+) ([123])\t([^]+)$/.exec(row);
    (files.get(path)??files.set(path,{}).get(path))[stage]=oid;
  }
  return files;
}
const plainObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const rowKey=row=>row?.id??row?.path??row?.key;
// Keep what only one side changed. Where both did, start from ours.
export function combine(base,ours,theirs,name){
  if(isDeepStrictEqual(ours,theirs)||isDeepStrictEqual(theirs,base))return ours;
  if(isDeepStrictEqual(ours,base))return theirs;
  if(name==='version'&&Number.isInteger(ours)&&Number.isInteger(theirs))return Math.max(ours,theirs);
  if(plainObject(ours)&&plainObject(theirs)){
    const old=plainObject(base)?base:{},made={};
    for(const key of new Set([...Object.keys(ours),...Object.keys(theirs)])){
      const value=combine(old[key],ours[key],theirs[key],key);
      if(value!==undefined)made[key]=value;
    }
    return made;
  }
  if(Array.isArray(ours)&&Array.isArray(theirs)){
    if(name==='history'){
      const seen=new Set(ours.map(mark));
      return [...ours,...theirs.filter(entry=>!seen.has(mark(entry)))].sort((a,b)=>String(b?.at??'').localeCompare(String(a?.at??'')));
    }
    const old=Array.isArray(base)?base:[];
    if([...old,...ours,...theirs].every(row=>typeof row==='string'))
      return [...new Set([...ours.filter(v=>theirs.includes(v)||!old.includes(v)),...theirs.filter(v=>!ours.includes(v)&&!old.includes(v))])];
    if([...old,...ours,...theirs].every(row=>typeof rowKey(row)==='string')){
      const [was,left,right]=[old,ours,theirs].map(rows=>new Map(rows.map(row=>[rowKey(row),row])));
      return [...new Set([...left.keys(),...right.keys()])].map(key=>combine(was.get(key),left.get(key),right.get(key))).filter(row=>row!==undefined);
    }
  }
  return ours;
}

// Replace conflict markers in guide files with a valid draft, so nobody has to
// resolve them by hand. A file that was already edited into shape is left alone.
function draft(root,files){
  const drafted=[],rules=[],rank=path=>!recordFile.test(path)?0:path.includes('/business-rules/')?2:1;
  for(const [path,stage] of [...files].sort(([a],[b])=>rank(a)-rank(b))){
    // Generated files are written again from the merged source, whatever each branch had.
    if(!path.startsWith('contexture/products/')||!stage[2]||!stage[3])continue;
    const file=join(root,path),stat=lstatSync(file,{throwIfNoEntry:false});
    if(!stat?.isFile()||!conflicted(readFileSync(file,'utf8')))continue;
    const [base,ours,theirs]=[1,2,3].map(n=>stage[n]?git(root,'cat-file','blob',stage[n]):null);
    if(!path.endsWith('.json'))continue;
    const [b,o,t]=[base,ours,theirs].map(text=>text===null?undefined:parse(text));
    if(!o||!t)continue;
    writeFileSync(file,JSON.stringify(rank(path)===2?o:combine(b,o,t),null,2)+'\n');
    drafted.push(path);
    if(rank(path)===2)rules.push({product:recordFile.exec(path)[1],id:o.id,guidePath:path,made:combine(b,o,t)});
  }
  // A locked rule keeps this branch's approved wording until its owner decides.
  const held=ownerHeld(root,rules);
  for(const {guidePath,made} of rules)if(!held.has(guidePath))writeFileSync(join(root,guidePath),JSON.stringify(made,null,2)+'\n');
  return drafted;
}
const waiting=(root,files)=>[...files.keys()].filter(path=>{
  if(rebuiltPath(path))return false;
  const file=join(root,path);
  return !lstatSync(file,{throwIfNoEntry:false})?.isFile()||conflicted(attempt(()=>readFileSync(file,'utf8'),''));
});

// Write every generated file again from the merged source and records. No branch's copy is kept.
function rebuild(root,manifest){
  const refreshed=manifest.products.filter(p=>attempt(()=>{apply({root,product:p,workingTree:true});return true},false));
  const drawn=refreshed.length===manifest.products.length&&attempt(()=>{diagrams(root,manifest,workingState(root,manifest,manifest.products,{full:true}).snapshots);return true},false);
  return {refreshed,drawn};
}
const redo='Some generated files could not be written again. Run apply.mjs --root . --product PRODUCT --working-tree for each product, then agent.mjs diagrams.';

// List what to read and write again, with every guide conflict already cleared.
export function prepare(root,manifest,dir){
  const result=withLock(root,()=>{
    track(root,manifest,dir);
    const files=conflicts(root),drafted=draft(root,files),file=store(dir),prior=read(file);
    // The draft is no one's text either.
    const next={...prior,merges:prior.merges.map(m=>({...m,rows:m.rows.map(row=>!row.texts||!drafted.includes(row.guidePath)?row:
      {...row,texts:[...new Set([...row.texts,said(read(join(root,row.guidePath)))])]})}))};
    save(file,next,prior);
    const rows=unwritten(root,manifest,dir,{any:next.merges.filter(()=>rebasing(root)).map(m=>m.key)}),held=ownerHeld(root,rows),left=waiting(root,files);
    return {total:rows.length,records:rows.slice(0,25).map(({product,id,guidePath,sources,left,right,texts})=>({product,id,guidePath,read:sources,
      ...(texts?{both_changed_the_text:true}:{}),branches:[left.slice(0,12),right.slice(0,12)],...(held.has(guidePath)?{owner_decides:true}:{})})),
      ...(left.length?{conflicts:left}:{}),...(drafted.length?{drafted}:{}),
      generated:[...files.keys()].filter(path=>rebuiltPath(path)||drafted.includes(path)&&!recordFile.test(path)).length,
      next:(left.length?'Resolve the listed conflicts first and keep what both branches do. Then run merged again, which writes the generated files. ':'')+
        (rows.length?(drafted.length?'A draft only removes the conflict and is still wrong. ':'')+'Read the merged source of each record, write the record again to describe it, then run merged with --product, --id and --reason. '+
          'To see what a branch intended, run git show BRANCH:GUIDEPATH. ':'Nothing is left to write again. ')+
        (files.size?'Stage the resolved files with git add, and the guide with git add -A contexture, before committing.':'Commit the updated records.')};
  },'merged');
  const {generated,...rest}=result;
  if(!generated||result.conflicts)return rest;
  const {refreshed,drawn}=rebuild(root,manifest);
  return {...rest,...(refreshed.length?{refreshed}:{}),...(drawn?{}:{note:redo})};
}

// Accept one record as written from the merged source.
export function rewritten(root,manifest,dir,{product,id,reason},covered){
  const text=checkReason(reason);
  const result=withLock(root,()=>{
    track(root,manifest,dir);
    const during=rebasing(root)?attempt(()=>read(store(dir)).merges.map(m=>m.key),[]):[];
    const rows=unwritten(root,manifest,dir,{any:during}).filter(row=>row.product===product&&row.id===id);
    if(!rows.length)throw Error('This record is not waiting to be written again after a merge.');
    const {guidePath}=rows[0],file=join(root,guidePath),record=attempt(()=>localJson(root,guidePath),null);
    if(!usable(record))throw Error('Run merged without --id first. '+guidePath+' still has a conflict or cannot be read.');
    if(ownerHeld(root,rows).size)throw Error('A protected or locked rule needs its owner. Tell them in plain words what each branch wanted and ask which applies.');
    const stuck=waiting(root,conflicts(root)).filter(path=>path===guidePath||record.evidence?.some(e=>e.path===path));
    if(stuck.length)throw Error('Resolve the conflict in '+stuck[0]+' first. The record has to describe the merged file.');
    if(rows.some(row=>row.texts?.includes(said(record))))
      throw Error('This text still comes from the branches. Read '+(rows[0].sources[0]??'the merged source')+' and write the record again to describe what the merged code does.');
    const checked={};
    for(const {path} of record.evidence??[]){
      if(ineligible(path)!=='path'&&!lstatSync(join(root,path),{throwIfNoEntry:false}))throw Error(path+' no longer exists. Update the record to cite the merged source.');
      const bytes=attempt(()=>diskBytes(root,path),undefined);
      if(bytes)checked[path]=sha(bytes);
    }
    const gone=quoteStates(root,record).filter(lost);
    if(gone.length)throw Error('This record quotes text that is no longer in '+gone[0].path+'. Replace or remove the quote first.');
    const version=(Number.isInteger(record.version)?record.version:0)+1;
    // Keep what each branch said, so the history shows what the new text replaced.
    const earlier=[...new Set(rows.flatMap(({left,right})=>[left,right]))].flatMap(tip=>
      [...blobs(root,tip,[guidePath]).values()].map(bytes=>parse(bytes)?.summary).filter(Boolean).map(summary=>tip.slice(0,12)+': '+summary)).join('\n');
    save(file,{...record,...(record.evidence?{evidence:record.evidence.map(e=>checked[e.path]?{...e,sha256:checked[e.path]}:e)}:{}),version,
      history:[{field:'Merged branches',previous:earlier||'One version from each branch',value:record.summary||'Checked against the merged source.',version,at:new Date().toISOString(),
        actor:'Agent',action:'edit',reason:text,checked,merged:[...new Set(rows.map(row=>row.key))]},...(record.history??[])]},record);
    const rest=unwritten(root,manifest,dir,{any:during}),held=ownerHeld(root,rest);
    return {product,id,guidePath,version,remaining:rest.filter(row=>!held.has(row.guidePath)).length,...(held.size?{owner_decides:rest.filter(row=>held.has(row.guidePath)).map(row=>row.id)}:{})};
  },'merged');
  // The merged index is rebuilt once, when its last record is done.
  if(!result.remaining&&!covered&&!waiting(root,conflicts(root)).length){
    const {refreshed,drawn}=rebuild(root,manifest);
    result.refreshed=refreshed;
    if(refreshed.length)result.next='The generated guide files were rebuilt too. Stage the contexture folder with the record and commit them together.';
    if(!drawn)result.note=redo;
  }
  return result;
}
