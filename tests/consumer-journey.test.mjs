// End-to-end proof on a fresh Oceanside Realty repository. All people, messages, credentials,
// approval clicks and commits below belong exclusively to the synthetic fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {randomBytes, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:net';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {agentPath, environment, prepare} from '../examples/real-estate/scripts/prepare.mjs';
import {audit} from '../plugins/contexture/skills/contexture-maintain/scripts/audit.mjs';
import {confirmDecision} from './fixtures/decision.mjs';

const id='business-rule:tour-01';
const source='apps/node/api/tours.mjs';
const json=file=>JSON.parse(readFileSync(file,'utf8'));

async function reserve(){
  const sockets=['portal','node','python'].map(()=>createServer().listen(0,'127.0.0.1'));
  await Promise.all(sockets.map(s=>once(s,'listening')));
  const [portal,node,python]=sockets.map(s=>s.address().port);
  await Promise.all(sockets.map(s=>new Promise(resolve=>s.close(resolve))));
  return {portal,node,python};
}

async function start(command,args,cwd,env,url){
  const proc=spawn(command,args,{cwd,env,stdio:['ignore','ignore','pipe']});
  let error='';
  proc.on('error',e=>error=e.message);
  proc.stderr.on('data',chunk=>error+=chunk);
  const stop=async()=>{
    if(proc.pid && proc.exitCode===null && !proc.signalCode){
      const exit=once(proc,'exit');
      proc.kill();
      await exit;
    }
  };
  for(let i=0;i<120 && proc.exitCode===null;i++){
    if(await fetch(url,{signal:AbortSignal.timeout(500)}).then(r=>r.ok).catch(()=>false))return stop;
    await delay(40);
  }
  await stop();
  throw Error(url+' did not start. '+error.slice(0,240));
}

