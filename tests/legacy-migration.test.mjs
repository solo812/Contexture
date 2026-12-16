import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,existsSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {migrate,read,save} from '../migrations/engine.mjs';
import {scopeDirectory} from '../migrations/recovery.mjs';
import {assets,pluginVersion} from '../plugins/contexture/skills/setup/scripts/upgrade.mjs';

function fixture(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'legacy-guide-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const data=join(root,'contexture'),state=join(root,'state'),worktree='local-test';
  const manifest={format:'contexture/1',repo:'suite',products:['service','command'],
    roots:{service:['apps/service','core'],command:['apps/command','core']},agent:{enabled:true}};
  const scope=product=>scopeDirectory(state,manifest.repo,worktree,product);
  save(join(data,'manifest.json'),manifest);
  for(const product of manifest.products){
    const dir=join(data,'products',product),plugin=join(data,'inspector',product);
    save(join(dir,'index.json'),{revision:'kept'});
    for(const layer of ['frontend','backend','tests','documentation'])save(join(dir,layer+'.json'),[]);
    save(join(dir,'features/example.json'),{id:'feature:example',fields:{approved:true},summary:product});
    save(join(plugin,'inspector.json'),{enabled:true,product,repo:'suite',routes:{'/home':product}});
    save(join(plugin,'package.json'),{name:'contexture-inspector-'+product,version:'0.14.2'});
    save(join(plugin,'dev/0.14.2/contexture-map.json'),{product});
    for(const asset of assets)copyFileSync(join('plugins/contexture/skills/setup/inspector',asset),join(plugin,asset));
    save(join(scope(product),'usage.json'),{format:'contexture-usage/1',items:[]});
    save(join(scope(product),'usage-refresh.json'),{at:'2026-12-15T00:00:00Z'});
    writeFileSync(join(scope(product),'lock'),'');
  }
  save(join(scope('service'),'private.json'),{decisions:[1]});
  save(join(scope('service'),'captures/snapshot.json'),{keep:true});
  const compose=join(data,'inspector/compose.yaml');
  writeFileSync(compose,'services: {}\n');
  let i=0;
  const run=(options={})=>migrate({data,state,worktree,target:'1.0',backup:join(root,'backup-'+i++),...options});
  return {run,manifest,data,scope,compose,root};
}

test('adopt two flat products and inspector integrations without a deployment receipt or version folder',t=>{
  const {run,manifest,data,scope,compose,root}=fixture(t);
  const preview=run({plan:true});
  assert.equal(preview.fresh,false);
  assert.equal(preview.legacy,true);
  assert.equal(preview.from,'0.14');
  assert.deepEqual(preview.products,manifest.products);
  assert.deepEqual(preview.legacyPrivateProducts,manifest.products);
  assert.equal(existsSync(join(root,'backup-0')),false);
  assert.equal(existsSync(join(data,'config.json')),false);
  run();
  assert.deepEqual(read(join(data,'manifest.json')),{...manifest,schemaVersion:'1.0'});
  assert.deepEqual(read(join(data,'config.json')),{application:'suite',version:'1.0'});
  assert.equal(readFileSync(compose,'utf8'),'services: {}\n');
  for(const product of manifest.products){
    const plugin=join(data,'inspector',product);
    assert.equal(read(join(plugin,'package.json')).version,pluginVersion());
    assert.equal(read(join(plugin,'inspector.json')).routes['/home'],product);
    assert.deepEqual(read(join(plugin,'dev/0.14.2/contexture-map.json')),{product});
    assert.deepEqual(read(join(data,'products',product,'features/example.json')).fields,{approved:true});
    assert.deepEqual(read(join(scope(product),'schema.json')),{version:'1.0'});
  }
  assert.deepEqual(run({plan:true}).steps,[]);
  run({target:'0.14'});
  for(const product of manifest.products)
    assert.equal(read(join(data,'inspector',product,'package.json')).version,'0.14.2');
});

test('teammate upgrade still migrates unmarked local state through the legacy profile',t=>{
  const {run,manifest,data,scope}=fixture(t);
  save(join(data,'manifest.json'),{...manifest,schemaVersion:'1.0'});
  save(join(data,'config.json'),{application:'Suite',version:'1.0'});
  const plan=run({plan:true});
  assert.equal(plan.legacy,false);
  assert.deepEqual(plan.steps,[]);
  assert.deepEqual(plan.privateSteps.map(path=>path.map(s=>s.from)),[['0.14'],['0.14']]);
  run();
  assert.deepEqual(read(join(scope('service'),'private.json')),{decisions:[1]});
  assert.deepEqual(read(join(scope('service'),'captures/snapshot.json')),{keep:true});
  assert.deepEqual(run({plan:true}).legacyPrivateProducts,[]);
});

test('unknown formats, missing inventory and edited inspector assets stop before backup',t=>{
  const {run,manifest,data,scope,root}=fixture(t);
  save(join(data,'manifest.json'),{...manifest,format:'contexture/2'});
  assert.throws(()=>run(),/Unrecognized handbook/);
  save(join(data,'manifest.json'),manifest);
  const unknown=join(scope('command'),'unknown.json');
  save(unknown,{});
  assert.throws(()=>run(),/Unrecognized unversioned private state/);
  rmSync(unknown);
  writeFileSync(join(data,'inspector/command/contexture.css'),'local customization');
  assert.throws(()=>run({plan:true}),/was edited/);
  rmSync(join(data,'products/command/index.json'));
  assert.throws(()=>run(),/index.json/);
  assert.equal(existsSync(join(root,'backup-3')),false);
  assert.deepEqual(read(join(data,'manifest.json')),manifest);
});
