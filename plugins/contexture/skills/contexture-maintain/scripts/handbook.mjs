import {createHash} from 'node:crypto';
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {parseArgs,isDeepStrictEqual} from 'node:util';
import {pathToFileURL} from 'node:url';

import {buildWork,generate,snapshot as source} from './apply.mjs';
import {privateReviews,stagedProtection} from './protection.mjs';
import {digest as recordDigest,ruleLocked} from './signatures.mjs';
// Checkouts from before 1.10 can still hold the old approval register. It is ignored.
const approversPath='contexture/approvers.json';
import {git,mergeScope,reviewMerge,sourceOverlaps} from './merge.mjs';
import {compare} from './audit.mjs';
import {drift} from './drift.mjs';
import {teamConstraints} from './ontology.mjs';
import {mergeRecords} from './reference.mjs';
import {loadSaved,partsFolder} from './reference-parts.mjs';
import {format as diagramFormat} from './solution-files.mjs';
import {featureLinks,linkFormat} from './organization.mjs';
import {reviewPages} from '../../setup/scripts/workflows.mjs';

const digest = data => createHash('sha256').update(data).digest('hex');
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const manifest = 'contexture/manifest.json';
const recordPath = /^contexture\/products\/([a-z0-9-]+)\/([a-z-]+)\/([A-Za-z0-9_-]+)\.json$/;
function requireValue(ok,message) {
  if (!ok) throw Error(message);
}
function sourcePath(path) {
  requireValue(typeof path === 'string' && path.split('/').every(segment =>
    /^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(segment)) &&
    !/(^|\/)(contexture|secrets?|keyvault|credentials)([./]|$)/i.test(path) &&
    /\.(jsx?|tsx?|cs(html)?|html|css|vue|svelte|rs|md|go|py|mjs)$/i.test(path),
    'Expected a relative application source, test or documentation path.');
}
function validateFeature(record) {
  requireValue(typeof record.id==='string' && slug.test(record.id) && record.title?.trim() &&
    record.summary?.trim() && Array.isArray(record.evidence) && record.evidence.length,
    'A feature needs an ID, title, summary and evidence.');
  for (const item of record.evidence) {
    sourcePath(item.path);
    requireValue(item.role?.trim(),'Give each source a role.');
  }
}

// Read only committed bytes. Paths come from a deliberate, narrowly scoped mapping.
export function scan(root,feature,staged=false) {
  validateFeature(feature);
  const {head,text,blob} = git(root);
  const evidence = feature.evidence.map(item=>({...item,sha256:digest(blob(staged?'':head,item.path))}));
  const changes = text('log','-12','--format=%H %cI',head,'--',...evidence.map(e=>e.path))
    .split('\n').filter(Boolean).map(row=>{
      const [commit,date]=row.split(' ');
      return {commit,date};
    });
  return {revision:head,source:staged?'index':'HEAD',feature:{...feature,evidence},sourceHistory:changes,
    changed:feature.evidence.filter((e,i)=>e.sha256 && e.sha256!==evidence[i].sha256).map(e=>e.path)};
}

