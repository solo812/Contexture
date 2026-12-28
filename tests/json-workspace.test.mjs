import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn,spawnSync} from 'node:child_process';
import {existsSync,mkdtempSync,mkdirSync,realpathSync,writeFileSync,readFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {apply,entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {check,history} from '../plugins/contexture/skills/contexture-maintain/scripts/handbook.mjs';
import {guard} from '../plugins/contexture/skills/contexture-maintain/scripts/protection.mjs';
import {decideInPage} from './fixtures/decision.mjs';
import {load,store} from '../plugins/contexture/skills/contexture-maintain/scripts/reference-parts.mjs';

const binary=resolve(process.env.CONTEXTURE_TEST_BIN||'target/debug/contexture');
const owner=randomBytes(32).toString('hex'),agent=randomBytes(32).toString('hex');
function host(t){
  const tmp=mkdtempSync(join(tmpdir(),'contexture-test-'));
  const root=join(tmp,'app');
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Example','-c','user.email=example@example.invalid',
    '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  mkdirSync(join(root,'src/Features/Accounts'),{recursive:true});
  for(const name of ['Profile.cshtml','Profile.cs','Profile.test.js','credentials.js']){
    writeFileSync(join(root,'src/Features/Accounts',name),'// example');
  }
  symlinkSync('Profile.cs',join(root,'src/Features/Accounts/Link.cs'));
  git('init','-q','-b','example');git('add','src');git('commit','-qm','initial');
  const settings={root,repo:'example',product:'portal',include:['src']};
  const report=apply(settings);
  assert.deepEqual(report.counts,{frontend:1,backend:1,tests:1,documentation:0});
  assert.equal(apply({root}).changed,0);
  return {root,git,tmp,report};
}
async function start(t,{root,tmp,report},extraEnv={}){
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port;
  await new Promise(resolve=>socket.close(resolve));
  const proc=spawn(binary,['serve','--bind','127.0.0.1:'+port],{cwd:tmp,env:{
    CONTEXTURE_DATA_DIR:join(root,'contexture'),CONTEXTURE_STATE_DIR:join(tmp,'private'),
    CONTEXTURE_AGENT_TOKEN:agent,CONTEXTURE_OWNER_TOKEN:owner,
    CONTEXTURE_LOCAL_HANDBOOK_SCOPE:'example/'+report.worktree+'/portal',CONTEXTURE_UI_DIR:resolve('web/dist'),...extraEnv}});
  const stop=async()=>{if(proc.exitCode===null&&!proc.signalCode){const exit=once(proc,'exit');proc.kill();await exit}};
  t.after(stop);
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<100;i++){
    if(await fetch(base+'/health/ready').then(r=>r.ok).catch(()=>false))break;
    await delay(30);
  }
  const request=async(path='',body,token=owner,status=200)=>{
    const response=await fetch(base+'/api/v1/workspaces/example/'+report.worktree+'/portal/context'+path,
      {method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
    assert.equal(response.status,status,path);
    return response.json();
  };
  return {request,stop,base};
}

test('protected authority survives revision, denial, indirect writes and a fresh staged inventory',async t=>{
  const fixture=host(t);
  const {root,git,tmp,report}=fixture;
  const id='business-rule:authority',field='Canonical text',source='src/Features/Accounts/Profile.cs';
  const product='contexture/products/portal';
  const rule=product+'/business-rules/authority.json';
  const feature=product+'/features/authority.json';
  const current=path=>JSON.parse(readFileSync(join(root,path)));
  const save=(path,row)=>writeFileSync(join(root,path),JSON.stringify(row));
  mkdirSync(join(root,product,'business-rules'));
  mkdirSync(join(root,product,'features'),{recursive:true});
  save(feature,entry('feature','authority','Profile recovery','Read reviewed profiles.',[id]));
  save(rule,entry('business-rule','authority','Authority','Only reviewed profiles are authoritative.',
    ['feature:accounts'],{'Protected paths':source}));
  git('add','contexture');git('commit','-qm','synthetic protected starting point');
  const state=process.env.CONTEXTURE_STATE_DIR;
  process.env.CONTEXTURE_STATE_DIR=join(tmp,'private');
  t.after(()=>{if(state===undefined)delete process.env.CONTEXTURE_STATE_DIR;else process.env.CONTEXTURE_STATE_DIR=state});
  const {request,base}=await start(t,fixture);
  const details=()=>request('/protection?id='+encodeURIComponent(id));
  const draft={id,version:1,revision:0,field,value:current(rule).summary,reason:'Fix the profile display.',
    implications:'Keep incoming profiles separate. Run the recovery regression.'};
  const decision={accept:true,email:'reviewer@example.invalid',name:'Synthetic reviewer',confirm:'rule authority protection overwritten',note:'Checked recovery behavior.'};
  assert.equal((await details()).credential_required,true);
  assert.equal((await details()).phrase,decision.confirm);
  assert.deepEqual((await details()).related.map(r=>r.id),['feature:accounts','feature:authority']);
  assert.equal(guard(root,[source])[0].state,'required');
  assert.equal(guard(root,['src/Features'])[0].id,id);
  if(['darwin','win32'].includes(process.platform))assert.equal(guard(root,[source.toLowerCase()])[0].id,id);
  assert.equal(guard(root,null)[0].id,id);
  assert.deepEqual(guard(root,['src/Features/Accounts/Profile.test.js']),[]);
  const original=current(rule);
  save(rule,{...original,fields:{...original.fields,'Protected paths':''}});
  assert.equal(guard(root,[source])[0].id,id);
  git('add',rule);
  assert.equal(check(root).protection[0].id,id);
  save(rule,original);git('add',rule);
  const {revision,implications,...ordinary}=draft;
  await request('/proposals',ordinary,agent,409);
  for(const value of ['../private.txt',source+'\u0085','!'+source])
    await request('/protection',{...draft,field:'Protected paths',value},agent,422);
  const one=await request('/protection',draft,agent);
  const approve={...one,...decision};
  await request('/protection/decide',approve,agent,403);
  // Approving needs the sentence for this very rule. Denying needs a note.
  for(const confirm of ['','rule something-else protection overwritten'])
    await request('/protection/decide',{...approve,confirm},owner,422);
  await request('/protection/decide',{...approve,accept:false,confirm:'',note:' '},owner,422);
  await request('/protection/decide',{...approve,email:''},owner,422);
  assert.equal(existsSync(join(root,'contexture/approvers.json')),false);
  const endpoint=base+'/api/v1/workspaces/example/'+report.worktree+'/portal/context/protection/decide';
  assert.equal((await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(approve)})).status,403);
  await request('/protection',draft,agent,409);
  const two=await request('/protection',{...draft,revision:1,implications:'Include the legacy profile route.'},agent);
  await request('/protection/decide',approve,owner,409);
  await request('/protection/decide',{...two,...decision,accept:false,confirm:''});
  assert.equal((await details()).revisions[0].identity,'Git user email and owner credential');
  assert.equal(guard(root,[source])[0].state,'denied');
  assert.equal(current(rule).version,1);
  const three=await request('/protection',{...draft,revision:2},agent);
  // Work on linked records does not cancel a review. Only the rule's own record does.
  const described=current(feature);
  save(feature,{...described,summary:'Keep recovery API online too.'});
  assert.equal((await details()).revisions[0].stale,false);
  save(feature,described);
  const unchanged=current(rule);
  save(rule,{...unchanged,fields:{...unchanged.fields,'Implemented in':source}});
  assert.equal((await details()).revisions[0].stale,true);
  await request('/protection/decide',{...three,...decision},owner,409);
  save(rule,unchanged);
  const file=join(tmp,'proposal.json');
  writeFileSync(file,JSON.stringify({...draft,revision:3}));
  const cli=(...args)=>JSON.parse(execFileSync(binary,args,{cwd:root,
    env:{...process.env,CONTEXTURE_TOKEN:agent,CONTEXTURE_URL:base}}));
  const {portal,...four}=cli('protect','--input',file);
  assert.match(portal,/section=business-rules&id=business-rule%3Aauthority&review=1/);
  assert.equal(cli('protection','--id',id).revisions[0].revision,4);
  assert.equal((await request('/protection',undefined,agent)).reviews[0].state,'pending');
  writeFileSync(join(root,source),'// bypass attempt');git('add',source);
  assert.equal(check(root).protection[0].state,'pending');
  git('restore','--staged','--worktree',source);
  // Capital letters and extra spaces do not matter, and a note is optional here.
  await request('/protection/decide',{...four,...decision,confirm:'  Rule AUTHORITY  protection overwritten ',note:''});
  await request('/protection/decide',{...four,...decision},owner,409);
  assert.deepEqual((await details()).revisions.map(r=>r.state),['approved','superseded','denied','superseded']);
  const [event]=current(rule).history;
  assert.equal(event.actor,decision.name);
  assert.equal(event.email,decision.email);
  assert.equal(event.identity,'Git user email, typed confirmation and owner credential');
  assert.equal(event.confirmed,'Rule AUTHORITY protection overwritten');
  assert(Date.parse(event.at));
  assert.equal(event.key??event.signature,undefined);
  assert.equal(current(rule).summary,original.summary);
  assert.deepEqual(guard(root,[source]),[]);
  assert.equal(guard(root,[rule])[0].state,'review-only');
  const recovered=current(feature);
  // Updating a linked description is part of finishing the approved work.
  save(feature,{...recovered,summary:'Recovery describes the approved change.'});
  assert.deepEqual(guard(root,[source]),[]);
  save(feature,recovered);
  // A decision counts for the exact rule text and its files until it is committed.
  const stateFile=join(tmp,'private',createHash('sha256').update('/api/v1/workspaces/example/'+report.worktree+'/portal').digest('hex'),'private.json');
  const genuine=readFileSync(stateFile,'utf8');
  assert.equal(JSON.parse(genuine).protections[id].at(-1).expires_at,undefined);
  for(const forge of [row=>{row.accepted_digest='0'.repeat(64)},row=>{row.paths=['src/other.cs']}]){
    const forged=JSON.parse(genuine);
    forge(forged.protections[id].at(-1));
    writeFileSync(stateFile,JSON.stringify(forged));
    assert.equal(guard(root,[source])[0].state,'stale');
  }
  writeFileSync(stateFile,genuine);
  assert.deepEqual(guard(root,[source]),[]);
  writeFileSync(join(root,source),'// reviewed implementation');git('add',source,rule,feature);
  apply({root,staged:true});git('add','contexture');
  const checked=check(root);
  assert.equal(checked.blocked,false,JSON.stringify(checked));
  git('commit','-qm','reviewed synthetic implementation');
  assert.equal(guard(root,[source])[0].state,'stale');
  const five=await request('/protection',{...draft,version:2,revision:4,value:'Reviewed profiles remain the sole authority.'},agent);
  await request('/protection/decide',{...five,...decision});
  assert.equal(current(rule).summary,'Reviewed profiles remain the sole authority.');
  assert.deepEqual(guard(root,[source]),[]);
  const six=await request('/protection',{...draft,version:3,revision:5,field:'Protected paths',value:''},agent);
  await request('/protection/decide',{...six,...decision});
  assert.equal(guard(root,[source])[0].state,'stale');
  git('add',rule);
  assert.equal(check(root).blocked,false);
});

test('local browser approval coordinates two linked rules on the same protected file',async t=>{
  const fixture=host(t);
  const {root,git,tmp,report}=fixture;
  const source='src/Features/Accounts/Profile.cs',dir=join(root,'contexture/products/portal/business-rules');
  mkdirSync(dir);
  const rule=(key,other)=>writeFileSync(join(dir,key+'.json'),JSON.stringify(
    entry('business-rule',key,key,'Keep the API active.',['business-rule:'+other],{'Protected paths':source})));
  rule('route','api');rule('api','route');
  git('add','contexture');git('commit','-qm','synthetic linked protection');
  const state=process.env.CONTEXTURE_STATE_DIR;
  process.env.CONTEXTURE_STATE_DIR=join(tmp,'private');
  t.after(()=>{if(state===undefined)delete process.env.CONTEXTURE_STATE_DIR;else process.env.CONTEXTURE_STATE_DIR=state});
  const {request,base}=await start(t,fixture,{CONTEXTURE_OWNER_TOKEN:''});
  const endpoint=base+'/api/v1/workspaces/example/'+report.worktree+'/portal/context/protection/decide';
  for(const key of ['route','api']){
    const approval=await request('/protection',{id:'business-rule:'+key,field:'Canonical text',value:'Keep the API active.',
      version:1,revision:0,reason:'Hide the navigation link only.',implications:'Test the direct route and API.'},agent);
    const phrase='rule '+key+' protection overwritten';
    const decision={...approval,accept:true,email:'reviewer@example.invalid',confirm:phrase,note:'Checked both entry points.'};
    const body=JSON.stringify(decision);
    const headers={'Content-Type':'application/json'};
    assert.equal((await fetch(endpoint,{method:'POST',headers,body})).status,403);
    headers.Origin=base;
    headers['Sec-Fetch-Site']='same-origin';
    for(const confirm of ['','yes','rule other protection overwritten'])
      assert.equal((await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({...decision,confirm})})).status,422);
    assert.equal((await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({...decision,email:'nobody'})})).status,422);
    assert.equal((await fetch(endpoint,{method:'POST',headers,body})).status,200);
    assert.equal(guard(root,[source]).length,key==='route'?1:0);
  }
  assert.deepEqual(guard(root,[source]),[]);
  // Work has started on the shared file and the index follows it. A decision on
  // the second rule must still count, and unrelated work must not cancel a review.
  writeFileSync(join(root,source),'// first reviewed step');
  apply({root,workingTree:true});
  const again=await request('/protection',{id:'business-rule:api',field:'Canonical text',value:'Keep the API active for partners.',
    version:2,revision:1,reason:'Name the partners.',implications:'Check partner access.'},agent);
  writeFileSync(join(root,'src/Features/Accounts/Profile.test.js'),'// unrelated test work');
  apply({root,workingTree:true});
  assert.equal((await request('/protection?id=business-rule%3Aapi',undefined,agent)).revisions[0].stale,false);
  const headers={'Content-Type':'application/json',Origin:base,'Sec-Fetch-Site':'same-origin'};
  assert.equal((await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({...again,accept:true,
    email:'reviewer@example.invalid',confirm:'rule api protection overwritten',note:'Partners are in scope.'})})).status,200);
  assert.deepEqual(guard(root,[source]),[],'a linked rule changing does not cancel this rule’s own approval');
  git('restore','src/Features/Accounts/Profile.test.js');
  const renewed=await request('/protection',{id:'business-rule:route',field:'Canonical text',value:'Keep the API active.',
    version:2,revision:1,reason:'Confirm against the partner wording.',implications:'Test the direct route and API.'},agent);
  assert.equal((await fetch(endpoint,{method:'POST',headers,body:JSON.stringify({...renewed,accept:true,
    email:'reviewer@example.invalid',confirm:'rule route protection overwritten',note:'Still correct.'})})).status,200);
  assert.deepEqual(guard(root,[source]),[]);
  // The decisions have to follow on from each other, back to the committed rule.
  const stateFile=join(tmp,'private',createHash('sha256').update('/api/v1/workspaces/example/'+report.worktree+'/portal').digest('hex'),'private.json');
  const genuine=readFileSync(stateFile,'utf8'),broken=JSON.parse(genuine);
  broken.protections['business-rule:api'][0].accepted_digest='0'.repeat(64);
  writeFileSync(stateFile,JSON.stringify(broken));
  assert(guard(root,[source]).some(r=>r.id==='business-rule:api'));
  writeFileSync(stateFile,genuine);
  assert.deepEqual(guard(root,[source]),[]);
  writeFileSync(join(root,source),'// hide navigation only');git('add',source);
  apply({root,staged:true});git('add','contexture');
  assert.deepEqual(check(root).protection,[]);
  assert.equal(check(root).blocked,false);
});

