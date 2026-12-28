#!/usr/bin/env node
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,realpathSync,readdirSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {commands as personal,run,usage as escapes} from './locks.mjs';

const commands=['up','install','update','downgrade','migrate','backup','restore','status','doctor','start','stop','restart','uninstall'];
const [command='help',...args]=process.argv.slice(2);
const usage='contexture up | --version | install [version] | update [version] | downgrade version | migrate --dry-run [version] | backup | restore timestamp | status | doctor | start | stop | restart | uninstall';
const own=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8')).version.split('.').slice(0,2).join('.');
if((command==='--version'||command==='-V')&&!args.length){
  console.log('contexture '+own);
  process.exit(0);
}
// These need no Docker, service or release files, so a person can always get out of a lock.
if(personal.includes(command))process.exit(run(command,args));
if(!commands.includes(command)){
  console.log(usage+'\n\nStart here: contexture up installs and starts Contexture for this project. It is safe to repeat.\n\nStuck behind a lock?\n'+escapes);
  process.exit(['help','--help'].includes(command)?0:1);
}
const valid=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v);
const newer=(a,b)=>a.localeCompare(b,'en',{numeric:true})>0;
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const manager=dir=>import(pathToFileURL(join(dir,'distribution/manage.mjs')));

// Say what to do next. A stack trace helps nobody on a first install.
function requireDocker(){
  const check=args=>spawnSync('docker',args,{encoding:'utf8',timeout:20000});
  const engine=check(['info','--format','{{.ServerVersion}}']);
  if(engine.error?.code==='ENOENT')throw Error('Docker is not installed. Get Docker Desktop at https://docs.docker.com/get-started/get-docker/ and run this command again.');
  if(engine.status!==0)throw Error('Docker is not running. Start Docker Desktop, wait until it is ready and run this command again.');
  if(check(['compose','version']).status!==0)throw Error('Docker Compose v2 is missing. Update Docker Desktop and run this command again.');
}