function parse(bytes) {
  try {return JSON.parse(bytes);} catch {throw Error('Invalid handbook JSON.');}
}
export const savedReference=(repo,rev,names,product)=>loadSaved(names,paths=>repo.blobs(rev,paths),product);
export function snapshot(repo,rev) {
  const names = repo.text(...(rev ? ['ls-tree','-rz','--name-only',rev] : ['ls-files','-z']),
    '--','contexture/').split('\0').filter(Boolean);
  const read = path => parse(repo.blob(rev,path));
  const records = new Map();
  if (rev && !names.length) return records;
  requireValue(names.includes(manifest),'Missing staged or baseline contexture/manifest.json.');
  const {format,products,roots} = read(manifest);
  requireValue(format==='contexture/1' && Array.isArray(products) && products.length &&
    products.every(p=>typeof p==='string' && slug.test(p)) && new Set(products).size===products.length,
    'Expected contexture/1 and distinct product keys.');
  // Generated records in reference.json are valid link targets for written records.
  const generated=new Map(products.map(p=>[p,new Set(savedReference(repo,rev,names,p)?.records?.map(r=>r.id))]));
  for (const path of names) {
    // Inspector assets are not product records. Review the scoped map below
    // using the same staged snapshot as the rest of the product guide.
    if (path===manifest||path===approversPath||path.startsWith('contexture/inspector/')) continue;
    if(path==='contexture/diagrams/solution.html'||/^contexture\/diagrams\/parts\/[a-z0-9-]+\.js$/.test(path))continue;
    if(products.some(p=>path.startsWith(partsFolder(p)))&&/\/[a-z0-9-]+\.json$/.test(path))continue;
    if(path==='contexture/diagrams/index.json'){
      const saved=read(path);
      requireValue(saved.format===diagramFormat&&saved.repo===read(manifest).repo&&isDeepStrictEqual(saved.products,products)&&
        isDeepStrictEqual(saved.roots,roots),'Invalid diagram scope '+path);
      continue;
    }
    const diagram=path.match(/^contexture\/diagrams\/product-([a-z0-9-]+)\.json$/);
    if(diagram){
      const graph=read(path);
      requireValue(products.includes(diagram[1])&&graph.product===diagram[1]&&graph.format==='contexture-diagrams/1'&&
        graph.repo===read(manifest).repo&&isDeepStrictEqual(graph.roots,roots[diagram[1]]),'Invalid diagram scope '+path);
      continue;
    }
    if(path==='contexture/ontology.json'){teamConstraints(read(path));continue}
    if(path==='contexture/config.json'){read(path);continue}
    // Pins and set-asides from gaps.mjs: written team data, checked for their format only.
    const claim=path.match(/^contexture\/products\/([a-z0-9-]+)\/claims\/(set-aside|pins)\/[0-9a-f]\.json$/);
    if(claim&&products.includes(claim[1])){requireValue(read(path)?.format==='contexture-'+claim[2]+'/1','Invalid claims file '+path);continue}
    const index=path.match(/^contexture\/products\/([a-z0-9-]+)\/(frontend|backend|tests|documentation|catalog|trace-work|migration-tasks|index|reference)\.json$/);
    if(index && products.includes(index[1])){read(path);continue}
    const folder=path.match(/^contexture\/products\/([a-z0-9-]+)\/features\/(?:[\w-]+|unassigned\.rules)\/(?:feature|business-rules\/[\w-]+)\.json$/);
    if(folder&&products.includes(folder[1])){
      requireValue(read(path)?.format===linkFormat,'Invalid feature link '+path);
      continue;
    }
    const detail=path.match(/^contexture\/products\/([a-z0-9-]+)\/(?:features\/([\w-]+)\/\2|business-rules\/[\w-]+)_extended\.html$/);
    if(detail&&products.includes(detail[1]))continue;
    const match=recordPath.exec(path);
    requireValue(match && products.includes(match[1]) && match[3],'Unsupported record path or product.');
    const [,product,kind,id]=match;
    const record=read(path);
    if(roots){
      const native=kind.slice(0,-1);
      requireValue(record.id===native+':'+id && record.key===id && record.kind===native &&
        record.title?.trim() && Array.isArray(record.links) && record.links.every(link=>{
          const [type,key]=link.split(':');
          return generated.get(product).has(link)||names.includes('contexture/products/'+product+'/'+type+'s/'+key+'.json');
        }),'Invalid record or missing link in '+path);
      if(kind==='business-rules')requireValue(record.summary?.trim(),'Missing rule wording');
      records.set(path,record);
      continue;
    }
    requireValue(record.id===id,'The ID must match the filename.');
    if (kind==='features') validateFeature(record);
    else requireValue(record.text?.trim() && record.feature && typeof record.feature==='string' &&
      slug.test(record.feature) && names.includes('contexture/products/'+product+'/features/'+record.feature+'.json'),
      'Each rule must have wording and a feature in the same product.');
    records.set(path,record);
  }
  return records;
}

// The lightweight editing lock is distinct from a signed file grant. Check
// the complete authored record, including any attempt to replace its digest.
export function checkRuleLocks(product,prior,next,records){
  const old=prior?.rule_locks??{},locks=next?.rule_locks??{};
  const issues=[];
  requireValue(locks && typeof locks==='object' && !Array.isArray(locks) &&
    old && typeof old==='object' && !Array.isArray(old),'Invalid rule locks.');
  for(const id of new Set([...Object.keys(old),...Object.keys(locks)])){
    const lock=locks[id],previous=old[id];
    const record=records.get('contexture/products/'+product+'/business-rules/'+id.slice(14)+'.json');
    const history=lock?.history;
    if(!/^business-rule:[A-Za-z0-9_-]+$/.test(id)||!Array.isArray(history)||!history.length||
      history.some((e,i)=>typeof e?.locked!=='boolean'||(i && e.locked===history[i-1].locked)||!Number.isFinite(Date.parse(e.at)))||
      (history.at(-1).locked?!/^[a-f0-9]{64}$/.test(lock.digest):lock.digest!==null)||
      (previous&&!isDeepStrictEqual(previous.history,history.slice(0,previous.history.length)))){
      issues.push({code:'invalid-rule-lock',product,id});continue;
    }
    if(lock.digest && (!record||record.id!==id||recordDigest(record)!==lock.digest))
      issues.push({code:'locked-rule-changed',product,id});
    // The history above only grows, so any new entry after a lock starts with an
    // unlock the owner recorded. The first-parent audit reports it, and checks
    // every edit made while the rule was locked.
  }
  return issues;
}

