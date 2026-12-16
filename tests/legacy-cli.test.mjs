import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,realpathSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {hash,read,save} from '../migrations/engine.mjs';

function fixture(t){
  const work=realpathSync(mkdtempSync(join(tmpdir(),'legacy-cli-')));
  t.after(()=>rmSync(work,{recursive:true,force:true}));
  const root=join(work,'app'),config=join(work,'local'),state=join(work,'state');
  const key=hash(root).slice(0,24);
  const env={PATH:process.env.PATH,HOME:work,XDG_CONFIG_HOME:config};
  const data=join(root,'contexture');
  save(join(data,'manifest.json'),{repo:'suite',format:'contexture/1',products:['billing'],roots:{billing:['src']}});
  const dir=join(data,'products/billing');
  save(join(dir,'index.json'),{revision:'unindexed'});
  for(const name of ['frontend','backend','tests','documentation'])save(join(dir,name+'.json'),[]);
  execFileSync('git',['init','-q',root],{env});
  const register=port=>save(join(config,'contexture/hosting',key+'.json'),{mode:'docker',port,project:'old-project',state});
  const run=(action,overrides={})=>spawnSync(process.execPath,[resolve('distribution/manage.mjs'),action,'1.0'],
    {cwd:root,env:{...env,...overrides},encoding:'utf8'});
  return {root,config,env,data,work,register,run};
}

test('manual legacy plan writes nothing, and adoption needs no old bundle',t=>{
  const {data,config,run}=fixture(t);
  const plan=run('plan');
  assert.equal(plan.status,0,plan.stderr);
  const preview=JSON.parse(plan.stdout);
  assert.equal(preview.legacy,true);
  assert.deepEqual(preview.products,['billing']);
  assert.equal(existsSync(config),false);
  assert.equal(existsSync(join(data,'config.json')),false);
  const result=run('migrate');
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual(read(join(data,'config.json')),{application:'suite',version:'1.0'});
  assert.deepEqual(read(join(data,'manifest.json')).roots,{billing:['src']});
});

test('switching the requested port or state cannot bypass a registered legacy service',async t=>{
  const {run,register,data,work}=fixture(t);
  const server=createServer();
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  const port=server.address().port;
  register(port);
  assert.match(run('migrate',{CONTEXTURE_PORT:port===4780?'4781':'4780'}).stderr,new RegExp('previous Contexture service on port '+port));
  assert.match(run('migrate',{CONTEXTURE_STATE_DIR:join(work,'different')}).stderr,/registered private state/);
  assert.equal(read(join(data,'manifest.json')).schemaVersion,undefined);
});

test('update recognizes a legacy checkout before looking for a local installation receipt',t=>{
  const {root,work,env,data}=fixture(t);
  const bin=join(work,'bin');
  mkdirSync(bin);
  writeFileSync(join(bin,'curl'),'#!/bin/sh\necho "$6" >&2\nexit 1\n',{mode:0o755});
  const update=()=>spawnSync(process.execPath,[resolve('distribution/cli/cli.mjs'),'update','1.0'],
    {cwd:root,encoding:'utf8',env:{...env,PATH:bin+':'+env.PATH}});
  assert.match(update().stderr,/releases\/download\/1\.0\/checksums\.sha256/);
  save(join(data,'manifest.json'),{format:'contexture/unknown'});
  assert.match(update().stderr,/Run install first/);
});
