// Local working-tree directory. Keep source text and test bodies out of hooks.
import {lstatSync,readdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {digestOf,diskBytes,ineligible,inventory,read} from './apply.mjs';
import {reviewPages} from '../../setup/scripts/workflows.mjs';
import {reader} from './brief.mjs';
import {cite,guide,readReference,routeMatches,ruleIdOf,search,withRuleEvidence} from './reference.mjs';

export function localJson(root,path){
  const file=join(root,path);
  if(!lstatSync(file,{throwIfNoEntry:false}))return null;
  if(realpathSync(file)!==file)throw Error('Unexpected link in Contexture data');
  return read(file);
}

export const guideKinds=['feature','operation','screen','business-rule','architecture-rule','agent-rule','job','document','test','decision','todo','term'];

// One damaged file must not hide the rest. Callers that pass a list get the paths
// that could not be read. Others still stop at the first one.
const rows=value=>value===undefined||Array.isArray(value)&&value.every(row=>row&&typeof row==='object');
export const usable=record=>!!record&&typeof record==='object'&&!Array.isArray(record)&&typeof record.id==='string'&&!!record.id&&rows(record.evidence)&&rows(record.history)&&
  (record.fields===undefined||!!record.fields&&typeof record.fields==='object');
export function* guideRecords(root,product,unread){
  for(const kind of guideKinds){
    const dir='contexture/products/'+product+'/'+kind+'s';
    const folder=join(root,dir);
    if(!lstatSync(folder,{throwIfNoEntry:false}))continue;
    if(realpathSync(folder)!==folder)throw Error('Unexpected collection link');
    for(const file of readdirSync(folder).filter(f=>f.endsWith('.json'))){
      const guidePath=dir+'/'+file;
      let record;
      try{
        record=localJson(root,guidePath);
        if(unread&&!usable(record))throw Error('Unexpected record');
      }catch(error){
        if(!unread)throw error;
        unread.push(guidePath);
        continue;
      }
      if(!record.managed)yield {guidePath,record};
    }
  }
}

const lines=text=>String(text||'').split('\n').filter(Boolean);
const fileFields=['frontend','backend','tests','documentation'];
const featureOf=record=>record.kind==='feature'?record.id:
  record.fields?.Scope||record.fields?.Feature||record.links?.find(l=>l.startsWith('feature:'))||null;

// One entry per record of the merged view (authored and generated), plus the pages
// mapped in the inspector. With evidence, authored evidence is checked against the checkout.
export function directory(root,manifest,product,summary=false,{evidence=false,workingDigest}={}){
  const roots=manifest.roots[product];
  const config=localJson(root,'contexture/inspector/'+product+'/inspector.json');
  // Digests cost a full read of the product; only hooks and single-record lookups need them.
  const layers=summary||evidence?inventory(root,'HEAD',roots,false,true,undefined,workingDigest):null;
  const files=layers?Object.values(layers).flat():[];
  const reviews=config&&layers?reviewPages(config,files):[];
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
    pages.push({id:screen.id,title:screen.title,route,decisions,kind:'screen',
      rules:[...new Set([...decisions.map(d=>d.rule),...entries.filter(e=>e.kind==='business-rule').map(e=>e.id.split(':')[1].toUpperCase())])],
      review});
  }
  const fingerprint=layers&&digestOf(layers);
  const current=new Map(files.map(f=>[f.path,f.digest]));
  // Prompt snapshots need no guide scan and keep no source or record bodies.
  if(summary)return {fingerprint,inputs:Object.fromEntries(current),pages};
  const view=guide(root,product);
  const ruleIds=new Map(),featureRules=new Map();
  for(const r of view.records){
    const id=ruleIdOf(r);
    if(!id)continue;
    ruleIds.set(r.id,id);
    for(const f of r.links.filter(l=>l.startsWith('feature:')))(featureRules.get(f)||featureRules.set(f,[]).get(f)).push(id);
  }
  const items=view.records.map(r=>{
    const item={id:r.id,title:r.title,kind:r.kind,summary:r.summary,record:r,links:r.links||[],feature:featureOf(r),generated:!!r.generated};
    if(r.guidePath)item.guidePath=r.guidePath;
    if(ruleIds.has(r.id))Object.assign(item,{ruleId:ruleIds.get(r.id),path:String(r.fields?.['Canonical source']||'').split('#')[0]||undefined});
    if(r.fields?.Route)item.route=r.fields.Route;
    if(r.kind==='feature'){
      item.files=fileFields.flatMap(l=>lines(r.fields?.[l]));
      item.rules=[...new Set(featureRules.get(r.id)||[])].sort();
    }
    if(r.kind==='screen'){
      item.files=lines(r.fields?.Files);
      item.rules=item.links.filter(l=>ruleIds.has(l)).map(l=>ruleIds.get(l));
    }
    if(evidence&&r.evidence?.length){
      const stale=r.evidence.filter(e=>current.get(e.path)!==e.sha256);
      // Only expose eligible paths from this product.
      const changed=stale.filter(e=>current.has(e.path)).map(e=>e.path);
      Object.assign(item,{guideStale:!!stale.length,changedEvidence:changed,unavailableEvidence:stale.length-changed.length});
    }
    return item;
  });
  for(const page of pages){
    const existing=items.find(item=>item.id===page.id);
    if(existing)Object.assign(existing,{route:existing.route||page.route,decisions:page.decisions,review:page.review,
      rules:[...new Set([...(existing.rules||[]),...page.rules])]});
    else items.push(page);
  }
  return {product,items,fingerprint,reference:view.reference,detail:reader(root,product,view.records).detail};
}