async function fixture(t){
  const dir=realpathSync(mkdtempSync(join(tmpdir(),'contexture-journey-')));
  const lab=join(dir,'lab');
  const cleanup=[];
  t.after(async()=>{
    for(const close of cleanup.reverse())await close();
    rmSync(dir,{force:true,recursive:true});
  });
  const {host,worktree,ports}=prepare(lab,await reserve());
  const env=environment(lab);
  const owner=randomBytes(32).toString('hex');
  const api=resolve(process.env.CONTEXTURE_TEST_BIN||'target/debug/contexture');
  const base=env.CONTEXTURE_URL;
  const app=product=>'http://127.0.0.1:'+ports[product];
  const launchApp=async product=>{
    const [command,...args]=product==='node'?[process.execPath,'apps/node/server.mjs']:['python3','-B','apps/python/server.py'];
    const close=await start(command,args,host,{...env,HOST:'127.0.0.1',PORT:String(ports[product])},app(product)+'/api/listings');
    cleanup.push(close);
    return close;
  };
  cleanup.push(await start(api,['serve','--bind','127.0.0.1:'+ports.portal],host,{
    CONTEXTURE_DATA_DIR:join(host,'contexture'),CONTEXTURE_STATE_DIR:env.CONTEXTURE_STATE_DIR,
    CONTEXTURE_WORKTREE:worktree,CONTEXTURE_UI_DIR:resolve(process.env.CONTEXTURE_UI_DIR||'web/dist'),
    CONTEXTURE_OWNER_TOKEN:owner
  },base+'/health/ready'));
  const agent=(command,...args)=>JSON.parse(execFileSync(process.execPath,[agentPath,command,'--product','node',...args],{cwd:host,env}));
  function send(command,payload){
    const path=join(dir,randomUUID()+'.json');
    writeFileSync(path,JSON.stringify(payload));
    return agent(command,'--input',path);
  }
  function hook(client,path=source){
    const codex=client==='codex';
    const settings=json(join(host,codex?'.codex/hooks.json':'.claude/settings.json'));
    const tool_name=codex?'apply_patch':'Edit';
    const tool_input=codex?{command:'*** Begin Patch\n*** Update File: '+path+'\n@@\n-old\n+new\n*** End Patch'}:{file_path:join(host,path)};
    const group=settings.hooks.PreToolUse.find(g=>new RegExp(g.matcher).test(tool_name));
    const payload={hook_event_name:'PreToolUse',tool_name,tool_input,cwd:host};
    return JSON.parse(execFileSync('sh',['-c',group.hooks[0].command],{cwd:host,env:{PATH:env.PATH},
      encoding:'utf8',input:JSON.stringify(payload)})||'null');
  }
  const reviewLink=(client,path=source)=>{
    const result=hook(client,path);
    assert.equal(result?.hookSpecificOutput.permissionDecision,'deny');
    return result.hookSpecificOutput.permissionDecisionReason.match(/http:\/\/\S+/)[0];
  };
  const mcp=spawn(api,['mcp'],{cwd:host,env});
  cleanup.push(()=>mcp.kill());
  const lines=createInterface({input:mcp.stdout})[Symbol.asyncIterator]();
  let seq=0;
  async function call(method,params,notify=false){
    const id=notify?undefined:++seq;
    mcp.stdin.write(JSON.stringify({id,method,params,jsonrpc:'2.0'})+'\n');
    if(notify)return;
    const {value}=await lines.next();
    const data=JSON.parse(value);
    assert.equal(data.id,id);
    assert(!data.error && !data.result.isError,JSON.stringify(data.error||data.result));
    return data.result.structuredContent;
  }
  await call('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'oceanside-realty-qa',version:'1'}});
  await call('notifications/initialized',{},true);
  const lookup=(product,id)=>call('tools/call',{name:'get_product_context',arguments:{
    workspace:{repo:'oceanside-realty',worktree,product},lookup:{id,tests:true}}});
  const git=(...args)=>execFileSync('git',['-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
    '-c','user.name=Oceanside Realty QA','-c','user.email=qa@example.invalid',...args],{cwd:host,
      env:{...env,GIT_CONFIG_GLOBAL:'/dev/null',GIT_CONFIG_NOSYSTEM:'1'},encoding:'utf8'}).trim();
  const script=(command,...args)=>JSON.parse(execFileSync(process.execPath,[join(dirname(agentPath),command+'.mjs'),...args],{cwd:host,env}));
  return {host,app,launchApp,agent,send,hook,reviewLink,lookup,owner,git,cleanup,script};
}

test('Oceanside Realty buyer, stakeholder, coding agent and synthetic reviewer complete one protected change',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE,timeout:90000},async t=>{
    const {host,app,launchApp,agent,send,hook,reviewLink,lookup,owner,git,cleanup,script}=await fixture(t);
    const [stopNode]=await Promise.all(['node','python'].map(launchApp));
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
    cleanup.push(()=>browser.close());
    const errors=[];
    const page=await browser.newPage({viewport:{width:1440,height:960}});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(6000);
    // Open the normally closed inspector shadow only in the isolated browser test.
    await page.addInitScript(()=>{
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(init){return attach.call(this,{...init,mode:'open'})};
    });
    const capture=async name=>{
      if(!process.env.CONTEXTURE_SCREENSHOT_DIR)return;
      mkdirSync(process.env.CONTEXTURE_SCREENSHOT_DIR,{recursive:true});
      await page.screenshot({path:join(process.env.CONTEXTURE_SCREENSHOT_DIR,'oceanside-realty-'+name+'.png')});
    };
    const link=reviewLink('codex');
    assert.equal(reviewLink('claude'),link);
    assert.match(link,/product=node&section=business-rules&id=business-rule%3Atour-01&review=1/);
    assert.match(reviewLink('claude','apps/python/tours.py'),/product=python/);
    const booking=async(product,hours)=>fetch(app(product)+'/api/tours',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'H001',hours})});
    for(const product of ['python','node']){
      await page.goto(app(product)+'/');
      await page.getByText('100 homes',{exact:true}).waitFor();
      assert.equal(await page.locator('#results .card').count(),100);
      assert.doesNotMatch(await page.locator('body > footer').innerText(),/\{\{app\}\}/);
      assert.equal(await page.locator('nav a[href="/classic"]').count(),0);
      await capture(product+'-market');
      await page.getByRole('link',{name:'Open houses',exact:true}).click();
      await page.getByText('34 homes',{exact:true}).waitFor();
      await page.goto(app(product)+'/classic');
      await page.getByRole('heading',{name:'Classic listings'}).waitFor();
      const home=page.locator('.card[data-id="H001"]');
      assert.match(await home.innerText(),/\$567,000/);
      await home.locator('a').click();
      const button=page.getByRole('button',{name:'Schedule a showing'});
      await button.waitFor();
      await page.locator('#hero').evaluate(img=>img.decode());
      for(const [hours,status] of [[23,422],[24,200]]){
        await page.locator('#tour select').selectOption(String(hours));
        const response=page.waitForResponse(app(product)+'/api/tours');
        await button.click();
        assert.equal((await response).status(),status);
      }
      const {cases}=await lookup(product,id);
      assert(cases.some(c=>c.status==='not run'&&c.then.includes('200')));
      const generated=cases.find(c=>c.status==='unverified');
      assert.equal(generated.source,'source-analysis');
      assert.match(generated.expectations,/response status equals 200/);
      assert(generated.failure && generated.limits && generated.location.includes('market.test.mjs:'));
      await button.hover();
      await page.getByRole('button',{name:'Inspect Minimum notice'}).click();
      await page.getByText('Minimum notice',{exact:true}).first().waitFor();
      await capture(product+'-inspector');
      const url=await page.getByRole('link',{name:/New request/}).getAttribute('href');
      assert.match(url,new RegExp('product='+product+'.*id=business-rule%3Atour-01.*feedback=1'));
      if(product==='node')await page.goto(url);
    }

    // A stakeholder asks for clarification. The agent can reply, but even completion
    // of this same thread must leave the source edit blocked.
    const panel=page.getByRole('region',{name:'Stakeholder requests'});
    await panel.getByLabel('Subject').fill('Clarify minimum showing notice');
    await panel.getByLabel('Your name').fill('Showing desk');
    await panel.getByLabel('Type').selectOption('must-change');
    await panel.getByLabel('Priority').selectOption('high');
    await panel.getByLabel('Details').fill('Can we keep the exact 24-hour slot and clarify the shorter option?');
    await panel.getByLabel('Owner credential').fill(owner);
    await panel.getByRole('button',{name:'Send request'}).click();
    await panel.getByText('Request sent.').waitFor();
    const [thread]=agent('feedback','--record',id).threads;
    assert.equal(thread.priority,'high');
    assert.equal(thread.kind,'must-change');
    const reply=send('feedback',{id:thread.id,version:thread.version,request:randomUUID(),
      author:'Engineering',body:'Should both booking and rescheduling keep the same cutoff?'});
    assert.equal(reply.messages.at(-1).role,'agent');
    assert.match(reply.portal,new RegExp('section=feedback&id='+thread.id));
    await page.goto(reply.portal);
    await panel.getByText(reply.messages.at(-1).body).waitFor();
    await panel.getByLabel('Your name').fill('Showing desk');
    await panel.getByLabel('Owner credential').fill(owner);
    await panel.getByLabel('Reply or explain the change').fill('Yes. The clarification request is resolved.');
    await panel.locator('select[name=status]').selectOption('completed');
    await panel.getByText('Post update').click();
    await panel.getByText('Update posted.').waitFor();
    const completed=agent('feedback','--id',thread.id).threads[0];
    assert.deepEqual(completed.messages.map(m=>m.role),['owner','agent','owner']);
    assert.equal(completed.status,'completed');
    await capture('thread');
    assert.equal(reviewLink('claude'),link);

    const readRule=()=>json(join(host,'contexture/products/node/business-rules/tour-01.json'));
    const original=readRule();
    const propose=(value,revision)=>send('protect',{id,version:original.version,revision,field:'Canonical text',value,
      reason:'Buyers need more options for same-day visits.',implications:'Staff will have less time to prepare. Allow visits with exactly 12 hours of notice and keep existing appointments.'});
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const decide=async allow=>{
      await click(allow?'Approve change':'Deny change');
      if(await page.getByLabel('Your name').count()){
        await page.getByLabel('Your name').fill('Synthetic Oceanside Realty reviewer');
        await page.getByLabel('New approval passcode').fill('synthetic oceanside realty phrase');
        await page.getByLabel('Repeat passcode').fill('synthetic oceanside realty phrase');
      }else await page.getByLabel('Approval passcode').fill('synthetic oceanside realty phrase');
      await page.getByLabel('Decision note').fill(allow?'Retains both boundary tests.':'Keep the 24-hour minimum.');
      await page.getByLabel('Owner token').fill(owner);
      await confirmDecision(page,allow);
      await page.getByText((allow?'Approved':'Denied')+' by Synthetic Oceanside Realty reviewer').first().waitFor();
    };
    assert.equal(propose(original.summary.replaceAll('24','12'),0).portal,link);
    const mapLink=link.slice(0,link.indexOf('&section='))+'&section=map';
    await page.goto(mapLink);
    await page.locator('.map-lines path').first().waitFor();
    assert(await page.locator('.map-arc').count()>=3);
    await capture('map');
    await page.getByLabel('Find a record on the map').fill('Minimum notice');
    await page.getByRole('button',{name:/Minimum notice/}).first().click();
    await page.getByRole('button',{name:'Open record'}).waitFor();
    await capture('connections');
    await page.goto(link);
    await page.getByText('Buyers need more options for same-day visits.').waitFor();
    await page.locator('.pr-subnav .nav-count:visible').filter({hasText:/^1$/}).first().waitFor();
    await page.getByRole('button',{name:'Unlock',exact:true}).waitFor();
    await capture('proposal');
    await click('Rule');
    await page.getByText('Review pending change',{exact:true}).waitFor();
    await capture('rule');
    await page.getByText('Rule approvals',{exact:true}).first().click();
    const queue=page.getByRole('region',{name:'Pending changes'});
    await queue.getByRole('button',{name:/Minimum notice/}).waitFor();
    assert.equal(await queue.getByRole('button').count(),1);
    assert.equal(await page.locator('.pr-subnav .nav-count:visible').first().innerText(),'1');
    assert.equal(await page.getByRole('button',{name:/Rule approvals/}).evaluate(b=>b.previousElementSibling?.querySelector('span')?.textContent),'Business rules');
    await capture('approvals');
    await queue.getByRole('button').click();
    const selection=url=>Object.fromEntries(new URLSearchParams(new URL(url).hash.split('?')[1]));
    assert.deepEqual(selection(page.url()),selection(link));
    await click('View exact changes and evidence');
    await page.locator('.pr-compare del').first().waitFor();
    await page.getByText(source,{exact:true}).first().waitFor();
    await click('Done');
    await click('Revise proposal');
    await page.getByLabel('Implications and checks').fill('Check both booking and rescheduling at 12 hours.');
    await click('Submit for review');
    await page.getByText('Revision 2',{exact:true}).waitFor();
    await decide(false);
    assert.equal(reviewLink('codex'),link);
    assert.deepEqual(readRule(),original);
    const wording='Private tours require at least 24 hours of notice. Exactly 24 hours qualifies.';
    assert.equal(propose(wording,2).portal,link);
    await page.reload();
    await page.getByText('Revision 3',{exact:true}).waitFor();
    await decide(true);
    const {revisions}=agent('protection','--id',id);
    assert.deepEqual(revisions.map(r=>r.state),['approved','denied','superseded']);
    assert.equal(readRule().summary,wording);
    const latest=readRule().history[0];
    assert.equal(latest.actor,'Synthetic Oceanside Realty reviewer');
    assert(Number.isFinite(Date.parse(latest.at)));
    assert.equal(latest.review_revision,3);
    await page.getByRole('link',{name:'Contexture home'}).click();
    await page.getByRole('heading',{name:'Choose a product'}).waitFor();
    assert.equal(page.url(),new URL('/',link).href);
    assert.equal(await page.locator('.product-choice').count(),2);
    assert.equal(hook('codex')?.hookSpecificOutput.permissionDecision,undefined);
    assert.equal(hook('claude')?.hookSpecificOutput.permissionDecision,undefined);
    assert.match(reviewLink('claude','apps/python/tours.py'),/product=python/);
    assert.equal(reviewLink('codex','contexture/products/node/business-rules/tour-01.json'),link);

    // Updating the linked operation is part of the approved work.
    const related=join(host,'contexture/products/node/operations/tour.json');
    const prior=readFileSync(related);
    writeFileSync(related,JSON.stringify({...json(related),summary:'Changed booking flow.'}));
    assert.equal(hook('codex')?.hookSpecificOutput.permissionDecision,undefined);
    writeFileSync(related,prior);
    assert.equal(hook('codex')?.hookSpecificOutput.permissionDecision,undefined);
    const path=join(host,source);
    const current=readFileSync(path,'utf8');
    const message='Give at least 24 hours of notice. Exactly 24 hours qualifies.';
    const next=current.replace('Please give at least 24 hours’ notice.',message);
    assert.notEqual(next,current);
    writeFileSync(path,next);
    await stopNode();
    await launchApp('node');
    assert.equal((await (await booking('node',23)).json()).message,message);
    assert.equal((await booking('node',24)).status,200);

    // Exercise the portable Git audit independently of local receipts.
    const base=git('rev-parse','HEAD');
    const args=['--product','node','--path',source];
    const plan=script('evidence',...args);
    assert(plan.claims.some(item=>item.id===id));
    assert(plan.claims.some(item=>item.id==='operation:tour'));
    const reviewed=script('evidence',...args,'--confirm',plan.fingerprint,'--reason','Every listed claim matches the approved change.');
    assert.deepEqual(reviewed.verified,plan.claims.map(c=>c.id));
    assert.equal(readRule().summary,wording);
    assert.deepEqual(readRule().history[0],latest);
    assert.equal(readRule().evidence[0].sha256,plan.after);
    const report=script('apply','--root',host,'--product','node','--working-tree');
    assert.deepEqual(report.review,[]);
    git('add','--',source,'contexture/products/node','contexture/approvers.json');
    const check=script('handbook','check','--root',host);
    assert.equal(check.blocked,false,JSON.stringify(check));
    git('commit','-qm','Simulate the reviewed message change');
    assert.equal(audit(host,base).ok,true);
    assert.equal(reviewLink('codex'),link);
    writeFileSync(path,next.replace('24 hours of notice','20 hours of notice'));
    git('add','--',source);
    git('commit','-qm','Simulate a direct writer outside hook coverage');
    assert.equal(audit(host,'HEAD^').ok,false);
    assert.equal(audit(host,base).ok,false);
    assert.deepEqual(errors,[]);
  });

