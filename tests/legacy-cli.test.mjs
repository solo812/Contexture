import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {existsSync,readFileSync,realpathSync,mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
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

// The real upgrade command and bundled plugin, with a deterministic CLI in place
// of a signed-in account. No Document product request or background worker.
function regenerationFixture(t){
  const {root,work,data,env}=fixture(t);
  save(join(data,'manifest.json'),{...read(join(data,'manifest.json')),schemaVersion:'1.5'});
  const dir=join(data,'products/billing'),queue=join(dir,'migration-tasks.json');
  const file=id=>join(dir,'business-rules',id+'.json');
  const policy='The API sends a receipt when the customer pays.';
  const original={id:'business-rule:pay',kind:'business-rule',key:'pay',title:'Payment API',summary:policy,
    fields:{Title:'Payment API','Canonical text':policy},version:1,links:[],history:[],
    editable:['Title','Canonical text'],title_field:'Title',summary_field:'Canonical text'};
  save(file('pay'),original);
  save(file('locked'),{...original,id:'business-rule:locked',key:'locked',fields:{...original.fields,'Protected paths':'src/pay.js'}});
  const bin=join(work,'claude'),log=join(work,'calls');
  writeFileSync(bin,`#!/usr/bin/env node
const fs=require('node:fs'),assert=require('node:assert/strict');
assert(process.argv.includes('--safe-mode'));
assert(!process.env.MY_PRIVATE_TOKEN);
const [prompt,input]=fs.readFileSync(0,'utf8').split('\\n'),items=JSON.parse(input);
fs.appendFileSync(process.env.HOME+'/calls',prompt+'\\n');
if(prompt.includes('identify the policy'))console.log(JSON.stringify(items.map(({id})=>({id,facts:'Customer pays and receives receipt.'}))));
else if(prompt.includes('Regenerate only')){
  assert(!input.includes('Payment API'));
  assert(items.every(x=>x.draft.Title===''&&x.draft['Canonical text']===''));
  console.log(JSON.stringify(items.map(({id})=>({id,draft:{Title:'Receipts for payments','Canonical text':'Customers receive a receipt when they pay.'}}))));
}else console.log(JSON.stringify(items.map(x=>x.id)));
`,{mode:0o755});
  const run=(action='migrate',extra={},version='1.6')=>spawnSync(process.execPath,[resolve('distribution/manage.mjs'),action,version],
    {cwd:root,env:{...env,PATH:work+':'+env.PATH,CLAUDECODE:'1',MY_PRIVATE_TOKEN:'secret',...extra},encoding:'utf8'});
  return {root,work,dir,bin,queue,file,original,log,run,env};
}

test('upgrade regenerates and verifies editable rules immediately and retains protected drafts for review',t=>{
  const {queue,file,original,log,run}=regenerationFixture(t);
  const preview=run('plan');
  assert.equal(preview.status,0,preview.stderr);
  assert.equal(JSON.parse(preview.stdout).regenerate.billing.length,2);
  assert(!existsSync(log)&&!existsSync(queue));
  const locked=read(file('locked'));
  const result=run();
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stdout,/completed: 1/);
  const updated=read(file('pay'));
  assert.equal(updated.summary,'Customers receive a receipt when they pay.');
  assert.equal(updated.fields.Title,updated.title);
  assert.equal(updated.version,2);
  assert.equal(updated.history.find(h=>h.field==='Canonical text').previous,original.summary);
  assert.deepEqual(read(file('locked')),locked);
  const tasks=read(queue);
  assert.equal(tasks.find(x=>x.entity===original.id).status,'completed');
  const pending=tasks.find(x=>x.entity===locked.id);
  assert.equal(pending.status,'pending');
  assert.equal(pending.proposal.draft.Title,updated.title);
  const calls=readFileSync(log,'utf8');
  assert.equal(calls.trim().split('\n').length,3);
  for(const version of ['1.6','1.5','1.6']){
    const again=run('migrate',{},version);
    assert.equal(again.status,0,again.stderr);
    assert.equal(readFileSync(log,'utf8'),calls);
    assert.deepEqual(read(queue),tasks);
  }
});

test('failed regeneration preserves rules and the next upgrade retries only authentic pending work',t=>{
  const {queue,file,original,run}=regenerationFixture(t);
  const failed=run('migrate',{CONTEXTURE_CLAUDE_BIN:'/usr/bin/false'});
  assert.equal(failed.status,0,failed.stderr);
  assert.match(failed.stdout,/Client failed/);
  assert.deepEqual(read(file('pay')),original);
  const pending=read(queue);
  assert(pending.every(t=>t.status==='pending'));
  const forged=pending.find(t=>t.entity.endsWith(':locked'));
  forged.fields=['Protected paths'];
  save(queue,pending);
  const retry=run();
  assert.equal(retry.status,0,retry.stderr);
  assert.equal(read(file('pay')).version,2);
  assert.deepEqual(read(queue).find(t=>t.id===forged.id),forged);
});

