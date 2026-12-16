import {execFileSync} from 'node:child_process';
import {mkdirSync,copyFileSync,writeFileSync,readFileSync,cpSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {dirname,join,resolve} from 'node:path';
import {pluginInfo,verifyMarketplaces} from '../tools/rebuild.mjs';
import {read,route,version,compare,registry} from '../migrations/engine.mjs';

export function validateRelease(){
  const m=read('manifest.json'),v=m.version;
  version(v);
  route(m.minimumSupportedVersion,v);
  route(v,m.minimumSupportedVersion);
  if(registry.at(-1)?.to!==v)throw Error('Expected migration profile for '+v);
  for(const tag of execFileSync('git',['tag','--list'],{encoding:'utf8'}).split('\n')){
    if(/^\d+\.\d+$/.test(tag)&&compare(v,tag)<=0)throw Error('Release must exceed '+tag);
  }
  const base=process.env.BASE_SHA;
  if(base){
    const tree=execFileSync('git',['ls-tree',base,'manifest.json'],{encoding:'utf8'});
    if(tree){
      const prior=file=>JSON.parse(execFileSync('git',['show',base+':'+file]));
      if(compare(v,prior('manifest.json').version)<=0)throw Error('Increase manifest.json version');
      const old=prior('migrations/registry.json');
      if(JSON.stringify(old)!==JSON.stringify(registry.slice(0,old.length)))throw Error('Keep published migration profiles unchanged');
    }
  }
  const guide='contexture-developer-guide.md';
  const info=pluginInfo('plugins/contexture',readFileSync(guide,'utf8'));
  verifyMarketplaces('.');
  for(const name of ['LICENSE','LICENSE-MIT-legacy']){
    for(const folder of ['plugins/contexture','distribution/cli','web'])
      if(!readFileSync(name).equals(readFileSync(join(folder,name))))throw Error('License mismatch in '+folder);
  }
  for(const file of ['web/package.json','distribution/cli/package.json','plugins/contexture/gemini-extension.json',
    ...info.manifests.map(f=>'plugins/contexture/'+f)]){
    if(read(file).version!==v+'.0')throw Error('Wrong version in '+file);
  }
  if(read('distribution/cli/package.json').name!==m.npm)throw Error('npm name mismatch');
  for(const name of Object.values(m.images)){
    if(!readFileSync('distribution/compose.yaml','utf8').includes('image: '+name+':VERSION'))throw Error('Image mismatch '+name);
  }
  if(!readFileSync('Cargo.toml','utf8').includes('version = "'+v+'.0"'))throw Error('Update Cargo version');
  return {guide,info,v};
}

// Tests inspect this tree in a disposable fixture without building archives.
export function stageBundle(stage,{guide,info,v}=validateRelease()){
  const dir=join(stage,'contexture',v);
  for(const file of ['manifest.json',guide,'LICENSE','LICENSE-MIT-legacy','.claude-plugin/marketplace.json','.agents/plugins/marketplace.json',
    'tools/rebuild.mjs','tools/hosting.mjs','distribution/manage.mjs',...info.list.map(f=>'plugins/contexture/'+f)]){
    mkdirSync(dirname(join(dir,file)),{recursive:true});
    copyFileSync(file,join(dir,file));
  }
  const bridge=readFileSync('distribution/mcp.cjs','utf8');
  for(const name of ['.mcp.json','gemini-extension.json']){
    const path=join(dir,'plugins/contexture',name);
    const manifest=read(path);
    manifest.mcpServers.contexture={command:'node',args:['-e',bridge]};
    writeFileSync(path,JSON.stringify(manifest,null,2)+'\n');
  }
  cpSync('migrations',join(dir,'migrations'),{recursive:true});
  writeFileSync(join(dir,'compose.yaml'),readFileSync('distribution/compose.yaml','utf8').replaceAll(':VERSION',':'+v));
  return dir;
}

export function requireMainPush(env,head){
  if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='push'||
    env.GITHUB_REPOSITORY!=='solo812/Contexture'||env.GITHUB_REF!=='refs/heads/main'||
    !head||env.GITHUB_SHA!==head){
    throw Error('Release archives require a GitHub Actions push to solo812/Contexture main at the checked-out commit');
  }
}

function main(args){
  if(args.length>1||!['--check','--release'].includes(args[0]??'--check'))
    throw Error('Usage: node distribution/package.mjs [--check|--release]');
  if(args[0]!=='--release'){
    validateRelease();
    return;
  }
  requireMainPush(process.env,execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim());
  const validated=validateRelease();
  const stage=mkdtempSync(join(tmpdir(),'contexture-release-'));
  try{
    stageBundle(stage,validated);
    const output=resolve('target/release-assets');
    mkdirSync(output,{recursive:true});
    execFileSync('tar',['-czf',join(output,'contexture.tar.gz'),'contexture'],{cwd:stage});
    execFileSync('zip',['-qr',join(output,'contexture.zip'),'contexture'],{cwd:stage});
  }finally{
    rmSync(stage,{recursive:true,force:true});
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)main(process.argv.slice(2));
