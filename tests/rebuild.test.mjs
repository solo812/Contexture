import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createServer} from 'node:http';
import {dirname,join,resolve} from 'node:path';
import {pluginInfo,refreshInspector,stagePackage,validateHost,verifyMarketplaces} from '../tools/rebuild.mjs';

const guide='contexture-developer-guide.md';
const read=path=>readFileSync(path,'utf8');
function fixture(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'contexture installation ')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null',
    '-c','user.name=Fixture','-c','user.email=fixture@example.invalid','-c','commit.gpgsign=false',...args]);
  git('init','-q','-b','example');
  mkdirSync(join(root,'contexture'));
  writeFileSync(join(root,'contexture/manifest.json'),JSON.stringify({format:'contexture/1',repo:'demo',products:['portal']}));
  return {root,git};
}

test('preview writes nothing and repeated guide delivery preserves host records',t=>{
  const {root,git}=fixture(t);
  const run=(...args)=>execFileSync(process.execPath,['tools/rebuild.mjs',...args],
    {env:{...process.env,CONTEXTURE_HOST_ROOT:root},encoding:'utf8'});
  const before=git('status','--short');
  const preview=run('--dry-run');
  assert.match(preview,/docker\/contexture.tar/);
  assert.ok(preview.includes('contexture-local:'+JSON.parse(read('manifest.json')).version));
  assert.deepEqual(git('status','--short'),before);
  assert.equal(existsSync(join(root,'.contexture-runtime')),false);
  const manifest=read(join(root,'contexture/manifest.json'));
  run('--guide-only');
  run('--guide-only');
  assert.equal(read(join(root,guide)),read(guide));
  assert.equal(read(join(root,'contexture/manifest.json')),manifest);
  writeFileSync(join(root,guide),'unrelated manual');
  assert.throws(()=>validateHost(root),/unrelated/);
  assert.equal(read(join(root,guide)),'unrelated manual');
});

test('rejects a nested target, tracked runtime or redirected handbook',t=>{
  const {root,git}=fixture(t);
  assert.throws(()=>validateHost(join(root,'contexture')),/Git root/);
  writeFileSync(join(root,'.contexture-runtime'),'occupied');
  git('add','.contexture-runtime');
  assert.throws(()=>validateHost(root),/tracked/);
  rmSync(join(root,'contexture'),{recursive:true});
  symlinkSync(root,join(root,'contexture'));
  assert.throws(()=>validateHost(root),/No applied/);
});

test('--inspector-only upgrades released host copies, keeps the map and stops at a host edit',t=>{
  const {root}=fixture(t),host=validateHost(root);
  const dir=join(root,'contexture/inspector/portal'),asset=name=>read('plugins/contexture/skills/setup/inspector/'+name);
  mkdirSync(dir,{recursive:true});
  const script=join(dir,'contexture-blade.js'),map=join(dir,'inspector.json'),adapter=join(dir,'build.mjs');
  const config=JSON.stringify({repo:'demo',product:'portal',enabled:true,routes:{}});
  writeFileSync(map,config);
  writeFileSync(join(dir,'package.json'),JSON.stringify({name:'contexture-inspector-portal',private:true,version:'0.14.1',type:'commonjs'}));
  const released=readFileSync(new URL('./fixtures/inspector-0.14.1/contexture-blade.js',import.meta.url));
  writeFileSync(script,released);
  writeFileSync(adapter,'host adapter');
  assert.throws(()=>refreshInspector(host,'portal',false),/build\.mjs was edited here[\s\S]*host adapter/);
  const preview=refreshInspector(host,'portal',true,['build.mjs']);
  assert.deepEqual([preview.dry,preview.replaced,preview.added],[true,['contexture-blade.js','build.mjs'],['contexture.css','contexture-inspect.svg']]);
  assert.equal(read(adapter),'host adapter');
  refreshInspector(host,'portal',false,['build.mjs']);
  for(const name of ['contexture-blade.js','build.mjs','contexture.css'])assert.equal(read(join(dir,name)),asset(name));
  assert.equal(read(map),config);
  assert.equal(JSON.parse(read(join(dir,'package.json'))).version,JSON.parse(read('plugins/contexture/.codex-plugin/plugin.json')).version);
  writeFileSync(map,config.replace('true','false'));
  assert.throws(()=>refreshInspector(host,'portal',false),/enabled/);
});

