// Local working-tree directory. Keep source text and test bodies out of hooks.
import {lstatSync,readdirSync,realpathSync} from 'node:fs';
import {basename,join} from 'node:path';
import {digestOf,diskBytes,groups,inventory,read} from './apply.mjs';
import {reviewPages,ruleIds} from '../../setup/scripts/workflows.mjs';

export function localJson(root,path){
  const file=join(root,path);
  if(!lstatSync(file,{throwIfNoEntry:false}))return null;
  if(realpathSync(file)!==file)throw Error('Unexpected link in Contexture data');
  return read(file);
}

export const guideKinds=['feature','operation','screen','business-rule','architecture-rule','agent-rule','job','document'];

function* guideRecords(root,product){
  for(const kind of guideKinds){
    const dir='contexture/products/'+product+'/'+kind+'s';
    const folder=join(root,dir);
    if(!lstatSync(folder,{throwIfNoEntry:false}))continue;
    if(realpathSync(folder)!==folder)throw Error('Unexpected collection link');
    for(const file of readdirSync(folder).filter(f=>f.endsWith('.json'))){
      const guidePath=dir+'/'+file;
      const record=localJson(root,guidePath);
      if(!record.managed)yield {guidePath,record};
    }
  }
}

export function directory(root,manifest,product,summary=false){
  const roots=manifest.roots[product];
  const layers=inventory(root,'HEAD',roots,false,true);
  const files=Object.values(layers).flat();
  const config=localJson(root,'contexture/inspector/'+product+'/inspector.json');
  const reviews=reviewPages(config,files);
  const pages=[];
  for(const [route,entries] of Object.entries(config?.routes||{})){
    const screen=entries.find(e=>e.kind==='screen'&&!e.placement);
    if(!screen)continue;
    const decisions=screen.decisions||[];
    const review=reviews.find(x=>x.route===route);
    if(summary){
      if(review)pages.push({route,review,paths:screen.review.paths,decisions:digestOf(decisions)});
      continue;
    }
    pages.push({id:screen.id,title:screen.title,route,decisions,
      rules:[...new Set([...decisions.map(d=>d.rule),...entries.filter(e=>e.kind==='business-rule').map(e=>e.id.split(':')[1].toUpperCase())])],
      review});
  }
  const fingerprint=digestOf(layers);
  const current=new Map(files.map(f=>[f.path,f.digest]));
  // Prompt snapshots need no guide scan and keep no source or record bodies.
  if(summary)return {fingerprint,inputs:Object.fromEntries(current),pages};
  const records=[];
  for(const {guidePath,record} of guideRecords(root,product)){
    const stale=(record.evidence||[]).filter(e=>current.get(e.path)!==e.sha256);
    // Only expose eligible paths from this product.
    const changedEvidence=stale.filter(e=>current.has(e.path)).map(e=>e.path);
    records.push({id:record.id,title:record.title,kind:record.kind,links:record.links,stale:!!stale.length,
      guidePath,changedEvidence,unavailableEvidence:stale.length-changedEvidence.length});
  }
  const sources=manifest.agent?.rules?.[product]||[];
  const rules=[];
  for(const {path} of layers.documentation){
    if(!sources.some(dir=>path.startsWith(dir+'/')))continue;
    const text=diskBytes(root,path)?.toString();
    if(!text)continue;
    const feature=text.match(/Feature ID\s*<code>([\w-]+)<\/code>/)?.[1]||basename(path).replace(/\.[^.]+$/,'');
    for(const match of text.matchAll(/^(?:###[ \t]+|[ \t]*<h3>)([A-Z][A-Z0-9_-]*):[ \t]*([^\r\n<]+)/gm)){
      rules.push({id:match[1],title:match[2].trim(),feature,path,line:text.slice(0,match.index).split('\n').length});
    }
  }
  const features=[];
  for(const [key,group] of groups(layers)){
    const refs=new Set();
    for(const file of group.files){
      if(file.layer==='documentation'||file.layer==='tests')continue;
      for(const id of ruleIds(diskBytes(root,file.path)?.toString()||''))refs.add(id);
    }
    features.push({id:'feature:'+key,title:group.name,rules:[...refs].sort(),files:group.files.map(f=>f.path),
      fingerprint:digestOf(group.files)});
  }
  for(const page of pages)page.kind='screen';
  for(const feature of features)feature.kind='feature';
  for(const rule of rules)rule.kind='rule';
  const items=[...pages,...rules,...features];
  for(const record of records){
    const existing=items.find(item=>item.id===record.id);
    if(existing)Object.assign(existing,{links:record.links,guideStale:record.stale,guidePath:record.guidePath,
      changedEvidence:record.changedEvidence,unavailableEvidence:record.unavailableEvidence});
    else items.push(record);
  }
  return {product,items,fingerprint};
}

// Prefer exact IDs and routes. Results are bounded even for empty searches.
export function lookup(index,{query='',id,kind,offset=0,limit=8}){
  const terms=query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const rows=[];
  for(const item of index.items){
    if(kind&&item.kind!==kind)continue;
    const fields=[item.id,item.title,item.feature,item.route,...(item.rules||[])];
    const primary=fields.filter(Boolean).join(' ').toLowerCase();
    const more=[...(item.files||[]),...(item.decisions||[]).map(d=>d.title+' '+d.stage)].join(' ').toLowerCase();
    const score=terms.reduce((s,t)=>s+(primary.includes(t)?3:more.includes(t)?1:0),0);
    if(id?item.id!==id:terms.length&&!score)continue;
    if(id){
      const {files,decisions,changedEvidence,...entry}=item;
      if(files)Object.assign(entry,{files:files.slice(offset,offset+20),totalFiles:files.length});
      if(decisions)Object.assign(entry,{decisions:decisions.slice(offset,offset+20),totalDecisions:decisions.length});
      if(changedEvidence)Object.assign(entry,{changedEvidence:changedEvidence.slice(offset,offset+20),totalChangedEvidence:changedEvidence.length});
      rows.push({score,entry});
    }else{
      const {id,title,kind,feature,route,path,line}=item;
      rows.push({score,entry:{id,title,kind,feature,route,path,line,stale:item.review?.stale??item.stale,guideStale:item.guideStale}});
    }
  }
  rows.sort((a,b)=>b.score-a.score);
  const start=id?0:offset;
  return {product:index.product,results:rows.slice(start,start+limit).map(r=>r.entry),
    ...(rows.length>start+limit?{next_offset:start+limit}:{})};
}

// Intersect the turn's net edits with evidence that still needs attention.
// Resolving one stale reference must never reopen another on the same record.
export function changes(root,product,previous,index){
  const edits=new Map(),mapped=new Set(),rows=[];
  if(previous.fingerprint!==index.fingerprint){
    if(!previous.inputs)throw Error('Missing file baseline');
    for(const path of new Set([...Object.keys(previous.inputs),...Object.keys(index.inputs)])){
      if(previous.inputs[path]===index.inputs[path])continue;
      const change=!Object.hasOwn(index.inputs,path)?'removed':Object.hasOwn(previous.inputs,path)?'modified':'added';
      edits.set(path,{product,path,change});
    }
    for(const {guidePath,record} of guideRecords(root,product)){
      for(const {path,sha256} of record.evidence||[]){
        if(!edits.has(path))continue;
        mapped.add(path);
        if(index.inputs[path]!==sha256)rows.push({...edits.get(path),id:record.id,guidePath});
      }
    }
  }
  for(const page of index.pages){
    const prior=previous.pages.find(p=>p.route===page.route);
    const touched=[...edits.values()].filter(({path})=>page.paths.some(p=>p.endsWith('/')?path.startsWith(p):p===path));
    for(const {path} of touched)mapped.add(path);
    if(!page.review.stale)continue;
    const target={id:page.review.id,route:page.route};
    if(touched.length){
      for(const edit of touched)rows.push({...edit,...target});
    }else if(!prior?.review.stale||prior.decisions!==page.decisions||prior.review.id!==page.review.id||
      digestOf(prior.paths||[])!==digestOf(page.paths)){
      rows.push({product,change:'mapping',...target});
    }
  }
  for(const {route,review} of previous.pages){
    if(!index.pages.some(p=>p.route===route))rows.push({product,change:'mapping removed',id:review.id,route});
  }
  // Files without authored evidence can introduce or retire a capability.
  for(const edit of edits.values())if(!mapped.has(edit.path))rows.push(edit);
  return rows;
}
