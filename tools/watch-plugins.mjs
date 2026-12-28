// Opt-in local development watcher for the shared Codex and Claude plugin. A new release also updates enabled
// inspector packages and their existing development builds in the selected host.
import {execFileSync,spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {closeSync,existsSync,openSync,readFileSync,realpathSync,rmSync,watch,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {pluginInfo,validateHost} from './rebuild.mjs';

const script=fileURLToPath(import.meta.url);
const app=dirname(dirname(script));
const plugin=join(app,'plugins/contexture');
const guide=join(app,'contexture-developer-guide.md');
const read=p=>readFileSync(p,'utf8').trim();
const log=message=>console.log(new Date().toISOString(),message);

// Coalesce editor saves. Keep the last successful version when validation or
// installation fails. A subsequent save rechecks the complete package.
export function onSave(version,inspect,install,report,delay=1500){
  let timer;
  return ()=>{
    clearTimeout(timer);
    timer=setTimeout(()=>{
      try{
        const next=inspect();
        if(next===version)return;
        install(next);
        version=next;
      }catch(error){report(error.message)}
    },delay);
  };
}
function active(pid){
  if(!Number.isSafeInteger(pid)||pid<2)return false;
  try{return execFileSync('ps',['-p',String(pid),'-o','command='],{encoding:'utf8'}).trim().endsWith(' '+script+' run')}
  catch{return false}
}
async function main(action){
  const {host}=validateHost(process.env.CONTEXTURE_HOST_ROOT||join(app,'../..'));
  const key=createHash('sha256').update(host).digest('hex').slice(0,24);
  const dir=join(homedir(),'.config/contexture/marketplaces',key);
  const market=join(dir,'marketplace');
  const receipt=join(market,'receipt.json');
  const pidFile=join(dir,'watch-plugins.pid');
  const logFile=join(dir,'watch-plugins.log');
  const pid=()=>existsSync(pidFile)?Number(read(pidFile)):0;
  const previous=pid();
  if(action==='status'){console.log(active(previous)?'Watching '+plugin+' · PID '+previous:'Stopped');return}
  if(action==='stop'){
    if(active(previous))process.kill(previous,'SIGTERM');
    return;
  }
  if(!['start','run'].includes(action))throw Error('Use start, status or stop');
  if(active(previous)){log('Already watching '+plugin);return}
  if(!existsSync(receipt))throw Error('Install the plugins for this host first with --plugins-only');
  if(action==='start'){
    if(previous)rmSync(pidFile,{force:true});
    // Before the rename this watcher reloaded Codex alone. Stop one still running here.
    const legacy=join(dir,'watch-codex.pid');
    if(existsSync(legacy)){
      const old=Number(read(legacy));
      try{
        if(Number.isSafeInteger(old)&&old>1&&execFileSync('ps',['-p',String(old),'-o','command='],{encoding:'utf8'}).trim().endsWith('watch-codex.mjs run')){
          process.kill(old,'SIGTERM');
          console.log('Stopped the Codex-only watcher · PID '+old);
        }
      }catch{}
      rmSync(legacy,{force:true});
    }
    const out=openSync(logFile,'a',0o600);
    const child=spawn(process.execPath,[script,'run'],{cwd:app,env:{...process.env,CONTEXTURE_HOST_ROOT:host},
      detached:true,stdio:['ignore',out,out]});
    closeSync(out);
    child.unref();
    for(let n=0;n<50&&pid()!==child.pid;n++)await wait(100);
    if(!active(pid()))throw Error('Watcher did not start. See '+logFile);
    console.log('Watching '+plugin+' · PID '+pid()+' · '+logFile);
    return;
  }
  // Only a build both clients loaded counts. A partial or one-client install reloads on the next save.
  const verified=join(market,'verified.json');
  const installed=()=>{
    try{const v=JSON.parse(read(verified));return ['codex','claude'].every(c=>v.clients?.includes(c))?v.version:null}
    catch{return null}
  };
  const codex=process.env.CONTEXTURE_CODEX_BIN||(
    existsSync('/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex')
    ?'/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex':'codex');
  const branch=()=>execFileSync('git',['-C',app,'symbolic-ref','--short','HEAD'],{encoding:'utf8'}).trim();
  const initialBranch=branch();
  function install(next){
    const list=JSON.parse(execFileSync(codex,['plugin','list','-m','contexture-local','--json'],{cwd:host,encoding:'utf8'}));
    if(branch()!==initialBranch||!list.installed.some(p=>p.pluginId==='contexture@contexture-local'&&p.enabled&&p.marketplaceSource?.source===market)){
      throw Error('Plugin disabled, branch changed or marketplace switched. Skipping reload.');
    }
    if(installed()!==next){
      // Codex and Claude reload together from one build, so neither keeps an older plugin.
      const args=[join(app,'contexture.rebuild.sh'),'--plugins-only'];
      if(process.platform==='darwin')args.unshift('/usr/bin/lockf','/tmp/fdmaintain-heavy.lock');
      execFileSync(args[0],args.slice(1),{cwd:app,stdio:'inherit'});
    }
    if(installed()!==next)throw Error('Source changed during reload. Rechecking on next save.');
    log('Loaded '+next);
  }
  writeFileSync(pidFile,String(process.pid),{flag:'wx',mode:0o600});
  process.on('exit',()=>{if(pid()===process.pid)rmSync(pidFile,{force:true})});
  for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>process.exit(0));
  const changed=onSave(installed(),()=>pluginInfo(plugin,read(guide)).version,install,log);
  watch(plugin,{recursive:true},changed);
  watch(app,(_,file)=>{if(file==='contexture-developer-guide.md')changed()});
  log('Watching '+plugin);
  changed();
}
if(process.argv[1]&&pathToFileURL(realpathSync(process.argv[1])).href===import.meta.url){
  main(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1});
}
