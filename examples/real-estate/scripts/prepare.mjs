// Materialize only in a new disposable lab. No script in the host is executed by the installer.
import {execFileSync} from 'node:child_process';
import {cpSync,existsSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {apply,sha} from '../../../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {catalog,today} from './catalog.mjs';
import {seed,routes,save} from './handbook.mjs';
import {teamOntology} from './policies.mjs';
import {labIssue} from './lab.mjs';

export const example=realpathSync(fileURLToPath(new URL('..',import.meta.url)));
const software=resolve(example,'../..');
const plugin=join(software,'plugins/contexture');
const read=file=>JSON.parse(readFileSync(file));
const settings=read(join(example,'contexture/manifest.json'));
const version=read(join(software,'manifest.json')).version;
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
const products=['node','python'];

export function environment(lab){
  const {ports}=read(join(lab,'lab.json'));
  const env={...process.env,XDG_CONFIG_HOME:join(lab,'config'),CONTEXTURE_STATE_DIR:join(lab,'state'),
    CONTEXTURE_PORT:String(ports.portal),CONTEXTURE_URL:'http://127.0.0.1:'+ports.portal};
  for (const key of Object.keys(env)) if(/^CONTEXTURE_.*TOKEN$|^CONTEXTURE_(WORKTREE|PRODUCT|DATA_DIR)$|^GIT_/.test(key)) delete env[key];
  return env;
}

export const agentPath=join(plugin,'skills/contexture-maintain/scripts/agent.mjs');
function clients(lab,host,env){
  const hooks=read(join(plugin,'hooks/hooks.json')).hooks;
  const command=[...['XDG_CONFIG_HOME','CONTEXTURE_STATE_DIR','CONTEXTURE_PORT'].map(key=>key+'='+quote(env[key])),
    'node',quote(agentPath),'hook'].join(' ');
  for(const groups of Object.values(hooks)){
    for(const group of groups)group.hooks=group.hooks.filter(h=>h.command.includes('/agent.mjs')).map(h=>({...h,command}));
  }
  hooks.SessionStart=hooks.SessionStart.filter(g=>g.hooks.length);
  save(join(host,'.codex/hooks.json'),{hooks});
  save(join(host,'.claude/settings.json'),{hooks});
  const bridge=join(lab,'mcp.cjs');
  cpSync(join(software,'distribution/mcp.cjs'),bridge);
  save(join(host,'.mcp.json'),{mcpServers:{contexture_oceanside_realty:{command:'node',args:[bridge]}}});
  save(join(host,'.codex/config.toml'),'[mcp_servers.contexture_oceanside_realty]\ncommand = "node"\nargs = ['+JSON.stringify(bridge)+']\n');
  const manual='# Oceanside Realty demo\n\nWork on one product, node or python. Shared templates affect both. Use get_product_context on the contexture_oceanside_realty MCP server and the local guide before changing a rule. '+
    'From this directory run node '+quote(agentPath)+' lookup --product node --id business-rule:tour-01 (or select python). '+
    'Use protection, protect and feedback through the same script. Share review links and wait for a human. Never approve a proposal yourself. '+
    'Do not use live listings, personal information or credentials. The HTTP contracts in shared/tests run against the selected app only.\n';
  for(const file of ['AGENTS.md','CLAUDE.md'])save(join(host,file),manual);
  execFileSync(process.execPath,[agentPath,'enable'],{cwd:host,env});
  // A real install registers its portal in the person's own settings. The lab keeps
  // its settings apart, so Git's commit check gets them the way the agent hooks do.
  const hook=join(host,'.git/hooks/pre-commit');
  if(existsSync(hook)){
    const text=readFileSync(hook,'utf8'),line='exec node "$script" commits check';
    if(!text.includes(line))throw Error('The Contexture commit check changed. Update prepare.mjs.');
    writeFileSync(hook,text.replace(line,'exec env '+['XDG_CONFIG_HOME','CONTEXTURE_STATE_DIR','CONTEXTURE_PORT'].map(key=>key+'='+quote(env[key])).join(' ')+' node "$script" commits check'));
  }
}

export function prepare(output,ports={node:24980,python:24981,portal:24982}){
  if(settings.schemaVersion!==version)throw Error('The example schema is stale. Check distribution/version.mjs.');
  if(new Set(Object.values(ports)).size!==3 || ['node','python','portal'].some(k=>!Number.isInteger(ports[k])||ports[k]<1024||ports[k]>65535))
    throw Error('Choose three different local ports between 1024 and 65535.');
  if(existsSync(output))throw Error(labIssue(output)||'This lab already exists. To resume it, run Docker Compose. Move it aside before seeding a new one.');
  mkdirSync(output,{mode:0o700});
  const lab=realpathSync(output), host=join(lab,'host');
  mkdirSync(host);
  mkdirSync(join(lab,'state'),{mode:0o700});
  const worktree='local-'+sha(host).slice(0,24);
  const info={host,ports,worktree,version};
  save(join(lab,'lab.json'),info);
  save(join(lab,'compose.env'),[
    'OCEANSIDE_REALTY_NODE='+ports.node,'OCEANSIDE_REALTY_PYTHON='+ports.python,'OCEANSIDE_REALTY_PORT='+ports.portal,
    'OCEANSIDE_REALTY_TREE='+worktree,'OCEANSIDE_REALTY_UID='+(process.getuid?.()??65532),'OCEANSIDE_REALTY_GID='+(process.getgid?.()??65532),''
  ].join('\n'));
  const env=environment(lab);
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
    '-c','user.name=Oceanside Realty Fixture','-c','user.email=oceanside-realty@example.invalid',...args],{
      cwd:host,env:{...env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'},encoding:'utf8'
    }).trim();
  git('init','--quiet','--template=','-b','fixture');
  if(realpathSync(git('rev-parse','--show-toplevel'))!==host)throw Error('A separate fixture checkout is required.');
  save(join(host,'.gitignore'),'.contexture-runtime/\n__pycache__/\ncontexture/inspector/*/dev/\n.codex/\n.claude/\n.mcp.json\n');
  for(const dir of ['apps','shared','photos'])cpSync(join(example,dir),join(host,dir),{recursive:true});
  save(join(host,'contexture/manifest.json'),settings);
  save(join(host,'contexture/ontology.json'),teamOntology);
  save(join(host,'shared/reviewed.json'),{today,homes:catalog()});
  save(join(host,'shared/feed.json'),[{id:'H001',price:1},{id:'H999',price:150000}]);
  clients(lab,host,env);
  const portal='http://127.0.0.1:'+ports.portal;
  for(const product of products){
    const inspector=join(host,'contexture/inspector',product);
    const runtime={guide:portal+'/#guide?'+new URLSearchParams({repo:settings.repo,worktree,product,section:'map'}),
      inspector:'/__contexture/'+version+'.0/contexture-blade.js'};
    save(join(host,'apps',product,'runtime.json'),runtime);
    seed(host,product);
    apply({root:host,product,workingTree:true});
    mkdirSync(inspector,{recursive:true});
    for(const file of ['build.mjs','contexture.css','contexture-blade.js','contexture-inspect.svg'])
      cpSync(join(plugin,'skills/setup/inspector',file),join(inspector,file));
    save(join(inspector,'package.json'),{name:'oceanside-realty-inspector-'+product,private:true,version:version+'.0',type:'commonjs'});
    save(join(inspector,'inspector.json'),{repo:settings.repo,product,portal,enabled:true,
      origins:['http://127.0.0.1:'+ports[product]],routes:routes()});
    execFileSync(process.execPath,[join(inspector,'build.mjs'),'--development'],{cwd:host,env});
  }
  // Synthetic HEAD only inside this newly-created fixture, required for change checks.
  git('add','--','apps','shared','photos','contexture','AGENTS.md','CLAUDE.md','.gitignore');
  git('commit','--quiet','-m','Simulate reviewed Oceanside Realty baseline');
  const reports=products.map(product=>apply({root:host,product,workingTree:true}));
  if(reports.some(r=>r.changed||r.review.length))throw Error('The generated fixture has unresolved drift.');
  return info;
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href){
  const ports={node:Number(process.env.OCEANSIDE_REALTY_NODE||24980),python:Number(process.env.OCEANSIDE_REALTY_PYTHON||24981),
    portal:Number(process.env.OCEANSIDE_REALTY_PORT||24982)};
  console.log(prepare(join(example,'.lab'),ports));
}
