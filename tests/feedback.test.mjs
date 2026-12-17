// Run against a private copy of both real Fieldwork products, never the user's checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const binary = resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture');
const record = 'business-rule:contact';

async function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(),'ctx-requests-')));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const data = join(root,'contexture');
  cpSync('examples/monorepo/contexture',data,{recursive:true});
  const worktree='local-'+createHash('sha256').update(root).digest('hex').slice(0,24);
  const keys=Object.fromEntries(['owner','agent','reader','reporter'].map(role=>[role,randomBytes(32).toString('hex')]));
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const bind='127.0.0.1:'+socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const base='http://'+bind;
  const scope='fieldwork/'+worktree+'/dispatch';
  let proc;
  async function stop() {
    if(proc && proc.exitCode===null && !proc.signalCode) {
      const exit=once(proc,'exit');
      proc.kill();
      await exit;
    }
  }
  t.after(stop);
  async function start(){
    await stop();
    proc=spawn(binary,['serve','--bind',bind],{cwd:root,env:{
      CONTEXTURE_DATA_DIR:data,CONTEXTURE_STATE_DIR:join(root,'private'),CONTEXTURE_WORKTREE:worktree,
      ...(process.env.CONTEXTURE_PLAYWRIGHT_MODULE?{CONTEXTURE_UI_DIR:resolve(process.env.CONTEXTURE_UI_DIR||'web/dist')}:{}),CONTEXTURE_CASE_SCOPE:scope,
      ...Object.fromEntries(Object.entries(keys).map(([k,v])=>['CONTEXTURE_'+k.toUpperCase()+'_TOKEN',v]))
    }});
    let error='';
    proc.stderr.on('data',chunk=>error+=chunk);
    for(let attempt=0;attempt<100 && proc.exitCode===null;attempt++){
      if(await fetch(base+'/health/ready').then(r=>r.ok).catch(()=>false))return;
      await delay(30);
    }
    assert.fail(error);
  }
  await start();
  async function api(role,body,status=200,path='/feedback',product='dispatch'){
    const response=await fetch(base+'/api/v1/workspaces/fieldwork/'+worktree+'/'+product+'/context'+path,{
      method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+keys[role]}:{})},
      body:body?JSON.stringify(body):undefined
    });
    const raw=await response.text();
    assert.equal(response.status,status,raw.slice(0,220));
    if(status===200)return JSON.parse(raw);
  }
  function cli(...args){
    return JSON.parse(execFileSync(binary,['feedback',...args],{cwd:root,env:{...process.env,
      CONTEXTURE_PRODUCT:'dispatch',CONTEXTURE_URL:base,CONTEXTURE_TOKEN:keys.agent}}));
  }
  function reply(body){
    const path=join(root,'reply.json');
    writeFileSync(path,JSON.stringify(body));
    return cli('--input',path);
  }
  return {api,start,cli,reply,base,worktree,keys,rule:join(data,'products/dispatch/business-rules/contact.json')};
}

const initial=()=>({record,title:'Which contact can receive this?',kind:'must-change',priority:'urgent',
  author:'Operations',body:'Keep unreviewed contacts out of delivery.',request:randomUUID()});

test('The owner resolves a request after an agent asks for clarification. Retries, concurrent writes and a restart preserve every message.',async t=>{
  const {api,cli,reply,start,rule}=await fixture(t);
  const before=readFileSync(rule,'utf8');
  const draft=initial();
  const [first,second]=await Promise.all([api('owner',draft),api('owner',draft)]);
  assert.deepEqual(first,second);
  assert.equal(first.status,'open');
  assert.equal(first.priority,'urgent');
  assert.equal(first.version,1);
  assert.deepEqual(cli('--record',record).threads,[first]);
  assert.equal(cli().role,'agent');
  await api('owner',{...draft,body:'Different request'},409);
  const question={request:randomUUID(),id:first.id,author:'Engineering',version:1,body:'Should the worker follow the same policy?'};
  const response=reply(question);
  assert.deepEqual(reply(question),response);
  assert.equal(response.messages.at(-1).role,'agent');
  await api('owner',{...question,request:randomUUID(),status:'completed'},409);
  assert.deepEqual(cli('--id',first.id).threads,[response]);
  const progress=await api('owner',{...question,request:randomUUID(),version:2,author:'Operations',
    status:'in-progress',priority:'high',body:'Yes, preserve the worker and the API.'});
  const result=await api('owner',{...question,request:randomUUID(),version:progress.version,
    author:'Operations',status:'completed',body:'Verified both regression tests.'});
  assert.deepEqual(result.messages.map(m=>[m.role,m.status,m.priority]),[
    ['owner','open','urgent'],['agent','open','urgent'],['owner','in-progress','high'],['owner','completed','high']
  ]);
  assert.ok(result.messages.every(m=>Number.isFinite(Date.parse(m.at))));
  await start();
  assert.deepEqual(cli('--id',first.id).threads,[result]);
  assert.deepEqual(reply(question),result);
  assert.equal(readFileSync(rule,'utf8'),before);
  assert.doesNotMatch(JSON.stringify(await api('owner',null,200,'')),/unreviewed contacts out of delivery/);
});

