// Resolve only the current Git checkout. Product boundaries come from its manifest.
import {execFileSync} from 'node:child_process';
import {lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {setupStatus} from '../../setup/scripts/hosting.mjs';
import {parseArgs} from 'node:util';
import {apply,inspectProduct,read,summary} from '../../contexture-maintain/scripts/apply.mjs';

import {expireClaims} from '../../contexture-maintain/scripts/trace.mjs';

const layers=['backend','frontend','tests','documentation','provider'];
const priority=['review','partial','pending'];
function next(items){
  return items.filter(t=>priority.includes(t.state))
    .sort((a,b)=>layers.indexOf(a.layer)-layers.indexOf(b.layer)||priority.indexOf(a.state)-priority.indexOf(b.state))
    .slice(0,8).map(({id,state,paths})=>({id,state,paths}));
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
  const products=keys.map((product,i)=>{
    const report=inspect?{}:apply({root,product,workingTree:true});
    const queue=inspect?previews[i]:read(join(data,'products',product,'trace-work.json'));
    expireClaims(queue.items);
    const leads=queue.providers.filter(p=>p.hints.length||/^(AGENTS|CLAUDE|GEMINI)\.md$/i.test(p.path));
    return {...report,product,roots:manifest.roots[product],work:summary(queue.items),
      providers:queue.providers.length,leads:leads.map(({path,hints})=>({path,hints})),next:next(queue.items)};
  });
  return {root,repo:manifest.repo,setupRequired,inspector,mode:inspect?'inspect':'working-tree',products};
}
try{
  const {values}=parseArgs({options:{inspect:{type:'boolean',default:false}}});
  console.log(JSON.stringify(documentProduct(values.inspect),null,2));
}catch(error){console.error(error.message);process.exitCode=1}