test('Git application refreshes only staged source and detects drift',t=>{
  const {root,git}=host(t);
  git('add','contexture');git('commit','-qm','first snapshot');
  assert.equal(check(root).blocked,false);
  writeFileSync(join(root,'src/Features/Accounts/Profile.cs'),'// changed');
  git('add','src/Features/Accounts/Profile.cs');
  assert(check(root).stale.length>0);
  assert.equal(apply({root}).changed,0);
  // The feature comes from reference.json; no placeholder file is written or flagged.
  assert.deepEqual(apply({root,staged:true}).review,[]);
  git('add','contexture');
  assert.equal(check(root).blocked,false);
  git('commit','-qm','second snapshot');
  const reference=load(realpathSync(join(root,'contexture/products/portal')));
  assert.equal(reference.records.find(r=>r.id==='feature:accounts').fields.backend,'src/Features/Accounts/Profile.cs');
  assert.deepEqual(history(root,'portal','accounts'),[]);
  assert.equal(apply({root}).changed,0);
});

test('unlocked owner edits save directly and optional agent suggestions respect the current version',async t=>{
  const fixture=host(t);
  const {root,git}=fixture;
  git('add','contexture');git('commit','-qm','first snapshot');
  const {request,stop}=await start(t,fixture);
  const first=await request();
  const edit={id:'feature:accounts',version:1,field:'Description',value:'Change the profile.',reason:'Clarify the scope.'};
  await request('/edit',edit,agent,403);
  assert.equal((await request('/edit',edit)).version,2);
  await request('/edit',edit,owner,409);
  await request('/create',{key:'access',kind:'business-rule',title:'Profile access',summary:'Members only.',links:['feature:accounts'],reason:'Test fixture'});
  git('add','contexture');
  process.env.CONTEXTURE_STATE_DIR=join(fixture.tmp,'private');
  t.after(()=>{delete process.env.CONTEXTURE_STATE_DIR;});
  assert.equal(check(root).blocked,false);
  // The owner can make more than one reviewed decision before one Git commit.
  const draft={...edit,id:'business-rule:access',field:'Canonical text',value:'Invited members only.'};
  await request('/edit',draft,agent,403);
  assert.equal((await request('/edit',{...draft,value:'Account holders only.'})).version,2);
  await request('/edit',draft,owner,409);
  const proposal=await request('/proposals',{...draft,version:2},agent);
  const other=await request('/proposals',{...draft,version:2,value:'Another decision.'},agent);
  const acceptance={id:proposal.id,accept:true,reason:'Checked the exact wording.'};
  await request('/decide',acceptance,agent,403);
  assert.equal((await request('/decide',acceptance)).state,'accepted');
  await request('/decide',{...acceptance,id:other.id},owner,409);
  await stop();
  // The owner's description makes the feature documented, so coverage changes once.
  apply({root});
  assert.equal(apply({root}).changed,0);
  const restart=await start(t,fixture);
  const book=await restart.request();
  assert.equal(book.records.find(r=>r.id===draft.id).summary,draft.value);
  assert.equal(book.records.find(r=>r.id===edit.id).summary,edit.value);
  assert.equal((await restart.request('/captures/'+first.capture)).records[0].version,1);
  const record=JSON.parse(readFileSync(join(root,'contexture/products/portal/business-rules/access.json')));
  assert.equal(record.history[0].previous,'Account holders only.');
  assert.equal(record.history[1].previous,'Members only.');
  assert.equal(record.version,3);
  git('add','contexture');
  assert.equal(check(root).blocked,false);
  writeFileSync(join(root,'contexture/products/portal/business-rules/access.json'),JSON.stringify({...record,summary:'Unconfirmed'}));
  git('add','contexture');
  assert.deepEqual(check(root).confirmations,[]);
  await restart.stop();
});