test('repeating an upgrade across several releases retries what an earlier step left open',t=>{
  const {queue,file,original,run}=regenerationFixture(t);
  const failed=run('migrate',{CONTEXTURE_CLAUDE_BIN:'/usr/bin/false'},'1.8');
  assert.equal(failed.status,0,failed.stderr);
  assert.deepEqual(read(file('pay')),original);
  assert.equal(read(queue).find(t=>t.entity===original.id).version,'1.6');
  const again=run('migrate',{},'1.8');
  assert.equal(again.status,0,again.stderr);
  assert.equal(read(file('pay')).version,2);
  assert.equal(read(queue).find(t=>t.entity===original.id).status,'completed');
});

test('packaged update regenerates before startup, and failed startup restores both rules and tasks',async t=>{
  const {root,work,file,queue,original,env,bin}=regenerationFixture(t);
  const {stageBundle}=await import('../distribution/package.mjs');
  const bundle=stageBundle(join(work,'release'));
  const receipt=join(work,'receipt.json'),worktree='local-'+hash(root).slice(0,24);
  save(receipt,{version:'1.5',application:'suite',project:'suite-contexture',worktree});
  save(join(root,'contexture/1.5/manifest.json'),{version:'1.5',images:{api:'api'}});
  // Only fixture executables can be discovered. Do not register any real client.
  const tools=join(work,'tools');
  mkdirSync(tools);
  symlinkSync(process.execPath,join(tools,'node'));
  symlinkSync(execFileSync('which',['git'],{encoding:'utf8'}).trim(),join(tools,'git'));
  writeFileSync(join(tools,'docker'),'#!/bin/sh\nif [ "$1" = context ]; then echo unix:///fixture; fi\n',{mode:0o755});
  const deploy=fail=>spawnSync(process.execPath,['--input-type=module','-e',`
    import {deployRelease} from ${JSON.stringify(join(bundle,'distribution/manage.mjs'))};
    import {readFileSync} from 'node:fs';
    globalThis.fetch=async()=>{
      const rule=JSON.parse(readFileSync(${JSON.stringify(file('pay'))}));
      if(rule.version!==2||rule.title!=='Receipts for payments')throw Error('Missing automatic replacement');
      return {ok:${!fail}};
    };
    await deployRelease({root:process.cwd(),bundle:${JSON.stringify(bundle)},command:'update',active:'1.5',receipt:${JSON.stringify(receipt)}});
  `],{cwd:root,encoding:'utf8',env:{...env,PATH:tools,CONTEXTURE_CLAUDE_BIN:bin}});
  const failure=deploy(true);
  assert.notEqual(failure.status,0);
  assert.match(failure.stderr,/Service failed at/);
  assert.deepEqual(read(file('pay')),original);
  assert(!existsSync(queue));
  assert.equal(read(receipt).version,'1.5');
  assert(existsSync(join(root,'contexture/1.5')),'The old release stays until the new one works');
  const ok=deploy(false);
  assert.equal(ok.status,0,ok.stderr);
  assert.equal(read(receipt).version,read(join(bundle,'manifest.json')).version);
  assert(!existsSync(join(root,'contexture/1.5')));
  assert.equal(read(file('pay')).version,2);
  assert.equal(read(queue).filter(t=>t.action==='drop-and-regenerate'&&t.status==='completed').length,1);
});

test('no model calls when disabled, and a draft that drops a numeric limit stays open',t=>{
  const {queue,file,original,log,run}=regenerationFixture(t);
  const rule={...original,fields:{...original.fields,'Canonical text':'The receipt is sent within 24 hours of payment.'}};
  save(file('pay'),rule);
  const disabled=run('migrate',{CONTEXTURE_REGENERATION_CLIENT:'off'});
  assert.equal(disabled.status,0,disabled.stderr);
  assert.match(disabled.stdout,/Regeneration disabled/);
  assert(!existsSync(log));
  const retry=run();
  assert.equal(retry.status,0,retry.stderr);
  assert(existsSync(log));
  assert.deepEqual(read(file('pay')),rule);
  assert.equal(read(queue).find(t=>t.entity===rule.id).status,'pending');
});