test('shipped skills need descriptions, examples and matching manifest versions',t=>{
  const manual=read(guide);
  const source='plugins/contexture';
  const info=pluginInfo(source,manual);
  assert.ok(info.skills.includes('contexture-maintain'));
  assert.ok(info.skills.includes('setup'));
  assert.ok(info.skills.includes('deliver-redesign'));
  assert.ok(info.skills.includes('audit-product'));
  const manifest=JSON.parse(read(join(source,'.codex-plugin/plugin.json')));
  assert.equal(manifest.onboardingSkill,'./skills/setup/SKILL.md');
  assert.equal(manifest.interface.defaultPrompt[0],'$contexture:document-product');
  assert.throws(()=>pluginInfo(source,manual.replace(/^\| `contexture` .*$/m,'| `contexture` | | |')),/skill index/);
  const {root}=fixture(t);
  for(const path of info.list){
    const out=join(root,path);
    mkdirSync(join(out,'..'),{recursive:true});
    copyFileSync(join(source,path),out);
  }
  const first=pluginInfo(root,manual).version;
  for(const part of ['contexture-maintain/scripts/legacy.mjs','document-product/scripts/regenerate.mjs','audit-product/SKILL.md','audit-product/agents/openai.yaml','audit-product/scripts/audit-product.mjs','contexture-maintain/scripts/product-audit.mjs']){
    const file=join(root,'skills',part);
    rmSync(file);
    assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
    copyFileSync(join(source,'skills',part),file);
  }
  const delivery=join(root,'skills/deliver-redesign/SKILL.md');
  const originalDelivery=read(delivery);
  writeFileSync(delivery,originalDelivery.replace(/^description:.*$/m,'description: '));
  assert.throws(()=>pluginInfo(root,manual),/skill description/);
  writeFileSync(delivery,originalDelivery);
  const client=join(root,info.manifests[0]);
  const originalClient=read(client);
  writeFileSync(client,JSON.stringify({...JSON.parse(originalClient),description:'different'}));
  assert.throws(()=>pluginInfo(root,manual),/descriptions must match/);
  writeFileSync(client,JSON.stringify({...JSON.parse(originalClient),icon:'./other.png'}));
  assert.throws(()=>pluginInfo(root,manual),/logo/);
  writeFileSync(client,originalClient);
  const logo=manifest.interface.logo;
  rmSync(join(root,logo));
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  copyFileSync(join(source,logo),join(root,logo));
  const hook=join(root,'hooks/hooks.json');
  const hooks=read(hook);
  writeFileSync(hook,'{}');
  assert.throws(()=>pluginInfo(root,manual),/hooks and MCP/);
  writeFileSync(hook,hooks.replace('/hooks/session-start.sh','/hooks/disabled.mjs'));
  assert.throws(()=>pluginInfo(root,manual),/hooks and MCP/);
  writeFileSync(hook,hooks);
  const update=join(root,'hooks/session-start.sh');
  rmSync(update);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  copyFileSync(join(source,'hooks/session-start.sh'),update);
  const css=join(root,'skills/setup/inspector/contexture.css');
  rmSync(css);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  writeFileSync(css,read('tools/contexture.css'));
  // Every shipped inspector asset is listed in releases.json for this version.
  const blade=join(root,'skills/setup/inspector/contexture-blade.js');
  const shipped=read(blade);
  writeFileSync(blade,shipped+'\n// changed');
  assert.throws(()=>pluginInfo(root,manual),/Add to skills\/setup\/inspector\/releases\.json under "assets": contexture-blade\.js → "[0-9a-f]{64}": \["\d+\.\d+\.\d+"\]/);
  writeFileSync(blade,shipped);
  const runner=join(root,'skills/document-product/scripts/document-product.mjs');
  rmSync(runner);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  writeFileSync(runner,read(join(source,'skills/document-product/scripts/document-product.mjs')));
  const skill=join(root,'skills/contexture/SKILL.md');
  const original=read(skill);
  writeFileSync(skill,'new instructions');
  assert.throws(()=>pluginInfo(root,manual),/skill description/);
  writeFileSync(skill,original+'\nnew instructions');
  const script=join(root,'skills/contexture-maintain/scripts/trace.mjs');
  const merge=join(root,'skills/contexture-maintain/scripts/merge.mjs');
  const gate=join(root,'skills/contexture-maintain/scripts/deployment.mjs');
  rmSync(gate);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  copyFileSync(join(source,'skills/contexture-maintain/scripts/deployment.mjs'),gate);
  rmSync(merge);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  copyFileSync(join(source,'skills/contexture-maintain/scripts/merge.mjs'),merge);
  rmSync(script);
  assert.throws(()=>pluginInfo(root,manual),/Incomplete plugin/);
  writeFileSync(script,'// fixture');
  assert.notEqual(pluginInfo(root,manual).version,first);
  writeFileSync(join(root,info.manifests[0]),'{"version":"2.0.0"}');
  assert.throws(()=>pluginInfo(root,manual),/versions/);
});