test('only an imported locked baseline requires a decision',async t=>{
  const fixture=host(t);
  const {git,root}=fixture;
  const dir=join(root,'contexture/products/portal/business-rules');
  mkdirSync(dir);
  const rule=entry('business-rule','access','Access','Members only.',['feature:accounts'],{'Protected paths':'src/Features/Accounts/Profile.cs'});
  writeFileSync(join(dir,'access.json'),JSON.stringify(rule));
  writeFileSync(join(dir,'guests.json'),JSON.stringify(entry('business-rule','guests','Guests','Visitors welcome.')));
  git('add','contexture');
  process.env.CONTEXTURE_STATE_DIR=join(fixture.tmp,'private');
  t.after(()=>{delete process.env.CONTEXTURE_STATE_DIR;});
  const {request,stop}=await start(t,fixture);
  const {baselines}=await request('/proposals');
  assert.deepEqual(baselines.map(r=>r.id),[rule.id]);
  const [first]=baselines;
  const confirmation={baseline:first.id,digest:first.digest,accept:true,reason:'Verified against the source.'};
  assert.equal(check(root).confirmations.length,1);
  await request('/decide',confirmation,agent,403);
  await request('/decide',{...confirmation,digest:'wrong'},owner,409);
  await request('/decide',confirmation);
  assert.equal(check(root).blocked,false);
  await stop();
});

test('brief lookups keep the reader outcome separate from technical guidance and source status',async t=>{
  const fixture=host(t);
  const path=join(fixture.root,'contexture/products/portal/features/accounts.json');
  const reference=load(realpathSync(join(fixture.root,'contexture/products/portal')));
  const {generated,...record}=reference.records.find(r=>r.id==='feature:accounts');
  mkdirSync(join(fixture.root,'contexture/products/portal/features'),{recursive:true});
  record.summary='Members can update their profiles.';
  Object.assign(record.fields,{'Agent context':'Check the profile write guard.','Review status':'Pending review',
    'Workbook status':'Proposed','Source reconciliation':'Check the changed rule.'});
  writeFileSync(path,JSON.stringify(record));
  const {request}=await start(t,fixture);
  const brief=await request('/lookup',{id:record.id,brief:true},agent);
  assert.equal(brief.outcome,record.summary);
  assert.equal(brief.agent_context,record.fields['Agent context']);
  assert.equal(brief.review_status,'Pending review');
  assert.equal(brief.workbook_status,'Proposed');
  assert.equal(brief.source_reconciliation,'Check the changed rule.');
});

test('agent memory is scoped, versioned and reversible on unlocked rules',async t=>{
  const fixture=host(t);
  const {request,base}=await start(t,fixture);
  const before=(await request()).records.find(r=>r.id==='feature:accounts');
  const memory={id:before.id,field:'Agent context',version:before.version,value:'Check the invitation expiry guard.',reason:'Trace the rejected path.'};
  const lookup=id=>request('/lookup',{id,brief:true},agent);
  await request('/edit',memory,agent,403);
  await request('/edit',{...memory,reason:''},owner,422);
  await request('/edit',memory);
  await request('/edit',memory,owner,409);
  const brief=await lookup(memory.id);
  assert.equal(brief.agent_context,memory.value);
  assert.equal(brief.outcome,before.summary);
  const preview=base+'/api/v1/preview/workspaces/example/'+fixture.report.worktree+'/portal/context';
  for(const suffix of ['','/captures/'+brief.capture,'/search?q=expiry']){
    const res=await fetch(preview+suffix);
    assert.equal(res.status,200);
    const payload=await res.json();
    assert.ok(!JSON.stringify(payload).includes(memory.value));
    if(suffix.startsWith('/search'))assert.deepEqual(payload,[]);
  }
  const stored=JSON.parse(readFileSync(join(fixture.root,'contexture/products/portal/features/accounts.json')));
  assert.equal(stored.history[0].reason,memory.reason);
  assert.deepEqual(stored.evidence,before.evidence);
  assert.equal(stored.fields['Agent context'],memory.value);
  await request('/edit',{...memory,version:stored.version,value:''});
  assert.equal((await lookup(memory.id)).agent_context,null);
  assert.equal((await request('/lookup',{id:memory.id,brief:true,capture:brief.capture},agent)).agent_context,memory.value);
  const rule=await request('/create',{kind:'business-rule',key:'invite',title:'Invitation',summary:'Only invited members.',reason:'Fixture'});
  const draft={...memory,id:rule.id,version:1};
  assert.equal((await lookup(rule.id)).agent_context,null);
  await request('/edit',draft);
  assert.equal((await lookup(rule.id)).agent_context,memory.value);
  assert.equal((await lookup(rule.id)).outcome,'Only invited members.');
});

test('a deferred feature change opens from Work, its feature and the grouped to-do list', {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const fixture=host(t);
  const {root,tmp,report}=fixture;
  const manifest=join(root,'contexture/manifest.json');
  writeFileSync(manifest,JSON.stringify({...JSON.parse(readFileSync(manifest)),agent:{enabled:true}}));
  const {base}=await start(t,fixture);
  const action=(...args)=>JSON.parse(execFileSync(process.execPath,
    [resolve('plugins/contexture/skills/contexture-maintain/scripts/agent.mjs'),...args],
    {cwd:root,env:{...process.env,XDG_CONFIG_HOME:tmp,CONTEXTURE_PORT:new URL(base).port}}));
  action('enable');
  const item=action('todo','--product','portal','--feature','feature:accounts','--title','Offer profile export',
    '--summary','Let members download a copy of their profile.');
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const scope={repo:'example',worktree:report.worktree,product:'portal'};
  const open=(view,section,id)=>page.goto(base+'/#'+view+'?'+new URLSearchParams({...scope,section,...(id?{id}:{})}));
  await page.goto(item.portal);
  await page.getByRole('heading',{name:'Offer profile export'}).waitFor();
  await open('guide','features','feature:accounts');
  await page.getByRole('heading',{name:'To-dos (1)'}).waitFor();
  await page.getByRole('button',{name:/Offer profile export/}).first().click();
  await page.getByRole('heading',{name:'Offer profile export'}).waitFor();
  await open('atlas','features','feature:accounts');
  await page.getByRole('heading',{name:'To-dos (1)'}).waitFor();
  await page.getByText('Offer profile export',{exact:true}).first().waitFor();
  await open('atlas','work');
  await page.getByRole('button',{name:'To-dos by feature'}).click();
  await page.locator('.hb-area h2').filter({hasText:/Accounts.*\(1\)/i}).waitFor();
  assert.deepEqual(errors,[]);
});

