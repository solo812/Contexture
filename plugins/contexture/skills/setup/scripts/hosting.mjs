import {execFileSync} from 'node:child_process';
import {createServer} from 'node:net';
import {fileURLToPath,pathToFileURL} from 'node:url';
// Persist placement only after verifying the service for this checkout.
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,isAbsolute,join,resolve,sep} from 'node:path';
import {createInterface} from 'node:readline/promises';

export function placement(host, env=process.env){
  const key=createHash('sha256').update(host).digest('hex').slice(0,24);
  const config=join(env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const file=join(config,'hosting',key+'.json');
  const prior=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
  const port=Number(env.CONTEXTURE_PORT||prior.port||4780);
  const project=env.CONTEXTURE_COMPOSE_PROJECT||prior.project||'contexture-'+key.slice(0,12);
  const state=env.CONTEXTURE_STATE_DIR||prior.state||join(config,'state');
  if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Choose a loopback port between 1024 and 65535.');
  if(!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(project))throw Error('Use a lowercase Compose project name of up to 63 characters.');
  if(!isAbsolute(state)||/[\r\n]/.test(state))throw Error('Choose an absolute private state directory.');
  const full=resolve(state);
  let parent=full;
  while(!existsSync(parent))parent=dirname(parent);
  const physical=resolve(realpathSync(parent),full.slice(parent.length).replace(/^\/+/, ''));
  if(physical===host||physical.startsWith(host+sep)||host.startsWith(physical+sep)||physical==='/'||
     physical===config||config.startsWith(physical+sep)||!lstatSync(parent).isDirectory()){
    throw Error('Use a dedicated private state directory outside the application and separate from credentials.');
  }
  if(existsSync(physical)&&readdirSync(physical,{withFileTypes:true}).some(entry=>
    entry.name!=='.DS_Store'&&(!entry.isDirectory()||!/^[a-f0-9]{64}$/.test(entry.name)))){
    throw Error('Choose an empty directory or a dedicated Contexture private state folder.');
  }
  return {file,config,key,project,port,state:physical,prior};
}

export function remember(plan,mode){
  const {file,project,port,state}=plan;
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify({mode,project,port,state})+'\n',{flag:'wx',mode:0o600});
  renameSync(tmp,file);
}

export function describe(host,plan,mode){
  console.log('Host '+host+' · '+mode+' · http://127.0.0.1:'+plan.port);
  if(mode==='docker')console.log('Compose project '+plan.project+' · one contexture service for the API and web portal');
  console.log('Runtime '+join(host,'.contexture-runtime')+'\nHandbook '+join(host,'contexture')+'\nPrivate state '+plan.state);
}

// Read-only. List what already starts the host application so setup can offer to
// start Contexture from there. Tracked files only, never Contexture's own.
export function hostStartup(host){
  const files=execFileSync('git',['ls-files','-z'],{cwd:host,encoding:'utf8',maxBuffer:64*1024*1024}).split('\0')
    .filter(file=>file&&!/(^|\/)(contexture[^/]*|node_modules)(\/|$)/i.test(file));
  const named=(pattern,skip)=>files.filter(file=>{
    const name=file.slice(file.lastIndexOf('/')+1);
    return pattern.test(name)&&!skip?.test(name);
  }).slice(0,20);
  return {compose:named(/^(docker-)?compose([.-][\w.-]+)?\.ya?ml$/i),
    scripts:named(/(docker|compose).*\.(sh|ps1|cmd|bat)$/i,/prune|clean|down|stop|remove/i)};
}

