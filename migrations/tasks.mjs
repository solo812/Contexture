// Puts back upgrade tasks that are missing because their list was deleted. It works from the
// records as they are now, so finished work stays finished and the same guide always gives
// the same list.
import {existsSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {hash,read} from './recovery.mjs';
import {needsBusinessTitle} from '../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs';

const inactive=/^(retired|archived|deleted|draft)$/i;
export const active=record=>!inactive.test(String(record.fields?.Lifecycle??'').trim());
// A finished rewrite leaves its trace in the record's history: the upgrade's own reason, or
// one edit that changed every field the task names.
export function rewritten(record,{fields,version}){
  const edits=(Array.isArray(record.history)?record.history:[]).filter(e=>e&&fields.includes(e.field)&&e.previous!==e.value);
  return edits.some(e=>e.actor==='Contexture'&&e.reason==='Regenerated during upgrade to '+version)||
    edits.some(e=>fields.every(f=>edits.some(other=>other.field===f&&other.at===e.at&&other.actor===e.actor)));
}
// One request for a title is enough, whichever step made it, and an accepted title stays.
export const titleAsked=(rows,entity,but)=>rows.some(t=>t.entity===entity&&t.version!==but&&t.fields?.includes('Title')&&(t.status==='pending'||!!t.accepted));
export const folderTask=(product,version)=>({id:hash(JSON.stringify([product,'organize-feature-folders',version])),entity:'product:'+product,
  action:'organize-feature-folders',field:'Feature folders',version,status:'pending'});
export const rewriteTask=(product,entity,fields,version)=>({
  id:hash(JSON.stringify([product,entity,'drop-and-regenerate',version])),action:'drop-and-regenerate',entity,fields,version,status:'pending'});
export function fieldsFor(products,record){
  const {id:entity}=record;
  return [...new Set((products.dropAndRegenerate??[])
    .filter(s=>entity.startsWith(s.kind+':')&&(!s.ids||s.ids.includes(entity))).flatMap(s=>s.fields))];
}
// Every record of a product, with the written ones first. A source page may be represented
// only in the derived reference, or shadowed by a written rule.
export function recordsOf(dir,validate){
  const written=new Map(),records=new Map(),ruleIds=new Set();
  let whole=true;
  for(const folder of readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory())){
    for(const file of readdirSync(join(dir,folder.name)).filter(f=>f.endsWith('.json'))){
      let r;
      try{r=read(join(dir,folder.name,file));validate(r,file)}catch{whole=false;continue}
      written.set(r.id,r);records.set(r.id,r);
      const code=r.fields['Rule ID'];
      if(r.id.startsWith('business-rule:')&&typeof code==='string'&&code.trim())ruleIds.add(code.trim().toUpperCase());
    }
  }
  const reference=join(dir,'reference.json');
  let rows=[];
  // A rebuilt file. The next refresh replaces a damaged one.
  try{if(existsSync(reference))rows=read(reference).records??[]}catch{whole=false}
  for(const r of rows){
    if(records.has(r.id)||r.kind==='business-rule'&&ruleIds.has(String(r.fields?.['Rule ID']??'').trim().toUpperCase()))continue;
    records.set(r.id,r);
  }
  return {written,records,whole};
}
// steps are the releases this guide has already passed. A step that still has any row in the
// list is left alone. The folder task returns too and closes as soon as the folders are built.
export function missingTasks(dir,product,steps,validate){
  const file=join(dir,'migration-tasks.json'),kept=existsSync(file)?read(file):[];
  const passed=steps.filter(({to,products:p})=>(p.dropAndRegenerate?.length||p.businessTitles||p.featureFolders||p.analyze.length)&&!kept.some(t=>t.version===to));
  if(!passed.length)return [];
  const {written,records,whole}=recordsOf(dir,validate),tasks=[];
  // An unreadable record is repaired first. The next upgrade then rebuilds the full list.
  if(!whole)return [];
  for(const {to,products} of passed){
    if(products.featureFolders)tasks.push(folderTask(product,to));
    for(const record of written.values())for(const field of products.analyze)
      if(active(record)&&(record[field]==null||record[field]===''))
        tasks.push({id:hash(JSON.stringify([product,record.id,field,to])),entity:record.id,field,version:to,status:'pending'});
    for(const record of records.values()){
      if(!active(record))continue;
      const fields=fieldsFor(products,record);
      if(products.businessTitles&&needsBusinessTitle(record)&&!titleAsked([...kept,...tasks],record.id))fields.push('Title');
      const task=fields.length&&rewriteTask(product,record.id,fields,to);
      if(task&&!rewritten(record,task))tasks.push(task);
    }
  }
  return tasks.sort((a,b)=>a.id.localeCompare(b.id)).map(t=>({...t,rebuilt:true}));
}