test('owner manages agent memory in the hosted portal', {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const fixture=host(t);
  const {base,request}=await start(t,fixture);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text())});
  page.setDefaultTimeout(5000);
  const scope={repo:'example',worktree:fixture.report.worktree,product:'portal'};
  await page.goto(base+'/#handbook?'+new URLSearchParams({...scope,section:'features'})).catch(()=>{throw Error('Failed to open the local fixture')});
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  assert.equal(await page.getByLabel('Local access token').count(),0);
  await page.getByRole('navigation',{name:'Product sections'}).waitFor();
  await page.getByText('Work and maintenance',{exact:true}).click(); await click('Agent memory');
  assert.equal(new URL(page.url()).hash.split('?')[0],'#guide');
  await page.getByRole('searchbox',{name:'Find a record or memory'}).fill('feature:accounts');
  const note='Check invitations before saving.';
  async function save(button,content){
    await click(button);
    if(content)await page.getByLabel('Agent context',{exact:true}).fill(content);
    await page.getByLabel('Reason for the change').fill('Reviewed the release fixture.');
    await click('Review diff');
    await click('Save change');
    await page.getByRole('dialog').waitFor({state:'hidden'});
  }
  await save('Add memory',note);
  await page.locator('.memory-text').filter({hasText:note}).waitFor();
  const json=JSON.parse(await page.locator('.memory-record pre').textContent());
  assert.equal(json.agent_context,note);
  assert.equal(json.id,'feature:accounts');
  assert.deepEqual(json,await request('/lookup',{id:json.id,brief:true,capture:json.capture},owner));
  await request('/lookup',{id:json.id,brief:true,capture:json.capture},agent,404);
  await page.getByLabel('JSON view').selectOption('record');
  const full=JSON.parse(await page.locator('.memory-record pre').textContent());
  assert.equal(full.fields['Agent context'],note);
  assert.equal(full.history.at(-1).field,'Agent context');
  await save('Clear memory');
  await page.getByText('Memory history (2)').click();
  await page.getByText('Restore previous value').first().click();
  await page.getByLabel('Reason for the change').fill('Restore reviewed guidance.');
  await click('Review diff');
  await click('Save change');
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.locator('.memory-text').filter({hasText:note}).waitFor();
  assert.equal((await request('/lookup',{id:json.id,brief:true},agent)).agent_context,note);
  assert.deepEqual(errors,[]);
});

test('P08.1 current task brief agrees across the agent HTTP, CLI and MCP surfaces', {timeout:12000},async t=>{
  const fixture=host(t);
  const {base,request}=await start(t,fixture);
  const workspace={repo:'example',product:'portal',worktree:fixture.report.worktree};
  const lookup={id:'feature:accounts',objective:'plan'};
  const expected=await request('/lookup',lookup,agent);
  const env={CONTEXTURE_URL:base,CONTEXTURE_TOKEN:agent};
  const cmd=(args,token=agent)=>JSON.parse(execFileSync(binary,[...args,'--root',fixture.root],{env:{...env,CONTEXTURE_TOKEN:token}}));
  assert.deepEqual(cmd(['context','--id',lookup.id,'--objective',lookup.objective]),expected);
  assert.deepEqual(cmd(['agent-tasks'],owner),await request('/tasks'));
  const {createInterface}=await import('node:readline');
  // A client may start the connection in another checkout. The requested worktree selects its registered port.
  const elsewhere=realpathSync(mkdtempSync(join(tmpdir(),'contexture-elsewhere-')));
  t.after(()=>rmSync(elsewhere,{recursive:true,force:true}));
  const ports=join(elsewhere,'contexture/ports');
  mkdirSync(ports,{recursive:true});
  writeFileSync(join(ports,workspace.worktree.replace(/^local-/,'')),new URL(base).port+'\n');
  for(const [cwd,settings] of [[fixture.root,env],[elsewhere,{CONTEXTURE_TOKEN:agent,XDG_CONFIG_HOME:elsewhere}]]){
  const proc=spawn(binary,['mcp'],{cwd,env:settings});
  t.after(()=>proc.kill());
  const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  const send=async(method,params,id)=>{
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n');
    if(id===undefined)return;
    const {value}=await lines.next();
    assert.ok(value,'MCP closed before replying');
    const data=JSON.parse(value);
    assert.equal(data.id,id);
    assert.ok(!data.error,JSON.stringify(data.error));
    return data.result;
  };
  await send('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'fixture',version:'1'}},1);
  await send('notifications/initialized',{});
  const result=await send('tools/call',{name:'get_product_context',arguments:{workspace,lookup}},2);
  assert.deepEqual(result.structuredContent,expected);
  const plan=await send('tools/call',{name:'get_documentation_plan',arguments:workspace},3);
  assert.ok(!plan.isError,JSON.stringify(plan));
  }
});

function fixtureRecord(root, row) {
  const dir = join(root, 'contexture/products/portal', row.kind + 's');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, row.key + '.json'), JSON.stringify(row));
  return row;
}

test('P08 reader captures exclude private identifiers and inactive guidance across edits and saved history', async (t) => {
  const fixture = host(t);
  const put = (row) => fixtureRecord(fixture.root, row);
  const hidden = put(entry('note', 'private-sentinel', 'Private note', 'Private text', [], { Access: 'Owner' }));
  const source = put(entry('note', 'owner-source', 'Private source', 'Secret code', [], { 'Source access': 'OWNER' }));
  const instruction = (key, Lifecycle) =>
    put(entry('agent-rule', key, key, 'Instruction ' + key, [], { Lifecycle, 'Applies when': 'Every request' }));
  const current = instruction('public-rule', 'Active');
  const draft = instruction('draft-sentinel', 'Draft');
  const retired = instruction('retired-sentinel', 'Retired');
  put(entry('agent-rule', 'workbook-draft-sentinel', 'Imported guidance', 'Pending', [],
    { Status: 'Draft · Approved', 'Applies when': 'Every request' }));
  const record = entry('feature', 'privacy', 'See ' + hidden.id, 'Ask ' + source.id,
    [hidden.id, current.id, draft.id, retired.id], {
      'Agent context': 'Review ' + source.id,
      'Source excerpts': JSON.stringify([{ title: hidden.id }]),
      'Behavior scenarios': JSON.stringify([{ id: 'visible-case' }, { id: 'other', scope: [source.id] }]),
      'Reference snapshot': JSON.stringify({ [hidden.id]: 'opaque' }),
      'Escaped reference': JSON.stringify({ ref: hidden.id }).replace('note:', 'note\\u003a'),
    });
  record.evidence = [{ path: 'safe.cs' }, { nested: [{ [hidden.id]: 'anchor' }] }];
  record.feature = { target: source.id };
  record.history.push({ field: 'Title', previous: draft.id, value: 'updated' });
  put(record);
  const { request } = await start(t, fixture);
  const read = () => request('', undefined, agent);
  const lookup = (input) => request('/lookup', input, agent);
  const clean = (value) =>
    assert.doesNotMatch(JSON.stringify(value), /private-sentinel|owner-source|draft-sentinel|retired-sentinel|private text|secret code/i);
  const book = await read();
  clean(book);
  const raw = await request();
  assert.notEqual(raw.capture, book.capture);
  assert.ok(raw.records.some((r) => r.id === hidden.id));
  const visible = book.records.find((r) => r.id === record.id);
  assert.deepEqual(visible.links, [current.id]);
  assert.deepEqual(visible.evidence, [{ path: 'safe.cs' }]);
  assert.equal(visible.fields['Related records'], current.id);
  assert.deepEqual(visible.history, []);
  const brief = await lookup({ id: record.id, brief: true });
  clean(brief);
  assert.equal(brief.capture, book.capture);
  assert.deepEqual(brief.applicable_instructions.map((r) => r.id), [current.id]);
  for (const credential of [owner, agent]) {
    const trigger = await request('/lookup', { trigger: 'Plan' }, credential);
    assert.deepEqual(trigger.guidance.map((r) => r.id), [current.id]);
  }
  assert.deepEqual((await lookup({ tests: true, id: record.id })).cases, [{ id: 'visible-case' }]);
  clean(await lookup({ id: record.id }));
  clean(await request('/search?q=sentinel&source=true', undefined, agent));
  await request('/captures/' + raw.capture, undefined, agent, 404);
  await request('/captures/' + book.capture, undefined, owner, 404);
  await request('/lookup', { id: hidden.id }, agent, 404);
  await request('/lookup', { id: draft.id, brief: true }, agent, 404);
  await request('/lookup', { id: draft.id, objective: 'plan' }, agent, 404);
  await request('/lookup', { id: draft.id, brief: true }, owner, 404);
  await request('/lookup', { id: record.id, excerpt: 0 }, agent, 404);
  const change = { version: 1, field: 'Description', reason: 'Fixture edit' };
  await request('/proposals', { ...change, id: record.id, value: hidden.id });
  clean(await request('/proposals', undefined, agent));
  await request('/edit', { ...change, id: hidden.id, value: 'Changed private note' });
  assert.notEqual((await request()).capture, raw.capture);
  assert.deepEqual(await read(), book);
  await request('/edit', { ...change, id: record.id, value: 'A visible revision.' });
  assert.notEqual((await read()).capture, book.capture);
  assert.deepEqual(await request('/captures/' + book.capture, undefined, agent), book);
  current.fields.Access = 'owner';
  put(current);
  const archived = await request('/captures/' + book.capture, undefined, agent);
  clean(archived);
  assert.doesNotMatch(JSON.stringify(archived), /public-rule/);
  await request('/captures/' + raw.capture, undefined, agent, 404);
  await request('/captures/' + book.capture, undefined, owner, 404);
  assert.deepEqual(await request('/captures/' + raw.capture), raw);
});

