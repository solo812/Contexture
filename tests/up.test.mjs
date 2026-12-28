import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {read,save} from '../migrations/engine.mjs';
import {stageBundle} from '../distribution/package.mjs';

const agent=resolve('plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
const hosting=resolve('plugins/contexture/skills/setup/scripts/hosting.mjs');
const release=read('manifest.json').version,older='1.9';
const keyOf=root=>createHash('sha256').update(root).digest('hex').slice(0,24);
const which=name=>execFileSync('which',[name],{encoding:'utf8'}).trim();

// The published installer against substitute docker and curl commands. "Containers"
// are one local server per checkout, so ports and readiness are real.
function computer(t){
  const home=realpathSync(mkdtempSync(join(tmpdir(),'contexture-up-')));
  const bin=join(home,'bin'),pids=join(home,'pids'),served=join(home,'releases');
  mkdirSync(bin);mkdirSync(pids);
  const script=(name,body)=>writeFileSync(join(bin,name),'#!'+process.execPath+'\n'+body,{mode:0o755});
  // GNU tar runs gzip as a separate program; BSD tar has it built in.
  for(const tool of ['git','tar','gzip'])symlinkSync(which(tool),join(bin,tool));
  symlinkSync(process.execPath,join(bin,'node'));
  const publish=(version,bundle)=>{
    const dir=join(served,version);
    mkdirSync(dir,{recursive:true});
    execFileSync('tar',['-czf',join(dir,'contexture.tar.gz'),'-C',dirname(dirname(bundle)),'contexture']);
    const digest=createHash('sha256').update(readFileSync(join(dir,'contexture.tar.gz'))).digest('hex');
    writeFileSync(join(dir,'checksums.sha256'),digest+'  contexture.tar.gz\n');
  };
  const current=stageBundle(join(home,'stage'));
  publish(release,current);
  const old=join(home,'stage-old/contexture',older);
  cpSync(current,old,{recursive:true});
  save(join(old,'manifest.json'),{...read(join(old,'manifest.json')),version:older});
  publish(older,old);
  script('curl',`const fs=require('fs'),a=process.argv,url=a.find(x=>x.startsWith('https'));
const [,version,file]=url.match(/download\\/([\\d.]+)\\/(.+)$/);
fs.copyFileSync(${JSON.stringify(served)}+'/'+version+'/'+file,a[a.indexOf('-o')+1]);`);
  script('docker',`const fs=require('fs'),{spawn}=require('child_process'),a=process.argv.slice(2),dir=${JSON.stringify(pids)};
const has=x=>a.includes(x),project=a[a.indexOf('-p')+1],file=dir+'/'+project+'.json';
if(a[0]==='context')console.log('unix:///fixture');
else if(a[0]==='info')console.log('1');
else if(a[0]==='ps'){
  const label=(a.find(x=>x.startsWith('label=com.docker.compose.project='))||'').split('=').at(-1);
  if(label&&fs.existsSync(dir+'/'+label+'.json'))console.log('abc '+JSON.parse(fs.readFileSync(dir+'/'+label+'.json')).worktree);
}else if(has('up')&&!has('pull')){
  const child=spawn(process.execPath,['-e',"require('http').createServer((q,r)=>{r.writeHead(q.url==='/health/ready'?204:200);r.end()}).listen("+process.env.CONTEXTURE_PORT+",'127.0.0.1',()=>process.stdout.write('ok'))"],{detached:true,stdio:['ignore','pipe','ignore']});
  child.stdout.once('data',()=>{
    fs.writeFileSync(file,JSON.stringify({worktree:process.env.CONTEXTURE_WORKTREE,pid:child.pid}));process.exit(0)});
}else if((has('stop')||has('down'))&&fs.existsSync(file)){
  try{process.kill(JSON.parse(fs.readFileSync(file)).pid)}catch{}
  if(has('down'))fs.rmSync(file);
}`);
  const env={HOME:home,PATH:bin,GIT_CONFIG_NOSYSTEM:'1'};
  const kill=()=>{for(const f of existsSync(pids)?execFileSync('ls',[pids],{encoding:'utf8'}).split('\n').filter(Boolean):[])
    try{process.kill(read(join(pids,f)).pid)}catch{/* Already stopped. */}};
  t.after(()=>{kill();rmSync(home,{recursive:true,force:true})});
  const git=(root,...args)=>execFileSync('git',['-C',root,'-c','user.name=T','-c','user.email=t@example.invalid','-c','commit.gpgsign=false',...args],{encoding:'utf8',env}).trim();
  const local=join(home,'.config/contexture');
  return {home,env,script,git,local,pids,
    up:(root,command='up',extra={})=>spawnSync(process.execPath,[resolve('distribution/cli/cli.mjs'),command],{cwd:root,env:{...env,...extra},encoding:'utf8',input:''}),
    start(root,source='startup'){
      const result=spawnSync(process.execPath,[agent,'hook'],{cwd:root,env,encoding:'utf8',
        input:JSON.stringify({hook_event_name:'SessionStart',source,session_id:'s',cwd:root})});
      assert.equal(result.status,0,result.stderr);
      const found=JSON.parse(result.stdout||'{}');
      return {user:found.systemMessage??'',agent:found.hookSpecificOutput?.additionalContext??''};
    },
    receipt:root=>read(join(local,'deployments',keyOf(root)+'.json')),
    project(name,{version=older,hosted={}}={}){
      const root=join(home,name),data=join(root,'contexture');
      save(join(data,'config.json'),{application:'shop',version,...hosted});
      save(join(data,'manifest.json'),{format:'contexture/1',schemaVersion:version,repo:'shop',products:['shop'],roots:{shop:['src']},agent:{enabled:true}});
      const dir=join(data,'products/shop');
      for(const layer of ['frontend','backend','tests','documentation'])save(join(dir,layer+'.json'),[]);
      save(join(dir,'index.json'),{revision:'unindexed'});
      writeFileSync(join(data,'.gitignore'),'/[0-9]*.[0-9]*/\n');
      writeFileSync(join(root,'contexture-developer-guide.md'),'<!-- Contexture developer guide · the team copy -->\n');
      git(home,'init','-q',root);
      git(root,'add','.');git(root,'commit','-qm','Project');
      return root;
    }};
}

test('one command sets up a new project without questions and is safe to repeat',t=>{
  const pc=computer(t),root=join(pc.home,'My Shop');
  pc.git(pc.home,'init','-q',root);
  assert.equal(pc.start(root).agent,'','A project without Contexture gets no offer');
  const first=pc.up(root);
  assert.equal(first.status,0,first.stderr);
  const {port,project}=pc.receipt(root);
  assert.equal(project,'my-shop-contexture');
  assert.match(first.stdout,new RegExp('is running at http://127.0.0.1:'+port));
  assert.deepEqual(read(join(root,'contexture/config.json')),{hosting:'docker',port,application:'My Shop',version:release});
  assert.doesNotMatch(pc.git(root,'status','--short','-uall'),/contexture\/\d/,'Release files stay out of Git');
  const tree=pc.git(root,'status','--short','-uall');
  const again=pc.up(root);
  assert.equal(again.status,0,again.stderr);
  assert.equal(pc.git(root,'status','--short','-uall'),tree);
  rmSync(join(root,'contexture',release),{recursive:true});
  assert.match(pc.up(root,'status').stderr,/Run "up" to restore/);
  assert.equal(pc.up(root).status,0);
});

test('a clone runs the committed version in its own project and leaves shared files alone',async t=>{
  const pc=computer(t),taken=createServer();
  await new Promise(ok=>taken.listen(0,'127.0.0.1',ok));
  t.after(()=>taken.close());
  const port=taken.address().port;
  const root=pc.project('clone',{hosted:{port}});
  // A pending upgrade task is shared work. Joining the project must not run it.
  const dir=join(root,'contexture/products/shop');
  const rule={id:'business-rule:pay',kind:'business-rule',key:'pay',title:'A1',summary:'Pay once.',version:1,links:[],history:[],
    fields:{Title:'A1','Canonical text':'Pay once.'},editable:['Title'],title_field:'Title',summary_field:'Canonical text'};
  save(join(dir,'business-rules/pay.json'),rule);
  pc.git(root,'add','.');pc.git(root,'commit','-qm','Rule');
  // Another app owns the usual name, and a stopped project owns the next port.
  save(join(pc.pids,'shop-contexture.json'),{worktree:'local-other'});
  save(join(pc.local,'deployments/'+'0'.repeat(24)+'.json'),{port:port+1});
  // This client lists plugins and then fails. The service must stay up.
  pc.script('claude',`const a=process.argv;if(a.includes('--version'))process.exit(0);if(a[3]==='list'){console.log('[]');process.exit(0)}process.exit(1)`);
  pc.script('codex','console.log("no plugin support")');
  const offer=pc.start(root);
  assert.match(offer.user,/not set up on this computer/);
  assert.match(offer.agent,new RegExp('contexture@'+release.replace('.','\\.')+'\\.0 up'));
  assert.doesNotMatch(offer.agent,/checks are off/);
  const done=pc.up(root);
  assert.equal(done.status,0,done.stderr);
  assert.match(done.stdout,/Skipped codex/);
  assert.match(done.stderr,/Coding agent setup needs attention/);
  assert.match(done.stdout,/Guide checks are on for shop/);
  assert.doesNotMatch(done.stdout,/Regenerating/);
  const receipt=pc.receipt(root);
  assert.equal(receipt.version,older);
  assert.equal(receipt.project,'shop-contexture-'+keyOf(root).slice(0,6));
  assert.ok(receipt.port>port+1);
  assert.equal(pc.git(root,'status','--short'),'');
  // Turning the checks off lasts through later runs.
  execFileSync(process.execPath,[agent,'disable'],{cwd:root,env:pc.env});
  assert.equal(pc.up(root).status,0);
  assert.equal(existsSync(join(pc.local,'agents'))&&/guide checks are off/.test(pc.start(root).user),true);
});

test('session start reports each state once and respects a no',t=>{
  const pc=computer(t),root=pc.project('app');
  assert.equal(pc.start(root,'compact').agent.includes('not set up'),false);
  const tree=join(pc.home,'tree');
  pc.git(root,'worktree','add','-q',tree);
  assert.doesNotMatch(pc.start(tree).agent,/not set up/);
  execFileSync(process.execPath,[hosting,'--confirm','offline','skip'],{cwd:root,env:pc.env});
  assert.doesNotMatch(pc.start(root).agent,/not set up/);
  assert.equal(pc.up(root).status,0);
  const newer=pc.start(root).agent;
  assert.match(newer,new RegExp('Contexture '+release.replace('.','\\.')+' is available'));
  assert.match(newer,/ask the user once: “Upgrade this project[\s\S]+On yes run npx [^ ]+ [^ ]+ update/);
  assert.equal(pc.receipt(root).version,older,'A hook never upgrades by itself');
  assert.doesNotMatch(pc.start(root).agent,/is available/);
  assert.equal(pc.up(root,'stop').status,0);
  assert.match(pc.start(root).user,/not running/);
  const config=join(root,'contexture/config.json'),manifest=join(root,'contexture/manifest.json');
  save(config,{...read(config),version:release});
  save(manifest,{...read(manifest),schemaVersion:release});
  assert.match(pc.start(root).user,new RegExp('uses Contexture '+release.replace('.','\\.')+'. This computer still runs '+older.replace('.','\\.')));
  const moved=pc.up(root);
  assert.equal(moved.status,0,moved.stderr);
  assert.equal(pc.receipt(root).version,release);
  save(config,{...read(config),hosting:'offline'});
  assert.equal(pc.up(root,'stop').status,0);
  assert.doesNotMatch(pc.start(root).user,/not running/);
});

test('missing Docker, an old handbook and a stopped tool connection say what to do',t=>{
  const pc=computer(t),root=pc.project('app');
  const manifest=join(root,'contexture/manifest.json'),{schemaVersion,...legacy}=read(manifest);
  rmSync(join(root,'contexture/config.json'));
  save(manifest,legacy);
  assert.match(pc.up(root).stderr,/migrate --dry-run/);
  pc.script('docker','process.exit(1)');
  assert.equal(pc.up(root).stderr,'Docker is not running. Start Docker Desktop, wait until it is ready and run this command again.\n');
  rmSync(join(pc.home,'bin/docker'));
  assert.match(pc.up(root).stderr,/^Docker is not installed/);
  const {command,args}=read('plugins/contexture/.mcp.json').mcpServers.contexture;
  const run=()=>spawnSync(command,args,{cwd:root,env:pc.env,encoding:'utf8'});
  assert.match(run().stderr,/Run npx @solo812\/contexture up/);
  const native=join(pc.local,'bin/contexture');
  mkdirSync(dirname(native),{recursive:true});
  writeFileSync(native,'#!/bin/sh\necho native "$1"\n',{mode:0o755});
  assert.equal(run().stdout,'native mcp\n');
});
