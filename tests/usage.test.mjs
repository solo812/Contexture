import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';

const binary=resolve(process.env.CONTEXTURE_TEST_BIN||'target/debug/contexture');
const owner=randomBytes(32).toString('hex');
const app='http://localhost:5999';

const generated=(kind,key,title,fields,links=[])=>({id:kind+':'+key,kind,key,title,summary:fields.Description||'',
  source:'Source map',row:0,links,fields:{Title:title,...fields},editable:[],title_field:'Title',
  summary_field:'Description',version:1,history:[],generated:true});
const feature=generated('feature','accounts','Accounts',{Description:'Member accounts.'});
const rule=generated('business-rule','acc-001','Members see their own profile',{'Rule ID':'ACC-001','Canonical text':'Only members.'},['feature:accounts']);
const profile=generated('screen','profile','Profile page',{Description:'Shows the member profile.',Route:'/:tenant/Accounts/Profile'},
  ['feature:accounts','business-rule:acc-001']);
const billing=generated('screen','billing','Billing page',{Description:'Shows invoices.',Route:'/:tenant/Billing'},['feature:accounts']);
const surface={actions:[{route:'/:tenantSlug/api/known/:id',methods:['POST'],path:'src/Known.cs'}],controls:['#row-*','@Login'],
  aliases:{'/:tenantSlug/Accounts/Profile/Index':'/:tenantSlug/Accounts/Profile'},
  scripts:['js/app.js'],outputs:['/dist/'],pages:{'/:tenantSlug/Accounts/Profile':{actions:['/:tenantSlug/api/known/:id']}}};

function fixture(t,inspector={enabled:true,origins:[app],notOurs:[{path:'/vendor/*',reason:'Third-party widget'}]}){
  const tmp=mkdtempSync(join(tmpdir(),'contexture-usage-'));
  const root=join(tmp,'app');
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  mkdirSync(join(root,'src/Features/Accounts'),{recursive:true});
  writeFileSync(join(root,'src/Features/Accounts/Profile.cs'),'// example');
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Example','-c','user.email=example@example.invalid',
    '-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  git('init','-q','-b','example');git('add','src');git('commit','-qm','initial');
  const report=apply({root,repo:'example',product:'portal',include:['src']});
  const dir=join(root,'contexture/products/portal');
  const reference=records=>writeFileSync(join(dir,'reference.json'),
    JSON.stringify({format:'contexture-reference/1',repo:'example',product:'portal',records,surface}));
  reference([feature,rule,profile]);
  mkdirSync(join(root,'contexture/inspector/portal'),{recursive:true});
  const settings=value=>writeFileSync(join(root,'contexture/inspector/portal/inspector.json'),JSON.stringify(value));
  settings({repo:'example',product:'portal',routes:{},...inspector});
  return {root,tmp,dir,report,reference,settings};
}

async function start(t,{root,tmp,report}){
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const port=socket.address().port;
  await new Promise(done=>socket.close(done));
  const proc=spawn(binary,['serve','--bind','127.0.0.1:'+port],{cwd:tmp,env:{PATH:process.env.PATH,
    CONTEXTURE_DATA_DIR:join(root,'contexture'),CONTEXTURE_STATE_DIR:join(tmp,'private'),CONTEXTURE_OWNER_TOKEN:owner}});
  t.after(async()=>{if(proc.exitCode===null&&!proc.signalCode){const exit=once(proc,'exit');proc.kill();await exit}});
  const base='http://127.0.0.1:'+port;
  for(let i=0;i<100;i++){
    if(await fetch(base+'/health/ready').then(r=>r.ok).catch(()=>false))break;
    await delay(30);
  }
  const scope='example/'+report.worktree+'/portal';
  const send=async(body,options={})=>{
    const {raw}=options,origin='origin' in options?options.origin:app;
    const headers={'Content-Type':'text/plain;charset=UTF-8','Sec-Fetch-Site':'cross-site'};
    if(origin!==undefined)headers.Origin=origin;
    const response=await fetch(base+'/api/v1/usage/'+scope,{method:'POST',headers,body:raw??JSON.stringify(body)});
    return {status:response.status,text:await response.text()};
  };
  const usage=async()=>{
    const response=await fetch(base+'/api/v1/workspaces/'+scope+'/usage',{headers:{Authorization:'Bearer '+owner}});
    assert.equal(response.status,200);
    return response.json();
  };
  const state=join(tmp,'private',createHash('sha256').update('/api/v1/workspaces/'+scope).digest('hex'));
  return {base,scope,send,usage,state};
}

const message=items=>({format:'contexture-usage/1',index:'0123456789abcdef',items});
const action=shape=>({kind:'action',page:'/:tenant/Accounts/Profile',shape});