export async function askPlacement(host){
  if(!process.stdin.isTTY)throw Error('Use an interactive terminal for --setup or choose --docker or --native explicitly.');
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try{
    const current=placement(host);
    const ask=async(label,value)=>(await rl.question(label+' ['+value+'] ')).trim()||value;
    const {docker,existing,freePort,suggested}=await inspectHosting(host,current);
    console.log(docker.available?'Docker '+docker.engine+' and Compose '+docker.compose+' available.':docker.reason);
    if(existing)console.log('Existing '+existing.mode+' installation on '+existing.port+'. Confirming replaces its managed bundle.');
    const startup=hostStartup(host);
    if(docker.available&&startup.compose.length)console.log('Host Compose files: '+startup.compose.join(', '));
    if(docker.available&&startup.scripts.length)console.log('Host Docker scripts: '+startup.scripts.join(', ')+
      '. One of these can start Contexture too. Add a call to contexture.rebuild.sh --docker after the host stack.');
    console.log('Suggested '+suggested.mode+' portal '+suggested.portal+' and API '+suggested.api);
    const mode=await ask('Hosting (docker/native)',suggested.mode);
    if(!['docker','native'].includes(mode))throw Error('Choose docker or native.');
    if(mode==='docker'&&!docker.available)throw Error(docker.reason);
    const project=mode==='docker'?await ask('Dedicated Compose project',current.project):current.project;
    const port=await ask('Local portal and API port',String(keepsPort(existing,mode)?existing.port:freePort));
    const state=await ask('Private state directory',current.state);
    const plan=placement(host,{...process.env,CONTEXTURE_COMPOSE_PROJECT:project,CONTEXTURE_PORT:port,CONTEXTURE_STATE_DIR:state});
    if(!(existing?.ready&&existing.port===plan.port)&&!await portAvailable(plan.port))throw Error('That port is already in use.');
    if(mode==='docker')verifyProject(plan,runDocker);
    describe(host,plan,mode);
    if((await rl.question('Build and start this service? [y/N] ')).trim().toLowerCase()!=='y')return;
    return {mode,plan};
  }finally{rl.close()}
}

// Every container in a Compose project must carry this checkout's label.
export function ownsProject(project,key,run){
  const rows=run(['ps','-a','--filter','label=com.docker.compose.project='+project,
    '--format','{{.ID}} {{.Label "com.contexture.worktree"}}']);
  return !rows||rows.split('\n').every(row=>row.endsWith(' local-'+key));
}

// Refuse remote daemons and unrelated projects before building or starting.
export function verifyProject(plan,run){
  const endpoint=process.env.DOCKER_CONTEXT || !process.env.DOCKER_HOST
    ? run(['context','inspect','--format','{{.Endpoints.docker.Host}}']) : process.env.DOCKER_HOST;
  if(!endpoint.startsWith('unix://'))throw Error('Choose a local Docker context with a Unix socket.');
  if(!ownsProject(plan.project,plan.key,run))
    throw Error('Choose a dedicated Compose project. This project belongs to another application.');
}

function runDocker(args){
  return execFileSync('docker',args,{encoding:'utf8',timeout:5000,stdio:['ignore','pipe','ignore']}).trim();
}

export function portAvailable(port){
  return new Promise((resolve,reject)=>{
    const server=createServer();
    server.once('error',e=>['EADDRINUSE','EACCES'].includes(e.code)?resolve(false):reject(e));
    server.listen({host:'127.0.0.1',port,exclusive:true},()=>server.close(()=>resolve(true)));
  });
}

// The installer stops a native service before starting its replacement, so Docker
// can take over the same port and existing links keep working.
const keepsPort=(existing,mode)=>!!existing?.ready&&(existing.mode===mode||existing.mode==='native');

export async function inspectHosting(host,plan=placement(host),run=runDocker,free=portAvailable){
  const receipt=join(host,'.contexture-runtime','bundle','receipt.json');
  const mode=plan.prior.mode||(existsSync(receipt)?JSON.parse(readFileSync(receipt,'utf8')).mode:undefined);
  let docker;
  try{
    verifyProject(plan,run);
    const compose=run(['compose','version','--short']);
    const engine=run(['version','--format','{{.Server.Version}}']);
    if(!engine||!compose)throw Error('Docker Engine and Compose are required.');
    docker={available:true,engine,compose};
  }catch(error){
    docker={available:false,reason:error.code?'Local Docker Engine or Compose is unavailable. Check Docker Desktop and its active context.':error.message};
  }
  const currentPortFree=await free(plan.port);
  const ready=!!mode&&!currentPortFree&&await fetch('http://127.0.0.1:'+plan.port+'/health/ready',
    {signal:AbortSignal.timeout(1500),redirect:'error'}).then(r=>r.status===204).catch(()=>false);
  let port=plan.port;
  if(!currentPortFree)for(let i=0;;i++){
    if(i>=64)throw Error('No free port nearby. Choose another CONTEXTURE_PORT.');
    port=port===65535?4780:port+1;
    if(await free(port))break;
  }
  const suggestedMode=docker.available?'docker':'native';
  const recommendedPort=keepsPort({mode,ready},suggestedMode)?plan.port:port;
  const portal='http://127.0.0.1:'+recommendedPort;
  return {host,docker,startup:hostStartup(host),existing:mode?{mode,port:plan.port,ready}:null,freePort:port,
    suggested:{mode:suggestedMode,project:docker.available?plan.project:undefined,port:recommendedPort,
      portal:portal+'/',api:portal+'/api/v1',state:plan.state,handbook:join(host,'contexture'),
      runtime:join(host,'.contexture-runtime')}};
}