// A reviewed evidence SHA refresh leaves the business decision intact.
function changedRecord(repo,base,old,next){
  if(isDeepStrictEqual(old,next))return false;
  return !(old?.evidence&&next?.evidence&&isDeepStrictEqual(old,{...next,evidence:next.evidence.map((e,i)=>
    ({...e,sha256:old.evidence[i]?.sha256}))}) && old.evidence.every(e=>e.sha256===digest(repo.blob(base,e.path))));
}
function needsDecision(old,next,review){
  const id=(next??old)?.id;
  if(!ruleLocked(old,review?.priorLocks?.[id]) && !ruleLocked(next,review?.locks?.[id]))return false;
  const stored=review?.decisions?.[next?.id];
  requireValue(stored===undefined||Array.isArray(stored),'Invalid rule decision list');
  let cursor=next;
  for(const receipt of (stored??[]).slice().reverse()){
    if(receipt.inventory!==review.inventoryDigest||!isDeepStrictEqual(cursor,receipt.after))break;
    cursor=receipt.before;
    if(isDeepStrictEqual(cursor,old))return false;
  }
  return true;
}

export function check(root,options={}) {
  root=realpathSync(root);
  const repo=git(root);
  const scope=mergeScope(repo,options);
  const conflicts=[...new Set(repo.text('ls-files','--unmerged','-z').split('\0').filter(Boolean)
    .map(row=>row.slice(row.indexOf('\t')+1)))];
  if(conflicts.length){
    const roots=repo.text('ls-tree','--name-only',repo.head,'--',manifest)?
      Object.values(parse(repo.blob(repo.head,manifest)).roots??{}).flat():[];
    const overlaps=scope?[...scope.paths,...sourceOverlaps(scope,roots).map(s=>s.path)]:[];
    return {base:repo.head,blocked:true,conflicts,overlaps,
      reason:'Resolve index conflicts and stage the candidate before rechecking both branches.'};
  }
  const index=scope?.paths.length||scope?.sources.length||scope?.rebuilt.length?repo.text('ls-files','--stage','-z'):null;
  const before=snapshot(repo,repo.head), after=snapshot(repo,'');
  const stale=[], confirmations=[], features=[];
  const config=parse(repo.blob('',manifest));
  const staged=new Map(),reviews=new Map(),contexts=new Map();
  const guide=repo.text('ls-files','-z','--','contexture/products','contexture/reference').split('\0'),tracked=new Set(guide);
  const edited=new Set(repo.text('diff','--cached','--no-renames','--name-only','-z','--','contexture/products').split('\0'));
  const maps=new Set(repo.text('ls-files','-z','--','contexture/inspector').split('\0'));
  if(config.roots)for(const product of config.products){
    const roots=config.roots[product];
    requireValue(Array.isArray(roots)&&roots.length&&roots.every(r=>r==='.'||/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(r)),'Invalid roots');
    const {layers,scan,providers}=source(root,{revision:repo.head,roots,staged:true});
    // The staged reference must be what a staged refresh would write.
    const dir='contexture/products/'+product+'/';
    const stagedRecords=[...after].filter(([path])=>path.startsWith(dir)).map(([,r])=>r);
    const built=generate(root,{repo:config.repo,product,roots,manifest:config,layers,scan,stagedRecords});
    if(config.schemaVersion?.localeCompare('1.7','en',{numeric:true})>=0){
      const expected=featureLinks(mergeRecords(root,built.reference,stagedRecords.map(record=>({record,file:''}))));
      // Portal edits can arrive before refresh. Check only links being submitted
      // in this candidate, leaving missing links to the next authorized refresh.
      for(const [name,row] of expected){
        const path=dir+name;
        if(edited.has(path)&&(!tracked.has(path)||!isDeepStrictEqual(parse(repo.blob('',path)),row)))stale.push({path,reason:'feature link changed'});
      }
      for(const path of edited)if(tracked.has(path)&&path.startsWith(dir+'features/')&&path.endsWith('.json')&&
        path.slice(dir.length).split('/').length>2&&!expected.has(path.slice(dir.length)))stale.push({path,reason:'obsolete feature link'});
    }
    if(scope?.sources.length)contexts.set(product,{roots,authored:stagedRecords,reference:built.reference});
    const indexPath=dir+'index.json';
    const previous=repo.text('ls-tree','--name-only',repo.head,'--',indexPath)?parse(repo.blob(repo.head,indexPath)):null;
    const candidate=tracked.has(indexPath)?parse(repo.blob('',indexPath)):null;
    for(const issue of checkRuleLocks(product,previous,candidate,after))
      stale.push({path:indexPath,reason:issue.code,id:issue.id});
    const saved=candidate?.fingerprint;
    if(scope?.paths.includes(indexPath)&&saved!==undefined&&saved!==digest(JSON.stringify(layers)))
      stale.push({path:indexPath,reason:'merged inventory fingerprint changed'});
    const referencePath=dir+'reference.json';
    if(tracked.has(referencePath)){
      // A portal edit turns a generated record into a written one. The next refresh drops the
      // generated copy, so that alone does not block a commit.
      const source=({pages,records,drift,ruleEvidence})=>({pages,drift,ruleEvidence,
        records:records.filter(r=>!tracked.has('contexture/products/'+product+'/'+r.kind+'s/'+r.key+'.json'))});
      const actual=savedReference(repo,'',guide,product);
      const current=scope&&[...scope.paths,...scope.rebuilt].some(p=>p===referencePath||p.startsWith(partsFolder(product)))?isDeepStrictEqual(actual,built.reference):
        isDeepStrictEqual(source(actual),source(built.reference));
      if(!current)stale.push({path:referencePath,reason:'reference changed'});
    }
    const workPath='contexture/products/'+product+'/trace-work.json';
    if(tracked.has(workPath)){
      const previous=parse(repo.blob('',workPath));
      const expected=buildWork(config.repo,product,layers,providers,
        built.groups,previous,key=>after.get('contexture/products/'+product+'/operations/'+key+'.json'));
      if(!isDeepStrictEqual(previous,expected))stale.push({path:workPath,reason:'tracing inputs changed'});
    }else if(repo.text('ls-tree','--name-only',repo.head,'--',workPath)){
      stale.push({path:workPath,reason:'tracing index removed'});
    }
    const files=Object.values(layers).flat().sort((a,b)=>Buffer.compare(Buffer.from(a.path),Buffer.from(b.path)));
    const map='contexture/inspector/'+product+'/inspector.json';
    if(maps.has(map)){
      for(const page of reviewPages(parse(repo.blob('',map)),files)){
        if(page.stale)stale.push({path:map,route:page.route,reason:'workflow evidence needs review'});
      }
    }
    staged.set(product,new Map(files.map(f=>[f.path,f.digest])));
    const inventoryDigest=digest(JSON.stringify({files}));
    const {decisions,protections,rule_locks:choices}=privateReviews(root,config.repo,product);
    reviews.set(product,{decisions,protections,inventoryDigest,choices,
      priorLocks:previous?.rule_locks,locks:candidate?.rule_locks});
    for(const [key,files] of Object.entries(layers)){
      const path='contexture/products/'+product+'/'+key+'.json';
      if(!tracked.has(path)||!isDeepStrictEqual(files,parse(repo.blob('',path))))stale.push({path,reason:'inventory changed'});
    }
  }
  for(const path of edited){
    const match=path.match(/^contexture\/products\/([a-z0-9-]+)\/business-rules\/([\w-]+)_extended\.html$/);
    if(!match)continue;
    const file=path.replace(/_extended\.html$/,'.json'),id='business-rule:'+match[2];
    const review=reviews.get(match[1]);
    if(ruleLocked(before.get(file),review?.priorLocks?.[id])||ruleLocked(after.get(file),review?.locks?.[id]))
      stale.push({path,reason:'locked rule details cannot be changed'});
  }
  const protection=stagedProtection(repo,before,after,reviews,{root:realpathSync(root),name:config.repo,product:config.products[0]});
  const merge=scope&&reviewMerge(repo,scope,index,{staged,stale,contexts,after,reviewed:options.reviewed??[]});
  // Once committed, HEAD vs index can be empty. Replay recorded protections
  // and check the original rule transition separately from later staged edits.
  if(merge?.revision){
    const findings=compare(root,merge.parents[0],merge.revision);
    merge.unsigned=findings.filter(row=>!row.recorded);
    for(const {path} of merge.records){
      if(!path.includes('/business-rules/')||findings.some(row=>row.file===path))continue;
      const base=merge.parents[0],old=scope.read(base,path);
      const resolved=repo.text('ls-tree','--name-only',merge.revision,'--',path)?parse(repo.blob(merge.revision,path)):null;
      if(changedRecord(repo,base,old,resolved)&&needsDecision(old,resolved,reviews.get(path.split('/')[2]))){
        const change={base,path,before:old,after:resolved};
        confirmations.push({...change,decisionKey:digest(JSON.stringify(change))});
      }
    }
  }
  for (const path of new Set([...before.keys(),...after.keys()])) {
    const old=before.get(path)??null, next=after.get(path)??null;
    const product=path.split('/')[2];
    for(const e of next?.evidence||[]){
      let sha;
      if(config.roots)sha=staged.get(product)?.get(e.path);
      else try {sourcePath(e.path);sha=digest(repo.blob('',e.path));} catch {sha=null;}
      if(!sha||sha!==e.sha256)stale.push({path,source:e.path,reason:sha?'changed':'missing'});
    }
    if(!changedRecord(repo,repo.head,old,next))continue;
    if(path.includes('/features/'))features.push(path);
    if(!path.includes('/business-rules/')||protection.approved.has(path))continue;
    if(!needsDecision(old,next,reviews.get(product)))continue;
    const change={base:repo.head,path,before:old,after:next};
    confirmations.push({...change,decisionKey:digest(JSON.stringify(change))});
  }
  if(index!==null)requireValue(repo.text('ls-files','--stage','-z')===index&&repo.text('rev-parse','HEAD')===repo.head,
    'The merge candidate changed during review. Recheck the index.');
  return {base:repo.head,features,stale,confirmations,protection:protection.blocked,merge,
    blocked:!!(stale.length||confirmations.length||protection.blocked.length||
      merge?.unsigned?.length||merge?.records.some(row=>!row.reviewed)||merge?.sources.some(row=>!row.reviewed))};
}

