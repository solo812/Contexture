import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync,symlinkSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {apply,entry,withLock} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {trace} from '../plugins/contexture/skills/contexture-maintain/scripts/trace.mjs';
import {check} from '../plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs';

function fixture(t){
  const root=realpathSync(mkdtempSync(join(tmpdir(),'contexture trace ')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  function write(path,body){
    mkdirSync(dirname(join(root,path)),{recursive:true});
    writeFileSync(join(root,path),body);
  }
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=test@example.org',
    '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  git('init','-q','-b','fixture');
  const path='app/Features/Billing/UseCases/Pay/Handler.cs';
  write(path,'pay();');
  write('app/Features/Billing/Read.cs','read();');
  write('app/tests/BillingTests.cs','assert(payment);');
  write('app/docs/billing.md','payment policy');
  write('AGENTS.md','Check the Google Sheet and the wiki.');
  write('.agents/skills/guide/SKILL.md','secondary guidance');
  write('.github/copilot-instructions.md','see AGENTS.md');
  write('.local/notes.md','private');
  write('app/.env','private');
  write('other/docs/billing.md','another product');
  symlinkSync(join(root,'AGENTS.md'),join(root,'CLAUDE.md'));
  git('add','.');git('commit','-qm','sources');
  const opts={root,product:'portal'};
  apply({...opts,repo:'demo',include:['app']});
  const id='backend:billing/pay';
  const run=(action,values={},result)=>trace(action,{...opts,id,worker:'worker',...values},result);
  const show=()=>run('show').task;
  const op=entry('operation','pay','Make a payment','Pay a bill.',['feature:billing']);
  op.evidence=[{path,role:'pay',sha256:run('show').sources[0].digest}];
  const operation='contexture/products/portal/operations/pay.json';
  write(operation,JSON.stringify(op));
  const result={operation:'pay',external:[{kind:'spreadsheet',reference:'Product specs, Billing',status:'checked'},{kind:'wiki',reference:'No billing pages',status:'unrelated'}],context:'Billing guide agrees.',providers:['AGENTS.md','app/docs/billing.md'],
    evidence:[{path,start:1,end:1,role:'Payment'}],finding:'Payment sent.',gaps:'No live run.',complete:true};
  return {root,path,opts,id,run,show,write,git,result,operation,op};
}

test('discovers instructions and provider leads, scopes work and uses distinct exclusive claims',t=>{
  const {root,opts,run,id,git}=fixture(t);
  const providers=run('providers');
  assert.deepEqual(providers.map(p=>p.path),['.agents/skills/guide/SKILL.md','.github/copilot-instructions.md','AGENTS.md','app/docs/billing.md']);
  assert.deepEqual(providers[2].hints,['spreadsheet','wiki']);
  assert(!JSON.stringify(providers).includes('Check the'));
  assert.throws(()=>withLock(root,()=>run('claim')),/writer/);
  const a=run('claim').task;
  const b=run('claim',{id:undefined,layer:'backend',worker:'second'}).task;
  assert.notEqual(b.id,id);
  assert.throws(()=>run('claim'),/unavailable/);
  assert.throws(()=>run('submit',{claim:b.claim.token},{}),/incorrect/);
  assert.equal(apply(opts).changed,0);
  run('block',{claim:a.claim.token,reason:'Missing external source'});
  run('retry');
  const newClaim=run('claim').task.claim.token;
  assert.throws(()=>run('release',{claim:a.claim.token}),/incorrect/);
  run('release',{claim:newClaim});
  git('add','contexture');
  assert.equal(check(root).blocked,false);
});

test('rejects ungrounded results, retains partial work and reopens changed evidence without editing the record',t=>{
  const {root,opts,run,show,write,result,operation,op}=fixture(t);
  const claim=run('claim').task.claim.token;
  for(const change of [{context:''},{external:[]},{providers:[]},{operation:'unknown'},{evidence:[]},{evidence:[{...result.evidence[0],end:4}]}]){
    assert.throws(()=>run('submit',{claim},{...result,...change}));
  }
  assert.equal(run('submit',{claim},{...result,complete:false}).task.state,'partial');
  const next=run('claim').task.claim.token;
  assert.equal(run('submit',{claim:next},result).task.state,'traced');
  assert.equal(apply(opts).changed,0);
  write('app/docs/billing.md','policy changed');
  apply({...opts,workingTree:true});
  assert.equal(show().state,'review');
  assert.equal(show().history.length,2);
  assert.equal(apply({...opts,workingTree:true}).changed,0);
  assert.deepEqual(JSON.parse(readFileSync(join(root,operation))),op);
});

test('working tree includes safe unstaged and new paths, excludes ignored files and drops stale claims',t=>{
  const {path,opts,run,show,write}=fixture(t);
  const claim=run('claim').task.claim.token;
  write(path,'cancel();');
  write('app/Features/Billing/UseCases/Pay/Other.cs','new');
  write('.gitignore','app/ignored.cs');
  write('app/ignored.cs','ignored');
  assert.equal(apply(opts).changed,0);
  assert.throws(()=>apply({...opts,staged:true,workingTree:true}),/one source/);
  const report=apply({...opts,workingTree:true});
  assert.equal(report.counts.backend,3);
  assert.equal(show().state,'review');
  assert.equal(show().paths.length,2);
  assert.throws(()=>run('release',{claim}),/incorrect/);
  assert.equal(apply({...opts,workingTree:true}).changed,0);
});

test('large feature groups produce bounded briefs and staged provider drift requires refresh',t=>{
  const {write,git,opts,run,root}=fixture(t);
  for(let i=0;i<58;i++)write('app/Features/Billing/UseCases/Pay/Other'+i+'.cs','pay();');
  git('add','app');
  apply({...opts,staged:true});
  const list=run('list',{id:undefined,layer:'backend'}).items;
  assert.deepEqual(list.filter(t=>t.id.startsWith('backend:billing/pay')).map(t=>t.files),[24,24,11]);
  git('add','contexture');
  assert.equal(check(root).blocked,false);
  write('AGENTS.md','New guidance');
  git('add','AGENTS.md');
  assert.ok(check(root).stale.some(e=>e.reason==='tracing inputs changed'));
  apply({...opts,staged:true});
  git('add','contexture');
  assert.equal(check(root).blocked,false);
});

test('a linked operation cannot hide an unstaged change outside the returned evidence',t=>{
  const {run,result,op,write,operation}=fixture(t);
  const read=run('show',{id:'backend:billing'}).sources[0];
  op.evidence.push({path:read.path,role:'Read account',sha256:read.digest});
  write(operation,JSON.stringify(op));
  const claim=run('claim').task.claim.token;
  write(read.path,'conflicting read');
  assert.throws(()=>run('submit',{claim},result),/Source changed/);
});

const runner=new URL('../plugins/contexture/skills/document-product/scripts/document-product.mjs',import.meta.url);
function runInstalled(script,folder,...args){
  const root=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:folder,encoding:'utf8'}).trim();
  return JSON.parse(execFileSync(process.execPath,[script.pathname,...args],{cwd:folder,stdio:'pipe',
    env:{...process.env,XDG_CONFIG_HOME:join(root,'.git','test-config'),CONTEXTURE_STATE_DIR:root+'-state'}}));
}
function documentFrom(folder,...args){return runInstalled(runner,folder,...args)}
const hosting=new URL('../../setup/scripts/hosting.mjs',runner);

