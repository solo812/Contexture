import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {profiles,synchronize} from '../distribution/version.mjs';
import {requireNewer,checkPublished} from '../distribution/published.mjs';
import {read,route} from '../migrations/engine.mjs';

test('editing just manifest.json sets every release version and preserves dependencies',t=>{
  const root=mkdtempSync(join(tmpdir(),'ctx-versions-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const plugin='plugins/contexture';
  const packages=['distribution/cli/package.json','web/package.json','web/package-lock.json',
    plugin+'/.claude-plugin/plugin.json',plugin+'/.codex-plugin/plugin.json',plugin+'/gemini-extension.json'];
  for(const file of [...packages,'Cargo.toml','Cargo.lock','migrations/registry.json']){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    copyFileSync(file,join(root,file));
  }
  const inspector=plugin+'/skills/setup/inspector';
  cpSync(inspector,join(root,inspector),{recursive:true});
  const manifest=read('manifest.json'),[major,minor]=manifest.version.split('.').map(Number);
  const next=major+'.'+(minor+1),semver=next+'.0';
  writeFileSync(join(root,'manifest.json'),JSON.stringify({...manifest,version:next}));
  for(const name of ['contexture','examples/monorepo/contexture','examples/real-estate/contexture']){
    cpSync(name,join(root,name),{recursive:true});
  }
  assert.throws(()=>synchronize(root),/sync/);
  synchronize(root,true);
  assert.deepEqual(synchronize(root,true).changed,[]);
  const json=file=>read(join(root,file));
  for(const name of ['contexture','examples/monorepo/contexture','examples/real-estate/contexture']){
    assert.equal(json(name+'/manifest.json').schemaVersion,next);
  }
  assert.deepEqual(json('contexture/products/contexture/business-rules/human-review.json'),
    read('contexture/products/contexture/business-rules/human-review.json'));
  for(const file of packages)assert.equal(json(file).version,semver);
  const lock=json('web/package-lock.json').packages,original=read('web/package-lock.json').packages;
  assert.equal(lock[''].version,semver);
  delete lock[''];delete original[''];
  assert.deepEqual(lock,original);
  for(const file of ['Cargo.toml','Cargo.lock']){
    const before=readFileSync(file,'utf8');
    assert.equal(readFileSync(join(root,file),'utf8'),before.replace('name = "contexture"\nversion = "'+manifest.version+'.0"','name = "contexture"\nversion = "'+semver+'"'));
  }
  for(const hashes of Object.values(json(inspector+'/releases.json').assets))
    assert.ok(Object.values(hashes).some(versions=>versions.includes(semver)));
  const entries=json('migrations/registry.json');
  assert.equal(route(manifest.version,next,entries).length,1);
  assert.equal(route(next,manifest.version,entries).length,1);
});

test('a bump records the release each guide first used from Git, not the one it leaves',t=>{
  const root=mkdtempSync(join(tmpdir(),'ctx-first-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const plugin='plugins/contexture',guides=['contexture','examples/monorepo/contexture'];
  for(const file of ['distribution/cli/package.json','web/package.json','web/package-lock.json',plugin+'/.claude-plugin/plugin.json',
    plugin+'/.codex-plugin/plugin.json',plugin+'/gemini-extension.json','Cargo.toml','Cargo.lock','migrations/registry.json','manifest.json']){
    mkdirSync(dirname(join(root,file)),{recursive:true});
    copyFileSync(file,join(root,file));
  }
  cpSync(plugin+'/skills/setup/inspector',join(root,plugin+'/skills/setup/inspector'),{recursive:true});
  cpSync('examples/real-estate/contexture',join(root,'examples/real-estate/contexture'),{recursive:true});
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=fixture@example.test',...args],{stdio:'ignore'});
  git('init','-q');
  // First commits: the self guide started at 1.4 and the sample before versions existed.
  const [self,sample]=guides.map(name=>read(name+'/manifest.json'));
  for(const [name,manifest] of [[guides[0],{...self,schemaVersion:'1.4'}],[guides[1],(({schemaVersion,...rest})=>rest)(sample)]]){
    mkdirSync(join(root,name),{recursive:true});
    writeFileSync(join(root,name,'manifest.json'),JSON.stringify(manifest));
  }
  git('add','-A');git('commit','-qm','first guides');
  // Today's guides without firstVersion, so only Git can say where they started.
  for(const name of guides){
    cpSync(name,join(root,name),{recursive:true});
    const {firstVersion,...rest}=read(join(root,name,'manifest.json'));
    writeFileSync(join(root,name,'manifest.json'),JSON.stringify(rest,null,2)+'\n');
  }
  git('add','-A');git('commit','-qm','current guides');
  const manifest=read('manifest.json'),[major,minor]=manifest.version.split('.').map(Number);
  writeFileSync(join(root,'manifest.json'),JSON.stringify({...manifest,version:major+'.'+(minor+1)}));
  synchronize(root,true);
  assert.equal(read(join(root,'contexture/manifest.json')).firstVersion,'1.4');
  assert.equal(read(join(root,'examples/monorepo/contexture/manifest.json')).firstVersion,'0.14');
});

test('unchanged minors are reversible and major boundaries require explicit profiles',()=>{
  const entries=profiles([],'1.8','1.10');
  assert.deepEqual(route('1.10','1.8',entries).map(step=>step.to),['1.9','1.8']);
  assert.throws(()=>profiles(entries,'1.8','2.0'),/Explicit migration/);
  const major={...entries[0],from:'1.10',to:'2.0'};
  assert.equal(profiles([...entries,major],'1.8','2.1').length,4);
});

test('compare numeric pairs and reject ties even when npm includes a patch',()=>{
  requireNewer('1.10','npm',['1.9.0','latest']);
  requireNewer('2.0','tags',['1.99','v1.10','release-0.14.2-cab65937819b']);
  for(const item of ['1.10','1.10.0','1.10.2','v1.11','2.0','2.0.0'])
    assert.throws(()=>requireNewer('1.10','registry',[item]),/must be newer/);
  for(const item of ['1.2.0','v1.2','01.2','1','1.0-alpha'])
    assert.throws(()=>requireNewer(item,'test',[]));
});

test('reject conflicts in any registry including paginated tags and fail closed on errors',async()=>{
  const manifest={...read('manifest.json'),version:'1.10'};
  const check=conflict=>checkPublished(manifest,'fake',async(url,options)=>{
    const npm=url.startsWith('https://registry.npmjs.org/');
    assert.equal(options.headers?.Authorization,npm?undefined:'Bearer fake');
    if(conflict==='failure')return {ok:false,status:503};
    if(npm&&conflict==='first')return {ok:false,status:404};
    const hit=url.includes(conflict);
    const release=hit?'1.10':'1.9';
    const row=url.includes('/versions')?{metadata:{container:{tags:['latest',release]}}}:{tag_name:release,name:release};
    return {ok:true,json:async()=>npm?{versions:{[release+'.0']: {}}}:
      url.includes('/tags?')&&url.endsWith('page=1')?Array(100).fill({name:'0.1'}):[row]};
  });
  await check('first');
  await check('none');
  for(const conflict of ['/tags?','/releases?','npmjs.org','contexture-api','contexture-atlas'])
    await assert.rejects(check(conflict),/must be newer/);
  await assert.rejects(check('failure'),/503/);
});

test('a new guide takes the packaged release even with a local build suffix',async t=>{
  const {execFileSync}=await import('node:child_process');
  const {pathToFileURL}=await import('node:url');
  const root=mkdtempSync(join(tmpdir(),'ctx-new-guide-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const plugin=join(root,'plugin'),host=join(root,'host');
  cpSync('plugins/contexture',plugin,{recursive:true});
  const metadata=join(plugin,'.codex-plugin/plugin.json');
  const [major,minor]=read('manifest.json').version.split('.');
  const next=major+'.'+(Number(minor)+1);
  writeFileSync(metadata,JSON.stringify({...read(metadata),version:next+'.0-local.abcdef'}));
  execFileSync('git',['init','-q',host]);
  writeFileSync(join(host,'app.js'),'export const app=true;');
  const {apply}=await import(pathToFileURL(join(plugin,'skills/contexture-maintain/scripts/apply.mjs')));
  apply({root:host,repo:'demo',product:'app',workingTree:true});
  assert.equal(read(join(host,'contexture/manifest.json')).schemaVersion,next);
});