const brief=({id,title,kind,feature,route,ruleId,path,generated})=>({id,kind,title,...(ruleId?{ruleId}:{}),
  ...(feature?{feature}:{}),...(route?{route}:{}),...(path?{path}:{}),...(generated?{generated}:{})});

// Exact IDs (record IDs or Rule IDs) first; plain questions are ranked by field and
// matched words. Results are bounded even for empty searches.
export function lookup(index,{query='',id,kind,offset=0,limit=8}){
  if(kind==='rule')kind='business-rule';
  const items=index.items.filter(item=>!kind||item.kind===kind);
  if(id){
    const wanted=id.toUpperCase();
    const found=items.filter(item=>item.id===id||item.ruleId?.toUpperCase()===wanted);
    return {product:index.product,results:found.map(item=>{
      const {record,files,decisions,changedEvidence,summary,...entry}=item;
      const fields={...(record?.fields||{})};
      for(const name of ['frontend','backend','tests','documentation','Files'])delete fields[name];
      if(Object.keys(fields).length)entry.fields=fields;
      if(summary)entry.summary=summary;
      const detail=record&&index.detail?.(record);
      if(detail)entry.detail=detail;
      if(files)Object.assign(entry,{files:files.slice(offset,offset+20),totalFiles:files.length});
      if(decisions)Object.assign(entry,{decisions:decisions.slice(offset,offset+20),totalDecisions:decisions.length});
      if(changedEvidence)Object.assign(entry,{changedEvidence:changedEvidence.slice(offset,offset+20),totalChangedEvidence:changedEvidence.length});
      return entry;
    })};
  }
  const titles=new Map(items.filter(i=>i.kind==='feature').map(i=>[i.id,i.title]));
  const rows=query.trim()?search(items.map(i=>({...i.record||{id:i.id,kind:i.kind,title:i.title,links:[],fields:{Route:i.route}},_item:i})),query,{titles})
    .map(row=>({entry:{...brief(row.record._item),why:row.why}})):
    items.map(item=>({entry:brief(item)}));
  return {product:index.product,results:rows.slice(offset,offset+limit).map(r=>r.entry),
    ...(rows.length>offset+limit?{next_offset:offset+limit}:{})};
}