export function history(root,product,id) {
  requireValue(typeof product==='string' && slug.test(product) && typeof id==='string' && slug.test(id),
    'Choose a product and feature ID.');
  const {head,text,blob}=git(root);
  const dir='contexture/products/'+product+'/';
  const path=dir+'features/'+id+'.json';
  const commits=text('log','--format=%H %cI',head,'--',path,dir+'business-rules/');
  const versions=[];
  for (const row of commits.split('\n').filter(Boolean).reverse()) {
    const [commit,date]=row.split(' ');
    const names=text('ls-tree','-rz','--name-only',commit,'--',path,dir+'business-rules/').split('\0').filter(Boolean);
    const rules=names.filter(n=>recordPath.test(n)&&n!==path).map(n=>parse(blob(commit,n))).filter(r=>r.feature===id||r.links?.includes('feature:'+id));
    const state={feature:names.includes(path)?parse(blob(commit,path)):null,rules};
    const previous=versions.at(-1)?.state??{feature:null,rules:[]};
    if (!isDeepStrictEqual(previous,state)) versions.push({commit,date,state});
  }
  return versions.reverse();
}

if (process.argv[1] && existsSync(process.argv[1]) && import.meta.url===pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const {values:v,positionals:[command]}=parseArgs({allowPositionals:true,
      options:{staged:{type:'boolean'},full:{type:'boolean'},reviewed:{type:'string',multiple:true},
        ...Object.fromEntries(['root','map','product','feature','against','merge'].map(k=>[k,{type:'string'}]))}});
    requireValue(v.root && ['scan','check','history','drift'].includes(command),'Choose scan, check, drift or history and --root.');
    requireValue(command==='check'||!(v.against||v.merge||v.reviewed),'Use branch and review flags with check.');
    requireValue(command==='drift'||!v.full,'Use --full with drift.');
    requireValue(command!=='drift'||!v.staged,'Drift checks the working tree. Use check for staged files.');
    const result=command==='scan'?scan(v.root,parse(readFileSync(v.map)),v.staged):
      command==='check'?check(v.root,v):command==='drift'?drift(v.root,v):history(v.root,v.product,v.feature);
    console.log(JSON.stringify(result,null,2));
    if(result.blocked) process.exitCode=2;
  } catch (error) {
    console.error(error.code || error.stderr ? 'Cannot read the selected mapping or Git revision.' : error.message);
    process.exitCode=1;
  }
}
