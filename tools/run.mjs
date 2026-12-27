// Bind one explicitly selected host checkout. Runtime secrets never enter the Git tree.
import {placement,verifyProject} from './hosting.mjs';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,readFileSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const app=fileURLToPath(new URL('../',import.meta.url));
const root=realpathSync(resolve(process.env.CONTEXTURE_HOST_ROOT||join(app,'../..')));
const data=join(root,'contexture');
if(!existsSync(join(data,'manifest.json'))||!lstatSync(data).isDirectory())throw Error('Apply Contexture to the selected application first.');
const plan=placement(root);
const {config,state,project,port}=plan;
const docker=process.argv[2]==='--docker';
const validate=docker && process.argv.includes('--validate');
if(docker&&!validate)verifyProject(plan,args=>execFileSync('docker',args,{encoding:'utf8'}).trim());
if(!validate){
  mkdirSync(config,{recursive:true,mode:0o700});
  mkdirSync(state,{recursive:true,mode:0o700});
}
const env={...process.env,CONTEXTURE_DATA_DIR:data,CONTEXTURE_STATE_DIR:state,
  CONTEXTURE_UI_DIR:join(app,'web/dist'),
  CONTEXTURE_WORKTREE:'local-'+createHash('sha256').update(root).digest('hex').slice(0,24)};
env.CONTEXTURE_PORT=String(port);
if(docker){
  // A packaged runtime must start the very image saved by its rebuild.
  const receipt=join(app,'receipt.json');
  env.CONTEXTURE_LOCAL_IMAGE=existsSync(receipt)?JSON.parse(readFileSync(receipt)).image:
    'contexture-local:'+JSON.parse(readFileSync(join(app,'manifest.json'))).version;
  if(!env.CONTEXTURE_LOCAL_IMAGE)throw Error('This bundle has no Docker image.');
  env.CONTEXTURE_UID=String(process.getuid());
  env.CONTEXTURE_GID=String(process.getgid());
}
const args=docker?['compose',...(process.argv.includes('--dry-run')?['--dry-run']:[]),
  '--env-file','/dev/null','--project-name',project,'-f','docker/compose.yaml',...(validate?['config','--quiet']:['up',
  ...(process.argv.includes('--built')?['--no-build','--pull','never']:['--build']),'--detach','contexture'])]:
  ['serve','--bind','127.0.0.1:'+port];
const child=spawn(docker?'docker':env.CONTEXTURE_BIN||join(app,'target/debug/contexture'),args,{cwd:app,env,stdio:'inherit'});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>child.kill(signal));
child.on('error',()=>{console.error('Could not start the selected runtime.');process.exitCode=1;});
child.on('exit',code=>{if(validate&&code===0)console.log('Compose configuration verified. No resources created.');process.exitCode=code??1;});
