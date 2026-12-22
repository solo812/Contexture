// Feature folders are a navigable index. A shared rule has one authoritative
// file, one optional HTML supplement and a relative link from each feature.
import {lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,unlinkSync} from 'node:fs';
import {dirname,join,relative} from 'node:path';
import {createHash} from 'node:crypto';
import {authoredRecords,mergeRecords,readReference} from './reference.mjs';

export const linkFormat='contexture-feature-link/1';
const key=/^[a-zA-Z0-9_-]{1,150}$/;
export function codedTitle(record,title=record.title||record.fields?.Title){
  const value=String(title||'').trim();
  const code=String(record.fields?.['Rule ID']||'').trim().toLowerCase();
  return !value||value.toLowerCase()===code||
    /^(?:(?:feature|rule)\s+)?(?:[a-z]{1,12}[-_]?|[a-z] )\d+(?:[._-]\d+)*(?:\s*[:—–-]\s*.*)?$/i.test(value);
}
export function needsBusinessTitle(record){
  const key=record.key||record.id.split(':')[1];
  return /^(feature|business-rule):/.test(record.id)&&(codedTitle(record)||/^[a-z]\d+$/i.test(key));
}
export function detailPath(r){
  if(!r.key||!key.test(r.key)||r.id!==r.kind+':'+r.key)return;
  if(r.kind==='feature')return 'features/'+r.key+'/'+r.key+'_extended.html';
  if(r.kind==='business-rule')return 'business-rules/'+r.key+'_extended.html';
}
const digest=row=>createHash('sha256').update(JSON.stringify(row)).digest('hex');
// Keep the short key at the end so equally named rules cannot collide.
// The canonical path and optional supplement stay stable across later renames.
function linkName(r){
  if(!/^(?:[a-z]+\d+|[a-z][\w-]*[-_]\d+)$/i.test(r.key)||codedTitle(r)||r.key.length>100)return r.key;
  const name=r.title.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').slice(0,Math.min(72,148-r.key.length)).replace(/^-|-$/g,'');
  return name?name+'--'+r.key:r.key;
}
export function featureLinks(records){
  const links=new Map(),features=new Map(),membership=new Map();
  for(const r of records){
    if(!detailPath(r)||/^(archived|retired|deleted|draft)$/i.test(r.fields.Lifecycle||''))continue;
    if(r.kind==='feature')features.set(r.id,r);
    else membership.set(r.id,{rule:r,features:new Set([r.fields.Scope,r.fields.Feature,...(r.links||[])])});
  }
  for(const f of features.values())for(const id of f.links||[])membership.get(id)?.features.add(f.id);
  function add(file,r){
    const to=path=>relative(dirname(file),path).replaceAll('\\','/');
    const row={format:linkFormat,id:r.id,title:r.title,record:to(r.generated?'reference.json':r.kind+'s/'+r.key+'.json'),detail:to(detailPath(r))};
    if(links.has(file))throw Error('Ambiguous feature link '+file);
    links.set(file,{...row,digest:digest(row)});
  }
  for(const f of features.values())add('features/'+linkName(f)+'/feature.json',f);
  for(const {rule,features:ids} of membership.values()){
    const owners=[...ids].filter(id=>features.has(id)).map(id=>linkName(features.get(id)));
    for(const owner of owners.length?owners:['unassigned.rules'])
      add('features/'+owner+'/business-rules/'+linkName(rule)+'.json',rule);
  }
  return links;
}

export function organize(dir,product,save){
  if(!lstatSync(dir).isDirectory())throw Error('Unexpected product folder');
  dir=realpathSync(dir);
  const reference=readReference(dir,product);
  const {records,managed}=authoredRecords(dir);
  const plan=featureLinks(mergeRecords(dir,reference,records,managed));
  const current=new Map();
  const list=path=>{
    const folder=join(dir,path);
    const stat=lstatSync(folder,{throwIfNoEntry:false});
    if(!stat)return [];
    if(!stat.isDirectory()||realpathSync(folder)!==folder)throw Error('Unexpected feature folder '+path);
    return readdirSync(folder);
  };
  function existing(file){
    const path=join(dir,file),stat=lstatSync(path,{throwIfNoEntry:false});
    if(!stat)return;
    if(!stat.isFile()||realpathSync(path)!==path)throw Error('Unexpected feature link '+file);
    const row=JSON.parse(readFileSync(path));
    if(row?.format!==linkFormat&&!plan.has(file))return;
    const {digest:prior,...body}=row;
    if(row.format!==linkFormat||prior!==digest(body))throw Error('Review edited feature link '+file);
    current.set(file,row);
  }
  for(const name of list('features')){
    if(!key.test(name)&&name!=='unassigned.rules')continue;
    const base='features/'+name+'/';
    list(base.slice(0,-1));
    existing(base+'feature.json');
    for(const rule of list(base+'business-rules'))if(/^[\w-]+\.json$/.test(rule))existing(base+'business-rules/'+rule);
  }
  let changed=0;
  for(const [file,row] of plan){
    const path=join(dir,file);
    mkdirSync(dirname(path),{recursive:true});
    if(realpathSync(dirname(path))!==dirname(path))throw Error('Unexpected feature link folder');
    changed+=save(path,row,current.get(file)??null);
  }
  for(const [file,row] of current)if(!plan.has(file)){
    const path=join(dir,file);
    if(digest(JSON.parse(readFileSync(path)))!==digest(row))throw Error('Concurrent feature link edit');
    unlinkSync(path);changed++;
  }
  const queue=join(dir,'migration-tasks.json');
  if(lstatSync(queue,{throwIfNoEntry:false})?.isFile()){
    const tasks=JSON.parse(readFileSync(queue));
    const next=tasks.map(t=>t.action==='organize-feature-folders'&&t.status==='pending'&&t.version==='1.7'?
      {...t,status:'completed'}:t);
    changed+=save(queue,next,tasks);
  }
  return changed;
}
