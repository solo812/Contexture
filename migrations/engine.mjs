import {hash,read,save,snapshot,scopeDirectory} from './recovery.mjs';
export {hash,read,save};
import {existsSync,readFileSync,readdirSync,cpSync,rmSync,lstatSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {needsBusinessTitle} from '../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs';
import {upgrade,assets,pluginVersion,syncInspectors} from '../plugins/contexture/skills/setup/scripts/upgrade.mjs';

const here=dirname(fileURLToPath(import.meta.url));
export const registry=read(join(here,'registry.json'));
export function version(s){
  if(typeof s!=='string'||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(s)||!s.split('.').every(n=>Number.isSafeInteger(+n)))
    throw Error('Expected major.minor, got '+s);
  return s.split('.').map(Number);
}
export function compare(a,b){
  const [x,y]=version(a),[u,v]=version(b);
  return x-u||y-v;
}
function validateRegeneration(selectors=[]){
  const list=(xs,valid)=>Array.isArray(xs)&&xs.length>0&&new Set(xs).size===xs.length&&xs.every(valid);
  const field=f=>typeof f==='string'&&/^[A-Za-z][A-Za-z0-9 -]*$/.test(f)&&f===f.trim();
  if(!Array.isArray(selectors))throw Error('Expected a dropAndRegenerate array');
  for(const s of selectors){
    // A misspelled filter must never turn a single-record request into a whole kind.
    if(!s||typeof s.kind!=='string'||!/^[a-z][a-z0-9-]*$/.test(s.kind)||
       Object.keys(s).some(k=>!['kind','ids','fields'].includes(k))||!list(s.fields,field))
      throw Error('Invalid dropAndRegenerate selector');
    const matches=id=>typeof id==='string'&&id.startsWith(s.kind+':')&&/^[A-Za-z0-9_-]+$/.test(id.slice(s.kind.length+1));
    if(s.ids!==undefined&&!list(s.ids,matches))throw Error('Invalid dropAndRegenerate ids for '+s.kind);
  }
}
export function route(from,to,entries=registry){
  const up=compare(from,to)<0, path=[];
  while(from!==to){
    const matches=entries.filter(e=>(up?e.from:e.to)===from);
    if(matches.length!==1)throw Error('Missing or ambiguous migration at '+from);
    const [e]=matches,next=up?e.to:e.from;
    if(compare(e.to,e.from)<=0||version(e.to)[0]-version(e.from)[0]>1||
      (up?compare(next,to)>0:compare(next,to)<0))throw Error('Invalid migration step at '+from);
    for(const profile of [e.up,e.down]){
      if(!profile?.products?.rename||!profile.private?.rename||!Array.isArray(profile.products.analyze)||
        !['refresh','restore','preserve'].includes(profile.inspector))
        throw Error('Incomplete bidirectional mapping at '+from);
      validateRegeneration(profile.products.dropAndRegenerate);
      if(profile===e.down&&profile.products.dropAndRegenerate?.length)throw Error('Regeneration requires an upgrade');
    }
    path.push({from,to:next,...(up?e.up:e.down)});
    from=next;
  }
  return path;
}

// Never follow a link while snapshotting or transforming application data.
function check(path){
  const stat=lstatSync(path,{throwIfNoEntry:false});
  if(!stat)return;
  if(stat.isDirectory())for(const file of readdirSync(path))check(join(path,file));
  else if(!stat.isFile())throw Error('Unexpected file type at '+path);
}
const schema=read(join(here,'record.schema.json'));
function validate(record,name){
  if(!record||schema.required.some(key=>!Object.hasOwn(record,key)))throw Error('Incomplete product record '+name);
  for(const [key,rule] of Object.entries(schema.properties)){
    if(!Object.hasOwn(record,key))continue;
    const value=record[key];
    const type=Array.isArray(value)?'array':Number.isInteger(value)?'integer':typeof value;
    if(value===null||type!==rule.type||value.length<rule.minLength||value<rule.minimum)
      throw Error('Invalid '+key+' in '+name);
  }
}
function transform(file,profile,archive){

  const record=read(file);
  let changed=false;
  for(const [old,key] of Object.entries(profile.rename)){
    if(!Object.hasOwn(record,old))continue;
    if(key in record)throw Error('Mapping collision in '+file);
    record[key]=record[old];
    delete record[old];
    changed=true;
  }
  for(const field of profile.archive||[]){
    if(!Object.hasOwn(record,field))continue;
    const saved=join(archive,hash(field)+'.json');
    if(existsSync(saved))throw Error('Unresolved archived field '+field);
    save(saved,record[field]);
    delete record[field];
    changed=true;
  }
  for(const field of profile.restore||[]){
    const saved=join(archive,hash(field)+'.json');
    if(!existsSync(saved))continue;
    if(field in record)throw Error('Restore collision for '+field);
    record[field]=read(saved);
    rmSync(saved);
    changed=true;
  }
  if(changed)save(file,record);
  return record;
}
const files=[...assets,'package.json'];
const generated=['contexture-blade.js','contexture-map.json','contexture.css','contexture-inspect.svg'];
function archiveInspector(folder,history){
  rmSync(join(history,'before'),{recursive:true,force:true});
  for(const f of files)if(existsSync(join(folder,f)))cpSync(join(folder,f),join(history,'before',f));
}
function inspector(folder,product,step,history){
  if(!existsSync(folder))return;
  const automatic=join(history,'automatic');
  if(step.inspector==='preserve'){
    if(compare(step.from,step.to)<0||!existsSync(join(automatic,'digests.json')))return;
    history=automatic;
  }
  if(step.inspector==='refresh'){
    archiveInspector(folder,history);
    upgrade(folder,product);
    save(join(history,'digests.json'),files.map(f=>hash(readFileSync(join(folder,f)))));
  }else{
    const expected=read(join(history,'digests.json'));
    files.forEach((f,i)=>{
      if(hash(readFileSync(join(folder,f)))!==expected[i])throw Error('Edited inspector asset '+f);
      const prior=join(history,'before',f);
      if(existsSync(prior))cpSync(prior,join(folder,f));
      else rmSync(join(folder,f));
    });
    if(history===automatic){
      const previous=read(join(folder,'package.json')).version;
      if(!/^\d+\.\d+\.\d+$/.test(previous))throw Error('Invalid archived inspector version');
      for(const file of generated){
        rmSync(join(folder,'dev',step.from+'.0',file),{force:true});
        const prior=join(history,'before','dev',file);
        if(existsSync(prior))cpSync(prior,join(folder,'dev',previous,file));
      }
      rmSync(history,{recursive:true});
    }
  }
}

// The first packaged release added scope markers. A teammate may have already
// migrated the tracked handbook while this checkout still has pre-package state.
function legacyPrivate(dir){
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    if(entry.name==='captures'&&entry.isDirectory())continue;
    if(!entry.isFile())return false;
    if(entry.name==='lock')continue;
    if(!['private.json','usage.json','usage-refresh.json'].includes(entry.name))return false;
    const value=read(join(dir,entry.name));
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    if(entry.name==='usage.json'&&(value.format!=='contexture-usage/1'||!Array.isArray(value.items)))return false;
    if(entry.name==='usage-refresh.json'&&typeof value.at!=='string')return false;
  }
  return true;
}

