import {diagrams} from '../../contexture-maintain/scripts/diagrams.mjs';
import {workingState} from '../../contexture-maintain/scripts/drift.mjs';
// Resolve only the current Git checkout. Product boundaries come from its manifest.
import {execFileSync} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {doctorReport} from '../../contexture-maintain/scripts/health.mjs';
import {setupStatus} from '../../setup/scripts/hosting.mjs';
import {parseArgs} from 'node:util';
import {apply,inspectProduct,read,save,summary,withLock} from '../../contexture-maintain/scripts/apply.mjs';

import {line,missed} from '../../contexture-maintain/scripts/usage.mjs';
import {documents} from '../../contexture-maintain/scripts/legacy.mjs';
import {expireClaims} from '../../contexture-maintain/scripts/trace.mjs';
import {describeCoverage,guide,readReference} from '../../contexture-maintain/scripts/reference.mjs';
import {codedTitle} from '../../contexture-maintain/scripts/organization.mjs';
import {ruleLocked} from '../../contexture-maintain/scripts/signatures.mjs';

const layers=['backend','frontend','tests','documentation','provider'];
const priority=['review','partial','pending'];
// Most valuable first: features nobody has documented (largest first), then screens with
// the most rules and no description, then the untraced source work.
function next(reference,items,used=[]){
  // People already use these, so they come before anything the crawler only lists.
  const work=used.slice(0,8).map(item=>({kind:'used',page:item.page,shape:item.shape,missing:item.kind,why:line(item)}));
  if(reference){
    const records=new Map(reference.records.map(r=>[r.id,r]));
    const size=r=>['frontend','backend','tests','documentation'].reduce((n,l)=>n+(r.fields[l]?r.fields[l].split('\n').length:0),0);
    for(const id of reference.coverage.undocumented.slice(0,5)){
      const r=records.get(id);
      work.push({kind:'feature',id,title:r.title,why:'Not documented yet. '+size(r)+' source files belong to it.'});
    }
    const screens=reference.records.filter(r=>r.kind==='screen'&&r.fields['Documentation status']==='Not described')
      .map(r=>({r,rules:r.links.filter(l=>l.startsWith('business-rule:')).length}))
      .sort((a,b)=>b.rules-a.rules||(a.r.id<b.r.id?-1:1)).slice(0,5);
    for(const {r,rules} of screens)work.push({kind:'screen',id:r.id,title:r.title,route:r.fields.Route,
      why:'Not described yet'+(rules?'; '+rules+' rules apply to it.':'.')});
  }
  for(const {id,state,paths} of items.filter(t=>priority.includes(t.state))
    .sort((a,b)=>layers.indexOf(a.layer)-layers.indexOf(b.layer)||priority.indexOf(a.state)-priority.indexOf(b.state)).slice(0,8)){
    work.push({kind:'trace',id,state,paths,why:state==='pending'?'Not traced yet.':state==='partial'?'Traced in part.':'Source changed since it was traced.'});
  }
  return work;
}
const applies=(task,manifest)=>task.status==='pending'&&
  manifest.schemaVersion?.localeCompare(task.version,'en',{numeric:true})>=0;

// The agent starts from a blank replacement, including for populated fields.
// The live copy remains authoritative through normal editing and owner review.
function migrationWork(root,product,manifest){
  const dir=join(root,'contexture','products',product);
  const pending=(read(join(dir,'migration-tasks.json'))??[]).filter(t=>applies(t,manifest));
  if(!pending.some(t=>t.action==='drop-and-regenerate'))return pending;
  const records=new Map(guide(root,product).records.map(r=>[r.id,r]));
  const locks=read(join(dir,'index.json'))?.rule_locks;
  return pending.map(task=>{
    if(task.action!=='drop-and-regenerate')return task;
    const r=records.get(task.entity);
    if(!r||/^(retired|archived|draft|deleted)$/i.test(String(r.fields.Lifecycle??'').trim()))return {...task,source:'unavailable'};
    const source=r.generated?'source-page':r.kind==='business-rule'&&ruleLocked(r,locks?.[r.id])?'protected':'record';
    return {...task,source,recordVersion:r.version,draft:Object.fromEntries(task.fields.map(f=>[f,'']))};
  });
}

