import {hash,read,save,snapshot,scopeDirectory} from './recovery.mjs';
import {checkRelease,checkTransform,transforms,workspace} from './transforms.mjs';
import {active,fieldsFor,folderTask,missingTasks,recordsOf,rewriteTask,titleAsked} from './tasks.mjs';
import {olderVersions,removeOlderBuilds} from './versions.mjs';
import {errorFolder,errorId,openErrors,saveErrors} from '../plugins/contexture/skills/contexture-maintain/scripts/conversion.mjs';
export {hash,read,save};
import {isDeepStrictEqual} from 'node:util';
import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,readdirSync,cpSync,rmSync,lstatSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {needsBusinessTitle} from '../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs';
import {upgrade,assets,pluginVersion,syncInspectors} from '../plugins/contexture/skills/setup/scripts/upgrade.mjs';

const here=dirname(fileURLToPath(import.meta.url));
export const registry=read(join(here,'registry.json'));
// The release a guide first used, from its first committed manifest. A manifest without a version predates versions and counts as 0.14.
// A shallow clone may know only a later manifest. Then fewer old tasks come back, never too many.
export function guideOrigin(root,manifest='contexture/manifest.json'){
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  try{
    const first=git('log','--diff-filter=A','--format=%H','--reverse','--',manifest).split('\n')[0];
    if(!first)return;
    const {format,schemaVersion='0.14'}=JSON.parse(git('show',first+':'+manifest));
    version(schemaVersion);
    return format==='contexture/1'?schemaVersion:undefined;
  }catch{return}
}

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