async function main(){
  const up=command==='up',deploy=up||commands.slice(1,5).includes(command);
  if(command==='migrate'){
    if(!args.includes('--dry-run'))throw Error(usage);
    args.splice(args.indexOf('--dry-run'),1);
  }
  const [arg]=args;
  if(args.length>1||command==='downgrade'&&!arg||up&&arg||
    (command==='restore'?!/^\d{13}$/.test(arg):args.length&&(!deploy||!valid(arg))))throw Error(usage);
  let root;
  try{root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8',stdio:'pipe'}).trim())}
  catch{throw Error('Run this inside your application’s Git repository.')}
  const key=createHash('sha256').update(root).digest('hex').slice(0,24);
  const local=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
  const receipt=join(local,'deployments',key+'.json');
  const active=existsSync(receipt)?read(receipt).version:null;
  if(active&&!valid(active))throw Error('Invalid local release');
  const config=join(root,'contexture/config.json'),path=join(root,'contexture/manifest.json');
  const team=deploy&&existsSync(config)?read(config):null;
  if(team&&(!valid(team.version)||typeof team.application!=='string'))throw Error('Invalid contexture/config.json');
  const handbook=existsSync(path)?read(path):null;
  let pin=arg||(command==='install'?team?.version:null);
  if(up){
    requireDocker();
    // Start what the project already uses. Moving a handbook to another release
    // changes tracked files for everyone, so it stays a separate command.
    pin=team?.version??(handbook?handbook.schemaVersion:own);
    if(!valid(pin))throw Error('This handbook was created before packaged releases. Preview the upgrade with "migrate --dry-run", then run "update".');
    if(!team&&!handbook)process.env.CONTEXTURE_NAME??=basename(root);
  }
  if(!active&&!['up','install','migrate'].includes(command)){
    const legacy=command==='update'?handbook:null;
    if(legacy?.format!=='contexture/1'||Object.hasOwn(legacy,'schemaVersion'))throw Error('Run install first');
  }
  const bundled=active&&join(root,'contexture',active);
  // Release folders are ignored by Git, so a cleanup can remove them.
  const kept=active&&existsSync(join(bundled,'distribution/manage.mjs'));
  if(!deploy){
    if(!kept)throw Error('The Contexture '+active+' files are missing from this checkout. Run "up" to restore them.');
    const {operate}=await manager(bundled);
    await operate({root,receipt,command,arg});
    return;
  }
  if(up&&active===pin&&kept){
    const {operate}=await manager(bundled);
    await operate({root,receipt,command:'start'});
    console.log('Contexture '+active+' is running at http://127.0.0.1:'+read(receipt).port);
    return;
  }
  const dir=mkdtempSync(join(tmpdir(),'contexture-'));
  try{
    function fetchRelease(version){
      const source='https://github.com/solo812/Contexture/releases/'+(version?'download/'+version:'latest/download')+'/';
      const folder=join(dir,version??'latest');
      mkdirSync(folder);
      function download(name){
        const file=join(folder,name);
        execFileSync('curl',['-fsSL','--proto','=https','--retry','2',source+name,'-o',file]);
        if(name!=='checksums.sha256'){
          const digest=createHash('sha256').update(readFileSync(file)).digest('hex');
          if(!readFileSync(join(folder,'checksums.sha256'),'utf8').split('\n').includes(digest+'  '+name))
            throw Error('Release checksum mismatch for '+name);
        }
        return file;
      }
      download('checksums.sha256');
      execFileSync('tar',['-xzf',download('contexture.tar.gz'),'-C',folder]);
      const [release]=readdirSync(join(folder,'contexture'));
      if(!valid(release)||version&&release!==version)throw Error('Incorrect release bundle');
      const bundle=join(folder,'contexture',release);
      if(read(join(bundle,'manifest.json')).version!==release)throw Error('Release manifest mismatch');
      return {bundle,release};
    }
    const {bundle,release}=fetchRelease(pin);
    // The newest engine knows both forward and reverse mappings. It also carries
    // current setup fixes when a project still uses an older release.
    let engine=kept&&newer(active,release)?bundled:bundle;
    if(up&&newer(own,release)&&!(active&&newer(active,own)))engine=fetchRelease(own).bundle;
    const {deployRelease}=await manager(engine);
    await deployRelease({root,bundle,command:up?'install':command,active,receipt,team});
    if(!up)return;
    // The first setup on this computer includes the project's own checks. Later
    // runs leave them as they are, so turning them off lasts.
    const manifest=read(path),git=args=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
    const [gitDir,common]=git(['rev-parse','--path-format=absolute','--git-dir','--git-common-dir']).split('\n');
    if(!active&&manifest.agent?.enabled===true&&gitDir===common){
      const agent=join(engine,'plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
      const enabled=spawnSync(process.execPath,[agent,'enable'],{cwd:root,encoding:'utf8'});
      console.log(enabled.status===0?'Guide checks are on for '+manifest.products.join(', ')+'.':
        'Guide checks are still off: '+enabled.stderr.trim());
      if(enabled.status===0){const {commits,next}=JSON.parse(enabled.stdout);if(next)console.log((commits==='on'?'Commit check added. ':'')+next)}
    }else if(manifest.agent?.enabled===true&&gitDir===common){
      // An upgraded project gets the commit check too, unless someone turned it off.
      const agent=join(engine,'plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
      const added=spawnSync(process.execPath,[agent,'commits','auto'],{cwd:root,encoding:'utf8'});
      if(added.status===0){const {next}=JSON.parse(added.stdout);if(next)console.log(next)}
    }
    console.log('\nContexture '+release+' is running at http://127.0.0.1:'+read(receipt).port+
      '\nNext: start a new session in your coding agent. In Codex, review the Contexture hooks once in /hooks.'+
      (handbook?'':'\nCommit contexture/ so teammates get the same setup.'));
  }finally{rmSync(dir,{recursive:true,force:true})}
}

try{await main()}
catch(error){
  console.error(error.message);
  process.exitCode=1;
}