test('Claude and Codex share the README tagline and a packaged Contexture logo',()=>{
  const source='plugins/contexture',manual=read(guide);
  const {list}=pluginInfo(source,manual);
  const claude=JSON.parse(read(join(source,'.claude-plugin/plugin.json')));
  const codex=JSON.parse(read(join(source,'.codex-plugin/plugin.json')));
  const market=JSON.parse(read('.claude-plugin/marketplace.json'));
  const tagline='A Better Way for Humans & AI to Share Context';
  assert.ok(read('README.md').includes(tagline));
  assert.equal(market.description,tagline);
  assert.equal(market.plugins[0].description,tagline);
  assert.equal(market.plugins[0].author.name,claude.author.name);
  assert.equal(claude.author.name,codex.interface.developerName);
  assert.equal(claude.description,tagline);
  assert.equal(codex.interface.longDescription,tagline);
  assert.ok(codex.interface.shortDescription.length<=30);
  assert.equal(claude.icon,'./assets/contexture.png');
  assert.equal(codex.interface.logo,claude.icon);
  assert.equal(codex.interface.composerIcon,claude.icon);
  const logo=claude.icon.slice(2);
  assert.ok(list.includes(logo));
  const png=readFileSync(join(source,logo));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[512,512]);
});

test('plugin hooks describe each action, including all session start checks',()=>{
  const {description,hooks}=JSON.parse(read('plugins/contexture/hooks/hooks.json'));
  assert.ok(description?.trim());
  const messages=Object.values(hooks).flatMap(groups=>groups.flatMap(group=>group.hooks.map(h=>h.statusMessage)));
  assert.ok(messages.every(message=>message?.trim()));
  assert.equal(new Set(messages).size,messages.length);
});

test('both client marketplaces point at the same local plugin',t=>{
  const {root}=fixture(t);
  for(const path of ['.agents/plugins/marketplace.json','.claude-plugin/marketplace.json','plugins/contexture/.claude-plugin/plugin.json']){
    const out=join(root,path);
    mkdirSync(join(out,'..'),{recursive:true});
    writeFileSync(out,read(path));
  }
  verifyMarketplaces(root);
  const path=join(root,'.agents/plugins/marketplace.json');
  writeFileSync(path,read(path).replace('./plugins/contexture','./old-plugin'));
  assert.throws(()=>verifyMarketplaces(root),/Marketplace definitions/);
});

test('both maintenance commands execute through the installed plugin link',t=>{
  const {root,git}=fixture(t);
  rmSync(join(root,'contexture'),{recursive:true});
  writeFileSync(join(root,'page.js'),'// test');
  git('add','page.js');
  git('commit','-qm','sample');
  symlinkSync(resolve('plugins'),join(root,'plugins'));
  const run=(file,...args)=>JSON.parse(execFileSync(process.execPath,
    [join(root,'plugins/contexture/skills/contexture-maintain/scripts',file),...args,'--root',root]));
  assert.equal(run('apply.mjs','--repo','demo','--product','portal').counts.frontend,1);
  assert.deepEqual(run('handbook.mjs','history','--product','portal','--feature','sample'),[]);
});

