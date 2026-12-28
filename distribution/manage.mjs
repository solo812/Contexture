import {execFileSync,spawnSync} from 'node:child_process';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline/promises';
import {homedir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {constants,copyFileSync,cpSync,existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs';
import {ownsProject,placement,verifyProject,remember} from '../tools/hosting.mjs';
import {appleCodex,installPlugins} from '../tools/rebuild.mjs';
import {organize} from '../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs';
import {save as saveLink} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {regenerateFields} from '../plugins/contexture/skills/document-product/scripts/regenerate.mjs';
import {forget,locked,snapshot,restoreSnapshot} from '../migrations/recovery.mjs';
import {compare,migrate,read,save,stepFiles,version} from '../migrations/engine.mjs';
import {removeOlderReleases} from '../migrations/versions.mjs';
import {ignoreText} from '../migrations/transforms/share-conversion-errors.mjs';
import {errorFolder} from '../plugins/contexture/skills/contexture-maintain/scripts/conversion.mjs';
import {eraseOldPasscodes} from '../plugins/contexture/skills/contexture-maintain/scripts/old-passcodes.mjs';

const docker=args=>execFileSync('docker',args,{encoding:'utf8'}).trim();
const guide='contexture-developer-guide.md';
// Run while the service is stopped, inside the migration snapshot and install lock.
// Never dispatch during a preview, a software build or an integration-only reload.
// Matching a version the team already migrated to never rewrites the shared guide.
// The release a guide started with, from the first manifest Git knows. A shallow clone may know
// only a later one. Then fewer old tasks come back, never too many.
export function guideOrigin(root){
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
  try{
    const first=git('log','--diff-filter=A','--format=%H','--reverse','--','contexture/manifest.json').split('\n')[0];
    if(!first)return;
    const {format,schemaVersion='0.14'}=JSON.parse(git('show',first+':contexture/manifest.json'));
    version(schemaVersion);
    return format==='contexture/1'?schemaVersion:undefined;
  }catch{return}
}
function migrateHost(root,options,authored=true){
  if(!authored)return migrate({...options,authored:false});
  const result=migrate({...options,onOrganize:(dir,product)=>organize(dir,product,saveLink),onRegenerate:work=>{
    const report=regenerateFields(root,work,appleCodex);
    console.log('Guide regeneration',report);
    return report;
  }});
  reportProblems(root,result);
  return result;
}
function reportProblems(root,{target,problems,builds,rebuilt}){
  for(const [product,n] of Object.entries(rebuilt))console.log('The upgrade tasks of '+product+' were missing. Put back '+n.toLocaleString('en-US')+' that are still open.');
  if(problems.length){
    const folder='contexture/'+target+'/'+errorFolder+'/';
    console.log('Could not convert '+problems.length+(problems.length===1?' guide item. It is':' guide items. They are')+' unchanged and listed in '+folder+'. Your agent offers to work through '+(problems.length===1?'it':'them')+' at its next session.');
    if(spawnSync('git',['check-ignore','-q',folder+problems[0].id+'.json'],{cwd:root}).status===0)
      console.warn('Git ignores '+folder+', so teammates will not see it. In the .gitignore that names the release folders, use these two lines instead:\n'+
        '/contexture/[0-9]*.[0-9]*/*\n!/contexture/[0-9]*.[0-9]*/'+errorFolder+'/');
  }
  for(const path of builds.kept)console.warn('Kept contexture/'+path+'. It holds files Contexture did not make. Review and remove it.');
}
// The new release works, so the older downloads are no longer the way back. A folder that
// cannot be removed is said and never undoes a working upgrade.
function clearReleases(data,target){
  try{
    const {removed,kept}=removeOlderReleases(data,target);
    if(removed.length)console.log('Removed older release files: '+removed.map(v=>'contexture/'+v).join(', '));
    for(const path of kept)console.warn('Kept contexture/'+path+'. It holds files Contexture did not make. Review and remove it.');
  }catch(error){console.warn('Older release files could not be removed: '+error.message)}
}
// The register is gone from the checkout. Until the new release worked, the snapshot still
// needed its copy. Neither that nor the copies of the old plugin outlive the upgrade.
function clearPasscodes(config,base,target){
  if(compare(target,'1.10')<0)return;
  try{
    forget(base,'approvers.json');
    eraseOldPasscodes(config);
  }catch(error){console.warn('Old approval passcode files could not be removed: '+error.message)}
}
async function available(port){
  return new Promise((ok,fail)=>{
    const socket=createServer();
    socket.once('error',e=>e.code==='EADDRINUSE'?ok(false):fail(e));
    socket.listen(port,'127.0.0.1',()=>socket.close(()=>ok(true)));
  });
}
// A stopped project still needs its port when it starts again.
function reservedPorts(config,key){
  const dir=join(config,'deployments');
  return new Set((existsSync(dir)?readdirSync(dir):[]).filter(f=>f.endsWith('.json')&&f!==key+'.json').map(f=>read(join(dir,f)).port));
}
function replace(source,file){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  copyFileSync(source,file+'.tmp',1);
  renameSync(file+'.tmp',file);
}
// Gemini and Claude both auto-discover hooks/hooks.json with incompatible event names.
export function geminiExtension(current,market){
  const dest=join(market,'gemini');
  mkdirSync(join(dest,'hooks'),{recursive:true,mode:0o700});
  replace(join(current,'gemini-extension.json'),join(dest,'gemini-extension.json'));
  replace(join(current,'hooks/gemini.json'),join(dest,'hooks/hooks.json'));
  cpSync(join(current,'skills'),join(dest,'skills'),{recursive:true});
  return dest;
}
// Skip a client that cannot take the plugin or already has it from a source build
// or another marketplace. A second copy would run every hook twice.
function needsPlugin(client,root){
  const ask=args=>spawnSync(client,args,{cwd:root,encoding:'utf8',timeout:20000,stdio:['ignore','pipe','ignore']});
  if(ask(['--version']).status!==0)return false;
  let rows;
  try{const list=JSON.parse(ask(['plugin','list','--json']).stdout);rows=Array.isArray(list)?list:list.installed??[]}
  catch{
    console.log('Skipped '+client+'. This version cannot list plugins. Update it, then run npx @solo812/contexture install.');
    return false;
  }
  const other=rows.find(p=>{
    const id=p.id??p.pluginId??'';
    return id.startsWith('contexture@')&&id!=='contexture@contexture-release'&&p.enabled&&(!p.projectPath||p.projectPath===root);
  });
  if(other)console.log('Kept '+(other.id??other.pluginId)+' '+other.version+', already enabled in '+client+'.');
  return !other;
}
function integrations(root,bundle,v){
  const home=join(homedir(),'.config/contexture');
  const detected=name=>spawnSync(name,['--version'],{stdio:'ignore'}).status===0;
  const plugin=name=>needsPlugin(name,root)?name:null;
  const codex=plugin('codex'),claude=plugin('claude');
  const gemini=detected('gemini');
  if(!codex&&!claude&&!gemini)return;
  const market=join(home,'release-marketplace');
  const current=join(market,'plugins/contexture');
  // Every project on this computer shares one plugin. An older project gets the
  // newest one at hand, either from this installer or already installed.
  const mine=dirname(dirname(fileURLToPath(import.meta.url)));
  const carried=read(join(mine,'manifest.json')).version;
  if(compare(carried,v)>0){bundle=mine;v=carried}
  const shared=join(current,'.codex-plugin/plugin.json');
  if(existsSync(shared)){
    const newest=read(shared).version.split('.').slice(0,2).join('.');
    if(compare(newest,v)>0){bundle=market;v=newest}
  }
  mkdirSync(market,{recursive:true,mode:0o700});
  const marker=join(market,'installed.json');
  const clients={version:v,codex,claude,gemini};
  if(existsSync(marker)&&JSON.stringify(read(marker))===JSON.stringify(clients)&&existsSync(current)){
    if(claude)installPlugins(root,market,v+'.0',{claude});
    return;
  }
  const upgrade=bundle!==market;
  if(upgrade&&existsSync(current))renameSync(current,current+'.old');
  try{
    if(upgrade)for(const part of ['plugins','.agents','.claude-plugin'])cpSync(join(bundle,part),join(market,part),{recursive:true});
    if(upgrade)for(const file of ['.agents/plugins/marketplace.json','.claude-plugin/marketplace.json']){
      const path=join(market,file);
      save(path,{...read(path),name:'contexture-release'});
    }
    if(codex||claude)installPlugins(root,market,v+'.0',{codex,claude});
    if(gemini)execFileSync('gemini',['extensions','link',geminiExtension(current,market)],{cwd:root,stdio:'inherit'});
    save(marker,clients);
    rmSync(current+'.old',{recursive:true,force:true});
  }catch(error){
    if(upgrade)rmSync(current,{recursive:true,force:true});
    if(existsSync(current+'.old'))renameSync(current+'.old',current);
    throw error;
  }
}
function checkState(plan){
  if(plan.prior.state&&plan.state!==plan.prior.state)
    throw Error('Use the registered private state directory before migrating this checkout');
}

async function checkStopped(plan){
  if(['native','docker'].includes(plan.prior.mode)&&!await available(plan.prior.port||plan.port))
    throw Error('Stop the previous Contexture service on port '+(plan.prior.port||plan.port)+' before migrating this checkout');
}

export async function deployRelease({root,bundle,command,active,receipt,team}){
  const data=join(root,'contexture');
  if(lstatSync(data,{throwIfNoEntry:false})?.isSymbolicLink())throw Error('Unexpected handbook link');
  const target=read(join(bundle,'manifest.json')).version;
  version(target);
  const prior=active?read(receipt):{};
  const down=active&&compare(target,active)<0;
  if(command!=='migrate'&&!(command==='install'&&team?.version===target)&&Boolean(down)!==(command==='downgrade'))throw Error('Use downgrade with a lower release or update with a newer one');
  const old=join(data,active||target);
  let name=team?.application||prior.application||process.env.CONTEXTURE_NAME;
  if(!name&&existsSync(join(data,'manifest.json')))name=read(join(data,'manifest.json')).repo;
  if(!name&&command==='migrate')name=basename(root);
  if(!name){
    const prompt=createInterface({input:process.stdin,output:process.stdout});
    try{name=(await prompt.question('Application name ('+basename(root)+'): ')).trim()||basename(root)}
    finally{prompt.close()}
  }
  const repo=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  if(!repo||repo.length>51)throw Error('Choose a short application name containing letters or digits');
  let project=prior.project||process.env.CONTEXTURE_COMPOSE_PROJECT||repo+'-contexture';
  const plan=placement(root,{...process.env,CONTEXTURE_COMPOSE_PROJECT:project});
  if(active&&prior.worktree!=='local-'+plan.key)throw Error('Wrong checkout for this deployment');
  checkState(plan);
  if(command==='migrate'){
    const preview=migrate({data,state:plan.state,worktree:'local-'+plan.key,repo,target,localVersion:active,origin:guideOrigin(root),plan:true});
    console.log(JSON.stringify(preview,null,2));
    return;
  }
  if(!active)await checkStopped(plan);
  // A second checkout or another app with this name gets a project of its own.
  if(!active&&!process.env.CONTEXTURE_COMPOSE_PROJECT&&!ownsProject(project,plan.key,docker))
    plan.project=project=repo.slice(0,44)+'-contexture-'+plan.key.slice(0,6);
  verifyProject(plan,docker);
  if(!active&&!process.env.CONTEXTURE_PORT){
    if(team?.port!==undefined&&!plan.prior.port){
      if(!Number.isInteger(team.port)||team.port<1024||team.port>65535)throw Error('Use a port between 1024 and 65535 in contexture/config.json');
      plan.port=team.port;
    }
    const reserved=reservedPorts(plan.config,plan.key);
    while(plan.port<65535&&(reserved.has(plan.port)||!await available(plan.port)))plan.port++;
  }
  const worktree='local-'+plan.key,dir=join(data,target);
  const base=join(plan.config,'recovery',plan.key);
  return locked(base,async()=>{
    const backup=join(base,String(Date.now()));
    const options={data,state:plan.state,worktree,repo,target,backup,localVersion:active,origin:guideOrigin(root)};
    const preview=migrate({...options,plan:true});
    if(!active&&preview.from!==target&&compare(preview.from,target)>0)throw Error('Use the newer release to migrate this handbook down first');
    if(active&&preview.from!==active&&preview.from!==target)throw Error('Installed version and handbook disagree');
    if(existsSync(join(root,guide))&&!readFileSync(join(root,guide),'utf8').startsWith('<!-- Contexture developer guide'))
      throw Error('Unrelated guide at host root');
    // A clone can bring the conversion errors of this release before its files.
    const names=!existsSync(dir)?[]:lstatSync(dir).isDirectory()?readdirSync(dir):null;
    const shipped=!!names?.includes('manifest.json');
    if(!names||(shipped?read(join(dir,'manifest.json')).version!==target:names.some(n=>n!==errorFolder)))
      throw Error('Unexpected deployment directory');
    if(!shipped)cpSync(bundle,dir,{recursive:true,mode:constants.COPYFILE_FICLONE});
    mkdirSync(plan.state,{recursive:true,mode:0o700});
    const env={...process.env,CONTEXTURE_WORKTREE:worktree,CONTEXTURE_PORT:String(plan.port),
      CONTEXTURE_UID:String(process.getuid()),CONTEXTURE_GID:String(process.getgid()),CONTEXTURE_STATE_DIR:plan.state};
    const compose=(folder,...args)=>execFileSync('docker',['compose','-p',project,'--env-file','/dev/null','-f','compose.yaml',...args],
      {cwd:folder,env,stdio:'inherit'});
    // The old release folder can be gone, for example after a clean checkout. Its containers
    // still carry the project name, so stop and restart them by name alone. Once the new
    // release has started, those containers run the new images and cannot be restarted as the old one.
    const folder=existsSync(join(old,'compose.yaml'));
    // A Compose file named in the environment must not stand in for the missing one.
    const {COMPOSE_FILE,COMPOSE_PATH_SEPARATOR,...byName}=env;
    const previous=(action)=>folder
      ?compose(old,...(action==='stop'?['stop']:['up','-d','--wait']))
      :execFileSync('docker',['compose','-p',project,'--env-file','/dev/null',action],{env:byName,stdio:'inherit'});
    let started=false;
    compose(dir,'pull');
    if(active)previous('stop');
    let result;
    try{
      result=migrateHost(root,options,command!=='install'||preview.steps.length>0);
      console.log('Recovery snapshot '+backup);
      started=true;
      compose(dir,'up','-d','--wait');
      const url='http://127.0.0.1:'+plan.port;
      for(const path of ['/','/health/ready']){
        const response=await fetch(url+path,{redirect:'error',signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error('Service failed at '+path);
      }
      // The service works without a client. Report the problem and keep it running.
      try{integrations(root,bundle,target)}
      catch(error){console.warn('Coding agent setup needs attention: '+error.message+'\nFix it, then run npx @solo812/contexture install.')}
      // Leave a teammate's clean checkout clean.
      const settings=join(data,'config.json');
      if(team?.version!==target||team.application!==name)
        save(settings,{hosting:'docker',port:plan.port,...team,application:name,version:target});
      const ignore=join(data,'.gitignore');
      if(!existsSync(ignore)&&spawnSync('git',['check-ignore','-q','contexture/'+target+'/manifest.json'],{cwd:root}).status!==0)writeFileSync(ignore,ignoreText,{flag:'wx'});
      if(team?.version!==target||!existsSync(join(root,guide)))replace(join(bundle,guide),join(root,guide));
      remember(plan,'docker');
      const portFile=join(plan.config,'ports',plan.key);
      mkdirSync(dirname(portFile),{recursive:true});
      writeFileSync(portFile,String(plan.port));
      const choice=join(plan.config,'onboarding',plan.key+'.json');
      const chosen=existsSync(choice)?read(choice):{inspector:existsSync(join(data,'inspector'))?'enable':'skip'};
      if(chosen.mode!=='docker')save(choice,{...chosen,repo:result.repo,mode:'docker'});
      save(receipt,{application:name,project,version:target,port:plan.port,previous:active,worktree});
      console.log(project+' ready at '+url);
      if(!down){
        clearReleases(data,target);
        clearPasscodes(plan.config,base,target);
      }
    }catch(error){
      if(result){
        compose(dir,'stop');
        result.restore();
      }
      if(active&&started&&!folder){
        error.message+='\nThe guide was restored to '+active+'. Its release folder is missing, so the service stays stopped rather than run '+target+' on that guide. Reinstall it with npx @solo812/contexture@'+active+' install.';
      }else if(active){
        // A failed restart must not hide why the upgrade failed.
        try{previous('start')}
        catch(restart){error.message+='\nThe previous release '+active+' did not restart: '+String(restart.message).split('\n')[0]}
      }
      throw error;
    }
  });
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
  const data=join(root,'contexture'),bundle=dirname(dirname(fileURLToPath(import.meta.url)));
  const [action,target=read(join(bundle,'manifest.json')).version]=process.argv.slice(2);
  if(!['plan','migrate'].includes(action))throw Error('Use plan or migrate [major.minor]');
  const plan=placement(root);
  checkState(plan);
  const base=join(plan.config,'recovery',plan.key);
  const options={data,repo:process.env.CONTEXTURE_NAME,state:plan.state,worktree:'local-'+plan.key,target,origin:guideOrigin(root)};
  if(action==='plan'){
    console.log(JSON.stringify(migrate({...options,plan:true}),null,2));
  }else{
    await checkStopped(plan);
    const backup=join(base,String(Date.now()));
    const result=await locked(base,()=>migrateHost(root,{...options,backup}));
    if(compare(result.from,target)<=0){
      clearReleases(data,target);
      clearPasscodes(plan.config,base,target);
    }
    console.log({from:result.from,target,steps:result.steps.map(s=>s.to),backup});
  }
}

export async function operate({root,receipt,command,arg}){
  const {version:active,port,project,worktree}=read(receipt);
  const plan=placement(root);
  if(plan.project!==project||worktree!=='local-'+plan.key||plan.port!==port||plan.state!==plan.prior.state)
    throw Error('Checkout or placement mismatch. Use the original local settings.');
  const data=join(root,'contexture'),dir=join(data,active);
  const base=join(plan.config,'recovery',plan.key);
  const options={data,state:plan.state,worktree,backup:join(base,String(Date.now()))};
  const env={...process.env,CONTEXTURE_WORKTREE:worktree,CONTEXTURE_PORT:String(port),
    CONTEXTURE_UID:String(process.getuid()),CONTEXTURE_GID:String(process.getgid()),CONTEXTURE_STATE_DIR:plan.state};
  const compose=(...args)=>execFileSync('docker',['compose','-p',project,'--env-file','/dev/null','-f','compose.yaml',...args],
    {cwd:dir,env,stdio:'inherit'});
  verifyProject(plan,docker);
  const config=command==='restore'?{}:read(join(data,'config.json'));
  const status={project,installed:active,required:config.version,portal:'http://127.0.0.1:'+port};
  if(['status','doctor'].includes(command)){
    console.log(status);
    compose('ps');
    if(command==='status')return;
    compose('config','--quiet');
    const preview=migrate({...options,target:active,plan:true});
    if(preview.from!==active||config.version!==active)throw Error('Run install to align with team version');
    for(const path of ['/','/health/ready']){
      const response=await fetch(status.portal+path,{redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!response.ok)throw Error('Unhealthy '+path);
    }
    console.log('Atlas, API, handbook and private schema checks passed');
    return;
  }
  if(command==='stop')return compose('stop');
  if(command==='uninstall'){
    compose('down');
    rmSync(receipt);
    for(const file of [plan.file,join(plan.config,'ports',plan.key)])rmSync(file,{force:true});
    console.log('Removed this Compose deployment. Shared clients, files, state and backups retained.');
    return;
  }
  if(config.version!==active&&command!=='restore')throw Error('Install the team release first');
  const start=()=>compose('up','-d','--wait');
  if(command==='start')return start();
  if(command==='restart')return compose('restart');
  return locked(base,()=>{
    const source=arg&&join(base,arg);
    if(source&&read(join(source,'snapshot.json')).version!==active)
      throw Error('Select the matching deployment version before restoring this snapshot');
    const running=docker(['ps','-q','--filter','label=com.docker.compose.project='+project]);
    if(running)compose('stop');
    let undo;
    try{
      const manifest=command==='restore'?read(join(source,'snapshot.json')):read(join(data,'manifest.json'));
      undo=snapshot({...options,names:[...stepFiles(),active+'/'+errorFolder]},manifest);
      console.log('Backup '+options.backup);
      if(command==='restore'){
        restoreSnapshot({...options,backup:source});
        migrate({...options,target:active,plan:true});
        console.log('Restored '+arg);
      }
      if(running)start();
    }catch(error){
      if(undo&&command==='restore'){compose('stop');undo()}
      if(running)start();
      throw error;
    }
  }, {recover:command==='restore'});
}