test('P04 current tests and briefs combine scoped Studio criteria and authored obligations without replaying live proof into history', async (t) => {
  const fixture = host(t);
  const put = (row) => fixtureRecord(fixture.root, row);
  const feature = 'feature:checkout', rule = 'business-rule:contact';
  const scenarioSpec = { id: 'checkout-form', scope: [rule], target: 'form', level: 'UI', state: 'ready' };
  put(entry('feature', 'checkout', 'Checkout', 'Save a checkout.', [], { 'Behavior scenarios': JSON.stringify([scenarioSpec]) }));
  put(entry('business-rule', 'contact', 'Missing contact', 'Do not send.', [feature]));
  const path = JSON.parse(readFileSync(join(fixture.root, 'contexture/products/portal/tests.json')))[0].path;
  const mapped = { setup: 'Fixture', path, line: 1, end: 1, assertion: 'assert(checked)' };
  const criteria = [
    { ...mapped, key: 'save', then: 'Saved', level: 'Integration' },
    { ...mapped, key: 'queue', then: 'No email queued', level: 'Unit' },
    { key: 'warning', then: 'Warning visible', level: 'Browser', path },
  ];
  const scenario = (key, fields) => put(entry('test', key, key, 'Check the outcome.', [rule],
    { Criteria: JSON.stringify(criteria), ...fields }));
  const current = scenario('contact', {});
  scenario('owner-only', { Access: 'owner' });
  scenario('draft-only', { Lifecycle: 'Draft' });
  scenario('retired-only', { Lifecycle: 'Retired' });
  const runner = randomBytes(32).toString('hex');
  const { request } = await start(t, fixture, {
    CONTEXTURE_CASE_SCOPE: 'example/' + fixture.report.worktree + '/portal',
    CONTEXTURE_RUNNER_TOKEN: runner,
  });
  const tests = (q = {}, token = agent) => request('/lookup', { tests: true, ...q }, token);
  const { capture } = await request('', undefined, agent);
  assert.equal((await tests({ id: feature, state: 'not run' })).applicable_recorded, 2);
  const { revision, fingerprint } = await request('/studio');
  await request('/studio/runs', {
    id: 'lookup-run', test: current.id, version: 1, revision, fingerprint, suite: 'Checkout',
    input: 'fixture', environment: 'local', observed_at: new Date(Date.now() - 60000).toISOString(), evidence: 'receipt',
    results: [
      { criterion: 'save', status: 'passed', actual: 'Saved' },
      { criterion: 'queue', status: 'failed', actual: 'Unexpected email' },
    ],
  }, runner);
  for (const id of [feature, rule, current.id]) {
    const response = await tests({ id });
    const studio = response.cases.filter((r) => r.source === 'studio');
    assert.equal(response.applicable_recorded, id === current.id ? 3 : 4);
    assert.deepEqual(studio.map((r) => [r.criterion, r.status, r.mapped]), [
      ['queue', 'failed', true], ['save', 'passed', true], ['warning', 'missing', false],
    ]);
    assert.equal(studio[0].last_failure, 'lookup-run');
    const brief = await request('/lookup', { id, brief: true }, agent);
    assert.equal(brief.criterion_count, 3);
    assert.deepEqual(brief.evidence.map((r) => r.status), ['passed', 'failed', 'missing']);
    assert.doesNotMatch(JSON.stringify(response), /owner-only|draft-only|retired-only/);
    assert.deepEqual((await tests({ id, capture })).cases, id === current.id ? [] : [scenarioSpec]);
  }
  assert.equal((await tests()).applicable_recorded, 4);
  assert.equal((await tests({ id: feature }, owner)).applicable_recorded, 7);
  assert.deepEqual((await tests({ id: rule, state: 'ready', level: 'UI', target: 'form' })).cases, [scenarioSpec]);
  assert.equal((await tests({ target: feature, state: 'failed', level: 'unit' })).cases[0].criterion, 'queue');
  assert.equal((await tests({ id: feature, target: rule, state: 'failed' })).applicable_recorded, 1);
  assert.equal((await tests({ id: feature, target: 'feature:accounts' })).applicable_recorded, 0);
  assert.equal((await tests({ id: 'test:owner-only' })).applicable_recorded, 0);
  assert.equal((await tests({ id: rule, offset: 3 })).cases.length, 1);
  await request('/edit', { id: current.id, version: 1, field: 'Description', value: 'Changed case', reason: 'Fixture' });
  assert.equal((await tests({ id: feature, state: 'stale' })).applicable_recorded, 2);
  assert.deepEqual((await tests({ id: feature, capture })).cases, [scenarioSpec]);
});

test('the service and npm CLI report the same major.minor release as the guide',()=>{
  const release=JSON.parse(readFileSync('manifest.json','utf8')).version;
  assert.match(release,/^\d+\.\d+$/);
  for(const [program,...args] of [[binary],[process.execPath,'distribution/cli/cli.mjs']]){
    const output=execFileSync(program,[...args,'--version'],{encoding:'utf8'}).trim();
    assert.equal(output,'contexture '+release);
  }
  const cargo=readFileSync('Cargo.toml','utf8').match(/^version = "([^"]+)"/m)[1];
  assert.equal(cargo,release+'.0');
  const lock=readFileSync('Cargo.lock','utf8').match(/name = "contexture"\nversion = "([^"]+)"/)[1];
  for(const client of ['claude','codex']){
    assert.equal(JSON.parse(readFileSync('plugins/contexture/.'+client+'-plugin/plugin.json','utf8')).version,cargo);
  }
  assert.equal(lock,cargo);
});

