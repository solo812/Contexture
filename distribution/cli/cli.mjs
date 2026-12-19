#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync,rmSync,realpathSync,readdirSync} from 'node:fs';
import {homedir,tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const commands=['install','update','downgrade','migrate','backup','restore','status','doctor','start','stop','restart','uninstall'];
const [command='help',...args]=process.argv.slice(2);
const usage='contexture --version | install [version] | update [version] | downgrade version | migrate --dry-run [version] | backup | restore timestamp | status | doctor | start | stop | restart | uninstall';
if((command==='--version'||command==='-V')&&!args.length){
  const {version}=JSON.parse(readFileSync(new URL('./package.json',import.meta.url),'utf8'));
  console.log('contexture '+version.split('.').slice(0,2).join('.'));
  process.exit(0);
}
if(!commands.includes(command)){
  console.log(usage);
  process.exit(['help','--help'].includes(command)?0:1);
}
const deploy=commands.slice(0,4).includes(command);
if(command==='migrate'){
  if(!args.includes('--dry-run'))throw Error(usage);
  args.splice(args.indexOf('--dry-run'),1);
}
const [arg]=args;
const valid=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(v);
if(args.length>1||command==='downgrade'&&!arg||
  (command==='restore'?!/^\d{13}$/.test(arg):args.length&&(!deploy||!valid(arg))))throw Error(usage);
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const root=realpathSync(execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim());
const key=createHash('sha256').update(root).digest('hex').slice(0,24);
const local=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture');
const receipt=join(local,'deployments',key+'.json');
const active=existsSync(receipt)?read(receipt).version:null;
if(active&&!valid(active))throw Error('Invalid local release');
const config=join(root,'contexture/config.json');
const team=deploy&&existsSync(config)?read(config):null;
if(team&&(!valid(team.version)||typeof team.application!=='string'))throw Error('Invalid contexture/config.json');
const pin=arg||(command==='install'?team?.version:null);
if(!active&&!['install','migrate'].includes(command)){
  const path=join(root,'contexture/manifest.json');
  const legacy=command==='update'&&existsSync(path)?read(path):null;
  if(legacy?.format!=='contexture/1'||Object.hasOwn(legacy,'schemaVersion'))throw Error('Run install first');
}
const manager=dir=>import(pathToFileURL(join(dir,'distribution/manage.mjs')));
if(!deploy){
  const {operate}=await manager(join(root,'contexture',active));
  await operate({root,receipt,command,arg});
}else{
  const dir=mkdtempSync(join(tmpdir(),'contexture-'));
  try{
    const source='https://github.com/solo812/Contexture/releases/'+(pin?'download/'+pin:'latest/download')+'/';
    function download(name){
      const file=join(dir,name);
      execFileSync('curl',['-fsSL','--proto','=https','--retry','2',source+name,'-o',file]);
      if(name!=='checksums.sha256'){
        const digest=createHash('sha256').update(readFileSync(file)).digest('hex');
        if(!readFileSync(join(dir,'checksums.sha256'),'utf8').split('\n').includes(digest+'  '+name))
          throw Error('Release checksum mismatch for '+name);
      }
      return file;
    }
    download('checksums.sha256');
    execFileSync('tar',['-xzf',download('contexture.tar.gz'),'-C',dir]);
    const [release]=readdirSync(join(dir,'contexture'));
    if(!valid(release)||pin&&release!==pin)throw Error('Incorrect release bundle');
    const bundle=join(dir,'contexture',release);
    if(read(join(bundle,'manifest.json')).version!==release)throw Error('Release manifest mismatch');
    // The newest engine knows both forward and reverse mappings.
    const newer=active&&active.localeCompare(release,'en',{numeric:true})>0;
    const {deployRelease}=await manager(newer?join(root,'contexture',active):bundle);
    await deployRelease({root,bundle,command,active,receipt,team});
  }finally{rmSync(dir,{recursive:true,force:true})}
}