// "What governs this": a source file or a route, answered from the merged view.
export function governs(root,index,target){
  const byId=new Map(index.items.map(i=>[i.id,i]));
  const ruleItems=new Map(index.items.filter(i=>i.ruleId).map(i=>[i.ruleId.toUpperCase(),i]));
  const ruleBrief=item=>({id:item.id,ruleId:item.ruleId,title:item.title});
  const tests=new Set(),naming=new Set();
  const collect=list=>list.map(id=>ruleItems.get(id.toUpperCase())).filter(Boolean);
  let screens=[],feature=null,cited=[],note;
  if(target.startsWith('/')){
    // A tab's own screen first; otherwise the page that holds it.
    const candidates=index.items.filter(i=>i.kind==='screen'&&i.route);
    const page=route=>route.split(/\?[A-Za-z_][\w.-]*=/)[0];
    const at=address=>{
      let found=candidates.filter(i=>routeMatches(i.route,address)&&/\?[A-Za-z_][\w.-]*=/.test(i.route));
      if(!found.length)found=candidates.filter(i=>routeMatches(i.route,address));
      if(!found.length)found=candidates.filter(i=>!/\?[A-Za-z_][\w.-]*=/.test(i.route)&&routeMatches(i.route,page(address)));
      return found;
    };
    screens=at(target);
    // "/Orders/Index?view=late" is the page the guide lists as "/Orders?view=late".
    const path=page(target.split('#')[0]);
    const named=screens.length?null:Object.entries(index.reference?.surface?.aliases||{}).find(([alias])=>routeMatches(alias,path));
    if(named){
      const given=path.split('/').filter(Boolean),values=new Map(named[0].split('/').filter(Boolean).map((s,i)=>[s.replace(/\?$/,''),given[i]]));
      const real='/'+named[1].split('/').filter(Boolean).map(s=>s.startsWith(':')?values.get(s.replace(/\?$/,''))??(s.endsWith('?')?'':s):s).filter(Boolean).join('/');
      screens=at(real+target.split('#')[0].slice(path.length));
    }
    const votes=new Map();
    for(const s of screens)if(s.feature)votes.set(s.feature,(votes.get(s.feature)||0)+1);
    feature=byId.get([...votes].sort((a,b)=>b[1]-a[1])[0]?.[0])||null;
    cited=collect([...new Set(screens.flatMap(s=>s.rules||[]))]);
  }else{
    const why=ineligible(target);
    if(why==='path')throw Error('Give a path relative to the checkout root, or a route starting with /');
    if(why==='excluded')throw Error('Contexture does not read hidden, generated, vendored or credential-like files. Look up the feature or rule instead');
    if(why){
      // An ordinary file the inventory leaves out, such as a Makefile. Never read it.
      // Only records that name it can say anything about it.
      const file=join(root,target);
      let plain=false;
      try{plain=lstatSync(file).isFile()&&realpathSync(file)===file}catch{} // Missing, or below a file.
      if(!plain)throw Error('No regular file at this path in the checkout');
      for(const i of index.items)if(i.record&&mappedPaths(i.record,index.reference).has(target))naming.add(i);
      cited=[...naming].filter(i=>i.ruleId);
      note='Contexture does not index this kind of file, so it was not read. Only records that name it are listed. Inspect the file itself.';
    }else{
      const text=diskBytes(root,target)?.toString();
      if(text===undefined)throw Error('Choose an eligible source file of this checkout, or a route starting with /');
      cited=collect([...cite(text,null).keys()].filter(id=>ruleItems.has(id.toUpperCase())));
    }
    feature=index.items.find(i=>i.kind==='feature'&&(i.files?.includes(target)||naming.has(i)))||null;
    screens=index.items.filter(i=>i.kind==='screen'&&(i.files?.includes(target)||naming.has(i)));
    if(!feature){
      const votes=new Map();
      for(const r of cited)if(r.feature)votes.set(r.feature,(votes.get(r.feature)||0)+1);
      feature=byId.get([...votes].sort((a,b)=>b[1]-a[1])[0]?.[0])||null;
    }
  }
  const citedIds=new Set(cited.map(r=>r.id));
  const others=feature?index.items.filter(i=>i.ruleId&&i.feature===feature.id&&!citedIds.has(i.id)):[];
  for(const r of [...cited,...others])for(const line of lines(r.record?.fields?.Tests))if(!/^and \d+ more$/.test(line))tests.add(line);
  const related=index.items.filter(i=>!i.generated&&i.kind!=='feature'&&i.kind!=='business-rule'&&i.kind!=='screen'&&
    (feature&&i.links.includes(feature.id)||naming.has(i)||(i.record?.evidence||[]).some(e=>e.path===target)))
    .sort((a,b)=>naming.has(b)-naming.has(a));
  // A page can serve more than its owner feature, such as a lab results tab on a customer.
  const also=[...new Set(screens.flatMap(s=>s.links||[]))].filter(id=>id.startsWith('feature:')&&id!==feature?.id)
    .map(id=>byId.get(id)).filter(Boolean).slice(0,4).map(f=>({id:f.id,title:f.title,
      rules:index.items.filter(i=>i.ruleId&&i.feature===f.id&&!citedIds.has(i.id)).slice(0,40).map(ruleBrief)}));
  const testList=[...tests].sort();
  return {product:index.product,target,...(note?{note}:{}),
    feature:feature?{id:feature.id,title:feature.title,summary:feature.summary,
      status:feature.record?.fields?.['Documentation status']||(feature.generated?'Undocumented':'Documented')}:null,
    screens:screens.slice(0,8).map(s=>({id:s.id,title:s.title,route:s.route})),
    rules:{cited:cited.map(ruleBrief),feature:others.slice(0,40).map(ruleBrief),...(others.length>40?{moreFeatureRules:others.length-40}:{})},
    ...(also.length?{relatedFeatures:also}:{}),
    tests:testList.slice(0,20),...(testList.length>20?{moreTests:testList.length-20}:{}),
    records:related.slice(0,12).map(i=>({id:i.id,kind:i.kind,title:i.title,guidePath:i.guidePath}))};
}