// Compare the settings the team committed with what this computer runs. Read-only.
// contexture/config.json travels with Git. Receipts and choices stay private.
export async function localInstall(host,release,env=process.env){
  const saved=path=>existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
  const team=saved(join(host,'contexture','config.json'));
  const pair=/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
  if(!pair.test(team?.version)||team.hosting==='offline')return {};
  const config=join(env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const file=createHash('sha256').update(host).digest('hex').slice(0,24)+'.json';
  const receipt=saved(join(config,'deployments',file)),choice=saved(join(config,'onboarding',file));
  if(choice?.mode==='offline')return {};
  const found={required:team.version,installed:receipt?.version,port:receipt?.port};
  if(!receipt){
    // Already uninstalled here, a source build, or a temporary worktree.
    const git=join(host,'.git');
    const linked=lstatSync(git).isFile()&&readFileSync(git,'utf8').includes('/worktrees/');
    if(linked||choice||existsSync(join(config,'hosting',file)))return {};
    return {...found,state:'missing'};
  }
  if(receipt.version!==team.version)return {...found,state:'changed'};
  const ready=await fetch('http://127.0.0.1:'+receipt.port+'/health/ready',
    {signal:AbortSignal.timeout(1500),redirect:'error'}).then(r=>r.status===204,()=>false);
  if(!ready)return {...found,state:'stopped'};
  const next=release.split('.').slice(0,2).join('.');
  return next.localeCompare(team.version,'en',{numeric:true})>0?{...found,state:'behind',next}:{};
}

// Mention each release once per checkout. The team decides when to move.
export function firstOffer(host,release,env=process.env){
  const file=join(env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture','offers',
    createHash('sha256').update(host).digest('hex').slice(0,24)+'.json');
  if(existsSync(file)&&JSON.parse(readFileSync(file,'utf8')).release===release)return false;
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  writeFileSync(file,JSON.stringify({release})+'\n',{mode:0o600});
  return true;
}

export function installOffer({state,required,installed,next},release){
  const cli='npx -y @solo812/contexture@'+release+' ',up='run '+cli+'up from the checkout root';
  const rules=' If host rules restrict Docker, say so in the same question so a yes is an explicit exception. ';
  const after=' It uses the settings saved in contexture/config.json, so ask nothing else. Then give the user the address and next step it prints. Do not hold up other work for the answer.';
  if(state==='missing')return {
    user:'Contexture is part of this project but is not set up on this computer yet.',
    agent:'Contexture is part of this project but is not set up on this computer. Ask the user once: “Set up Contexture for this project? It runs two Docker containers on this computer, adds the plugin to your coding agents, turns on the project’s guide checks and adds a Git check that opens a protected rule for approval before a commit can change it.”'+
      rules+'On yes '+up+'.'+after+' On no run node "'+fileURLToPath(import.meta.url)+'" --confirm offline skip, which stops the question on this computer only. If the user wants to decide later, do nothing. The next session asks again.'};
  if(state==='changed')return {
    user:'This project uses Contexture '+required+'. This computer still runs '+installed+'.',
    agent:'The team moved this project to Contexture '+required+' and this computer still runs '+installed+'. Ask the user whether to match it.'+rules+'On yes '+up+'. It takes a backup first and restores it if the change fails.'+after};
  if(state==='stopped')return {
    user:'Contexture is set up here but not running.',
    agent:'Contexture is set up here but not running. Use local lookups meanwhile. Ask the user whether to start it.'+rules+'On yes '+up+'.'+after};
  if(state==='behind')return {
    agent:'Contexture '+next+' is available and this project uses '+required+'. Run '+cli+'migrate --dry-run '+next+' from the checkout root, which changes nothing. Then ask the user once: “Upgrade this project from Contexture '+required+' to '+next+'?” Say that it replaces the running containers and edits contexture/ for the whole team, that it adds a Git check on this computer which opens a protected rule for approval before a commit can change it, and how many guide records the preview lists under regenerate, because their AI client rewrites those.'+rules+'On yes run '+cli+'update '+next+'. It backs up first and restores the previous version if the upgrade fails. Then show the changes for review. Do not commit them. On no change nothing. Do not hold up other work for the answer.'};
}

// Runtime receipts describe a deployment. Only the setup conversation records
// the user's choice. Keep that choice outside the host and plugin cache.
function choiceFile(host){
  const config=process.env.XDG_CONFIG_HOME||join(homedir(),'.config');
  const key=createHash('sha256').update(host).digest('hex').slice(0,24);
  return join(config,'contexture','onboarding',key+'.json');
}

export function setupStatus(host,repo){
  const file=choiceFile(host);
  if(!repo||!existsSync(file))return {setupRequired:true};
  const choice=JSON.parse(readFileSync(file,'utf8'));
  if(choice.repo!==repo||!['native','docker','offline'].includes(choice.mode))return {setupRequired:true};
  if(!['enable','skip'].includes(choice.inspector))return {setupRequired:true};
  return {setupRequired:false,mode:choice.mode,inspector:choice.inspector};
}

async function recordChoice(host,repo,mode,inspector,keepHosting=false){
  if(!repo||!['native','docker','offline'].includes(mode))throw Error('Choose native, docker or offline for a registered repository.');

  if(!['enable','skip'].includes(inspector))throw Error('Ask whether to enable in-app inspection. Choose enable or skip.');
  if(mode!=='offline'&&!keepHosting){
    const plan=placement(host);
    if(plan.prior.mode!==mode)throw Error('The installed service does not match the confirmed hosting choice.');
    const res=await fetch('http://127.0.0.1:'+plan.port+'/health/ready',{redirect:'error',signal:AbortSignal.timeout(3000)});
    if(res.status!==204)throw Error('Verify service readiness before completing setup.');
  }
  const file=choiceFile(host);
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const tmp=file+'.'+randomUUID();
  writeFileSync(tmp,JSON.stringify({repo,mode,inspector})+'\n',{flag:'wx',mode:0o600});
  renameSync(tmp,file);
  return setupStatus(host,repo);
}

if(process.argv[1]&&existsSync(process.argv[1])&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
  const path=join(root,'contexture','manifest.json');
  const manifest=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{};
  const args=process.argv.slice(2);
  let result;
  if(!args.length){
    // The packaged launcher copies this file alone. Only the plugin has a release beside it.
    const {pluginVersion}=await import('../../contexture-maintain/scripts/release.mjs');
    const release=pluginVersion(),{state,required,installed}=await localInstall(root,release);
    result={...setupStatus(root,manifest.repo),command:'npx -y @solo812/contexture@'+release+' up',install:{state,required,installed},
      ...await inspectHosting(root),products:manifest.products||[]};
  }
  else if(args.length===1&&args[0]==='--status')result=setupStatus(root,manifest.repo);
  else if(args.length===2&&args[0]==='--inspector')
    result=await recordChoice(root,manifest.repo,setupStatus(root,manifest.repo).mode,args[1],true);
  else if(args.length===3&&args[0]==='--confirm')result=await recordChoice(root,manifest.repo,args[1],args[2]);
  else throw Error('Use no arguments, --status, --inspector enable|skip or --confirm native|docker|offline enable|skip.');
  console.log(JSON.stringify(result,null,2));
}