test('a plugin refresh in a linked worktree leaves the main checkout alone',async t=>{
  const {installClaude}=await import('../tools/rebuild.mjs');
  const {root}=fixture(t);
  const base=realpathSync(mkdtempSync(join(tmpdir(),'contexture-worktree-')));
  t.after(()=>rmSync(base,{force:true,recursive:true}));
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args],{stdio:'pipe'});
  git('commit','-q','--allow-empty','-m','fixture');
  const tree=join(base,'tree'),bundle=join(base,'bundle'),state=join(base,'state.json'),claude=join(base,'claude');
  git('worktree','add','-q','--detach',tree);
  const id='contexture@contexture-local';
  const save=source=>writeFileSync(state,JSON.stringify({main:root,calls:[],market:{name:'contexture-local',source,path:bundle},
    plugins:[root,tree].map(projectPath=>({id,scope:'local',enabled:true,version:'1.0.0',projectPath,installPath:join(base,'cache')}))}));
  // Stand-in with the behavior of Claude Code 2.1.285: update resolves a worktree to the main checkout.
  writeFileSync(claude,'#!'+process.execPath+'\n'+`const fs=require('fs'),file=${JSON.stringify(state)},s=JSON.parse(fs.readFileSync(file)),args=process.argv.slice(2).join(' ');
if(args==='plugin marketplace list --json')console.log(JSON.stringify([s.market]));
else if(args==='plugin list --json')console.log(JSON.stringify(s.plugins));
else{s.calls.push(args);if(args.startsWith('plugin update'))s.plugins.find(p=>p.projectPath===s.main).version='2.0.0';fs.writeFileSync(file,JSON.stringify(s))}`,{mode:0o755});
  const read=()=>JSON.parse(readFileSync(state));
  save('directory');
  assert.equal(installClaude(tree,bundle,'2.0.0',claude),join(bundle,'plugins/contexture'));
  assert.deepEqual(read().calls,[]);
  assert.equal(read().plugins[0].version,'1.0.0');
  assert.equal(installClaude(root,bundle,'2.0.0',claude),join(base,'cache'));
  assert.equal(read().calls.length,1);
  // A copied marketplace would still serve the old files.
  save('github');
  assert.throws(()=>installClaude(tree,bundle,'2.0.0',claude),/did not enable/);
});

test('Claude switches a GitHub marketplace to the local build Codex uses and keeps a user-wide install',async t=>{
  const {installClaude}=await import('../tools/rebuild.mjs');
  const {root}=fixture(t);
  const base=realpathSync(mkdtempSync(join(tmpdir(),'contexture-shared-')));
  t.after(()=>rmSync(base,{force:true,recursive:true}));
  const bundle=join(base,'marketplace'),state=join(base,'state.json'),claude=join(base,'claude');
  const id='contexture@contexture-local';
  writeFileSync(state,JSON.stringify({calls:[],market:{name:'contexture-local',source:'github',repo:'owner/repo'},
    plugins:[{id,scope:'user',enabled:true,version:'1.0.0',installPath:join(base,'github-cache')}]}));
  writeFileSync(claude,'#!'+process.execPath+'\n'+`const fs=require('fs'),file=${JSON.stringify(state)},s=JSON.parse(fs.readFileSync(file)),a=process.argv.slice(2),args=a.join(' ');
if(args==='plugin marketplace list --json')console.log(JSON.stringify(s.market?[s.market]:[]));
else if(args==='plugin list --json')console.log(JSON.stringify(s.plugins));
else{s.calls.push(args);
if(args==='plugin marketplace remove contexture-local')s.market=null;
if(a[2]==='add')s.market={name:'contexture-local',source:'directory',path:a[3]};
if(a[1]==='update')Object.assign(s.plugins[0],{version:'2.0.0',installPath:${JSON.stringify(join(base,'local-cache'))}});
fs.writeFileSync(file,JSON.stringify(s))}`,{mode:0o755});
  assert.equal(installClaude(root,bundle,'2.0.0',claude),join(base,'local-cache'));
  assert.deepEqual(JSON.parse(readFileSync(state)).calls,['plugin marketplace remove contexture-local',
    'plugin marketplace add '+bundle,'plugin update '+id+' --scope user']);
});