export function fileChanges(product,previous,index){
  const edits=new Map();
  if(previous.fingerprint===index.fingerprint)return edits;
  if(!previous.inputs)throw Error('Missing file baseline');
  for(const path of new Set([...Object.keys(previous.inputs),...Object.keys(index.inputs)])){
    if(previous.inputs[path]===index.inputs[path])continue;
    const change=!Object.hasOwn(index.inputs,path)?'removed':Object.hasOwn(previous.inputs,path)?'modified':'added';
    edits.set(path,{product,path,change});
  }
  return edits;
}

// Explicit mappings are useful even on records without evidence hashes.
export function mappedPaths(record,reference){
  const fields=withRuleEvidence(record,reference).fields??{};
  const paths=new Set((record.evidence??[]).map(e=>e.path));
  for(const name of [...fileFields,'Files','Implemented in','Tests','Protected paths','Canonical source','Source location']){
    for(const row of lines(fields[name]))paths.add(row.split(' · ')[0].split('#')[0].replace(/:\d+$/,'').trim());
  }
  if(fields.Criteria){
    try{for(const c of JSON.parse(fields.Criteria))if(c?.path)paths.add(c.path)}catch{}
  }
  return paths;
}

// Intersect the turn's net edits with evidence that still needs attention.
// Resolving one stale reference must never reopen another on the same record.
export function changes(root,product,previous,index){
  const edits=fileChanges(product,previous,index),mapped=new Set(),rows=[];
  if(edits.size){
    const reference=readReference(join(root,'contexture','products',product),product);
    for(const {guidePath,record} of guideRecords(root,product)){
      for(const path of mappedPaths(record,reference)){
        if(!edits.has(path))continue;
        mapped.add(path);
        const anchors=(record.evidence??[]).filter(e=>e.path===path);
        if(!anchors.length||anchors.some(e=>index.inputs[path]!==e.sha256))rows.push({...edits.get(path),id:record.id,guidePath});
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
