// Release the independent software checkout into a host without editing its product data.
import {placement,remember,describe,askPlacement,verifyProject} from './hosting.mjs';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {chmodSync,closeSync,copyFileSync,existsSync,lstatSync,mkdirSync,mkdtempSync,openSync,
  readdirSync,readFileSync,realpathSync,renameSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';
import {doctorReport} from '../plugins/contexture/skills/contexture-maintain/scripts/health.mjs';
import {missingReleases,upgrade,syncInspectors} from '../plugins/contexture/skills/setup/scripts/upgrade.mjs';

const app=realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const guide='contexture-developer-guide.md';
const id='contexture@contexture-local';
const text=path=>readFileSync(path,'utf8');
const json=path=>JSON.parse(text(path));
const requireThat=(ok,message)=>{if(!ok)throw Error(message)};
const run=(cmd,args,cwd=app)=>execFileSync(cmd,args,{cwd,stdio:'inherit'});
const output=(cmd,args,cwd)=>execFileSync(cmd,args,{cwd,encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
const marker='<!-- Contexture developer guide · maintained in the Contexture repository -->';
export const appleCodex='/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex';

function files(root,folder=''){
  const entries=readdirSync(join(root,folder),{withFileTypes:true});
  return entries.flatMap(item=>{
    const name=join(folder,item.name);
    if(item.name==='__pycache__'||item.name==='.DS_Store'||item.name.endsWith('.pyc'))return [];
    requireThat(item.isDirectory()||item.isFile(),'Unexpected link or special file in package: '+name);
    return item.isDirectory()?files(root,name):[name];
  }).sort();
}

export function pluginInfo(source,manual){
  const list=files(source);
  const digest=createHash('sha256');
  for(const relative of list){
    requireThat(!/(^|\/)\.env|\.pem$|\.key$/.test(relative),'Refusing a private file in the plugin');
    digest.update(relative+'\0').update(readFileSync(join(source,relative))).update('\0');
  }
  for(const name of ['contexture','contexture-maintain','document-product','audit-product','setup','deliver-redesign']){
    requireThat(list.includes('skills/'+name+'/SKILL.md'),'Incomplete plugin, missing '+name);
  }
  for(const script of ['apply','trace','handbook','agent','directory','todo','product-audit']){
    requireThat(list.includes('skills/contexture-maintain/scripts/'+script+'.mjs'),'Incomplete plugin, missing '+script);
  }
  const skills=list.filter(p=>/^skills\/[^/]+\/SKILL\.md$/.test(p)).map(p=>p.split('/')[1]);
  requireThat(skills.length,'Plugin has no skills');
  for(const name of skills){
    const front=text(join(source,'skills',name,'SKILL.md')).split('---')[1]||'';
    requireThat(front.includes('name: '+name+'\n')&&/^description:[ \t]*\S/m.test(front),'Missing skill description for '+name);
    const rows=manual.split('\n').filter(line=>line.startsWith('| `'+name+'` |'));
    const cells=rows[0]?.split('|').map(cell=>cell.trim());
    requireThat(rows.length===1&&cells[2]&&cells[3],'Missing skill index description or example for '+name);
  }
  const manifests=['.claude-plugin/plugin.json','.codex-plugin/plugin.json'];
  const [claude,codex]=manifests.map(name=>json(join(source,name)));
  requireThat(claude.version===codex.version&&/^\d+\.\d+\.\d+$/.test(codex.version),'Plugin versions must match');
  requireThat(claude.name==='contexture'&&claude.name===codex.name&&codex.description?.trim()&&
    claude.description===codex.description&&codex.interface?.longDescription===codex.description,'Plugin names and descriptions must match');
  const logo='assets/contexture.png';
  requireThat([claude.icon,codex.interface?.logo,codex.interface?.composerIcon].every(path=>path==='./'+logo),
    'Claude and Codex must use the packaged Contexture logo');
  requireThat(codex.onboardingSkill==='./skills/setup/SKILL.md'&&
    codex.interface?.defaultPrompt?.[0]==='$contexture:document-product','Missing setup or default documentation action');
  for(const required of [
    logo,'hooks/gemini.json',
    ...['diagrams.mjs','reference-parts.mjs','saved-rows.mjs','solution-files.mjs','solution-graph.mjs','solution-view.mjs','solution.css','theme.css'].map(p=>'skills/contexture-maintain/scripts/'+p),
    ...['agent','brief','health','apply','release','organization','legacy','reference','directory','drift','handbook','merge','preflight','protection','audit','deployment','signatures','evidence','test-explanations','todo','usage'].map(s=>'skills/contexture-maintain/scripts/'+s+'.mjs'),
    ...['analysis/package.json','analysis/package-lock.json','scripts/inspector.mjs','scripts/upgrade.mjs','scripts/embed.mjs','scripts/verify.mjs','inspector/ContextureEmbedding.cs','inspector/releases.json','scripts/analyze.mjs','scripts/workflows.mjs','inspection.md','source-build.md',
      'inspector/contexture.css','inspector/contexture-blade.js','inspector/contexture-inspect.svg','inspector/build.mjs'].map(p=>'skills/setup/'+p),
    'skills/setup/scripts/hosting.mjs','skills/setup/agents/openai.yaml','skills/document-product/scripts/document-product.mjs','skills/document-product/scripts/regenerate.mjs','skills/document-product/agents/openai.yaml',
    'skills/audit-product/scripts/audit-product.mjs','skills/audit-product/agents/openai.yaml',
    'skills/deliver-redesign/agents/openai.yaml','skills/contexture/references/assessment.md',
    'skills/contexture/references/drafts.md','skills/contexture/references/workbook-evidence.md','skills/contexture/references/handbook-authoring.md',
    ...['discover_product','markdown_handbook','workbook_evidence','workbook_tables','build_handbook','capture_coverage','operation_review','scheduled_jobs','product_diagrams'].map(s=>'skills/contexture/scripts/'+s+'.py'),'skills/contexture-maintain/tracing.md','hooks/session-start.sh','hooks/post-commit.sh','hooks/hooks.json','.mcp.json']){
    requireThat(list.includes(required),'Incomplete plugin, missing '+required);
  }
  // An upgrade recognises an unedited host copy only by its listed digest.
  const unlisted=missingReleases(source);
  requireThat(!unlisted.length,'Add to skills/setup/inspector/releases.json under "assets": '+
    unlisted.map(m=>m.file+' → "'+m.digest+'": ["'+m.version+'"]').join('; '));
  const hooks=json(join(source,'hooks/hooks.json')).hooks;
  requireThat(codex.skills==='./skills/'&&codex.hooks==='./hooks/hooks.json'&&codex.mcpServers==='./.mcp.json'&&
    json(join(source,'.mcp.json')).mcpServers?.contexture?.command&&
    hooks?.SessionStart?.some(rule=>rule.hooks?.some(h=>h.command?.includes('/hooks/session-start.sh')))&&
    ['SessionStart','UserPromptSubmit','PreToolUse','Stop'].every(event=>hooks?.[event]?.some(
      rule=>rule.hooks?.some(h=>h.command?.includes('/contexture-maintain/scripts/agent.mjs')))),
    'Incomplete plugin, check skills, hooks and MCP registration');
  for(const skill of ['setup','document-product','audit-product','deliver-redesign']){
    requireThat(text(join(source,'skills',skill,'agents/openai.yaml')).includes('$contexture:'+skill),
      'Missing client prompt for '+skill);
  }
  return {list,manifests,skills,version:codex.version+'-local.'+digest.digest('hex').slice(0,16)};
}

function copy(from,to){
  requireThat(lstatSync(from).isFile(),'Expected a regular file: '+from);
  mkdirSync(dirname(to),{recursive:true});
  copyFileSync(from,to);
}
function installFile(from,to){
  if(existsSync(to))requireThat(lstatSync(to).isFile(),'Refusing to replace non-file '+to);
  const temp=to+'.'+randomUUID()+'.tmp';
  try{copy(from,temp);renameSync(temp,to)}finally{rmSync(temp,{force:true})}
}

export function validateHost(root){
  const host=realpathSync(root);
  requireThat(host!==app&&output('git',['rev-parse','--show-toplevel'],host)===host,'Choose the consuming Git root');
  const data=join(host,'contexture');
  requireThat(existsSync(data)&&lstatSync(data).isDirectory()&&existsSync(join(data,'manifest.json')),
    'No applied Contexture product guide. See the developer guide for first-time setup.');
  requireThat(lstatSync(join(data,'manifest.json')).isFile(),'Expected a regular manifest');
  const manifest=json(join(data,'manifest.json'));
  requireThat(manifest.format==='contexture/1'&&Array.isArray(manifest.products)&&manifest.products.length&&
    [manifest.repo,...manifest.products].every(s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(s)),'Unsupported product guide');
  requireThat(!output('git',['ls-files','--','.contexture-runtime'],host),'Runtime files must not be tracked');
  const target=join(host,guide);
  if(existsSync(target))requireThat(lstatSync(target).isFile()&&text(target).startsWith(marker),'Refusing to overwrite an unrelated developer guide');
  return {host,manifest,target};
}

function client(name,override,installedPath){
  const path=[override,...(installedPath&&existsSync(installedPath)?[installedPath]:[]),name].filter(Boolean)
    .find(command=>spawnSync(command,['plugin','--help'],{stdio:'ignore'}).status===0);
  requireThat(path,'Cannot launch '+name+' plugin commands. Check the client installation or set CONTEXTURE_'+name.toUpperCase()+'_BIN.');
  return path;
}

function siblingMarketplace(host,path){
  const trees=output('git',['worktree','list','--porcelain','-z'],host).split('\0');
  return trees.some(line=>{
    if(!line.startsWith('worktree '))return false;
    const key=createHash('sha256').update(line.slice(9)).digest('hex').slice(0,24);
    return path===join(homedir(),'.config/contexture/marketplaces',key,'marketplace')&&
      json(join(path,'receipt.json')).format==='contexture-runtime/1';
  });
}

function installCodex(host,bundle,version,codex){
  const market=basename(bundle)==='release-marketplace'?'contexture-release':'contexture-local';
  const id='contexture@'+market;
  const existing=JSON.parse(output(codex,['plugin','marketplace','list','--json'],host)).marketplaces.find(m=>m.name===market);
  if(existing?.root!==bundle){
    if(existing){
      requireThat(siblingMarketplace(host,existing.root)&&existing.marketplaceSource?.sourceType==='local','Another checkout owns the Codex marketplace');
      run(codex,['plugin','marketplace','remove',market],host);
    }
    try{run(codex,['plugin','marketplace','add',bundle],host)}
    catch(error){
      if(existing)run(codex,['plugin','marketplace','add',existing.root],host);
      throw error;
    }
  }
  const result=JSON.parse(output(codex,['plugin','add',id,'--json'],host));
  const list=JSON.parse(output(codex,['plugin','list','-m',market,'--json'],host));
  requireThat(result.version===version&&list.installed.some(p=>p.pluginId===id&&p.version===version&&p.enabled),
    'Codex did not enable the requested build');
  return result.installedPath;
}

export function installPlugins(host,bundle,version,{codex,claude}){
  const paths=[];
  if(codex)paths.push(installCodex(host,bundle,version,codex));
  if(claude)paths.push(installClaude(host,bundle,version,claude));
  const source=join(bundle,'plugins/contexture');
  for(const cache of paths){
    for(const relative of files(source)){
      requireThat(readFileSync(join(source,relative)).equals(readFileSync(join(cache,relative))),
        'Installed plugin differs at '+relative+' in '+cache);
    }
  }
  console.log('Verified '+[codex&&'Codex',claude&&'Claude'].filter(Boolean).join(' and ')+' plugin files for '+version);
  // The receipt arrives with the files. This marker names only clients that loaded them,
  // so the watcher retries a client that failed or was left out.
  writeFileSync(join(bundle,'verified.json'),JSON.stringify({version,clients:[codex&&'codex',claude&&'claude'].filter(Boolean)})+'\n');
  if(codex){
    const script=join(paths[0],'skills/contexture-maintain/scripts/agent.mjs');
    const report=doctorReport(host,script,{...process.env,CONTEXTURE_CODEX_BIN:codex,
      CONTEXTURE_MARKETPLACE:basename(bundle)==='release-marketplace'?'contexture-release':'contexture-local'});
    if(report.ready)console.log('Verified Contexture hook trust and checkout registration.');
    else for(const issue of report.issues)console.warn('Contexture hook check: '+issue);
  }
}

// Claude Code loads a directory marketplace in place. Its update command resolves
// a linked worktree to the main checkout, so running it there would change
// another checkout's record and leave this one behind. Return the loaded path.
export function installClaude(host,bundle,version,claude){
  const market=basename(bundle)==='release-marketplace'?'contexture-release':'contexture-local';
  const id='contexture@'+market;
  const marketplace=()=>JSON.parse(output(claude,['plugin','marketplace','list','--json'],host)).find(m=>m.name===market);
  const find=scope=>JSON.parse(output(claude,['plugin','list','--json'],host))
    .find(p=>p.id===id&&p.scope===scope&&(scope==='user'||p.projectPath===host));
  const userWide=Boolean(find('user')),hadLocal=Boolean(find('local'));
  const current=marketplace();
  if(current?.source!=='directory'||current.path!==bundle){
    // A GitHub or copied marketplace under this name would serve Claude different
    // files from Codex. Another checkout's local build still needs its owner.
    // Removing a marketplace uninstalls its plugin in every project, so only a source
    // that is not a local folder is removed. A sibling worktree's folder is repointed.
    const foreign=current&&current.source!=='directory';
    requireThat(!current||foreign||siblingMarketplace(host,current.path),'Another checkout owns the Claude marketplace');
    // Project installs elsewhere go with the old marketplace. Name them so nobody is surprised.
    const lost=foreign?JSON.parse(output(claude,['plugin','list','--json'],host))
      .filter(p=>p.id===id&&p.scope!=='user'&&p.projectPath&&p.projectPath!==host).map(p=>p.projectPath):[];
    const lostText=lost.length?'Claude removed Contexture from '+lost.join(', ')+' with the old marketplace. Rebuild from each checkout to reinstall it.':'';
    if(foreign)run(claude,['plugin','marketplace','remove',market],host);
    try{run(claude,['plugin','marketplace','add',bundle],host)}
    catch(error){
      // Put back what was removed: the old marketplace and this checkout's plugin.
      const previous=current?.repo||current?.url;
      if(foreign&&previous){
        try{
          run(claude,['plugin','marketplace','add',previous],host);
          // Only an install that was there before is put back.
          if(userWide||hadLocal)run(claude,['plugin','install',id,'--scope',userWide?'user':'local'],host);
        }catch(restore){error.message+='\nClaude could not restore the previous plugin: '+String(restore.message).split('\n')[0]}
      }else if(foreign)error.message+='\nClaude\'s previous '+market+' marketplace has no address to add back. Rebuild to install Contexture again.';
      if(lostText)error.message+='\n'+lostText;
      throw error;
    }
    if(lostText)console.warn(lostText);
  }
  const [own,shared]=output('git',['rev-parse','--path-format=absolute','--git-dir','--git-common-dir'],host).split('\n');
  const linked=own!==shared;
  // A released plugin serves every project, so the next clone can offer its own setup.
  // It stays quiet in projects without Contexture. Source builds stay with their checkout
  // unless Claude already loads this plugin everywhere, like Codex does.
  const scope=(market==='contexture-release'||userWide)&&!find('local')?'user':'local';
  const installed=()=>find(scope);
  const prior=installed();
  if(!prior)run(claude,['plugin','install',id,'--scope',scope],host);
  else if(prior.version!==version&&!linked)run(claude,['plugin','update',id,'--scope',scope],host);
  if(!installed()?.enabled)run(claude,['plugin','enable',id,'--scope',scope],host);
  const active=installed(),loaded=marketplace();
  if(linked&&active?.enabled&&active.version!==version&&loaded?.source==='directory'&&loaded.path===bundle){
    console.log('Claude loads '+version+' from '+bundle+'. This worktree still records '+active.version+'.');
    return join(bundle,'plugins/contexture');
  }
  requireThat(active?.enabled&&active.version===version,'Claude did not enable the requested build');
  return active.installPath;
}

export function verifyMarketplaces(root){
  const claude=json(join(root,'.claude-plugin/marketplace.json'));
  const codex=json(join(root,'.agents/plugins/marketplace.json'));
  const desc=json(join(root,'plugins/contexture/.claude-plugin/plugin.json')).description;
  const entry=market=>market.plugins?.find(p=>p.name==='contexture');
  requireThat(claude.name===codex.name&&codex.name==='contexture-local'&&
    entry(claude)?.source==='./plugins/contexture'&&entry(claude).description===desc&&
    entry(codex)?.source?.source==='local'&&entry(codex).source.path==='./plugins/contexture'&&
    entry(codex).policy?.installation==='AVAILABLE','Marketplace definitions must agree with the local plugin');
}

function packagePlugins(dir,info){
  const source=join(app,'plugins/contexture');
  const plugin=join(dir,'plugins/contexture');
  for(const path of info.list)copy(join(source,path),join(plugin,path));
  for(const manifest of info.manifests){
    const path=join(plugin,manifest);
    writeFileSync(path,JSON.stringify({...json(path),version:info.version},null,2)+'\n');
  }
  const paths=['.agents/plugins/marketplace.json','.claude-plugin/marketplace.json','tools/open_contexture.py','Open Contexture.command'];
  for(const path of paths)copy(join(app,path),join(dir,path));
  writeFileSync(join(dir,'receipt.json'),JSON.stringify({format:'contexture-runtime/1',version:info.version}));
}

export function stagePackage(dir,market,info,native,image,execute=run,binary=join(app,'target/release/contexture')){
  for(const asset of ['contexture-blade.js','contexture-inspect.svg','contexture.css'])
    copy(join(app,'plugins/contexture/skills/setup/inspector',asset),join(dir,'tools',asset));
  const paths=['tools/run.mjs','docker/compose.yaml'];
  for(const path of paths)copy(join(app,path),join(dir,path));
  // Keep Python helpers in the client marketplace, outside the host tree.
  run('tar',['-cf',join(dir,'marketplace.tar'),'.agents','.claude-plugin','plugins','tools','Open Contexture.command'],market);
  for(const name of ['plugins','Open Contexture.command'])symlinkSync(join(market,name),join(dir,name));
  copy(join(app,'plugins/contexture/skills/setup/scripts/hosting.mjs'),join(dir,'tools/hosting.mjs'));
  copy(binary,join(dir,'bin/contexture'));
  chmodSync(join(dir,'bin/contexture'),0o755);
  if(native){
    for(const path of files(join(app,'web/dist')))copy(join(app,'web/dist',path),join(dir,'web/dist',path));
  }else{
    const archive=join(dir,'docker/contexture.tar');
    execute('docker',['image','save','--output',archive,image]);
    requireThat(lstatSync(archive).size>0,'Docker produced an empty image archive');
  }
  const receipt={format:'contexture-runtime/1',version:info.version,skills:info.skills,
    mode:native?'native':'docker',image:native?null:image};
  writeFileSync(join(dir,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
}

async function stopNative(runtime,bundle){
  const pidFile=join(runtime,'native.pid');
  if(!existsSync(pidFile))return;
  const pid=Number(text(pidFile));
  requireThat(Number.isSafeInteger(pid)&&pid>1,'Invalid native launcher PID');
  const status=spawnSync('ps',['-p',String(pid),'-o','command='],{encoding:'utf8'});
  if(status.status===0){
    requireThat(status.stdout.trim().endsWith(' '+join(bundle,'tools/run.mjs')),'Native PID was reused. Refusing to stop another process.');
    process.kill(pid,'SIGTERM');
    for(let i=0;i<50;i++){
      try{process.kill(pid,0)}catch{break}
      await wait(100);
    }
    requireThat(spawnSync('ps',['-p',String(pid)],{stdio:'ignore'}).status===1,'Native process is still running');
  }else requireThat(status.status===1,'Cannot verify native process');
  rmSync(pidFile);
}

async function launch(host,runtime,bundle,native,manifest,plan){
  const {port}=plan;
  const base='http://127.0.0.1:'+port;
  const ready=async()=>fetch(base+'/health/ready',{redirect:'error',signal:AbortSignal.timeout(2000)})
    .then(r=>r.status===204).catch(()=>false);
  const binary=join(bundle,'bin/contexture');
  const env={...process.env,CONTEXTURE_HOST_ROOT:host,CONTEXTURE_BIN:binary,
    CONTEXTURE_PORT:String(port),CONTEXTURE_COMPOSE_PROJECT:plan.project,CONTEXTURE_STATE_DIR:plan.state,
    CONTEXTURE_UID:String(process.getuid()),CONTEXTURE_GID:String(process.getgid())};
  if(native){
    requireThat(!await ready(),'Port already serves a different instance. Stop it before running the native build.');
    const logPath=join(runtime,'server.log');
    requireThat(!existsSync(logPath)||lstatSync(logPath).isFile(),'Invalid service log');
    const log=openSync(logPath,'a',0o600);
    const child=spawn(process.execPath,[join(bundle,'tools/run.mjs')],{cwd:bundle,env,detached:true,stdio:['ignore',log,log]});
    closeSync(log);
    child.unref();
    writeFileSync(join(runtime,'native.pid'),String(child.pid));
  }else{
    execFileSync(process.execPath,['tools/run.mjs','--docker','--built'],{cwd:bundle,env,stdio:'inherit'});
  }
  for(let i=0;i<60&&!await ready();i++)await wait(500);
  requireThat(await ready(),'Contexture did not become ready. Inspect the service log.');
  const page=await fetch(base+'/',{redirect:'error',signal:AbortSignal.timeout(5000)});
  requireThat(page.ok&&(await page.text()).includes('id="root"'),'The Contexture portal is unavailable.');
  const worktree='local-'+plan.key;
  if(!native){
    const service=output('docker',['ps','-q','--filter','label=com.docker.compose.project='+plan.project,
      '--filter','label=com.docker.compose.service=contexture','--filter','label=com.contexture.worktree='+worktree],app);
    requireThat(/^[a-f0-9]+$/.test(service),'Expected one running Contexture container for this checkout.');
  }
  for(const product of manifest.products){
    const status=JSON.parse(execFileSync(binary,['status','--root',host],{env:{...env,CONTEXTURE_PRODUCT:product,CONTEXTURE_URL:base},encoding:'utf8'}));
    requireThat(status.scope.product===product&&status.scope.repo===manifest.repo&&status.scope.worktree===worktree,'Workspace mismatch');
    console.log(product+' · '+status.files+' source paths');
  }
  console.log('Ready at '+base+'/ · Open Contexture.command for an owner session.');
}

const ignore='# Generated by Contexture\n*\n';
function managedDirectory(path){
  if(!existsSync(path)){
    mkdirSync(path,{mode:0o700,recursive:true});
    writeFileSync(join(path,'.gitignore'),ignore,{flag:'wx'});
  }
  requireThat(lstatSync(path).isDirectory()&&text(join(path,'.gitignore'))===ignore,'Unrecognized runtime directory '+path);
}
function swap(source,dest){
  const old=dest+'.old-'+randomUUID();
  const had=existsSync(dest);
  if(had){
    requireThat(lstatSync(dest).isDirectory()&&json(join(dest,'receipt.json')).format==='contexture-runtime/1','Unrecognized previous package');
    renameSync(dest,old);
  }
  try{renameSync(source,dest)}catch(error){if(had)renameSync(old,dest);throw error}
  return success=>{
    if(!success)rmSync(dest,{force:true,recursive:true});
    if(had){
      if(success)rmSync(old,{recursive:true});
      else renameSync(old,dest);
    }
  };
}

// Refresh the copied inspector assets in a host integration with the plugin's upgrade.
// It keeps inspector.json and the build hook, and stops at any file the host edited
// unless CONTEXTURE_INSPECTOR_ACCEPT names it after review.
export function refreshInspector({host,manifest},product,dry,accept=[]){
  requireThat(manifest.products.includes(product),'Choose a registered CONTEXTURE_PRODUCT');
  const dir=join(host,'contexture','inspector',product);
  const path=join(dir,'inspector.json');
  requireThat(lstatSync(path,{throwIfNoEntry:false})?.isFile()&&realpathSync(path)===path,'Expected regular inspector files');
  const config=json(path);
  requireThat(config.repo===manifest.repo&&config.product===product&&config.enabled===true,'Choose an enabled host inspector');
  return upgrade(dir,product,{accept,dry,rebuild:true});
}

export async function rebuild(args){
  // Keep installation, preview and service controls separate.
  const choices=['--setup','--docker','--check-compose','--native','--dry-run','--stop-native','--guide-only','--inspector-only','--codex-only','--claude-only','--plugins-only','--help'];
  requireThat(args.every(a=>choices.includes(a)),'Options: '+choices.join(' '));
  if(args.includes('--help')){
    console.log('Use --setup to choose hosting or --check-compose to validate without launching. Options: '+choices.join(' '));
    return;
  }
  const {host,manifest,target}=validateHost(process.env.CONTEXTURE_HOST_ROOT||join(app,'../..'));
  const runtime=join(host,'.contexture-runtime'),bundle=join(runtime,'bundle');
  const modes=['--native','--docker','--setup','--check-compose','--stop-native','--guide-only','--inspector-only'].filter(a=>args.includes(a));
  requireThat(modes.length<2 && !(args.includes('--setup')&&args.includes('--dry-run')),'Choose a single hosting mode or action.');
  const bothPlugins=args.includes('--plugins-only');
  const claudeOnly=args.includes('--claude-only');
  if(bothPlugins||claudeOnly){
    const selected=bothPlugins?'--plugins-only':'--claude-only';
    requireThat(args.every(a=>a===selected||a==='--dry-run'),'Use '+selected+' on its own or with --dry-run.');
  }
  const pluginOnly=bothPlugins||claudeOnly||(args.includes('--codex-only')&&!modes.length);
  const dry=args.includes('--dry-run');
  if(args.includes('--stop-native')){
    if(!dry&&existsSync(runtime)){managedDirectory(runtime);await stopNative(runtime,bundle)}
    return;
  }
  const manual=join(app,guide);
  requireThat(text(manual).startsWith(marker),'Missing guide header');
  // The release manager imports installPlugins without the source-only docs renderer.
  const {syncGuidePages}=await import('./guide-pages.mjs');
  syncGuidePages();
  const info=pluginInfo(join(app,'plugins/contexture'),text(manual));
  verifyMarketplaces(app);
  const release=json(join(app,'manifest.json')).version;
  requireThat(info.version.split('-')[0]===release+'.0',
    'Plugin and manifest disagree. Run node distribution/version.mjs --write.');
  console.log('Contexture '+info.version+' → '+host+' ('+manifest.products.join(', ')+')');
  if(args.includes('--inspector-only')){
    requireThat(args.every(a=>['--inspector-only','--dry-run'].includes(a)),'Use --inspector-only on its own or with --dry-run.');
    const accept=(process.env.CONTEXTURE_INSPECTOR_ACCEPT||'').split(',').map(v=>v.trim()).filter(Boolean);
    console.log(refreshInspector({host,manifest},process.env.CONTEXTURE_PRODUCT,dry,accept));
    return;
  }
  if(args.includes('--guide-only')){
    if(!dry)installFile(manual,target);
    return;
  }
  const inspectors=preview=>syncInspectors(join(host,'contexture'),manifest,{dry:preview});
  if(!args.includes('--check-compose')){
    for(const item of inspectors(true))console.log('Inspector '+item.product+' '+item.from+' → '+item.to+(item.src?' · '+item.src:''));
  }
  const home=join(homedir(),'.config/contexture');
  const key=createHash('sha256').update(host).digest('hex').slice(0,24);
  const clientRoot=join(home,'marketplaces',key),market=join(clientRoot,'marketplace');
  if(pluginOnly){
    console.log(bothPlugins?'Install and verify the Codex and Claude plugins and CLI. Leave services unchanged.':
      'Install only the user '+(claudeOnly?'Claude':'Codex')+' plugin and CLI. Running services stay unchanged.');
    if(dry)return;
    const codex=claudeOnly?null:client('codex',process.env.CONTEXTURE_CODEX_BIN,appleCodex);
    const claude=bothPlugins||claudeOnly?client('claude',process.env.CONTEXTURE_CLAUDE_BIN,'/opt/homebrew/bin/claude'):null;
    managedDirectory(clientRoot);
    run('cargo',['build','--locked','--release']);
    const plugins=mkdtempSync(join(clientRoot,'build-'));
    try{
      packagePlugins(plugins,info);
      swap(plugins,market)(true);
      installPlugins(host,market,info.version,{codex,claude});
      installFile(join(app,'target/release/contexture'),join(home,'bin/contexture'));
      inspectors(false);
    }finally{rmSync(plugins,{recursive:true,force:true})}
    return;
  }
  const choice=args.includes('--setup')?await askPlacement(host):undefined;
  if(args.includes('--setup')&&!choice){console.log('Cancelled. No installation changes.');return;}
  const plan=choice?.plan||placement(host);
  const mode=choice?.mode||(args.includes('--native')?'native':args.includes('--docker')||args.includes('--check-compose')?'docker':plan.prior.mode||'docker');
  requireThat(['docker','native'].includes(mode),'Invalid saved hosting mode');
  const native=mode==='native';
  if(!choice)describe(host,plan,mode);
  if(args.includes('--check-compose')){
    if(!dry)execFileSync(process.execPath,['tools/run.mjs','--docker','--validate'],{cwd:app,env:{...process.env,CONTEXTURE_HOST_ROOT:host},stdio:'inherit'});
    return;
  }
  const image='contexture-local:'+release;
  console.log('Build Rust CLI + '+(native?'native portal':'Docker '+image+' → docker/contexture.tar'));
  console.log('Install '+id+(args.includes('--codex-only')?' for Codex with ':' for Claude and Codex with ')+info.skills.join(', ')+', hooks, MCP and '+guide);
  if(dry)return;
  const clients={
    codex:client('codex',process.env.CONTEXTURE_CODEX_BIN,appleCodex),
    claude:args.includes('--codex-only')?null:client('claude',process.env.CONTEXTURE_CLAUDE_BIN,'/opt/homebrew/bin/claude')
  };
  if(!native){
    run('docker',['compose','version']);
    verifyProject(plan,args=>output('docker',args,app));
  }
  if(plan.prior.mode==='docker'&&(native||plan.project!==plan.prior.project)){
    const active=output('docker',['ps','-q','--filter','label=com.docker.compose.project='+plan.prior.project,'--filter','label=com.contexture.worktree=local-'+key],app);
    requireThat(!active,'Stop the current Contexture Docker service before moving it.');
  }
  managedDirectory(runtime);
  run('git',['check-ignore','-q','.contexture-runtime/bundle/receipt.json'],host);
  managedDirectory(clientRoot);
  const lock=join(runtime,'rebuilding');
  mkdirSync(lock);
  const cleanup=[];
  const changes=[];
  let success=false;
  try{
    run('cargo',['build','--locked','--release']);
    if(native){
      const web=join(app,'web');
      run('npm',['ci','--no-audit','--no-fund','--prefer-offline'],web);
      run('npm',['run','build'],web);
    }else run('docker',['build','--file','docker/Dockerfile','--tag',image,'.']);
    const plugins=mkdtempSync(join(clientRoot,'build-'));
    cleanup.push(plugins);
    packagePlugins(plugins,info);
    // Keep the registered marketplace available even if a later client or service fails.
    swap(plugins,market)(true);
    const stage=mkdtempSync(join(runtime,'build-'));
    cleanup.push(stage);
    stagePackage(stage,market,info,native,image);
    installPlugins(host,market,info.version,clients);
    installFile(join(stage,'bin/contexture'),join(home,'bin/contexture'));
    await stopNative(runtime,bundle);
    changes.push(swap(stage,bundle));
    await launch(host,runtime,bundle,native,manifest,plan);
    remember(plan,mode);
    const ports=join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'contexture/ports');
    mkdirSync(ports,{mode:0o700,recursive:true});
    const portFile=join(ports,key);
    writeFileSync(portFile,String(plan.port)+'\n',{mode:0o600});
    inspectors(false);
    installFile(manual,target);
    success=true;
    console.log('Guide synchronized. Start fresh agent sessions to load this build.');
  }finally{
    try{
      for(const finish of changes.reverse())finish(success);
      for(const path of cleanup)rmSync(path,{force:true,recursive:true});
    }finally{rmSync(lock,{recursive:true})}
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  rebuild(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1});
}