test('reference.json records merge at read time and are never written back',async t=>{
  const fixture=host(t);
  const {root,report}=fixture;
  const dir=join(root,'contexture/products/portal');
  const generated=(kind,key,title,summary,fields,links=[],editable=[])=>({id:kind+':'+key,kind,key,title,summary,
    source:kind==='business-rule'?'Rule page':'Source map',row:0,links,fields:{Title:title,...fields},editable,
    title_field:'Title',summary_field:kind==='business-rule'?'Canonical text':'Description',version:1,history:[],generated:true});
  const rule=generated('business-rule','acc-001','Members see their own profile','Only members see their profile.',
    {'Rule ID':'ACC-001','Canonical text':'Only members see their profile.','Canonical source':'docs/accounts.html#ACC-001',
     'Implemented in':'src/Features/Accounts/Profile.cs'},['feature:accounts']);
  const billing=generated('feature','billing','Billing','Not documented yet.',
    {Description:'Not documented yet.','Documentation status':'Undocumented',frontend:'src/Features/Billing/Invoice.cshtml'},[],['Title','Description']);
  const screen=generated('screen','profile','Profile page','Shows the member profile.',
    {Description:'Shows the member profile.',Route:'/:tenant/Accounts/Profile?view=:tab',Files:'src/Features/Accounts/Profile.cshtml'},
    ['feature:accounts','business-rule:acc-001']);
  mkdirSync(join(dir,'business-rules'));
  writeFileSync(join(dir,'business-rules/old.json'),JSON.stringify(entry('business-rule','old','Old wording','Members only.',[],
    {'Rule ID':'ACC-002','Where the product differs':'The code also lets guests in.'})));
  const coverage={features:{documented:1,undocumented:1},rules:{total:2,implemented:1,tested:0},screens:{total:1,described:1,withRules:1},undocumented:['feature:billing']};
  const reference={format:'contexture-reference/1',repo:'example',product:'portal',pages:[],records:[billing,rule,screen],
    links:{'business-rule:old':['feature:accounts']},
    drift:[{id:'business-rule:old',rule:'ACC-002',source:'docs/accounts.html#ACC-002',text:'Members and guests.'}],coverage};
  writeFileSync(join(dir,'reference.json'),JSON.stringify(reference));
  const {request,base}=await start(t,fixture);
  const book=await request();
  assert.deepEqual(['business-rule:acc-001','feature:billing','screen:profile'].map(id=>book.records.some(r=>r.id===id)),[true,true,true]);
  assert.ok(book.records.find(r=>r.id==='business-rule:old').links.includes('feature:accounts'));
  // An older guide holds all of it in one file. The next refresh saves the same in small ones.
  store(realpathSync(dir),reference,(file,head)=>{writeFileSync(file,JSON.stringify(head));return 1});
  assert.equal(JSON.parse(readFileSync(join(dir,'reference.json'))).records,undefined);
  assert.deepEqual((await request()).records,book.records);
  const plan=await fetch(base+'/api/v1/workspaces/example/'+report.worktree+'/portal/plan',{headers:{Authorization:'Bearer '+owner}}).then(r=>r.json());
  assert.deepEqual(plan.reference.coverage,coverage);
  assert.equal(plan.reference.drift[0].title,'Old wording');
  const search=q=>request('/search?q='+encodeURIComponent(q));
  assert.equal((await search('ACC-001'))[0].reason,'Exact Rule ID');
  assert.equal((await search('src/Features/Accounts/Profile.cs'))[0].id,'business-rule:acc-001');
  assert.equal((await search('/acme/Accounts/Profile?view=info'))[0].id,'screen:profile');
  assert.equal((await search('billing invoices')).at(-1).id,'feature:billing');
  const differences=(await request('/cases')).differences;
  assert.deepEqual(differences.map(d=>d.kind).sort(),['differs','drift']);
  assert.match(differences.find(d=>d.kind==='differs').sentence,/guests/);
  // A generated rule's wording belongs to its page.
  const ruleEdit={id:rule.id,version:1,field:'Canonical text',value:'Changed.',reason:'Try'};
  assert.match((await request('/proposals',ruleEdit,agent,422)).message,/docs\/accounts\.html#ACC-001/);
  // Editing a generated feature makes an authored file without file lists.
  assert.equal((await request('/edit',{id:billing.id,version:1,field:'Description',value:'Invoices for members.',reason:'Describe'})).version,2);
  const written=JSON.parse(readFileSync(join(dir,'features/billing.json'),'utf8'));
  assert.equal(written.generated,undefined);
  assert.equal(written.fields.frontend,undefined);
  assert.equal(written.fields.Description,'Invoices for members.');
  const merged=(await request()).records.find(r=>r.id===billing.id);
  assert.equal(merged.fields.frontend,billing.fields.frontend);
  assert.equal(merged.version,2);
  assert.throws(()=>readFileSync(join(dir,'screens/profile.json')));
  assert.throws(()=>readFileSync(join(dir,'business-rules/acc-001.json')));
  // Another edit of an authored record keeps read-time links out of its file.
  assert.ok(!JSON.parse(readFileSync(join(dir,'business-rules/old.json'),'utf8')).links.includes('feature:accounts'));
  writeFileSync(join(dir,'reference.json'),JSON.stringify({...reference,product:'other'}));
  assert.match((await request('',undefined,owner,422)).message,/reference\.json cannot be used: it belongs to another/);
  writeFileSync(join(dir,'reference.json'),'{"format":');
  assert.match((await request('',undefined,owner,409)).message,/refresh is in progress/);
});

test('product map to protected review, revision, denial and exact browser approval', {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const fixture=host(t);
  writeFileSync(join(fixture.root,'src/Features/Accounts/Profile.test.js'),`test('public display hides private notes', () => {
    assert.equal(profile.visible, true);
    assert.equal(profile.showNotes, false);
  });`);
  apply({root:fixture.root,workingTree:true});
  const dir=join(fixture.root,'contexture/products/portal');
  const save=(folder,row)=>{
    mkdirSync(join(dir,folder),{recursive:true});
    writeFileSync(join(dir,folder,row.key+'.json'),JSON.stringify(row));
  };
  const id='business-rule:notice';
  const original='Buyers must give at least 24 hours of notice to schedule a visit.';
  const value=original.replace('24','12');
  save('business-rules',entry('business-rule','notice','Minimum notice for a showing',original,
    ['feature:visits'],{'Protected paths':'src/Features/Accounts/Profile.cs'}));
  for(const [key,area,title] of [['visits','Showings','Schedule a visit'],['listings','Search','Find a property']]){
    save('features',entry('feature',key,title,'A buyer can '+title.toLowerCase()+'.',['operation:'+key]));
    save('operations',entry('operation',key,title,'Compare properties and choose a visit.',[id],{'Business area':area}));
  }
  const {base,request}=await start(t,fixture);
  const draft={id,version:1,revision:0,field:'Canonical text',value,reason:'Allow more same-day visits.',
    implications:'Check both booking and rescheduling. Keep existing appointments.'};
  await request('/protection',draft,agent);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  const capture=async file=>{
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(process.env.CONTEXTURE_SCREENSHOT_DIR) {
      mkdirSync(process.env.CONTEXTURE_SCREENSHOT_DIR,{recursive:true});
      await page.screenshot({path:join(process.env.CONTEXTURE_SCREENSHOT_DIR,file+'.png')});
    }
  };
  const checkLockStyle=async locked=>{
    const lock=page.locator('.pr-lock');
    const ink=locked?'rgb(9, 97, 70)':'rgb(134, 83, 17)';
    const fill=locked?'rgb(219, 246, 237)':'rgb(255, 243, 214)';
    await lock.hover();
    const colors=await lock.evaluate(b=>[getComputedStyle(b).backgroundColor,
      ...[b,b.querySelector('strong'),b.querySelector('svg'),b.querySelector('.pr-lock-action')].map(e=>getComputedStyle(e).color)]);
    assert.deepEqual(colors,[fill,ink,ink,ink,ink]);
    await page.mouse.move(0,0);
    assert.equal(await lock.evaluate(b=>getComputedStyle(b).backgroundColor),fill);
  };
  const go=async(section,extras={})=>page.goto(base+'/#guide?'+new URLSearchParams({
    repo:'example',worktree:fixture.report.worktree,product:'portal',section,...extras,
  }));
  await go('map');
  await page.locator('.map-lines path').first().waitFor();
  assert(await page.locator('.map-arc').count()>=2);
  await capture('map');
  await page.getByLabel('Find a record on the map').fill('Minimum notice');
  await page.getByRole('button',{name:/Minimum notice/}).click();
  await click('Open record');
  await page.locator('.pr-subnav .nav-count:visible').filter({hasText:/^1$/}).first().waitFor();
  await page.getByRole('button',{name:'Unlock',exact:true}).waitFor();
  await checkLockStyle(true);
  await click('Review');
  const approve=page.getByRole('button',{name:'Approve change',exact:true});
  await approve.waitFor();
  assert.equal(await approve.isEnabled(),true);
  assert.match(page.url(),/review=1/);
  await page.reload();
  await page.getByText('Allow more same-day visits.').waitFor();
  assert.equal(await page.locator('.pr-inline details').count(),0);
  assert.doesNotMatch(await page.locator('.pr-inline').innerText(),/Profile.cs|Fingerprint/);
  await click('View exact changes and evidence');
  assert.equal(await page.locator('.pr-compare del').textContent(),'24');
  assert.equal(await page.locator('.pr-compare ins').textContent(),'12');
  await click('Done');
  await capture('review');
  await click('Revise proposal');
  const effects=page.getByRole('textbox',{name:'Implications and checks'});
  assert.equal(await effects.inputValue(),draft.implications);
  await effects.fill('Also check the exact 12-hour boundary.');
  await click('Submit for review');
  await page.getByText('Revision 2',{exact:true}).waitFor();
  await click('History');
  await page.getByText('Superseded').waitFor();
  await click('Review');
  const decide=async accept=>{
    await decideInPage(page,accept,{email:'fixture@example.invalid',note:'Synthetic decision for this revision.',owner});
    await page.getByText((accept?'Approved':'Denied')+' by fixture@example.invalid').first().waitFor();
  };
  await decide(false);
  await page.locator('.pr-subnav .nav-count:visible').filter({hasText:/^0$/}).first().waitFor();
  assert.equal((await request('/protection?id='+id)).revisions[0].state,'denied');
  await request('/protection',{...draft,revision:2},agent);
  await page.setViewportSize({width:390,height:844});
  await go('reviews');
  await page.getByRole('button',{name:/Minimum notice.*Needs review/}).click();
  await page.getByText('Revision 3',{exact:true}).waitFor();
  await capture('review-mobile');
  await decide(true);
  await click('Rule');
  await page.getByText(value,{exact:true}).first().waitFor();
  await request('/protection',{...draft,version:2,revision:3,value:original},agent);
  await click('Review');
  await page.getByRole('button',{name:'Reload',exact:true}).click();
  await page.getByText('Revision 4',{exact:true}).waitFor();
  await click('Unlock');
  await page.getByRole('button',{name:'Lock',exact:true}).waitFor();
  await page.getByText('No approval needed',{exact:true}).waitFor();
  assert.equal(await approve.count(),0);
  await checkLockStyle(false);
  await capture('rule-unlocked');
  assert.equal(await page.getByLabel(/protection overwritten/).count(),0);
  assert.equal((await request('/protection?id='+id)).revisions[0].state,'superseded');
  await page.reload();
  await page.getByText('No approval needed',{exact:true}).waitFor();
  await click('History');
  await page.getByText('Rule unlocked',{exact:true}).waitFor();
  await click('Rule');
  await click('Edit rule');
  const edit=page.getByRole('dialog');
  await edit.getByLabel('Canonical text').fill('Allow same-day visits.');
  await edit.locator('textarea').last().fill('The showing desk now offers same-day appointments.');
  await click('Review diff');
  await click('Save change');
  await edit.waitFor({state:'hidden'});
  await page.locator('.hb-wording-full').filter({hasText:'Allow same-day visits.'}).waitFor();
  const lockedResponse=page.waitForResponse(r=>r.url().endsWith('/context/rule-lock'));
  await click('Lock');
  const savedLock=await lockedResponse;
  assert.ok(savedLock.ok(),await savedLock.text());
  await page.getByRole('button',{name:'Unlock',exact:true}).waitFor();
  await checkLockStyle(true);
  await click('History');
  await page.getByText('Rule locked',{exact:true}).waitFor();
  await click('Review');
  await page.getByRole('button',{name:'Propose change',exact:true}).waitFor();
  assert.equal(await approve.count(),0);
  await go('map');
  await page.locator('.map-lines path').first().waitFor();
  await capture('map-mobile');
  await go('tests');
  await page.locator('.hb-rows').getByRole('button',{name:/public display/}).click();
  const explanation=page.getByRole('region',{name:'Test explanation'});
  await explanation.getByText('Static source review').waitFor();
  assert.equal(await explanation.locator('li').count(),2);
  await explanation.getByText('Line 2').waitFor();
  await explanation.getByText('Line 3').waitFor();
  await explanation.getByText('Failure means').waitFor();
  await explanation.getByText('Limits').waitFor();
  await explanation.getByText('Execution').waitFor();
  await capture('test-mobile');
  const docs=page.getByRole('link',{name:/^Documentation/});
  const version=JSON.parse(readFileSync('manifest.json')).version;
  const checkNavigation=async()=>{
    assert.equal(await docs.getAttribute('href'),'https://contexture.tools/v/'+version+'/guides/');
    assert.equal(await docs.getAttribute('target'),'_blank');
    assert.match(await docs.getAttribute('rel'),/noreferrer/);
    assert.equal(await page.locator('.sidebar .brand:visible').last().getAttribute('href'),'/');
  };
  await click('Menu');
  await checkNavigation();
  await page.getByRole('dialog').getByRole('link',{name:'Contexture home'}).click();
  await page.locator('.map-lines path').first().waitFor();
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('section'),'map');
  await page.setViewportSize({width:1440,height:900});
  await go('tests');
  await page.locator('.hb-rows').getByRole('button',{name:/public display/}).click();
  await page.getByRole('region',{name:'Test explanation'}).waitFor();
  await capture('test');
  await checkNavigation();
  await page.getByRole('link',{name:'Contexture home'}).locator('img').click();
  await page.locator('.map-lines path').first().waitFor();
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('section'),'map');

  assert.deepEqual(errors,[]);
  assert.deepEqual(await page.evaluate(()=>[Object.keys(localStorage),sessionStorage.length]),[['contexture.person'],0],'Only the remembered Git email is kept');
});