test('a failed switch puts Claude back on its old marketplace and names projects that lost the plugin',async t=>{
  const {installClaude}=await import('../tools/rebuild.mjs');
  const {root}=fixture(t);
  const base=realpathSync(mkdtempSync(join(tmpdir(),'contexture-restore-')));
  t.after(()=>rmSync(base,{force:true,recursive:true}));
  const bundle=join(base,'marketplace'),state=join(base,'state.json'),claude=join(base,'claude');
  const id='contexture@contexture-local';
  writeFileSync(state,JSON.stringify({calls:[],market:{name:'contexture-local',source:'github',repo:'owner/repo'},
    plugins:[{id,scope:'user',enabled:true,version:'1.0.0'},{id,scope:'local',enabled:true,version:'1.0.0',projectPath:'/other/project'}]}));
  writeFileSync(claude,'#!'+process.execPath+'\n'+`const fs=require('fs'),file=${JSON.stringify(state)},s=JSON.parse(fs.readFileSync(file)),a=process.argv.slice(2),args=a.join(' ');
if(args==='plugin marketplace list --json')console.log(JSON.stringify(s.market?[s.market]:[]));
else if(args==='plugin list --json')console.log(JSON.stringify(s.plugins));
else{s.calls.push(args);fs.writeFileSync(file,JSON.stringify(s));
if(args==='plugin marketplace add '+${JSON.stringify(bundle)}){console.error('cannot read marketplace');process.exit(1)}}`,{mode:0o755});
  assert.throws(()=>installClaude(root,bundle,'2.0.0',claude),/removed Contexture from \/other\/project/);
  assert.deepEqual(JSON.parse(readFileSync(state)).calls,['plugin marketplace remove contexture-local','plugin marketplace add '+bundle,
    'plugin marketplace add owner/repo','plugin install '+id+' --scope user']);
});

test('Claude repoints a sibling worktree marketplace without uninstalling it elsewhere',async t=>{
  const {installClaude}=await import('../tools/rebuild.mjs');
  const {createHash}=await import('node:crypto');
  const {root}=fixture(t);
  const base=realpathSync(mkdtempSync(join(tmpdir(),'contexture-sibling-')));
  const home=process.env.HOME;
  t.after(()=>{process.env.HOME=home;rmSync(base,{force:true,recursive:true})});
  process.env.HOME=join(base,'home');
  const key=createHash('sha256').update(root).digest('hex').slice(0,24);
  const sibling=join(base,'home/.config/contexture/marketplaces',key,'marketplace');
  mkdirSync(sibling,{recursive:true});
  writeFileSync(join(sibling,'receipt.json'),JSON.stringify({format:'contexture-runtime/1',version:'1.0.0'}));
  const bundle=join(base,'marketplace'),state=join(base,'state.json'),claude=join(base,'claude');
  const id='contexture@contexture-local';
  writeFileSync(state,JSON.stringify({calls:[],market:{name:'contexture-local',source:'directory',path:sibling},
    plugins:[{id,scope:'local',enabled:true,version:'1.0.0',projectPath:root,installPath:join(base,'cache')}]}));
  writeFileSync(claude,'#!'+process.execPath+'\n'+`const fs=require('fs'),file=${JSON.stringify(state)},s=JSON.parse(fs.readFileSync(file)),a=process.argv.slice(2),args=a.join(' ');
if(args==='plugin marketplace list --json')console.log(JSON.stringify([s.market]));
else if(args==='plugin list --json')console.log(JSON.stringify(s.plugins));
else{s.calls.push(args);if(a[2]==='add')s.market.path=a[3];if(a[1]==='update')s.plugins[0].version='2.0.0';fs.writeFileSync(file,JSON.stringify(s))}`,{mode:0o755});
  installClaude(root,bundle,'2.0.0',claude);
  const calls=JSON.parse(readFileSync(state)).calls;
  assert.equal(calls[0],'plugin marketplace add '+bundle);
  assert(!calls.some(c=>c.includes('marketplace remove')));
});