test('no-argument documentation resolves the host, previews all products and resumes real progress',t=>{
  const {root,opts,run,result,write,git}=fixture(t);
  write('other/Features/People/Lookup.cs','lookup();');
  git('add','other');
  apply({root,repo:'demo',product:'second',include:['other'],staged:true});
  const claim=run('claim').task.claim.token;
  run('submit',{claim},result);
  const active=run('claim',{id:'backend:billing'}).task.claim;
  write('other/Features/People/Lookup.cs','updated();');
  write('app/Features/Fulfillment/Pack.cs','pack();');
  const before=readFileSync(join(root,'contexture/products/portal/trace-work.json'));
  // An earlier deployment is not a user choice. No Docker calls or host writes on status.
  write('.contexture-runtime/bundle/receipt.json',JSON.stringify({mode:'native'}));
  assert.deepEqual(runInstalled(hosting,root,'--status'),{setupRequired:true});
  const pending=documentFrom(join(root,'app/Features'));
  assert.equal(pending.mode,'setup-required');
  assert.equal(pending.setupRequired,true);
  assert.deepEqual(readFileSync(join(root,'contexture/products/portal/trace-work.json')),before);
  assert.throws(()=>runInstalled(hosting,root,'--confirm','docker','skip'),/does not match/);
  const preview=documentFrom(join(root,'app/Features'),'--inspect');
  assert.equal(preview.setupRequired,true);
  assert.deepEqual(runInstalled(hosting,root,'--status'),{setupRequired:true});
  assert.throws(()=>runInstalled(hosting,root,'--confirm','offline'),/enable/);
  assert.deepEqual(runInstalled(hosting,root,'--confirm','offline','skip'),{setupRequired:false,mode:'offline',inspector:'skip'});
  assert.deepEqual(runInstalled(hosting,join(root,'app/Features'),'--status'),{setupRequired:false,mode:'offline',inspector:'skip'});
  assert.deepEqual(readFileSync(join(root,'contexture/products/portal/trace-work.json')),before);
  assert.equal(preview.mode,'inspect');
  const start=documentFrom(join(root,'app/Features'));
  assert.equal(start.root,root);
  assert.deepEqual(start.products.map(p=>p.product),[opts.product,'second']);
  const [first,second]=start.products;
  assert.equal(first.work.traced,1);
  assert.equal(first.work.active,1);
  // Undocumented features and pages come first, then untraced work.
  assert.match(first.next[0].id,/^(feature|screen):/);
  assert.equal(first.next.find(n=>/^backend:/.test(n.id)).id,'backend:fulfillment');
  assert.deepEqual(first.leads.find(p=>p.path==='AGENTS.md').hints,['spreadsheet','wiki']);
  assert.equal(second.next.find(n=>/^backend:/.test(n.id)).id,'backend:people');
  assert.equal(second.next.find(n=>/^backend:/.test(n.id)).state,'review');
  assert.deepEqual(second.next,preview.products[1].next);
  assert.deepEqual(run('show',{id:'backend:billing'}).task.claim,active);
  assert(documentFrom(root).products.every(p=>p.changed===0));
});
test('the default action rejects unknown hosts and invalid later scopes before any write',t=>{
  const {root,write}=fixture(t);
  const path=join(root,'contexture/manifest.json');
  const before=readFileSync(join(root,'contexture/products/portal/backend.json'));
  write('app/Other.cs','other();');
  write('contexture/manifest.json',JSON.stringify({format:'contexture/1',repo:'demo',products:['portal','second'],roots:{portal:['app'],second:['../private']}}));
  assert.throws(()=>documentFrom(root),/relative source roots/);
  assert.deepEqual(readFileSync(join(root,'contexture/products/portal/backend.json')),before);
  rmSync(path);
  assert.throws(()=>documentFrom(root),/invalid registered/);
  assert.equal(readFileSync(join(root,'contexture/products/portal/backend.json')).equals(before),true);
});