test('owners can lock a written rule without signing a decision, preserving evidence and prior proposals',async t=>{
  const fixture=host(t);
  const {root,tmp,git}=fixture;
  const dir='contexture/products/portal',name=dir+'/business-rules/access.json';
  mkdirSync(join(root,dir,'business-rules'));
  const rule=entry('business-rule','access','Access','Members only.',['feature:accounts']);
  writeFileSync(join(root,name),JSON.stringify(rule));
  git('remote','add','origin','git@github.com:Example/Store.git');
  git('add','contexture');git('commit','-qm','original rule');
  const published=git('rev-parse','HEAD').toString().trim();
  git('update-ref','refs/remotes/origin/main',published);
  git('symbolic-ref','refs/remotes/origin/HEAD','refs/remotes/origin/main');
  git('commit','--allow-empty','-qm','unrelated work');
  const state=process.env.CONTEXTURE_STATE_DIR;
  process.env.CONTEXTURE_STATE_DIR=join(tmp,'private');
  t.after(()=>{if(state===undefined)delete process.env.CONTEXTURE_STATE_DIR;else process.env.CONTEXTURE_STATE_DIR=state});
  const {request}=await start(t,fixture);
  const read=async()=>(await request()).records.find(r=>r.id===rule.id);
  await read();
  apply({root});
  assert.equal((await read()).beforeCommit,'https://github.com/Example/Store/commit/'+published);
  const toggle={id:rule.id,version:1,locked:true};
  const draft={id:rule.id,version:1,field:'Canonical text',value:'Members and guests.',reason:'Guest passes.'};
  const proposal=await request('/proposals',draft,agent);
  await request('/rule-lock',toggle,agent,403);
  await request('/rule-lock',{...toggle,id:'feature:accounts'},owner,409);
  await request('/rule-lock',toggle);
  await request('/rule-lock',toggle,owner,409);
  await request('/proposals',draft,agent,409);
  const decision={id:proposal.id,accept:true,reason:'Confirm guest access.'};
  await request('/decide',decision,owner,409);
  assert.equal((await read()).ruleLock.locked,true);
  // The lock is the rule's own field, with a line in its history. Nothing else changed.
  const locked=JSON.parse(readFileSync(join(root,name)));
  const [first]=locked.history;
  assert.deepEqual({...first,at:null},{field:'Locked',previous:'',value:'yes',reason:'Locked in Contexture.',actor:'Local owner',at:null});
  assert.deepEqual({...locked,version:1,history:locked.history.slice(1),fields:{...locked.fields,Locked:undefined}},
    {...rule,fields:{...rule.fields,Locked:undefined}});
  assert.equal(locked.version,2);
  assert.equal(JSON.parse(readFileSync(join(root,dir,'index.json'))).rule_locks,undefined);
  apply({root});
  git('add','contexture');
  assert.equal(check(root).blocked,false,'a lock by itself needs no decision');
  git('commit','-qm','lock access');
  writeFileSync(join(root,name),JSON.stringify({...locked,summary:'Everyone.'}));
  git('add',name);
  assert.equal(check(root).blocked,true,'a locked rule changed without a decision');
  writeFileSync(join(root,name),JSON.stringify(locked));
  git('add',name);
  await request('/rule-lock',{...toggle,version:2,locked:false});
  assert.deepEqual((await read()).ruleLock.history.map(e=>e.locked),[true,false]);
  // The proposal was made before the lock changed the rule, so it needs a fresh one.
  await request('/decide',decision,owner,409);
  assert.equal((await read()).beforeCommit,undefined);
});