test('Docker package saves the named image, both marketplace definitions and runtime files',t=>{
  const {root}=fixture(t);
  const market=join(root,'market');
  const stage=join(root,'stage');
  for(const folder of ['.agents','.claude-plugin','plugins','tools'])mkdirSync(join(market,folder),{recursive:true});
  for(const file of ['Open Contexture.command','.agents/manifest','.claude-plugin/manifest'])writeFileSync(join(market,file),'fixture');
  const image='demo:1.0';
  const save=(command,args)=>{
    assert.equal(command,'docker');
    assert.deepEqual(args,['image','save','--output',join(stage,'docker/contexture.tar'),image]);
    writeFileSync(args[3],'fixture image');
  };
  stagePackage(stage,market,pluginInfo('plugins/contexture',read(guide)),false,image,save,resolve('Cargo.toml'));
  const entries=execFileSync('tar',['-tf',join(stage,'marketplace.tar')],{encoding:'utf8'});
  assert.match(entries,/\.agents\/manifest/);
  assert.match(entries,/\.claude-plugin\/manifest/);
  assert.equal(read(join(stage,'docker/contexture.tar')),'fixture image');
  assert.equal(JSON.parse(read(join(stage,'receipt.json'))).image,image);
  assert.equal(read(join(stage,'tools/contexture.css')),read('tools/contexture.css'));
  assert.equal(read(join(stage,'tools/run.mjs')),read('tools/run.mjs'));
  assert.equal(read(join(stage,'tools/hosting.mjs')),read('plugins/contexture/skills/setup/scripts/hosting.mjs'));
});

test('session hook is opt-in and resolves both clients without changing the host',t=>{
  const {root}=fixture(t);
  const plugin=resolve('plugins/contexture');
  const {command}=JSON.parse(read(join(plugin,'hooks/hooks.json'))).hooks.SessionStart[0].hooks[0];
  for(const client of ['CLAUDE_PLUGIN_ROOT','CODEX_PLUGIN_ROOT']){
    const env={HOME:root,PATH:'/bin:/usr/bin',CONTEXTURE_BIN:'/bin/echo',[client]:plugin};
    const run=()=>execFileSync('sh',['-c',command],{cwd:root,env,encoding:'utf8'});
    assert.equal(run(),'');
    env.CONTEXTURE_SESSION_HOOK='1';
    assert.equal(run().trim(),'session-start');
  }
});