// Run by the release check. The declared route must also be complete in both directions.
export function validateSteps(version,entries=registry,available=transforms){
  const [first]=entries;
  if(!first||entries.at(-1).to!==version)throw Error('Release '+version+' has no entry in migrations/registry.json');
  if(route(first.from,version,entries).length!==entries.length||route(version,first.from,entries).length!==entries.length)
    throw Error('Some entries in migrations/registry.json are never reached');
  checkRelease(entries,{compare,available});
}
// Files outside products/ and inspector/ that a step may write, so a snapshot can hold them.
export const stepFiles=(available=transforms)=>[...new Set([...available.values()].flatMap(step=>step.writes??[]))];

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
// Work everything out before the first write, so a record that fails stays exactly as it was.
function transform(file,profile,archive,{available=transforms,up,at}={}){
  const before=read(file),effects=[];
  let record=structuredClone(before);
  for(const [old,key] of Object.entries(profile.rename)){
    if(!Object.hasOwn(record,old))continue;
    if(key in record)throw Error('Mapping collision in '+file);
    record[key]=record[old];
    delete record[old];
  }
  for(const field of profile.archive||[]){
    if(!Object.hasOwn(record,field))continue;
    const saved=join(archive,hash(field)+'.json'),value=record[field];
    if(existsSync(saved))throw Error('Unresolved archived field '+field);
    effects.push(()=>save(saved,value));
    delete record[field];
  }
  for(const field of profile.restore||[]){
    const saved=join(archive,hash(field)+'.json');
    if(!existsSync(saved))continue;
    if(field in record)throw Error('Restore collision for '+field);
    record[field]=read(saved);
    effects.push(()=>rmSync(saved));
  }
  for(const id of at?profile.transforms??[]:[]){
    const step=available.get(id),change=step[up?'up':'down']?.record;
    if(!change)continue;
    const old=()=>step.outdated.record({...at,record:structuredClone(record)});
    // A record already in the wanted format is left alone, which makes a repeat safe.
    if(!!old()!==up)continue;
    const next=change({...at,record:structuredClone(record)});
    validate(next,at.name);
    if(next.id!==record.id)throw Error('The upgrade step '+id+' changed the record ID');
    if((next.history?.length??0)<(record.history?.length??0))throw Error('The upgrade step '+id+' dropped history');
    record=next;
    // Going back, a record the step never touched is in neither format, so only up can be proved.
    if(up&&old())throw Error('It is still in the old format after the step '+id);
  }
  if(at)validate(record,at.name);
  if(!isDeepStrictEqual(record,before))save(file,record);
  for(const effect of effects)effect();
  return record;
}
// The private file of one product on this computer. It never reaches the shared error folder,
// so a step that fails here undoes the whole upgrade.
function transformPrivate(file,step,available){
  const up=compare(step.from,step.to)<0;
  for(const id of step.products.transforms??[]){
    const rule=checkTransform(id,available.get(id)),change=rule[up?'up':'down']?.private;
    if(!change)continue;
    const value=read(file),old=rule.outdated.private({value:structuredClone(value)});
    if(!!old!==up)continue;
    const next=change({value:structuredClone(value)});
    if(up&&rule.outdated.private({value:structuredClone(next)}))throw Error('Private state is still in the old format after the step '+id);
    if(!isDeepStrictEqual(next,value))save(file,next);
  }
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

// Queue new drafts, never erase the live record or its protections.
function regeneration(dir,product,steps,retry,unreadable,rebuilt){
  if(!steps.some(step=>step.products.dropAndRegenerate?.length||step.products.businessTitles))return [];
  const queue=join(dir,'migration-tasks.json');
  if(retry&&!existsSync(queue))return [];
  const {records,whole}=recordsOf(dir,validate);
  if(!whole)unreadable.add(product);
  const seen=new Map([...existsSync(queue)?read(queue):[],...rebuilt].map(t=>[t.id,t]));
  const tasks=[];
  for(const step of steps){
    for(const [entity,r] of records){
      if(!active(r))continue;
      const fields=fieldsFor(step.products,r);
      // One open request for a title is enough, also when an earlier upgrade made it.
      if(step.products.businessTitles&&needsBusinessTitle(r)&&!titleAsked([...tasks,...seen.values()],entity,step.to))fields.push('Title');
      if(!fields.length)continue;
      const task=rewriteTask(product,entity,fields,step.to),prior=seen.get(task.id);
      if(!prior&&!retry)tasks.push(task);
      // Reconstruct scope from trusted release selectors, never from a host task. A task that
      // was only just put back waits for the next upgrade, so a rebuild never calls a model.
      if(prior?.status==='pending'&&!prior.proposal&&!rebuilt.includes(prior)&&prior.action===task.action&&prior.entity===entity&&
         prior.version===step.to&&JSON.stringify(prior.fields)===JSON.stringify(fields))tasks.push(prior);
    }
  }
  return tasks.sort((a,b)=>a.id.localeCompare(b.id));
}

export function migrate({data,state,worktree,repo,target,backup,entries=registry,plan=false,localVersion,onRegenerate,onOrganize,
  available=transforms,authored=true,origin}){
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
  const steps=route(from,target,entries),up=compare(from,target)<=0;
  // Problems an earlier upgrade left behind start again from the format they are still in.
  const open=authored&&!fresh?openErrors(data):[];
  for(const step of [...steps,...open.flatMap(e=>e.from&&up&&compare(e.from,from)<0?route(e.from,from,entries):[])])
    for(const id of step.products.transforms??[])checkTransform(id,available.get(id));
  const scopes=m.products.map(p=>scopeDirectory(state,m.repo,worktree,p));
  const privateSteps=[],legacyPrivateProducts=[];
  const extra=[...new Set([...stepFiles(available),...open.map(e=>e.at+'/'+errorFolder),target+'/'+errorFolder])];
  const paths=[manifest,join(data,'products'),join(data,'inspector'),...extra.map(name=>join(data,name)),...scopes];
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
  const profiles=retry?entries.filter(e=>compare(e.to,target)<=0).map(e=>({to:e.to,products:e.up.products})):steps;
  const unreadable=new Set();
  // The oldest release this guide is known to have used. A guide that started later never
  // passed the earlier steps, so it owes none of their tasks.
  const first=[from,m.firstVersion,origin].filter(v=>v!==undefined).reduce((a,b)=>compare(a,b)<=0?a:b);
  const passed=authored&&!fresh&&up?entries.filter(e=>compare(e.to,from)<=0&&compare(e.to,first)>0).map(e=>({to:e.to,products:e.up.products})):[];
  const rebuilt=Object.fromEntries(m.products.map(p=>[p,missingTasks(join(data,'products',p),p,passed,validate)]));
  const counts=Object.fromEntries(Object.entries(rebuilt).map(([p,tasks])=>[p,tasks.filter(t=>t.action!=='organize-feature-folders').length]).filter(([,n])=>n));
  const regenerate=Object.fromEntries(m.products.map(p=>[p,regeneration(join(data,'products',p),p,profiles,retry,unreadable,rebuilt[p])]));
  const organize=steps.filter(step=>step.products.featureFolders).flatMap(step=>m.products.map(product=>folderTask(product,step.to)));
  // A schema-neutral release can still change the widget. Only the target
  // bundle can supply it, including when Git already advanced the team guide.
  const sync=target+'.0'===pluginVersion()&&compare(from,target)<=0;
  const inspectors=sync?syncInspectors(data,m,{dry:true}):[];
  if(plan)return {fresh,legacy,products:m.products,inspectors,legacyPrivateProducts,from,target,steps,privateSteps,regenerate,organize,rebuilt:counts,
    // What this upgrade clears once the new release works, and what earlier ones left open.
    removes:up?olderVersions(data,target):[],openProblems:open.map(({id,file,reason})=>({id,file,reason})),
    preservedOnDowngrade:steps.flatMap(s=>[...(s.products.archive||[]),...(s.private.archive||[])])};
  const restore=snapshot({data,state,worktree,backup,names:extra},m);
  try{
    if(fresh){
      const dir=join(data,'products',repo);
      for(const name of ['frontend','backend','tests','documentation'])save(join(dir,name+'.json'),[]);
      save(join(dir,'index.json'),{revision:'unindexed',source:'Git'});
    }
    const problems=new Map(),before=new Map(open.map(e=>[e.id,e])),queues=new Map();
    const report=(file,step,{from,reason,todo,...row})=>{
      const id=errorId(file,step.name);
      if(!up)throw Error((file??step.name)+' '+reason);
      problems.set(id,{id,...(file?{file}:{step:step.name}),...row,from,to:target,reason,todo,found:before.get(id)?.found??new Date().toISOString()});
    };
    const queueOf=product=>{
      if(!queues.has(product)){
        const file=join(data,'products',product,'migration-tasks.json');
        try{queues.set(product,existsSync(file)?read(file):[])}
        catch(error){throw Error('contexture/products/'+product+'/migration-tasks.json cannot be read. Restore it from Git, then upgrade again. '+error.message)}
      }
      return queues.get(product);
    };
    function advance({product,folder,name},step){
      const path='contexture/products/'+product+'/'+folder+'/'+name,file=join(data,'products',product,folder,name);
      if(problems.has(errorId(path)))return;
      const tasks=queueOf(product);
      let kept;
      try{
        kept=readFileSync(file);
        const at={product,folder,name},archive=join(scopes[m.products.indexOf(product)],'archive',hash(folder+'/'+name));
        try{validate(read(file),name)}
        catch(error){unreadable.add(product);throw Error('It is not a readable guide record. '+error.message)}
        const record=transform(file,step.products,archive,{available,up:compare(step.from,step.to)<0,at});
        for(const field of step.products.analyze){
          if(record[field]!=null&&record[field]!=='')continue;
          const id=hash(JSON.stringify([product,record.id,field,step.to]));
          if(!tasks.some(t=>t.id===id))tasks.push({id,entity:record.id,field,version:step.to,status:'pending'});
        }
      }catch(error){
        // The live file stays, so its rules and protections stay too.
        let payload;
        try{payload=JSON.parse(kept)}catch{payload=String(kept??'')}
        const record=typeof payload?.id==='string'?payload.id:undefined;
        report(path,step,{product,...(record?{record}:{}),from:step.from,reason:error.message.replaceAll(data,'contexture'),
          todo:'Correct '+path+' so that it is a valid record in the '+target+' format. The payload below is the file as the upgrade found it. Keep the ID, the wording, the decisions and the history. Then resolve this problem. The next upgrade also tries again.',
          sha256:hash(kept??''),payload});
      }
    }
    function whole(name,step){
      const rule=available.get(name),change=rule[compare(step.from,step.to)<0?'up':'down']?.guide;
      if(!change||problems.has(errorId(null,name)))return;
      const todo='Read the reason, make the change it describes by hand and check the guide. '+rule.changes+' The next upgrade also tries again.';
      try{
        const work=workspace(data,{manifest:m,from:step.from,to:step.to,writes:rule.writes});
        // A file the step already changed belongs to the team from then on.
        if(compare(step.from,step.to)<0&&!rule.outdated.guide(work.guide).length)return;
        change(work.guide);
        const left=compare(step.from,step.to)<0?new Set(rule.outdated.guide(work.guide)):[];
        for(const row of work.problems){
          if(!row?.file||!row.reason)throw Error('The upgrade step '+name+' reported a problem without a file and a reason');
          left.delete?.(row.file);
          const bytes=existsSync(join(data,row.file))?readFileSync(join(data,row.file)):null;
          report('contexture/'+row.file,{name},{from:step.from,reason:row.reason,todo:row.todo??todo,transform:name,
            ...(bytes?{sha256:hash(bytes)}:{}),payload:row.payload??(bytes?String(bytes):null)});
        }
        if([...left].length)throw Error('Still in the old format after the step: '+[...left].slice(0,5).join(', '));
        work.commit();
      }catch(error){report(null,{name},{from:step.from,reason:error.message.replaceAll(data,'contexture'),todo,payload:null})}
    }
    const recordFiles=product=>{
      const dir=join(data,'products',product);
      return readdirSync(dir,{withFileTypes:true}).filter(d=>d.isDirectory()).flatMap(folder=>
        readdirSync(join(dir,folder.name)).filter(f=>f.endsWith('.json')).map(name=>({product,folder:folder.name,name})));
    };
    for(const product of m.products)queueOf(product).push(...rebuilt[product]);
    // First bring what an earlier upgrade could not convert up to where the guide is now.
    const repeated=new Set();
    if(up)for(const error of open){
      if(error.damaged||compare(error.from,from)>=0){problems.set(error.id,error);continue}
      const [,product,folder,name]=/^contexture\/products\/([^/]+)\/([^/]+)\/([^/]+\.json)$/.exec(error.file??'')??[];
      for(const step of route(error.from,from,entries)){
        const id=error.transform??error.step;
        if(!id){if(m.products.includes(product)&&existsSync(join(data,'products',product,folder,name)))advance({product,folder,name},step)}
        else if((step.products.transforms??[]).includes(id)&&!repeated.has(id)){repeated.add(id);whole(id,step)}
      }
    }
    for(const step of steps){
      for(const product of m.products){
        checkIndexes(join(data,'products',product));
        const tasks=queueOf(product),known=new Set(tasks.map(t=>t.id));
        tasks.push(...regenerate[product].filter(t=>t.version===step.to&&!known.has(t.id)));
        tasks.push(...organize.filter(t=>t.entity==='product:'+product&&t.version===step.to&&!known.has(t.id)));
        for(const record of recordFiles(product))advance(record,step);
      }
      for(const id of step.products.transforms??[])whole(id,step);
      const higher=compare(step.from,step.to)>0?step.from:step.to;
      m.products.forEach((product,i)=>inspector(join(data,'inspector',product),product,step,join(scopes[i],'inspector-history',higher)));
    }
    // The same release again. A branch merged since can bring back a file in an older format.
    for(const {from,to,up:{products}} of retry?entries.filter(e=>compare(e.to,target)<=0):[]){
      const ids=products.transforms??[],step={from,to,products:{rename:{},analyze:[],transforms:ids}};
      if(authored&&ids.some(id=>available.get(id)?.up?.record))
        for(const product of m.products)for(const record of recordFiles(product))advance(record,step);
      if(authored)for(const id of ids)whole(id,step);
    }
    for(const [product,tasks] of queues)if(tasks.length)save(join(data,'products',product,'migration-tasks.json'),tasks);
    // Going back returns every file to the older format, so newer problems no longer apply.
    if(!up)for(const error of open)if(error.damaged||compare(error.from,target)<0)problems.set(error.id,error);
    if(authored&&(problems.size||open.length))saveErrors(data,target,[...problems.values()]);
    if(fresh||steps.length)save(manifest,{...m,schemaVersion:target,firstVersion:first});
    const config=join(data,'config.json');
    const team=existsSync(config)?read(config):{application:m.repo};
    if(team.version!==target)save(config,{...team,version:target});
    scopes.forEach((dir,i)=>{
      const file=join(dir,'private.json');
      for(const step of privateSteps[i])if(existsSync(file)){
        transform(file,step.private,join(dir,'archive','private'));
        transformPrivate(file,step,available);
      }
      save(join(dir,'schema.json'),{version:target});
    });
    // Only consuming upgrades supply the plugin. Building release fixtures stays offline.
    // A product with an unreadable record waits. Its tasks stay open and the rest goes on.
    const work=Object.fromEntries(Object.entries(regenerate).filter(([product])=>!unreadable.has(product)));
    const regenerationReport=Object.values(work).some(tasks=>tasks.length)
      ?onRegenerate?.(work):undefined;
    const folders=profiles.some(step=>step.products.featureFolders&&(!retry||step.to===target));
    if(onOrganize)
      for(const product of m.products)if((folders||rebuilt[product].some(t=>t.action==='organize-feature-folders'))&&!unreadable.has(product))onOrganize(join(data,'products',product),product);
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
    const builds=sync&&!fresh?removeOlderBuilds(data,target):{removed:[],kept:[]};
    const unconverted=[...problems.values()].map(({id,file,step,reason})=>({id,file,step,reason}));
    save(join(backup,'migration.json'),{from,target,steps,privateSteps,regenerationReport,problems:unconverted,builds,completed:new Date().toISOString()});
    return {fresh,from,target,steps,restore,repo:m.repo,regenerationReport,inspectors,problems:unconverted,builds,rebuilt:counts};
  }catch(error){restore();throw error}
}