test('the documentation override is owner-only, persistent and leaves every finding intact',async t=>{
  const fixture=host(t);
  const {root,tmp,report}=fixture;
  const endpoint='/documentation-override';
  const cli=resolve('plugins/contexture/skills/audit-product/scripts/audit-product.mjs');
  const audit=()=>{
    const {status,stdout,stderr}=spawnSync(process.execPath,[cli],{cwd:root,encoding:'utf8',
      env:{...process.env,CONTEXTURE_STATE_DIR:join(tmp,'private')}});
    assert.notEqual(status,1,stderr||stdout);
    return {...JSON.parse(stdout).products[0],exit:status};
  };
  const initial=audit();
  assert.equal(initial.exit,2);
  const {request,stop,base}=await start(t,fixture);
  const change={sequence:0,enabled:true,reason:'Urgent fix'};
  assert.equal((await request(endpoint)).enabled,false);
  await request(endpoint,change,agent,403);
  await request(endpoint,undefined,agent,403);
  const path=base+'/api/v1/workspaces/example/'+report.worktree+'/portal/context'+endpoint;
  const unauth=await fetch(path,{method:'POST',body:JSON.stringify(change),headers:{'Content-Type':'application/json'}});
  assert.equal(unauth.status,403);
  assert.equal((await request(endpoint,change)).sequence,1);
  await request(endpoint,change,owner,409);
  await stop();
  const again=await start(t,fixture);
  assert.equal((await again.request(endpoint)).last.reason,'Urgent fix');
  const deferred=audit();
  assert.equal(deferred.status,'overridden');
  assert.equal(deferred.exit,0);
  assert.deepEqual(deferred.findings,initial.findings);
  assert.equal(deferred.counts.checked,0);
  assert.doesNotMatch(JSON.stringify(deferred),/Urgent fix/);
  await again.request(endpoint,{enabled:false,sequence:1});
  const restored=audit();
  assert.equal(restored.exit,2);
  assert.deepEqual(restored.findings,initial.findings);
});

test('the owner can switch the documentation override on and off in Coverage', {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const fixture=host(t);
  const {base,request}=await start(t,fixture);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  const scope={repo:'example',worktree:fixture.report.worktree,product:'portal',section:'coverage'};
  await page.goto(base+'/#guide?'+new URLSearchParams(scope));
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Override documentation checks');
  await click('Cancel');
  assert.equal((await request('/documentation-override')).sequence,0);
  await click('Override documentation checks');
  await page.getByLabel('Owner token').fill(owner);
  await click('Turn on override');
  await page.getByText(/Override on for portal/).waitFor();
  await page.reload();
  await page.setViewportSize({width:390,height:844});
  await click('Restore documentation checks');
  await page.getByLabel('Owner token').fill(owner);
  await click('Turn off override');
  await page.getByText(/Override off for portal/).waitFor();
  assert.equal((await request('/documentation-override')).sequence,2);
});

test('standalone rule citations reach readers and search without entering edits or locks',async t=>{
  const fixture=host(t);
  const {root}=fixture;
  const dir=join(root,'contexture/products/portal/business-rules');
  mkdirSync(dir);
  const path=join(dir,'profile.json');
  const rule=entry('business-rule','profile','My profile','Members only.',[],{
    'Rule ID':'PRO-010','Verification status':'Authored in Contexture from the former rule page profile.html on 2026-12-22',
    'Implemented in':'old.cs',Tests:'old.test.js'});
  rule.editable.push('Implemented in','Tests');
  writeFileSync(path,JSON.stringify(rule));
  const source='src/Features/Accounts/Profile.cs',testFile='src/Features/Accounts/Profile.test.js';
  writeFileSync(join(root,source),'// PRO-010');
  writeFileSync(join(root,testFile),"test('private', () => { /* PRO-010 */ });");
  apply({root,workingTree:true});
  const {request}=await start(t,fixture);
  const read=async()=>(await request()).records.find(r=>r.id===rule.id);
  const row=await read();
  assert.equal(row.fields['Implemented in'],source);
  assert.equal(row.fields.Tests,testFile+' · private');
  assert.ok(!row.editable.includes('Tests'));
  assert.equal((await request('/search?q='+encodeURIComponent(source)))[0].id,rule.id);
  await request('/edit',{id:rule.id,version:1,field:'Title',value:'Member profile',reason:'Clarify'});
  const saved=JSON.parse(readFileSync(path));
  assert.equal(saved.fields['Implemented in'],'old.cs');
  assert.equal(saved.fields.Tests,'old.test.js');
  assert.deepEqual(saved.editable,rule.editable);
  assert.equal((await read()).fields['Implemented in'],source);
  await request('/rule-lock',{id:rule.id,version:2,locked:true});
  assert.equal((await read()).fields['Implemented in'],'old.cs');
  // Only the lock and its history line were added to the file.
  const locked=JSON.parse(readFileSync(path));
  assert.deepEqual({...locked,version:saved.version,history:locked.history.slice(1),fields:{...locked.fields,Locked:undefined}},
    {...saved,fields:{...saved.fields,Locked:undefined}});
  assert.equal(locked.fields.Locked,'yes');
});

test('live detail files survive refresh, respect locks and never send image bytes in agent lookups',async t=>{
  const fixture=host(t),{root}=fixture;
  const dir=join(root,'contexture/products/portal/business-rules');
  mkdirSync(dir,{recursive:true});
  const rule=entry('business-rule','refund','Return payments','Return the amount to the original card.',['feature:accounts']);
  const id=rule.id,path=join(dir,'refund.json');
  writeFileSync(path,JSON.stringify(rule));
  const {request}=await start(t,fixture);
  const get=()=>request('/detail?id='+id);
  const first=await get();
  assert.equal(first.html,'');
  const html='<h2>When a card expires</h2><p>Call the issuer.</p><img src="data:image/jpeg;base64,/9j/AAAA" alt="">';
  const edit={id,version:1,revision:first.revision,html};
  await request('/detail',edit,agent,403);
  for(const html of ['<script>alert(1)</script>','<a href="javascript:alert(1)">x</a>','<img src="https://example.com">','<p onclick="bad()">Event</p>'])
    await request('/detail',{...edit,html},owner,422);
  await request('/detail',edit);
  await request('/detail',edit,owner,409);
  apply({root});
  const doc=await get();
  assert.equal(doc.html,html);
  assert.equal(doc.path,'contexture/products/portal/business-rules/refund_extended.html');
  assert.ok(readFileSync(join(root,doc.path),'utf8').endsWith(html));
  assert.deepEqual(JSON.parse(readFileSync(path)),rule);
  for(const brief of [false,true]){
    const result=await request('/lookup',{id,brief},agent);
    assert.match(result.detail.text,/Call the issuer/);
    assert.doesNotMatch(JSON.stringify(result),/base64/);
  }
  await request('/rule-lock',{id,version:1,locked:true,sequence:0});
  await request('/detail',{...edit,revision:doc.revision},owner,409);
  rmSync(join(root,doc.path));symlinkSync(path,join(root,doc.path));
  await request('/detail?id='+id,undefined,owner,422);
});

test('detail editor resizes pasted files and embedded images and reopens a feature document',{skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const fixture=host(t);
  const {base}=await start(t,fixture);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/#guide?'+new URLSearchParams({repo:'example',worktree:fixture.report.worktree,product:'portal',section:'features',id:'feature:accounts'}));
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await click('Add details');
  const editor=page.getByRole('textbox',{name:'Detailed context editor'});
  await editor.fill('How to update your profile');
  await editor.press('End');
  for(const [w,h,kind] of [[2400,1200,'file'],[800,2400,'html'],[40,10,'text']]){
    await editor.evaluate(async (el,[w,h,kind])=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const dt=new DataTransfer();
      if(kind==='file'){
        const blob=await new Promise(resolve=>c.toBlob(resolve));
        dt.items.add(new File([blob],'example.png',{type:'image/png'}));
      }else if(kind==='text')dt.setData('text/plain',c.toDataURL());else dt.setData('text/html','<p>Before<img src="'+c.toDataURL()+'">After</p>');
      el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
    },[w,h,kind]);
    await page.getByRole('button',{name:'Save details',exact:true,disabled:false}).waitFor();
  }
  await click('Save details');
  await page.getByText('Details saved.').waitFor();
  await page.reload();
  await page.getByRole('button',{name:'Edit details'}).waitFor();
  const sizes=await page.locator('.cx-detail-body img').evaluateAll(async imgs=>Promise.all(imgs.map(async img=>{
    await img.decode();return [img.naturalWidth,img.naturalHeight];
  })));
  assert.deepEqual(sizes,[[1600,800],[533,1600],[40,10]]);
  const html=readFileSync(join(fixture.root,'contexture/products/portal/features/accounts/accounts_extended.html'),'utf8');
  assert.match(html,/Before<img src="data:image\/jpeg;base64,[^"]+" alt="">After/);
  assert.deepEqual(errors,[]);
});