test('Compose starts the packaged app without building or pulling another image',t=>{
  const {root}=fixture(t);
  writeFileSync(join(root,'docker'),'#!/bin/sh\ncase "$1" in context) echo unix:///test.sock;; ps) exit 0;; *) echo "$CONTEXTURE_LOCAL_IMAGE"; echo "$@";; esac\n',{mode:0o755});
  t.after(()=>rmSync(root+'-private',{force:true,recursive:true}));
  const result=execFileSync(process.execPath,['tools/run.mjs','--docker','--built'],{
    env:{HOME:root,PATH:root,CONTEXTURE_HOST_ROOT:root,CONTEXTURE_STATE_DIR:root+'-private',CONTEXTURE_COMPOSE_PROJECT:'example-local'},encoding:'utf8'
  });
  assert.equal(result.split('\n')[0],'contexture-local:'+JSON.parse(read('manifest.json')).version);
  assert.match(read('docker/compose.yaml'),/image: \$\{CONTEXTURE_LOCAL_IMAGE:/);
  assert.match(result,/compose .*--project-name example-local .*up --no-build --pull never --detach contexture\s*$/);
  assert.doesNotMatch(result,/remove-orphans|--volumes/);
});

test('Plugin reload coalesces saves, ignores unchanged builds and retries after failures',async()=>{
  const {onSave}=await import('../tools/watch-plugins.mjs');
  const {setTimeout:wait}=await import('node:timers/promises');
  const installs=[],errors=[];
  let version='first',broken=true;
  const save=onSave('first',()=>version,next=>{
    if(broken)throw Error('incomplete package');
    installs.push(next);
  },error=>errors.push(error),5);
  save();
  await wait(20);
  version='second';
  save();save();
  await wait(20);
  assert.deepEqual(errors,['incomplete package']);
  broken=false;
  save();
  await wait(20);
  save();
  await wait(20);
  version='third';
  save();
  await wait(20);
  assert.deepEqual(installs,['second','third']);
});

test('setup validates the selected placement and keeps application resources isolated',async t=>{
  const {placement,remember,verifyProject}=await import('../tools/hosting.mjs');
  const {root}=fixture(t);
  const config=realpathSync(mkdtempSync(join(tmpdir(),'contexture-settings-')));
  t.after(()=>rmSync(config,{force:true,recursive:true}));
  const env={XDG_CONFIG_HOME:config,CONTEXTURE_HOST_ROOT:root};
  const plan=placement(root,{...env,CONTEXTURE_COMPOSE_PROJECT:'portal-local',CONTEXTURE_PORT:'5091',CONTEXTURE_STATE_DIR:join(config,'private')});
  assert.throws(()=>placement(root,{...env,CONTEXTURE_COMPOSE_PROJECT:'-oops'}),/Compose project/);
  assert.throws(()=>placement(root,{...env,CONTEXTURE_PORT:'0'}),/port/);
  assert.throws(()=>placement(root,{...env,CONTEXTURE_STATE_DIR:join(root,'contexture')}),/private state/);
  assert.throws(()=>verifyProject(plan,([cmd])=>cmd==='context'?'unix:///tmp/test.sock':'abc local-wrong'),/another application/);
  const run=(...args)=>execFileSync(process.execPath,['tools/rebuild.mjs',...args],{env:{...process.env,...env},encoding:'utf8'});
  mkdirSync(plan.state);
  writeFileSync(join(plan.state,'unrelated.txt'),'private');
  assert.throws(()=>placement(root,{...env,CONTEXTURE_STATE_DIR:plan.state}),/empty directory/);
  rmSync(plan.state,{recursive:true});
  const fresh=run('--docker','--codex-only','--dry-run');
  assert.match(fresh,/Compose project contexture-[a-f0-9]{12}/);
  assert.match(fresh,/one contexture service/);
  assert.equal(existsSync(plan.file),false);
  remember(plan,'docker');
  const saved=run('--dry-run');
  assert.match(saved,/portal-local/);
  assert.match(saved,/127.0.0.1:5091/);
  assert.ok(saved.includes(join(config,'private')));
  assert.match(run('--plugins-only','--dry-run'),/Codex and Claude plugins/);
  assert.match(run('--claude-only','--dry-run'),/only the user Claude plugin and CLI/);
  assert.doesNotMatch(run('--codex-only','--dry-run'),/one contexture service/);
  assert.equal(existsSync(join(root,'.contexture-runtime')),false);
  assert.equal(existsSync(join(config,'private')),false);
});

test('setup inspects Docker without starting it and recommends an accessible port',async t=>{
  const {inspectHosting,placement}=await import('../tools/hosting.mjs');
  const {root}=fixture(t);
  const plan=placement(root,{XDG_CONFIG_HOME:join(root,'..','config-'+root.split('/').pop())});
  const calls=[];
  const docker=([cmd])=>{
    calls.push(cmd);
    return {context:'unix:///test.sock',ps:'',compose:'2.38',version:'28.1'}[cmd];
  };
  const result=await inspectHosting(root,plan,docker,async port=>port===4783);
  assert.equal(result.suggested.mode,'docker');
  assert.equal(result.suggested.portal,'http://127.0.0.1:4783/');
  assert.equal(result.suggested.api,'http://127.0.0.1:4783/api/v1');
  assert.equal(result.suggested.project,plan.project);
  assert.deepEqual(calls.slice(-3),['ps','compose','version']);
  const offline=await inspectHosting(root,plan,()=>{throw Error('offline')},async()=>true);
  assert.equal(offline.suggested.mode,'native');
  assert.equal(offline.suggested.port,4780);
  assert.equal(offline.docker.available,false);
  assert.equal(existsSync(plan.file),false);
  assert.equal(existsSync(join(root,'.contexture-runtime')),false);
});

test('setup finds the host Compose files and Docker scripts that could start Contexture',async t=>{
  const {hostStartup,inspectHosting,placement}=await import('../tools/hosting.mjs');
  const {root}=fixture(t);
  for(const file of ['hosting/compose.yaml','docker-compose.dev.yml','ops/rebuild-docker.sh','ops/pruneDocker.sh',
    'ops/contexture-docker.sh','contexture/inspector/compose.yaml','composer.json']){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),'fixture');
  }
  execFileSync('git',['add','-A'],{cwd:root});
  writeFileSync(join(root,'compose.yaml'),'untracked');
  const expected={compose:['docker-compose.dev.yml','hosting/compose.yaml'],scripts:['ops/rebuild-docker.sh']};
  assert.deepEqual(hostStartup(root),expected);
  const plan=placement(root,{XDG_CONFIG_HOME:join(root,'..','config-'+root.split('/').pop())});
  const result=await inspectHosting(root,plan,()=>{throw Error('offline')},async()=>true);
  assert.deepEqual(result.startup,expected);
});