for(const product of ['node','python']){
  test('Oceanside Realty stakeholder answers 75 questions and protects two rules in '+product,
    {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE,timeout:120000},async t=>{
      const {buyers,policies,govern}=await import('./oceanside-realty-stakeholder.mjs');
      const workspace=await fixture(t);
      await workspace.launchApp(product);
      const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
      const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
      workspace.cleanup.push(()=>browser.close());
      const errors=[];
      const buyer=await browser.newPage({viewport:{width:1440,height:960}});
      buyer.context().on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
      buyer.on('pageerror',e=>errors.push(e.message));
      buyer.setDefaultTimeout(5500);
      const guide=await buyers(browser,buyer,workspace.app(product));
      const capture=async name=>{
        if(!process.env.CONTEXTURE_SCREENSHOT_DIR)return;
        mkdirSync(process.env.CONTEXTURE_SCREENSHOT_DIR,{recursive:true});
        await guide.screenshot({path:join(process.env.CONTEXTURE_SCREENSHOT_DIR,product+'-'+name+'.png')});
      };
      const ranks=await policies(guide,capture);
      t.diagnostic('Found '+ranks.length+' rules. '+ranks.filter(r=>r===1).length+' first. Lowest position '+Math.max(...ranks)+'.');
      await govern(guide,product,workspace,capture);
      assert.deepEqual(errors,[]);
    });
}