test('P11.3 renew and reclaim an expired lease without accepting late evidence',t=>{
  const {root,run,id,result,show}=fixture(t);
  const lease=run('claim',{minutes:'2'}).task.claim;
  assert.throws(()=>run('renew',{claim:lease.token,minutes:'0'}),/lease/);
  const renewal=run('renew',{claim:lease.token,minutes:'15'}).task.claim;
  assert.equal(renewal.token,lease.token);
  assert.ok(renewal.expires>lease.expires);
  const file=join(root,'contexture/products/portal/trace-work.json');
  const index=JSON.parse(readFileSync(file));
  delete index.items.find(item=>item.id===id).claim.expires;
  writeFileSync(file,JSON.stringify(index));
  assert.throws(show,/Invalid claim deadline/);
  index.items.find(item=>item.id===id).claim.expires='2001-01-01T00:00:00Z';
  const previous=JSON.stringify(index);
  writeFileSync(file,previous);
  assert.equal(show().state,'pending');
  assert.equal(readFileSync(file,'utf8'),previous);
  const next=run('claim',{worker:'replacement'}).task.claim;
  assert.notEqual(next.token,lease.token);
  assert.throws(()=>run('submit',{claim:lease.token},result),/Stale/);
  assert.equal(run('submit',{claim:next.token},result).task.state,'traced');
});