test('Docker takes over the port of the native service it replaces',async t=>{
  const {inspectHosting,placement,remember}=await import('../tools/hosting.mjs');
  const {root}=fixture(t);
  const server=createServer((_,response)=>response.writeHead(204).end());
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  t.after(()=>server.close());
  const config=realpathSync(mkdtempSync(join(tmpdir(),'contexture-settings-')));
  t.after(()=>rmSync(config,{force:true,recursive:true}));
  const env={XDG_CONFIG_HOME:config,CONTEXTURE_PORT:String(server.address().port)};
  remember(placement(root,env),'native');
  const docker=([cmd])=>({context:'unix:///test.sock',ps:'',compose:'2.38',version:'28.1'}[cmd]);
  const result=await inspectHosting(root,placement(root,env),docker,async port=>port!==server.address().port);
  assert.equal(result.existing.mode,'native');
  assert.equal(result.suggested.mode,'docker');
  assert.equal(result.suggested.port,server.address().port);
});

test('Docker brings the portal back after a crash or restart',()=>{
  assert.match(read('docker/compose.yaml'),/^    restart: unless-stopped$/m);
});

test('local reloads preview active inspectors, skip opt-outs and repair a pulled package with a stale build',async t=>{
  const {syncInspectors,pluginVersion}=await import('../plugins/contexture/skills/setup/scripts/upgrade.mjs');
  const {root}=fixture(t),data=join(root,'contexture'),release=pluginVersion();
  const manifest={...validateHost(root).manifest,products:['portal','other','disabled','missing']};
  writeFileSync(join(data,'manifest.json'),JSON.stringify(manifest));
  const dir=p=>join(data,'inspector',p);
  for(const product of manifest.products.slice(0,3)){
    mkdirSync(dir(product),{recursive:true});
    writeFileSync(join(dir(product),'inspector.json'),JSON.stringify({repo:'demo',product,enabled:product!=='disabled',
      origins:['http://localhost:5014'],portal:'http://localhost:4780',routes:{'/':[{id:'feature:example',kind:'feature'}]}}));
    writeFileSync(join(dir(product),'package.json'),JSON.stringify({version:'0.14.1'}));
  }
  const preview=(...args)=>execFileSync(process.execPath,['tools/rebuild.mjs','--dry-run',...args],
    {env:{...process.env,CONTEXTURE_HOST_ROOT:root},encoding:'utf8'});
  for(const args of [['--codex-only'],['--plugins-only'],['--native'],['--docker']]){
    const output=preview(...args);
    for(const product of ['portal','other'])assert.ok(output.includes('Inspector '+product+' 0.14.1 → '+release));
    assert.doesNotMatch(output,/Inspector disabled/);
  }
  assert.ok(!existsSync(join(dir('portal'),'build.mjs')));
  syncInspectors(data,manifest);
  assert.ok(!existsSync(join(dir('other'),'dev')));
  assert.equal(JSON.parse(read(join(dir('disabled'),'package.json'))).version,'0.14.1');
  assert.ok(!existsSync(dir('missing')));
  const dev=join(dir('portal'),'dev'),old=join(dev,'0.14.1');
  mkdirSync(old,{recursive:true});
  writeFileSync(join(old,'contexture-blade.js'),'old');
  writeFileSync(join(old,'keep.txt'),'host notes');
  assert.deepEqual(syncInspectors(data,manifest).map(x=>x.product),['portal']);
  assert.equal(read(join(old,'keep.txt')),'host notes');
  assert.ok(!existsSync(join(old,'contexture-blade.js')));
  assert.ok(read(join(dev,release,'contexture-blade.js')).includes('"ctxVersion":"'+release+'"'));
  assert.deepEqual(syncInspectors(data,manifest),[]);
});