test('an accepted report is stored privately and merged with a count',async t=>{
  const f=fixture(t);
  const {send,usage,state}=await start(t,f);
  assert.deepEqual(await usage(),{items:[],closed:0});
  const first=await send(message([action('/:value/api/labels/:value/print')]));
  assert.deepEqual(first,{status:204,text:''});
  assert.equal((await send(message([action('/:value/api/labels/:value/print')]))).status,204);
  const {items}=await usage();
  assert.equal(items.length,1);
  assert.equal(items[0].count,2);
  assert.equal(items[0].state,'open');
  assert.match(items[0].first,/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/);
  assert.ok(items[0].last>=items[0].first);
  assert.equal(items[0].index,'0123456789abcdef');
  const stored=JSON.parse(readFileSync(join(state,'usage.json'),'utf8'));
  assert.equal(stored.format,'contexture-usage/1');
  assert.equal(stored.items[0].count,2);
  assert.ok(!existsSync(join(f.dir,'usage.json')));
  // A broken guide does not stop receiving, and receiving does not touch it.
  writeFileSync(join(f.dir,'reference.json'),'{"format":');
  assert.equal((await send(message([action('/:value/api/other')]))).status,204);
  assert.equal(readFileSync(join(f.dir,'reference.json'),'utf8'),'{"format":');
  assert.equal(JSON.parse(readFileSync(join(state,'usage.json'),'utf8')).items.length,2);
});

test('foreign, missing and null origins, a disabled inspector and bad input are refused without storing anything',async t=>{
  const f=fixture(t);
  const {send,usage,base,scope}=await start(t,f);
  const good=message([action('/:value/api/labels')]);
  for(const origin of ['http://localhost:6000','http://localhost:5999/','null',undefined,'http://LOCALHOST:5999']){
    const response=await send(good,{origin});
    assert.equal(response.status,403,String(origin));
    assert.doesNotMatch(response.text,/labels/);
  }
  const bad=[
    ['oversize',{raw:JSON.stringify(message([action('/:value/'+'a'.repeat(9000))]))},413],
    ['unknown kind',message([action('/:value/ok'),{kind:'secret',page:'/a',shape:'/b'}]),400],
    ['digits',message([action('/:value/ok'),action('/acme/Customers/12345')]),400],
    ['GUID',message([action('/:value/ok'),action('/x/3f2504e0-4f89-11d3-9a0c-0305e82c3301')]),400],
    ['query',message([action('/:value/ok'),action('/x/search?q=smith')]),400],
    ['query on a page that is not a template',message([{kind:'action',page:'/x/search?q=jane doe',shape:'/x/ok'}]),400],
    ['email',message([action('/:value/ok'),action('/x/someone@example.com')]),400],
    ['percent',message([action('/:value/ok'),action('/x/J%C3%B6rg')]),400],
    ['format',{...message([action('/:value/ok')]),format:'other'},400],
    ['too many items',message(Array.from({length:101},()=>action('/:value/ok'))),400],
    ['no items',message([]),400],
    ['thin mark',message([{kind:'thin',page:'/:tenant/Billing',shape:'description,secret'}]),400],
    ['not JSON',{raw:'{"format":'},400],
  ];
  for(const [name,body,status] of bad){
    const response=body.raw?await send(undefined,{raw:body.raw}):await send(body);
    assert.equal(response.status,status,name);
    assert.doesNotMatch(response.text,/smith|someone|12345|3f2504e0|secret|J%C3/,name);
  }
  assert.deepEqual(await usage(),{items:[],closed:0});
  f.settings({repo:'example',product:'portal',routes:{},enabled:false,origins:[app]});
  assert.equal((await send(good)).status,403);
  assert.deepEqual(await usage(),{items:[],closed:0});
  // A path below the receiver is not the receiver, and keeps the same-origin rule.
  const nested=await fetch(base+'/api/v1/usage/'+scope+'/extra',{method:'POST',headers:{Origin:app},body:JSON.stringify(good)});
  assert.equal(nested.status,403);
});

test('every other API path still refuses the application origin',async t=>{
  const f=fixture(t);
  const {base,scope}=await start(t,f);
  const headers={Origin:app,'Sec-Fetch-Site':'cross-site',Authorization:'Bearer '+owner,'Content-Type':'application/json'};
  for(const [method,path,body] of [['GET','/api/v1/workspaces/'+scope+'/usage'],['GET','/api/v1/workspaces/'+scope+'/context'],
    ['POST','/api/v1/workspaces/'+scope+'/context/lookup','{}'],['GET','/api/v1/workspaces']]){
    const response=await fetch(base+path,{method,headers,body});
    assert.equal(response.status,403,path);
    assert.equal((await response.json()).code,'foreign_origin');
  }
});