function checkIndexes(dir){
  const index=read(join(dir,'index.json'));
  if(!index||typeof index!=='object'||Array.isArray(index))throw Error('Invalid product index '+dir);
  for(const layer of ['frontend','backend','tests','documentation'])
    if(!Array.isArray(read(join(dir,layer+'.json'))))throw Error('Invalid '+layer+' index');
}

// Queue new drafts, never erase the live record or its protections. A source page
// may be represented only in the derived reference, or shadowed by a written rule.
function regeneration(dir,product,steps,retry){
  if(!steps.some(step=>step.products.dropAndRegenerate?.length||step.products.businessTitles))return [];
  const queue=join(dir,'migration-tasks.json');
  if(retry&&!existsSync(queue))return [];
  const records=new Map(),ruleIds=new Set();
  for(const folder of readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory())){
    for(const file of readdirSync(join(dir,folder.name)).filter(f=>f.endsWith('.json'))){
      const r=read(join(dir,folder.name,file));
      validate(r,file);
      records.set(r.id,r);
      const code=r.fields['Rule ID'];
      if(r.id.startsWith('business-rule:')&&typeof code==='string'&&code.trim())ruleIds.add(code.trim().toUpperCase());
    }
  }
  const reference=join(dir,'reference.json');
  if(existsSync(reference))for(const r of read(reference).records??[]){
    if(records.has(r.id)||r.kind==='business-rule'&&ruleIds.has(String(r.fields?.['Rule ID']??'').trim().toUpperCase()))continue;
    records.set(r.id,r);
  }
  const seen=new Map((existsSync(queue)?read(queue):[]).map(t=>[t.id,t]));
  const tasks=[];
  for(const step of steps){
    for(const [entity,r] of records){
      if(/^(retired|archived|deleted|draft)$/i.test(String(r.fields?.Lifecycle??'').trim()))continue;
      const fields=[...new Set((step.products.dropAndRegenerate??[])
        .filter(s=>entity.startsWith(s.kind+':')&&(!s.ids||s.ids.includes(entity))).flatMap(s=>s.fields))];
      if(step.products.businessTitles&&needsBusinessTitle(r)&&
        !tasks.some(t=>t.entity===entity&&t.fields.includes('Title')))fields.push('Title');
      if(!fields.length)continue;
      const action='drop-and-regenerate';
      const id=hash(JSON.stringify([product,entity,action,step.to]));
      const prior=seen.get(id);
      if(!prior&&!retry)tasks.push({id,action,entity,fields,version:step.to,status:'pending'});
      // Reconstruct scope from trusted release selectors, never from a host task.
      if(prior?.status==='pending'&&!prior.proposal&&prior.action===action&&prior.entity===entity&&
         prior.version===step.to&&JSON.stringify(prior.fields)===JSON.stringify(fields))tasks.push(prior);
    }
  }
  return tasks.sort((a,b)=>a.id.localeCompare(b.id));
}