test('P11.3 sequential and overlapping disjoint claims produce the same verified evidence', t => {
  function complete(overlap) {
    const {run, result, id, show} = fixture(t);
    const check = run('list', {id:undefined, layer:'tests'}).items[0].id;
    const claim = (id, worker) => run('claim', {id, worker}).task.claim.token;
    const finish = (id, token, evidence) => run('submit', {id, claim:token}, evidence);
    const backend = claim(id, 'backend');
    if (!overlap) finish(id, backend, result);
    const token = claim(check, 'reviewer');
    const tests = run('show', {id:check}).task;
    finish(check, token, {...result, operation:undefined, finding:'Checks the payment flag.',
      evidence:tests.paths.map(path=>({path,role:'Test',start:1,end:1,assertion:'Payment is truthy'}))});
    if (overlap) finish(id, backend, result);
    const reviewed=[show(),run('show',{id:check}).task];
    for (const row of reviewed) {
      assert.equal(row.state,'traced');
      assert.equal(row.results.length,1);
      assert.equal(row.claim,undefined);
    }
    return reviewed.map(({id,results})=>({id,results}));
  }
  assert.deepEqual(complete(true),complete(false));
});

test('Fieldwork reconciles a fresh Dispatch workbook and independently traces both callers', async t => {
  const { pilotTrace, freshHandbook } = await import('../examples/monorepo/scripts/pilot-trace.mjs');
  const connection = {};
  if (process.env.CONTEXTURE_TEST_BIN) {
    const { resolve } = await import('node:path');
    const { randomBytes } = await import('node:crypto');
    const { createServer } = await import('node:net');
    const { once } = await import('node:events');
    const { spawn } = await import('node:child_process');
    const { setTimeout: delay } = await import('node:timers/promises');
    const dir = mkdtempSync(join(tmpdir(), 'fieldwork-trace-service-'));
    let service;
    t.after(async () => {
      if (service && service.exitCode === null && !service.signalCode) {
        const stopped = once(service, 'exit');
        service.kill();
        await stopped;
      }
      rmSync(dir, { recursive: true, force: true });
    });
    const data = freshHandbook(dir);
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const bind = '127.0.0.1:' + probe.address().port;
    await new Promise(done => probe.close(done));
    connection.owner = randomBytes(32).toString('hex');
    connection.agent = randomBytes(32).toString('hex');
    connection.reader = randomBytes(32).toString('hex');
    connection.origin = 'http://' + bind;
    service = spawn(resolve(process.env.CONTEXTURE_TEST_BIN), ['serve', '--bind', bind], {
      cwd: dir, env: { CONTEXTURE_DATA_DIR: data, CONTEXTURE_STATE_DIR: join(dir, 'private'),
        CONTEXTURE_WORKTREE: 'example', CONTEXTURE_OWNER_TOKEN: connection.owner, CONTEXTURE_AGENT_TOKEN: connection.agent,
        CONTEXTURE_READER_TOKEN: connection.reader, CONTEXTURE_CASE_SCOPE: 'fieldwork/example/dispatch' },
      stdio: ['ignore', 'ignore', 'inherit'],
    });
    await once(service, 'spawn');
    for (let n = 0; n < 100 && service.exitCode === null; n++) {
      if (await fetch(connection.origin + '/health/ready').then(r => r.ok, () => false)) break;
      await delay(30);
    }
  }
  const { products, workbook, traces } = await pilotTrace(connection);
  assert.deepEqual(products.map(p => p.expectation), ['missing-contact', 'queued']);
  if (connection.origin) {
    assert.ok(products.every(p => p.readerCapture));
    const { before, after, readerBillingStatus, readerPlanStatus } = workbook.accountCheck;
    assert.deepEqual(Object.keys(before), ['owner', 'reader']);
    assert.deepEqual(before, after);
    assert.equal(before.reader.wording, before.owner.wording);
    assert.equal(after.owner.status, 'Example');
    assert.equal(readerBillingStatus, 404);
    assert.equal(readerPlanStatus, 403);
    assert.ok(products[1].readerDenied);
    for (const key of ['owner', 'reader', 'agent']) assert.ok(!JSON.stringify(workbook).includes(connection[key]));
  }
  assert.equal(workbook.readers.plugin, workbook.readers.independent);
  assert.equal(workbook.cells.length, 103);
  assert.equal(workbook.gaps.length, 3);
  assert.equal(workbook.cells.filter(c => c.outside).length, 12);
  assert.equal(workbook.rejected.length, 8);
  assert.deepEqual(workbook.pages.map(p => p.status), ['match', 'match']);
  assert.deepEqual([workbook.conflict.authored, workbook.conflict.annotations, workbook.conflict.passed], [1, 0, 1]);
  assert.equal(workbook.unsupported[0].verified, 2);
  assert.ok(workbook.review.every(r => r.status === 'Pending review'));
  assert.deepEqual(workbook.exceptions, []);
  assert.equal(workbook.ledger.length, 16);
  assert.equal(workbook.hiddenSubstitutionRejected, true);
  assert.equal(workbook.ownerExceptionsApproved, 0);
  assert.equal(traces.sequentialMatch, true);
  for (const product of ['dispatch', 'billing']) {
    const end = traces.counts.at(-1).byProduct[product];
    assert.equal(end.traced, end.total);
    assert.ok(traces.counts.some(c => c.byProduct[product].blocked));
    assert.ok(traces.counts.some(c => c.byProduct[product].active));
  }
});