// Acknowledging work is separate from applying it. Never write a record, source
// page, lock or approval here. Compare every proposed field against the saved guide.
function verifyRegeneration(root,manifest,input){
  const {product,id,draft}=read(input);
  if(!manifest.products.includes(product))throw Error('Choose a registered product');
  return withLock(root,()=>{
    const path=join(root,'contexture','products',product,'migration-tasks.json');
    const tasks=read(path)??[];
    const task=tasks.find(t=>t.id===id&&t.action==='drop-and-regenerate'&&applies(t,manifest));
    if(!task)throw Error('No applicable pending regeneration task');
    const record=guide(root,product).records.find(r=>r.id===task.entity);
    if(!record||/^(retired|archived|draft|deleted)$/i.test(String(record.fields.Lifecycle??'').trim())||
       !draft||task.fields.length===1&&task.fields[0]==='Title'&&codedTitle(record,draft.Title)||Object.keys(draft).length!==task.fields.length||!task.fields.every(f=>
         Object.hasOwn(draft,f)&&typeof draft[f]==='string'&&draft[f].trim()&&record.fields[f]===draft[f]))
      throw Error('Verify the complete replacement against the saved record before closing this task');
    save(path,tasks.map(t=>t===task?{...t,status:'completed'}:t),tasks);
    return {product,id,entity:task.entity,status:'completed'};
  },'verify regeneration');
}
function documentProduct(inspect,verification){
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trimEnd());
  const data=join(root,'contexture');
  if(!lstatSync(data,{throwIfNoEntry:false})?.isDirectory())throw Error('Open an attached host checkout with contexture/manifest.json.');
  const manifest=read(join(data,'manifest.json'));
  const keys=manifest?.products;
  if(manifest?.format!=='contexture/1'||!Array.isArray(keys)||!keys.length||new Set(keys).size!==keys.length||
    !keys.every(key=>typeof key==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(key)&&
      Array.isArray(manifest.roots?.[key])&&manifest.roots[key].length)){
    throw Error('Missing or invalid registered product roots. No application scope was inferred.');
  }
  // Check every scope before the first write. The normal refresh recomputes current
  // bytes under its writer lock and preserves active claims and reviewed results.
  const previews=keys.map(key=>inspectProduct(root,key));
  if(verification)return verifyRegeneration(root,manifest,verification);
  const {setupRequired,inspector}=setupStatus(root,manifest.repo);
  const codex=process.env.CODEX_PLUGIN_ROOT||process.env.CODEX_THREAD_ID||import.meta.url.includes('/.codex/plugins/');
  const health=manifest.agent?.enabled&&codex?{hookHealth:doctorReport(root,
    fileURLToPath(new URL('../../contexture-maintain/scripts/agent.mjs',import.meta.url)))}:{};
  if(setupRequired&&!inspect)return {root,...health,repo:manifest.repo,mode:'setup-required',setupRequired,
    products:keys.map(product=>({product})),next:'Run the setup skill and wait for the missing hosting or inspector choice before refreshing.'};
  const legacy=documents(root,manifest,{write:!inspect});
  // Every registered product is refreshed; none has to be named.
  const products=keys.map((product,i)=>{
    const report=inspect?{}:apply({root,product,workingTree:true});
    const queue=inspect?previews[i]:read(join(data,'products',product,'trace-work.json'));
    expireClaims(queue.items);
    const reference=readReference(join(data,'products',product),product);
    const leads=queue.providers.filter(p=>p.hints.length||/^(AGENTS|CLAUDE|GEMINI)\.md$/i.test(p.path));
    const migrationTasks=migrationWork(root,product,manifest);
    return {...report,product,...(migrationTasks.length?{migrationTasks}:{}),roots:manifest.roots[product],coverage:describeCoverage(reference,product),work:summary(queue.items),
      providers:queue.providers.length,leads:leads.map(({path,hints})=>({path,hints})),next:next(reference,queue.items,missed(root,manifest.repo,product))};
  });
  const solution=inspect?undefined:diagrams(root,manifest,workingState(root,manifest,keys,{full:true}).snapshots);
  return {root,...health,repo:manifest.repo,setupRequired,inspector,solution,mode:inspect?'inspect':'working-tree',legacy,products};
}
try{
  const {values}=parseArgs({options:{inspect:{type:'boolean',default:false},'verify-regeneration':{type:'string'}}});
  if(values.inspect&&values['verify-regeneration']!==undefined)throw Error('Inspection cannot complete work');
  console.log(JSON.stringify(documentProduct(values.inspect,values['verify-regeneration']),null,2));
}catch(error){console.error(error.message);process.exitCode=1}