export function migrate({data,state,worktree,repo,target,backup,entries=registry,plan=false,localVersion,onRegenerate,onOrganize}){
  if(lstatSync(data,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Unexpected handbook link');
  const manifest=join(data,'manifest.json'),fresh=!existsSync(manifest);
  if(fresh&&['tasks','products','inspector','deployment.json'].some(f=>existsSync(join(data,f))))
    throw Error('Missing manifest for existing data');
  const m=fresh?{format:'contexture/1',repo,products:[repo],roots:{[repo]:['.']}}:read(manifest);
  const key=/^[a-z0-9][a-z0-9-]{0,63}$/;
  if(m?.format!=='contexture/1'||typeof m.repo!=='string'||!key.test(m.repo)||!Array.isArray(m.products)||!m.products.length||
    new Set(m.products).size!==m.products.length||!m.products.every(p=>typeof p==='string'&&key.test(p)))
    throw Error('Unrecognized handbook format or scope');
  const legacy=!fresh&&!Object.hasOwn(m,'schemaVersion');
  const from=fresh?target:legacy?'0.14':m.schemaVersion;
  const steps=route(from,target,entries);
  const scopes=m.products.map(p=>scopeDirectory(state,m.repo,worktree,p));
  const privateSteps=[],legacyPrivateProducts=[];
  const paths=[manifest,join(data,'products'),join(data,'inspector'),...scopes];
  for(const path of paths)check(path);
  for(const [i,dir] of scopes.entries()){
    const product=m.products[i];
    if(legacy){
      checkIndexes(join(data,'products',product));
      const folder=join(data,'inspector',product);
      if(existsSync(folder)&&steps.some(step=>step.inspector==='refresh'))upgrade(folder,product,{dry:true});
    }
    if(existsSync(join(dir,'pending.json')))throw Error('Recover pending writes with the previous service first');
    const marker=join(dir,'schema.json');
    const stored=existsSync(marker)?read(marker).version:null;
    if(existsSync(marker))version(stored);
    if(fresh&&existsSync(dir)||stored&&stored!==from&&stored!==localVersion)
      throw Error('Private state version mismatch');
    const unmarked=!stored&&existsSync(dir)&&readdirSync(dir).length>0;
    if(unmarked){
      if(localVersion&&localVersion!=='0.14'||!legacyPrivate(dir))
        throw Error('Unrecognized unversioned private state for '+product);
      legacyPrivateProducts.push(product);
    }
    privateSteps.push(route(unmarked?'0.14':stored||from,target,entries));
  }
  const retry=!fresh&&!steps.length;
  const profiles=retry?entries.filter(e=>e.to===target).map(e=>({to:e.to,products:e.up.products})):steps;
  const regenerate=Object.fromEntries(m.products.map(p=>[p,regeneration(join(data,'products',p),p,profiles,retry)]));
  const organize=steps.filter(step=>step.products.featureFolders).flatMap(step=>m.products.map(product=>({
    id:hash(JSON.stringify([product,'organize-feature-folders',step.to])),entity:'product:'+product,
    action:'organize-feature-folders',field:'Feature folders',version:step.to,status:'pending'
  })));
  // A schema-neutral release can still change the widget. Only the target
  // bundle can supply it, including when Git already advanced the team guide.
  const sync=target+'.0'===pluginVersion()&&compare(from,target)<=0;
  const inspectors=sync?syncInspectors(data,m,{dry:true}):[];
  if(plan)return {fresh,legacy,products:m.products,inspectors,legacyPrivateProducts,from,target,steps,privateSteps,regenerate,organize,
    preservedOnDowngrade:steps.flatMap(s=>[...(s.products.archive||[]),...(s.private.archive||[])])};
  const restore=snapshot({data,state,worktree,backup},m);
  try{
    if(fresh){
      const dir=join(data,'products',repo);
      for(const name of ['frontend','backend','tests','documentation'])save(join(dir,name+'.json'),[]);
      save(join(dir,'index.json'),{revision:'unindexed',source:'Git'});
    }
    for(const step of steps){
      m.products.forEach((product,i)=>{
        const dir=join(data,'products',product),priv=scopes[i];
        checkIndexes(dir);
        const queue=join(dir,'migration-tasks.json');
        const tasks=existsSync(queue)?read(queue):[];
        const known=new Set(tasks.map(t=>t.id));
        tasks.push(...regenerate[product].filter(t=>t.version===step.to&&!known.has(t.id)));
        tasks.push(...organize.filter(t=>t.entity==='product:'+product&&t.version===step.to&&!known.has(t.id)));
        for(const folder of readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory())){
          for(const name of readdirSync(join(dir,folder.name)).filter(f=>f.endsWith('.json'))){
            validate(read(join(dir,folder.name,name)),name);
            const record=transform(join(dir,folder.name,name),step.products,
              join(priv,'archive',hash(folder.name+'/'+name)));
            validate(record,name);
            for(const field of step.products.analyze){
              if(record[field]!=null&&record[field]!=='')continue;
              const id=hash(JSON.stringify([product,record.id,field,step.to]));
              if(!tasks.some(t=>t.id===id))tasks.push({id,entity:record.id,field,version:step.to,status:'pending'});
            }
          }
        }
        if(tasks.length)save(queue,tasks);
        const higher=compare(step.from,step.to)>0?step.from:step.to;
        inspector(join(data,'inspector',product),product,step,join(priv,'inspector-history',higher));
      });
    }
    if(fresh||steps.length)save(manifest,{...m,schemaVersion:target});
    const config=join(data,'config.json');
    const team=existsSync(config)?read(config):{application:m.repo};
    if(team.version!==target)save(config,{...team,version:target});
    scopes.forEach((dir,i)=>{
      const file=join(dir,'private.json');
      for(const step of privateSteps[i])if(existsSync(file))transform(file,step.private,join(dir,'archive','private'));
      save(join(dir,'schema.json'),{version:target});
    });
    // Only consuming upgrades supply the plugin. Building release fixtures stays offline.
    const regenerationReport=Object.values(regenerate).some(tasks=>tasks.length)
      ?onRegenerate?.(regenerate):undefined;
    if(onOrganize&&profiles.some(step=>step.products.featureFolders))
      for(const product of m.products)onOrganize(join(data,'products',product),product);
    if(inspectors.length){
      const history=product=>join(scopes[m.products.indexOf(product)],'inspector-history',target,'automatic');
      syncInspectors(data,m,{
        before({product,directory,from:prior,to}){
          if(prior===to)return;
          const dir=history(product);
          archiveInspector(directory,dir);
          for(const file of generated){
            const source=join(directory,'dev',prior,file);
            if(existsSync(source))cpSync(source,join(dir,'before','dev',file));
          }
        },
        after({product,directory,from:prior,to}){
          if(prior!==to)save(join(history(product),'digests.json'),files.map(f=>hash(readFileSync(join(directory,f)))));
        }
      });
    }
    save(join(backup,'migration.json'),{from,target,steps,privateSteps,regenerationReport,completed:new Date().toISOString()});
    return {fresh,from,target,steps,restore,repo:m.repo,regenerationReport,inspectors};
  }catch(error){restore();throw error}
}