test('Fieldwork reads a pinned XLSX independently of the app and rejects account reuse', async t => {
  const { pilotTrace, workbookSource } = await import('../examples/monorepo/scripts/pilot-trace.mjs');
  const { createHash } = await import('node:crypto');
  const dir = mkdtempSync(join(tmpdir(), 'fieldwork-xlsx-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const output = join(dir, 'Dispatch.xlsx');
  const builder = new URL('../examples/monorepo/scripts/pilot-trace-build.py', import.meta.url);
  const { fileURLToPath } = await import('node:url');
  execFileSync('python3', ['-I', '-B', fileURLToPath(builder), output], { cwd: dir });
  const workbook = workbookSource();
  assert.equal(workbook.xlsx, createHash('sha256').update(readFileSync(output)).digest('hex'));
  assert.equal(Object.keys(workbook.tabs).length, 14);
  assert.equal(workbook.tabs.work.rows[3][1], 2);
  assert.equal(workbook.tabs.job.rows[1][1], false);
  assert.equal(workbook.tabs['business-rule'].rows[3][5], 0);
  for (const reader of [undefined, 'agent', 'owner']) {
    await assert.rejects(pilotTrace({ origin: 'http://127.0.0.1:1', owner: 'owner', agent: 'agent', reader }), /distinct/);
  }
});

test('a staged inspector page tracks its own evidence without reading unstaged edits or treating assets as guide records',t=>{
  const {root,opts,path,write,git}=fixture(t);
  const map='contexture/inspector/portal/inspector.json';
  const screen={id:'screen:pay',kind:'screen',review:{paths:[path]},decisions:[{key:'pay'}]};
  write('contexture/inspector/portal/contexture-blade.js','never execute');
  write(map,JSON.stringify({routes:{'/pay':[screen]}}));
  git('add','contexture');
  assert(check(root).stale.some(e=>e.path===map&&e.route==='/pay'));
  return import('../plugins/contexture/skills/contexture-maintain/scripts/directory.mjs').then(({directory})=>{
    const index=directory(root,{roots:{portal:['app']}},'portal',false,{evidence:true});
    screen.review.digest=index.items.find(item=>item.id==='screen:pay').review.fingerprint;
    write(map,JSON.stringify({routes:{'/pay':[screen]}}));
    git('add',map);
    write(path,'Changed();');
    assert(!check(root).stale.some(e=>e.path===map));
    git('add',path);
    assert(check(root).stale.some(e=>e.path===map));
  });
});

test('migration backlog surfaces unresolved fields only for applicable schemas',t=>{
  const {root,write}=fixture(t);
  const path='contexture/manifest.json';
  const manifest=JSON.parse(readFileSync(join(root,path)));
  write(path,JSON.stringify({...manifest,schemaVersion:'1.10'}));
  const task={entity:'feature:billing',field:'summary',status:'pending',version:'1.9'};
  write('contexture/products/portal/migration-tasks.json',JSON.stringify([
    task,{...task,status:'completed'},{...task,version:'2.0'}
  ]));
  assert.deepEqual(documentFrom(root,'--inspect').products[0].migrationTasks,[task]);
  runInstalled(hosting,root,'--confirm','offline','skip');
  assert.deepEqual(documentFrom(root).products[0].migrationTasks,[task]);
});

test('Document product discards stale prose in drafts and verifies a saved replacement before closing only its task',async t=>{
  const {root,write}=fixture(t);
  const {migrate}=await import('../migrations/engine.mjs');
  const data=join(root,'contexture'),dir='contexture/products/portal/';
  const manifest=JSON.parse(readFileSync(join(data,'manifest.json')));
  write('contexture/manifest.json',JSON.stringify({...manifest,schemaVersion:'1.5'}));
  const original=entry('business-rule','pay','Payment API','Send JSON.',['feature:billing']);
  const path=dir+'business-rules/pay.json';
  write(path,JSON.stringify(original));
  write(dir+'business-rules/locked.json',JSON.stringify(entry('business-rule','locked','Review','Keep.',[],{'Protected paths':'src/pay.js'})));
  migrate({data,state:join(root,'.git/state'),backup:join(root,'.git/backup'),worktree:'test',target:'1.6'});
  const queue=join(root,dir,'migration-tasks.json'),before=readFileSync(queue);
  const tasks=()=>documentFrom(root,'--inspect').products[0].migrationTasks;
  const plan=tasks(),task=plan.find(t=>t.entity===original.id);
  assert.equal(plan.length,2);
  assert.equal(plan.find(t=>t.entity.endsWith(':locked')).source,'protected');
  assert.deepEqual(task.draft,{Title:'','Canonical text':''});
  assert.equal(task.source,'record');
  assert.deepEqual(readFileSync(queue),before);
  runInstalled(hosting,root,'--confirm','offline','skip');
  assert.deepEqual(documentFrom(root).products[0].migrationTasks,plan);
  assert.deepEqual(JSON.parse(readFileSync(join(root,path))),original);
  const draft={Title:'Pay a bill','Canonical text':'Customers receive a receipt when a payment succeeds.'};
  write('verified.json',JSON.stringify({product:'portal',id:task.id,draft}));
  const args=['--verify-regeneration','verified.json'];
  assert.throws(()=>documentFrom(root,'--inspect',...args),/Inspection cannot/);
  assert.throws(()=>documentFrom(root,...args),/complete replacement/);
  assert.deepEqual(readFileSync(queue),before);
  const saved={...original,version:2,fields:{...original.fields,...draft},title:draft.Title,summary:draft['Canonical text']};
  write(path,JSON.stringify(saved));
  assert.equal(documentFrom(root,...args).status,'completed');
  assert.deepEqual(tasks().map(t=>t.entity),['business-rule:locked']);
  assert.deepEqual(JSON.parse(readFileSync(join(root,path))),saved);
  assert.throws(()=>documentFrom(root,...args),/No applicable pending/);
});