test('1.7 organizes shared rules and regenerates code titles while keeping rule IDs and wording',t=>{
  const {root,dir,bin,queue,file,original,run}=regenerationFixture(t);
  const manifest=join(root,'contexture/manifest.json');
  save(manifest,{...read(manifest),schemaVersion:'1.6'});
  for(const [key,title] of [['sale','A4'],['receipt','Send receipts'],['age','Age 18']]){
    save(join(dir,'features',key+'.json'),{...original,kind:'feature',key,id:'feature:'+key,title,fields:{Title:title,Description:'Customers pay for an order.'},
      summary_field:'Description',editable:['Title','Description']});
  }
  const rule={...original,title:'D1',links:['feature:sale','feature:receipt'],fields:{...original.fields,Title:'D1','Rule ID':'D1','Canonical text':'Send a receipt to the buyer.'}};
  save(file('pay'),rule);
  const extended=join(dir,'business-rules/pay_extended.html');
  writeFileSync(extended,'<p>Existing detail</p>');
  writeFileSync(bin,`#!/usr/bin/env node
const [prompt,input]=require('node:fs').readFileSync(0,'utf8').split('\\n'),items=JSON.parse(input);
console.log(JSON.stringify(items.map(({id,entity})=>prompt.includes('identify the policy')?{id,facts:'Buyers receive a receipt.'}:
  prompt.includes('Regenerate only')?{id,draft:{Title:entity==='feature:sale'?'Pay for an order':'Send a receipt after payment'}}:id)));
`);
  const preview=JSON.parse(run('plan',{},'1.7').stdout);
  assert.deepEqual(preview.regenerate.billing.map(t=>t.entity).sort(),['business-rule:pay','feature:sale']);
  assert.ok(preview.regenerate.billing.every(t=>t.fields.join()==='Title'));
  assert.equal(preview.organize.length,1);
  assert.equal(existsSync(queue),false);
  const migrate=()=>{const r=run('migrate',{},'1.7');assert.equal(r.status,0,r.stderr)};
  migrate();
  assert.equal(read(file('pay')).title,'Send a receipt after payment');
  assert.equal(read(file('pay')).fields['Rule ID'],'D1');
  assert.equal(read(file('pay')).fields['Canonical text'],rule.fields['Canonical text']);
  assert.equal(read(join(dir,'features/sale/feature.json')).title,'Pay for an order');
  assert.ok(read(queue).every(t=>t.status==='completed'));
  for(const key of ['sale','receipt']){
    const folder=join(dir,'features',key,'business-rules'),link=read(join(folder,'pay.json'));
    assert.equal(link.id,rule.id);
    assert.equal(join(folder,link.record),file('pay'));
    assert.equal(join(folder,link.detail),extended);
  }
  assert.equal(readFileSync(extended,'utf8'),'<p>Existing detail</p>');
  const tasks=read(queue);
  migrate();
  assert.deepEqual(read(queue),tasks);
  const edited=join(dir,'features/sale/feature.json');
  save(edited,{...read(edited),title:'Local edit'});
  assert.match(run('migrate',{},'1.7').stderr,/Review edited feature link/);
  assert.equal(read(edited).title,'Local edit');
});

test('packaged update stops and restarts the old release by name when its folder is gone',async t=>{
  const {root,work,env,bin}=regenerationFixture(t);
  const {stageBundle}=await import('../distribution/package.mjs');
  const bundle=stageBundle(join(work,'release'));
  const receipt=join(work,'receipt.json'),worktree='local-'+hash(root).slice(0,24);
  save(receipt,{version:'1.5',application:'suite',project:'suite-contexture',worktree});
  assert(!existsSync(join(root,'contexture/1.5')));
  const tools=join(work,'tools'),calls=join(work,'docker.log');
  mkdirSync(tools);
  symlinkSync(process.execPath,join(tools,'node'));
  symlinkSync(execFileSync('which',['git'],{encoding:'utf8'}).trim(),join(tools,'git'));
  writeFileSync(join(tools,'docker'),'#!/bin/sh\necho "$PWD $*" >> '+JSON.stringify(calls)+'\nif [ "$1" = context ]; then echo unix:///fixture; fi\n',{mode:0o755});
  const deploy=fail=>spawnSync(process.execPath,['--input-type=module','-e',`
    import {deployRelease} from ${JSON.stringify(join(bundle,'distribution/manage.mjs'))};
    globalThis.fetch=async()=>({ok:${!fail}});
    await deployRelease({root:process.cwd(),bundle:${JSON.stringify(bundle)},command:'update',active:'1.5',receipt:${JSON.stringify(receipt)}});
  `],{cwd:root,encoding:'utf8',env:{...env,PATH:tools,CONTEXTURE_CLAUDE_BIN:bin}});
  const failure=deploy(true);
  assert.notEqual(failure.status,0);
  assert.match(failure.stderr,/Service failed at/);
  assert.doesNotMatch(failure.stderr,/ENOENT/);
  const log=readFileSync(calls,'utf8');
  assert.match(log,/compose -p suite-contexture --env-file \/dev\/null stop\n/);
  // The new images already ran on the restored guide, so nothing restarts them as the old release.
  assert.doesNotMatch(log,/ start\n/);assert.match(failure.stderr,/guide was restored to 1\.5\. Its release folder is missing, so the service stays stopped/);
  assert.equal(read(receipt).version,'1.5');
  const ok=deploy(false);
  assert.equal(ok.status,0,ok.stderr);
  assert.equal(read(receipt).version,read(join(bundle,'manifest.json')).version);
});