test('reports are rate limited and storage keeps the 2,000 most recently seen',async t=>{
  const f=fixture(t);
  const {send,usage}=await start(t,f);
  const name=i=>'#c-'+i.toString(26).replace(/\d/g,d=>'qrstuvwxyz'[d]);
  const batch=b=>message(Array.from({length:100},(_,i)=>({kind:'control',page:'/:tenant/Accounts/Profile',shape:name(b*100+i)})));
  // At most 20 reports a second per product.
  const burst=await Promise.all(Array.from({length:25},(_,i)=>send(batch(i%20))));
  assert.equal(burst.filter(r=>r.status===429).length,5);
  assert.ok(burst.every(r=>[204,429].includes(r.status)&&!r.text.includes('#c-')));
  await delay(1100);
  for(let b=0;b<21;b++){
    if(b===20)await delay(1100);
    assert.equal((await send(batch(b))).status,204);
  }
  const {items,closed}=await usage();
  assert.equal(items.length+closed,2000);
  const shapes=new Set(items.map(i=>i.shape));
  assert.ok(!shapes.has(name(0))&&!shapes.has(name(99)));
  assert.ok(shapes.has(name(100))&&shapes.has(name(2099)));
});

test('the list shows open, gap and excluded items and closes what the guide contains',async t=>{
  const f=fixture(t);
  const {send,usage,state}=await start(t,f);
  const items=[
    {kind:'page',page:'/:value/Accounts/Profile',shape:'/:value/Accounts/Profile'},
    // The same page with its default action written out.
    {kind:'link',page:'/:tenant/Accounts/Profile/Index',shape:'/:value/api/known/:value'},
    {kind:'thin',page:'/:tenant/Accounts/Profile/Index',shape:'description,rules,feature'},
    {kind:'page',page:'/:value/Accounts/Profile/Index',shape:'/:value/Accounts/Profile/Index'},
    action('/:value/Accounts/Profile/Index'),
    action('/:value/api/known/:value'),
    {kind:'link',page:'/:tenant/Accounts/Profile',shape:'/:value/api/known/:value'},
    {kind:'control',page:'/:tenant/Accounts/Profile',shape:'#row-:value'},
    {kind:'control',page:'/:tenant/Accounts/Profile',shape:'@Login'},
    {kind:'script',page:'/:tenant/Accounts/Profile',shape:'js/app.js'},
    {kind:'thin',page:'/:tenant/Accounts/Profile',shape:'description,rules,feature'},
    action('/:value/api/missed/:value'),
    action('/vendor/widget/:value'),
    {kind:'page',page:'/:value/Billing',shape:'/:value/Billing'},
    {kind:'thin',page:'/:tenant/Billing',shape:'description,feature'},
    {kind:'link',page:'/:tenant/Accounts/Profile',shape:'/:value/api/missed/:value'},
  ];
  assert.equal((await send(message(items))).status,204);
  // The plugin re-scanned after these were last seen and still could not find them.
  await delay(20);
  writeFileSync(join(state,'usage-refresh.json'),JSON.stringify({at:new Date().toISOString()}));
  await delay(20);
  // Using a known gap again does not reopen it.
  assert.equal((await send(message([action('/:value/api/fresh'),action('/:value/api/missed/:value')]))).status,204);
  let list=await usage();
  // A link both ends of which are known closes after the re-scan.
  assert.equal(list.closed,12);
  const view=list.items.map(i=>[i.state,i.kind,i.shape]);
  assert.deepEqual(view,[
    ['open','action','/:value/api/fresh'],
    ['open','thin','description,feature'],
    ['gap','action','/:value/api/missed/:value'],
    ['gap','page','/:value/Billing'],
    ['excluded','action','/vendor/widget/:value'],
  ]);
  assert.equal(list.items.at(-1).reason,'Third-party widget');
  assert.ok(list.items.slice(0,-1).every(i=>i.reason===undefined));
  // The refreshed guide now contains the billing page, described and with a feature.
  f.reference([feature,rule,profile,billing]);
  list=await usage();
  assert.equal(list.closed,14);
  assert.deepEqual(list.items.map(i=>i.shape),['/:value/api/fresh','/:value/api/missed/:value','/vendor/widget/:value']);
});

test('a tab template and a field name with a dot are ordinary reports',async t=>{
  const f=fixture(t);
  const {send,usage}=await start(t,f);
  const page='/:tenant/Accounts/Details/:id??view=contacts';
  assert.equal((await send({format:'contexture-usage/1',index:'0123456789abcdef',items:[
    {kind:'action',page,shape:'/:value/api/fresh'},{kind:'control',page,shape:'@Customer.Contact.Name'}]})).status,204);
  assert.deepEqual((await usage()).items.map(item=>[item.page,item.shape]).sort(),[[page,'/:value/api/fresh'],[page,'@Customer.Contact.Name']]);
});

test('a tab answers for itself, not through its described page',async t=>{
  const f=fixture(t);
  const tab=generated('screen','profile-history','Profile history',{Route:'/:tenant/Accounts/Profile?view=history'},['feature:accounts','business-rule:acc-001']);
  f.reference([feature,rule,profile,tab]);
  const {send,usage}=await start(t,f);
  const item=page=>({kind:'thin',page,shape:'description'});
  assert.equal((await send(message([item('/:tenant/Accounts/Profile?view=history'),item('/:tenant/Accounts/Profile?view=other')]))).status,204);
  const list=await usage();
  assert.deepEqual(list.items.map(i=>i.page),['/:tenant/Accounts/Profile?view=history']);
  assert.equal(list.closed,1);
});