test('Thread access follows the current record. Agents cannot assert owner authority, impersonate an approval, or change status.',async t=>{
  const {api,rule}=await fixture(t);
  const draft=initial();
  await api(null,draft,403);
  await api('reader',null,403);
  await api('reporter',draft,403);
  await api('agent',{...draft,role:'owner'},422);
  await api('agent',{...draft,accept:true},422);
  const {id,version}=await api('owner',draft);
  assert.deepEqual((await api('agent',null,200,'/feedback','billing')).threads,[]);
  const answer={id,version,author:'Owner',request:randomUUID(),body:'Requesting an update.'};
  await api('agent',{...answer,status:'completed'},403);
  await api('agent',{...answer,priority:'low'},403);
  const msg=await api('agent',answer);
  assert.equal(msg.messages.at(-1).role,'agent');
  const updated=JSON.parse(readFileSync(rule));
  updated.fields.Access='Owner';
  writeFileSync(rule,JSON.stringify(updated));
  assert.deepEqual((await api('agent')).threads,[]);
  await api('owner',draft,404);
  await api('agent',answer,404);
  await api('agent',{...initial(),record:'feature:visits',body:'Read business-rule:contact'},422);
});

test('Mobile inspector handoff, thread link, conflict recovery and completion in the portal',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
    const {base,worktree,keys,reply,cli}=await fixture(t);
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({channel:'chrome',headless:true});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const route=base+'/#guide?repo=fieldwork&worktree='+worktree+'&product=dispatch';
    await page.goto(route+'&section=business-rules&id='+encodeURIComponent(record)+'&feedback=1');
    const box=page.getByRole('region',{name:'Stakeholder requests'});
    await box.getByLabel('Subject').fill('Protect delivery');
    await box.getByLabel('Your name').fill('Operations');
    await box.getByLabel('Type').selectOption('must-change');
    await box.getByLabel('Priority').selectOption('urgent');
    await box.getByLabel('Details').fill('Keep unreviewed contacts out of delivery.');
    await box.getByLabel('Owner credential').fill(keys.owner);
    await box.getByRole('button',{name:'Send request'}).click();
    await box.getByText('Request sent.').waitFor();
    const [first]=cli('--record',record).threads;
    assert.equal(first.priority,'urgent');
    assert.equal(first.kind,'must-change');
    await box.locator('summary').click();
    await box.getByText('Open conversation').click();
    await page.waitForURL('**/\#guide?**section=feedback&id='+first.id);
    await box.getByText('View '+record).waitFor();
    await box.getByLabel('Your name').fill('Operations');
    await box.getByLabel('Owner credential').fill(keys.owner);
    const textarea=box.locator('textarea');
    await textarea.fill('Keep the worker consistent.');
    reply({request:randomUUID(),author:'Engineering',id:first.id,version:first.version,body:'How should the worker behave?'});
    await box.getByText('Post update').click();
    await box.getByText(/conversation changed/).waitFor();
    await box.getByRole('button',{name:'Refresh requests'}).click();
    await box.getByText('How should the worker behave?').waitFor();
    assert.equal(await textarea.inputValue(),'Keep the worker consistent.');
    await box.locator('select[name=status]').selectOption('completed');
    await box.getByText('Post update').click();
    await box.getByText('Update posted.').waitFor();
    assert.equal(cli('--id',first.id).threads[0].status,'completed');
    assert.ok(await box.evaluate(el=>el.getBoundingClientRect().right<=window.innerWidth+1));
    if(process.env.CONTEXTURE_SCREENSHOT_DIR)await page.screenshot({path:join(process.env.CONTEXTURE_SCREENSHOT_DIR,'feedback-390.png')});
    assert.deepEqual(errors,[]);
  });
