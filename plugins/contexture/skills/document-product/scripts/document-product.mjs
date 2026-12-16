// Resolve only the current Git checkout. Product boundaries come from its manifest.
import {execFileSync} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {setupStatus} from '../../setup/scripts/hosting.mjs';
import {parseArgs} from 'node:util';
import {apply,inspectProduct,read,summary} from '../../contexture-maintain/scripts/apply.mjs';

import {line,missed} from '../../contexture-maintain/scripts/usage.mjs';
import {expireClaims} from '../../contexture-maintain/scripts/trace.mjs';
import {describeCoverage,readReference} from '../../contexture-maintain/scripts/reference.mjs';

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
function documentProduct(inspect){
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
  const {setupRequired,inspector}=setupStatus(root,manifest.repo);
  if(setupRequired&&!inspect)return {root,repo:manifest.repo,mode:'setup-required',setupRequired,
    products:keys.map(product=>({product})),next:'Run the setup skill and wait for the missing hosting or inspector choice before refreshing.'};
  // Every registered product is refreshed; none has to be named.
  const products=keys.map((product,i)=>{
    const report=inspect?{}:apply({root,product,workingTree:true});
    const queue=inspect?previews[i]:read(join(data,'products',product,'trace-work.json'));
    expireClaims(queue.items);
    const reference=readReference(join(data,'products',product),product);
    const leads=queue.providers.filter(p=>p.hints.length||/^(AGENTS|CLAUDE|GEMINI)\.md$/i.test(p.path));
    const outstanding=read(join(data,'products',product,'migration-tasks.json'))||[];
    const migrationTasks=outstanding.filter(task=>task.status==='pending'&&
      manifest.schemaVersion?.localeCompare(task.version,'en',{numeric:true})>=0);
    return {...report,product,...(migrationTasks.length?{migrationTasks}:{}),roots:manifest.roots[product],coverage:describeCoverage(reference,product),work:summary(queue.items),
      providers:queue.providers.length,leads:leads.map(({path,hints})=>({path,hints})),next:next(reference,queue.items,missed(root,manifest.repo,product))};
  });
  return {root,repo:manifest.repo,setupRequired,inspector,mode:inspect?'inspect':'working-tree',products};
}
try{
  const {values}=parseArgs({options:{inspect:{type:'boolean',default:false}}});
  console.log(JSON.stringify(documentProduct(values.inspect),null,2));
}catch(error){console.error(error.message);process.exitCode=1}
