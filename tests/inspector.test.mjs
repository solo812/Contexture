import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const setup=resolve('plugins/contexture/skills/setup/scripts');
const release=JSON.parse(readFileSync('plugins/contexture/.codex-plugin/plugin.json')).version;
function host(t){
  const base=realpathSync(mkdtempSync(join(tmpdir(),'inspector-')));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const root=join(base,'checkout');
  const env={...process.env,XDG_CONFIG_HOME:join(base,'config'),NODE_ENV:'development',CONTEXTURE_INSPECTOR:'1'};
  const write=(file,body)=>{mkdirSync(dirname(join(root,file)),{recursive:true});writeFileSync(join(root,file),body)};
  write('contexture/manifest.json',JSON.stringify({format:'contexture/1',repo:'demo',products:['sample'],roots:{sample:['app']}}));
  write('app/index.html','<div id="a"></div>');
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  git('init','-q');git('add','.');git('commit','-qm','fixture');
  const run=(file,...args)=>JSON.parse(execFileSync(process.execPath,[file,...args],{cwd:root,env,stdio:'pipe'}));
  const hosting=(...args)=>run(join(setup,'hosting.mjs'),...args);
  const inspector=(...args)=>run(join(setup,'inspector.mjs'),...args);
  const install=()=>inspector('install','--product','sample','--origin','http://localhost:5100','--portal','http://localhost:4780');
  const choice=join(env.XDG_CONFIG_HOME,'contexture/onboarding',createHash('sha256').update(root).digest('hex').slice(0,24)+'.json');
  return {root,write,hosting,inspector,install,choice,run,env};
}

test('setup requires both answers. A later opt-out preserves the selected mode and creates no assets',t=>{
  const {root,choice,inspector,install,hosting}=host(t);
  mkdirSync(dirname(choice),{recursive:true});
  writeFileSync(choice,'{"repo":"demo","mode":"native"}');
  assert.deepEqual(hosting('--status'),{setupRequired:true});
  assert.throws(install,/opt in/);
  assert.throws(()=>hosting('--inspector','skip'),/Choose native/);
  assert.deepEqual(hosting('--confirm','offline','enable'),{setupRequired:false,mode:'offline',inspector:'enable'});
  assert.deepEqual(hosting('--inspector','skip'),{setupRequired:false,mode:'offline',inspector:'skip'});
  assert.throws(()=>inspector('prepare'),/opt in/);
  assert.throws(install,/opt in/);
  assert(!existsSync(join(root,'contexture/inspector')));
});

function saveTodo({root,write,run},feature='save',args=[]){
  const manifest=JSON.parse(readFileSync(join(root,'contexture/manifest.json')));
  write('contexture/manifest.json',JSON.stringify({...manifest,agent:{enabled:true}}));
  write('contexture/products/sample/features/'+feature+'.json',JSON.stringify({kind:'feature',id:'feature:'+feature,links:[]}));
  const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/agent.mjs');
  run(script,'enable');
  return run(script,'todo','--product','sample','--feature','feature:'+feature,'--title','Offer printable receipts',
    '--summary','Only the portal should show this detail.',...args);
}

test('deferred work refreshes the existing development map through direct and operation mappings only',t=>{
  const fixture=host(t);
  const {hosting,install,run,write,root,env}=fixture;
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const file=join(directory,'inspector.json');
  const config=JSON.parse(readFileSync(file));
  const payment={kind:'operation',id:'operation:payment',links:['feature:checkout']};
  const another={...payment,id:'operation:pay-later'};
  const screen={kind:'screen',id:'screen:cart',links:[payment.id]};
  const routes={'/':[{kind:'feature',id:'feature:checkout'},payment,another,{kind:'feature',id:'feature:other'},screen]};
  writeFileSync(file,JSON.stringify({...config,routes}));
  write('contexture/products/sample/operations/payment.json',JSON.stringify(payment));
  write('contexture/products/sample/operations/pay-later.json',JSON.stringify(another));
  write('contexture/products/sample/screens/cart.json',JSON.stringify(screen));
  const build=()=>run(join(directory,'build.mjs'),'--development');
  build();
  const raw=()=>readFileSync(join(directory,'dev',version,'contexture-map.json'),'utf8');
  const result=saveTodo(fixture,'checkout',['--id',payment.id]);
  assert.equal(result.blade,'reload page');
  const link={id:result.id,title:'Offer printable receipts'};
  const projected=()=>JSON.parse(raw()).routes['/'].map(item=>item.todos);
  assert.deepEqual(projected(),[[link],[link],undefined,undefined,undefined]);
  assert.doesNotMatch(raw(),/portal should|history|Deferred at user request/);
  const todo=JSON.parse(readFileSync(join(root,result.guidePath)));
  todo.links.pop();
  todo.fields.Status='Needs input';
  write(result.guidePath,JSON.stringify(todo));
  build();
  assert.deepEqual(projected(),[[link],[link],[link],undefined,[link]]);
  for(const change of [{Status:'Done'},{Access:'Owner'},{'Source access':'owner'},{'Blade title':null},{Lifecycle:'Retired'}]){
    write(result.guidePath,JSON.stringify({...todo,fields:{...todo.fields,...change}}));
    build();
    assert(!raw().includes(link.title));
  }
  env.NODE_ENV='production';
  assert(build().disabled);
});

test('a pinned host build projects only reviewed fields and derives shared placements',async t=>{
  const {hosting,install,run,env,inspector}=host(t);
  hosting('--confirm','offline','enable');
  assert.throws(()=>inspector('install','--product','sample','--origin','https://example.org'),/loopback/);
  const {directory,version,src}=install();
  assert.equal(version,release);
  assert.equal(src,'/__contexture/'+release+'/contexture-blade.js');
  const path=join(directory,'build.mjs');
  const build=()=>run(path,'--development');
  assert.throws(build,/mapped records/);
  const file=join(directory,'inspector.json');
  const entry={placement:'save',kind:'feature',id:'feature:save',title:'Save',component:'save-button',source:'private source'};
  const config={...JSON.parse(readFileSync(file)),routes:{
    '/orders/:id':[entry,{placement:'save',kind:'business-rule',id:'business-rule:change',note:'Allowed when open.'}],
    '/cart':[{...entry,location:'Cart',coverage:[{level:'Unit',assertion:'Saves a line'}]}],
    '/other':[{...entry,component:'unrelated'}]
  }};
  writeFileSync(file,JSON.stringify(config));
  const css=join(directory,'contexture.css');
  writeFileSync(css,'.mark{background:blue}');
  assert.throws(install,/Host owns/);
  const {mount}=build();
  const out=join(mount,release);
  assert.equal(readFileSync(join(out,'contexture.css'),'utf8'),'.mark{background:blue}');
  assert.equal(readdirSync(out).length,4);
  const {routes}=JSON.parse(readFileSync(join(out,'contexture-map.json')));
  assert.deepEqual(routes['/orders/:id'][0].usages,['Cart · /cart#save']);
  assert.deepEqual(routes['/orders/:id'][0].coverage,[]);
  assert(!JSON.stringify(routes).includes('private source'));
  const vite=(await import(path)).default();
  assert.equal(vite.apply,'serve');
  assert.equal(vite.transformIndexHtml()[0].attrs.src,src);
  env.NODE_ENV='production';
  assert(build().disabled);
  assert.deepEqual(readdirSync(out),[]);
  env.NODE_ENV='development';
  writeFileSync(file,JSON.stringify({...config,enabled:false}));
  assert(build().disabled);
  assert.deepEqual(vite.transformIndexHtml(),[]);
});

test('a build removes other releases and their map, also when disabled, and reports setup errors plainly',t=>{
  const {hosting,install,run,env,root}=host(t);
  hosting('--confirm','offline','enable');
  const {directory}=install();
  // A container or another local account serves the mounted build.
  assert.equal(statSync(directory).mode&0o777,0o777&~process.umask());
  const path=join(directory,'build.mjs'),file=join(directory,'inspector.json');
  const failed=()=>{try{execFileSync(process.execPath,[path,'--development'],{cwd:root,env,stdio:'pipe'})}catch(error){return error.stderr.toString()}};
  assert.equal(failed(),'Provide approved origins and mapped records\n');
  const config={...JSON.parse(readFileSync(file)),routes:{'/cart':[{placement:'save',kind:'feature',id:'feature:save'}]}};
  writeFileSync(file,JSON.stringify(config));
  const {mount}=run(path,'--development');
  const old=()=>{mkdirSync(join(mount,'0.1.0'),{recursive:true});writeFileSync(join(mount,'0.1.0/contexture-map.json'),'{}')};
  old();
  run(path,'--development');
  assert.deepEqual(readdirSync(mount),[release]);
  old();
  writeFileSync(join(mount,'0.1.0/host-note.txt'),'host file');
  writeFileSync(file,JSON.stringify({...config,enabled:false}));
  assert(run(path,'--development').disabled);
  assert.deepEqual(readdirSync(join(mount,release)),[]);
  assert.deepEqual(readdirSync(join(mount,'0.1.0')),['host-note.txt']);
});

test('a host whose server ignores route case can opt in, and errors name the wrong setting',async t=>{
  const {hosting,install,run}=host(t);
  hosting('--confirm','offline','enable');
  const {directory}=install();
  const file=join(directory,'inspector.json');
  const blade=(await import(join(directory,'contexture-blade.js'))).default;
  const routes={'/:tenant/Admin/Queue':[{placement:'save',kind:'feature',id:'feature:save'}]};
  const config={...JSON.parse(readFileSync(file)),worktree:'local-a',routes};
  const picked=(options,path)=>blade.selection(blade.normalizeConfig(options),'http://localhost:5100',path,'save')?.length||0;
  assert.equal(picked(config,'/acme/Admin/Queue'),1);
  assert.equal(picked(config,'/acme/admin/queue'),0);
  assert.equal(picked({...config,routeCase:'insensitive'},'/acme/admin/queue'),1);
  assert.equal(picked({...config,routeCase:'insensitive'},'/acme/admin/other'),0);
  assert.throws(()=>blade.normalizeConfig({...config,routeCase:'ignore'}),/routeCase/);
  // One screen, reached with or without its trailing parameter.
  const optional={...config,routes:{'/:tenant/Customers/Details/:id?':routes['/:tenant/Admin/Queue'],'/:tenant/Customers/Details/new':[]}};
  assert.equal(picked(optional,'/acme/Customers/Details'),1);
  assert.equal(picked(optional,'/acme/Customers/Details/42'),1);
  assert.equal(picked(optional,'/acme/Customers/Details/42/edit'),0);
  assert.equal(picked(optional,'/acme/Customers'),0);
  assert.equal(picked(optional,'/acme/Customers/Details/new'),0);
  assert.throws(()=>blade.normalizeConfig({...config,routes:{'/a/:id?/b':[]}}),/last segment/);
  assert.throws(()=>blade.normalizeConfig({...config,origins:['http://localhost:5100/path']}),/origin must be the site root/);
  writeFileSync(file,JSON.stringify({...config,routes:optional.routes,worktree:undefined,routeCase:'insensitive'}));
  const {mount}=run(join(directory,'build.mjs'),'--development');
  assert.match(readFileSync(join(mount,release,'contexture-blade.js'),'utf8'),/"ctxRouteCase":"insensitive"/);
});

test('Razor expressions do not hide controls or flood the gaps',{skip:!process.env.CONTEXTURE_TEST_PARSERS},t=>{
  const {write,hosting,inspector}=host(t);
  hosting('--confirm','offline','enable');
  write('app/Edit.cshtml',['@model List<Sample.Order>','@* <button data-ctx-placement="gone">Old</button> *@','@{','    var open = Model.Where(x => x.Count < 3).ToList();','}',
    '<p>Ünïcode — café owner@example.org</p>','@foreach (var order in Model)','{',
    '    <a class="btn @(order.Late ? "late" : "")" href="@Url.Action("Edit", new { id = order.Id })" data-ctx-placement="edit">Edit</a>',
    '    <button data-tip="@(order.Late ? $"Late by {order.Days}" : "On time")" data-ctx-placement="save" onclick="submit()">Save</button>','}',
    '@Html.CheckBoxFor(x => x.Customer.Active, new { @class = "check", data_ctx_placement = "active" })',
    '<button data-ctx-placement="@(Model.Count > 1 ? "send" : null)">Send</button>'].join('\n'));
  write('app/Broken.cshtml','<div><button class="a" <<< </div>');
  inspector('prepare');
  const {elements,gaps}=inspector('analyze','--product','sample');
  const found=elements.filter(e=>e.path==='app/Edit.cshtml'&&e.tag!=='p').map(({tag,line,placement})=>[tag,line,placement]);
  assert.deepEqual(found,[['a',9,'edit'],['button',10,'save'],['button',13,undefined],['input',12,'active']]);
  assert.deepEqual(elements.find(e=>e.placement==='save').handlers,['submit']);
  assert.deepEqual(gaps.filter(g=>g.path==='app/Edit.cshtml'),[{path:'app/Edit.cshtml',line:13,reason:'Placement is computed. Review its possible values'}]);
  assert(gaps.some(g=>g.path==='app/Broken.cshtml'));
});

test('syntax analysis connects event, literal endpoint, definitions, callers, partials and test leads', {skip:!process.env.CONTEXTURE_TEST_PARSERS},t=>{
  const {write,hosting,inspector}=host(t);
  hosting('--confirm','offline','enable');
  write('app/Actions.tsx','export function Actions(){return <button data-ctx-placement="save" onClick={submit}>Go</button>}\nfunction submit(){fetch("/save")}');
  write('app/Edit.jsx','const Edit=()=> <Actions />; const View=()=> <Actions />;');
  write('app/Save.cs','class C { [HttpPost("/save")] public void Save(){ service.Store(); } void Store(){} }');
  write('app/SaveTests.cs','class SaveTests { void Works(){ controller.Save(); } }');
  write('app/Item.java','class Item { @PostMapping("/create") void create() { repo.insert(); } }');
  write('app/view.cshtml','<partial name="_Actions" />\n@await Html.PartialAsync("_Actions")');
  write('app/router.rs','#[post("/publish")] fn publish(){ repo.commit() }');
  write('app/router.py','@app.post("/send")\ndef send():\n    service.deliver()');
  write('app/server.js','app.post("/buy", buy); function buy(){ charge(); }');
  write('unrelated/server.js','function unrelated(){}');
  inspector('prepare');
  const result=inspector('analyze','--product','sample');
  assert.equal(result.status,'candidates');
  assert.deepEqual(result.elements.find(e=>e.placement==='save').handlers,['submit']);
  assert.equal(result.usages.Actions.length,2);
  assert.equal(result.usages._Actions.length,2);
  assert.equal(result.definitions.submit[0].calls[0].route,'/save');
  assert.equal(result.callers.Store[0].caller,'Save');
  assert.equal(result.tests.Save[0].path,'app/SaveTests.cs');
  assert(!result.definitions.unrelated);
  for(const [route,call] of Object.entries({save:'Store',create:'insert',publish:'commit',send:'deliver',buy:'charge'}))
    assert.equal(result.endpoints['/'+route]?.[0].calls[0].name,call,route);
});

test('Vite serves the opted-in app, places the icon and omits production assets',{skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {createServer,build}=await import('../web/node_modules/vite/dist/node/index.js');
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const {root,write,hosting,inspector,run}=host(t);
  hosting('--confirm','offline','enable');
  const {directory,src}=inspector('install','--product','sample','--origin','http://127.0.0.1:24889','--portal','http://localhost:4780');
  const file=join(directory,'inspector.json');
  const config=JSON.parse(readFileSync(file));
  const entry={placement:'save',kind:'feature',id:'feature:save',title:'Save order',component:'save-button',steps:['submit()','POST /save'],coverage:[{level:'Unit',assertion:'Saves a line'}]};
  config.routes={'/':[entry,{...entry,placement:'panel',title:'Order panel',calculations:[{label:'Outstanding',explanation:'Subtract payments from the order total.'}]},{placement:'save',kind:'business-rule',id:'business-rule:save',title:'Draft required'}],'/cart':[{...entry,location:'Cart'}]};
  config.routes['/'].push({kind:'screen',id:'screen:home',title:'Home',navigation:true,decisions:[
    {key:'read',category:'AI',rule:'PHOTO-01',stage:'Identify',title:'Photo reading',note:'Review all suggestions.',placements:['hidden']},
    {key:'match',category:'Matching',rule:'PHOTO-01',stage:'Confirm',title:'Match model',note:'Confirm the model.',placements:['save']}
  ]},
    {placement:'due',anchor:'term:Due',kind:'feature',id:'feature:balance',title:'Due today',calculations:[{label:'Due',explanation:'Today only'}]},
    {placement:'late',anchor:'term:Late',kind:'feature',id:'feature:balance',title:'Late orders',calculations:[{label:'Late',explanation:'Before today'}]});
  const draft=config.routes['/'][2];
  config.routes['/'].push({...draft,placement:'panel'},
    {kind:'business-rule',id:'business-rule:overview',title:'Page rule'},
    {...draft,placement:'hidden',id:'business-rule:hidden',title:'Hidden rule'});
  config.routes['/cart'].push({kind:'business-rule',id:'business-rule:cart',title:'Cart rule'});
  config.routes['/cart'].push({kind:'screen',id:'screen:cart',title:'View cart',navigation:true});
  writeFileSync(file,JSON.stringify(config));
  const todo=saveTodo({root,write,run});
  write('app/index.html','<meta charset="utf-8"><div hidden data-ctx-placement="hidden"></div><nav><a href="/cart">Cart</a></nav><dl><div><dt>Due</dt><dd>3</dd></div><div><dt>Late</dt><dd>2</dd></div></dl><section data-ctx-placement="panel" style="margin:80px;width:450px;height:220px"><button style="margin:90px" data-ctx-placement="save" onclick="this.textContent=123">Save</button></section>');
  write('app/vite.config.mjs',"import contexture from '../contexture/inspector/sample/build.mjs'; export default {plugins:[contexture()]}");
  const options={root:join(root,'app'),logLevel:'error'};
  const server=await createServer({...options,server:{host:'127.0.0.1',port:24889,strictPort:true}});
  t.after(()=>server.close());
  await server.listen();
  const browser=await chromium.launch({headless:true,channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const requests=[];
  page.on('response',res=>{if(res.url().includes('/__contexture/'))requests.push([new URL(res.url()).pathname,res.status()])});
  // Browser test only. Keep the production shadow root closed.
  await page.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'})};
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector('[data-contexture-blade]',{state:'attached'});
  const section=page.locator('section');
  const overview=page.getByRole('button',{name:'Open page context'});
  const hover=page.getByRole('switch',{name:'Contexture hover'});
  const initial=await overview.boundingBox();
  const content=await section.boundingBox();
  await overview.click();
  await page.getByRole('heading',{name:'Home'}).waitFor();
  await page.getByText('Business rules · 3').waitFor();
  await page.getByText('To-dos · 1').waitFor();
  const receipt=page.getByRole('link',{name:/Offer printable receipts/});
  assert.equal(await receipt.count(),1);
  assert.equal(new URL(await receipt.getAttribute('href')).hash,new URL(todo.portal).hash);
  await page.getByText('2 decisions').waitFor();
  await page.getByText('Identify · 1').click();
  await page.getByText('Photo reading').waitFor();
  await page.getByText('Confirm · 1').click();
  await page.getByText('Match model').waitFor();
  const home=page.getByRole('heading',{name:'Home'});
  const viewport=page.viewportSize();
  await page.setViewportSize({...viewport,height:360});
  assert(await home.evaluate(el=>{
    const body=el.parentElement;
    body.scrollTop=body.scrollHeight;
    return body.scrollTop>0;
  }));
  await page.keyboard.press('Escape');
  await overview.click();
  assert.equal(await home.evaluate(el=>el.parentElement.scrollTop),0);
  await page.setViewportSize(viewport);
  assert.equal(await page.getByText('Draft required').count(),1);
  await page.getByText('Applies to Order panel, Save order').waitFor();
  assert.equal(await page.getByText('Hidden rule').count(),0);
  assert.equal(await page.getByText('Cart rule').count(),0);
  await page.getByRole('button',{name:'Order panel',exact:true}).click();
  assert.equal(await page.getByText('Page rule').count(),0);
  await page.getByText('Subtract payments from the order total.').waitFor();
  await receipt.waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await hover.getAttribute('type'),'checkbox');
  assert(await hover.isChecked());
  await hover.click();
  assert(!await hover.isChecked());
  await section.hover();
  assert.equal(await page.getByRole('button',{name:'Inspect Order panel'}).count(),0);
  const start=await overview.boundingBox();
  assert.deepEqual(start,initial);
  assert.deepEqual(await section.boundingBox(),content);
  await overview.click();
  await page.getByText('Business rules · 3').waitFor();
  await page.keyboard.press('Escape');
  assert(!await hover.isChecked());
  const offSwitch=await hover.boundingBox();
  assert(start.x>1150 && start.y===10 && offSwitch.x>start.x);
  assert.equal(offSwitch.x+offSwitch.width,1264);
  await page.mouse.move(start.x+10,20);
  await page.mouse.down();
  await page.mouse.move(640,360,{steps:5});
  await page.mouse.up();
  const before=await overview.boundingBox();
  const dockWidth=await overview.evaluate(el=>el.parentElement.offsetWidth);
  await page.reload();
  await overview.waitFor();
  await page.setViewportSize({width:640,height:360});
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const moved=await overview.boundingBox();
  const expectedX=10+(before.x-10)*(640-dockWidth-20)/(1280-dockWidth-20);
  assert(Math.abs(moved.x-expectedX)<1 && Math.abs(moved.y-170)<15,JSON.stringify(moved));
  assert(!await hover.isChecked());
  await hover.press('Space');
  assert(await hover.isChecked());
  assert.deepEqual(await overview.boundingBox(),moved);
  await overview.press('ArrowRight');
  assert(Math.abs((await overview.boundingBox()).x-moved.x-12)<1);
  await page.setViewportSize({width:1280,height:720});
  await page.locator('nav a').hover();
  const navMark=page.getByRole('button',{name:'Inspect View cart'});
  await navMark.click();
  await page.getByRole('heading',{name:'View cart'}).waitFor();
  await page.getByRole('heading',{name:'Cart rule'}).waitFor();
  assert.equal(new URL(page.url()).pathname,'/');
  await page.keyboard.press('Escape');
  for (const [label,title,expected,other] of [['Due','Due today','Today only','Before today'],['Late','Late orders','Before today','Today only']]) {
    await page.getByText(label,{exact:true}).hover();
    await page.getByRole('button',{name:'Inspect '+title}).click();
    await page.getByText(expected).waitFor();
    assert.equal(await page.getByText(other).count(),0);
    await page.keyboard.press('Escape');
  }
  await section.hover({position:{x:20,y:30}});
  const mark=page.getByRole('button',{name:'Inspect Order panel'});
  await mark.waitFor();
  assert.equal(await mark.evaluate(el=>getComputedStyle(el).borderRadius),'9px');
  const box=await section.boundingBox(),icon=await mark.boundingBox();
  assert.equal(icon.y,box.y+5);
  assert.equal(icon.x+icon.width,box.x+box.width-5);
  // Deliberately park the floating logo over the component's default mark.
  const parked=await overview.boundingBox();
  await page.mouse.move(parked.x+10,parked.y+10);
  await page.mouse.down();
  await page.mouse.move(icon.x+10,icon.y+10,{steps:5});
  await page.mouse.up();
  await section.hover({position:{x:20,y:30}});
  const shifted=await mark.boundingBox();
  assert(shifted.x+shifted.width <= (await overview.boundingBox()).x);
  await overview.click();
  await page.getByRole('heading',{name:'Home'}).waitFor();
  assert.match(await page.getByRole('link',{name:/Open in product guide/}).getAttribute('href'),/#guide\?/);
  await page.keyboard.press('Escape');
  const button=page.locator('section button');
  await button.hover();
  const save=page.getByRole('button',{name:'Inspect Save order'});
  await save.click();
  await page.getByRole('heading',{name:'Draft required'}).waitFor();
  await page.getByText('Match model').waitFor();
  assert.equal(await page.getByText('Photo reading').count(),0);
  await page.getByText(/Also used in/).click();
  await page.getByText(/Cart ·/).waitFor();
  await page.getByText(/Test coverage/).click();
  await page.getByText('Saves a line').waitFor();
  await page.keyboard.press('Escape');
  await button.click();
  assert.equal(await button.textContent(),'123');
  await page.keyboard.press('Alt+Shift+C');
  await page.getByRole('heading',{name:'Draft required'}).waitFor();
  assert(requests.some(([path,status])=>path===src && status===200));
  assert(requests.some(([path,status])=>path.endsWith('contexture.css') && status===200));
  await page.route('**/contexture-map.json',route=>route.fulfill({json:{routes:{}}}));
  const mismatch=page.waitForEvent('console',{predicate:msg=>msg.text().includes('stale mapping file')});
  await page.reload();
  await mismatch;
  assert.equal(await page.locator('[data-contexture-blade]').count(),0);
  await button.click();
  assert.equal(await button.textContent(),'123');
  await page.unroute('**/contexture-map.json');
  assert.deepEqual(errors,[]);
  writeFileSync(file,JSON.stringify({...config,enabled:false}));
  await page.reload();
  assert.equal(await page.locator('[data-contexture-blade]').count(),0);
  writeFileSync(file,JSON.stringify(config));
  await build(options);
  assert(!readFileSync(join(root,'app/dist/index.html'),'utf8').includes('__contexture'));
  assert.deepEqual(readdirSync(join(root,'app/dist')),['index.html']);
});

test('P06 late controls, local comparison, branch paths, safe report, route and teardown',{skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
  page.setDefaultTimeout(5000);
  const errors=[],requests=[];
  page.on('pageerror',e=>errors.push(e.message));
  const host='http://localhost:4242';
  await page.route('**/*',route=>{
    const url=route.request().url();
    requests.push({url,headers:route.request().headers()});
    if(url===host+'/order/unique-test-value')return route.fulfill({contentType:'text/html',body:'<main style="margin-top:120px"></main>'});
    return route.abort();
  });
  await page.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
  });
  await page.goto(host+'/order/unique-test-value');
  await page.addScriptTag({path:'tools/contexture-blade.js'});
  await page.evaluate(()=>{
    const entry={placement:'amount',kind:'feature',id:'feature:refund',title:'Refund amount',
      boundary:{actor:'support',cents:50000,approved:'>',implemented:'>=',yes:'Hold',no:'Settle',paths:{yes:'held',no:'settled'}},
      coverage:[{level:'Unit',assertion:'Hold at equality',branch:'yes'},
        {level:'Unit',assertion:'Refund below limit',branch:'no'}],
      trace:[{layer:'UI',step:'Enter refund'},{layer:'API',step:'Check amount'},
        {layer:'Job',step:'Notify manager',branch:'yes'},{layer:'Job',step:'Send receipt',branch:'no'}]};
    window.ContextureBlade.init({repo:'example',worktree:'local',product:'shop',portal:'http://127.0.0.1:4780',origins:[location.origin],
      routes:{'/order/:id':[entry,{...entry,placement:'other',title:'Sibling',boundary:null}]}});
    setTimeout(()=>{
      document.querySelector('main').innerHTML='<input type="number" data-ctx-placement="amount" data-ctx-actor="support" value="500.00"><button data-ctx-placement="unknown">Separate</button>';
    },20);
  });
  const field=page.locator('main input');
  await field.tap();
  await page.getByTitle('Policy and implementation disagree').waitFor();
  await page.keyboard.press('Alt+Shift+C');
  await page.getByRole('heading',{name:'Policy and implementation disagree'}).waitFor();
  assert.equal(await page.getByText('Sibling').count(),0);
  await page.getByRole('button',{name:'Job',exact:true}).click();
  await page.getByText(/Notify manager/).waitFor();
  assert.equal(await page.getByText(/Send receipt/).count(),0);
  const branch=page.getByRole('link',{name:/Inspect this path/});
  const pathUrl='http://127.0.0.1:4780/#atlas?repo=example&worktree=local&product=shop&section=features&id=feature%3Arefund&path=';
  assert.equal(await branch.getAttribute('href'),pathUrl+'held');
  await page.getByText('Test coverage · 1 written').click();
  await page.getByText('Hold at equality').waitFor();
  assert.equal(await page.getByText('Refund below limit').count(),0);
  const url=await page.getByRole('link',{name:/Report & investigate/}).getAttribute('href');
  assert.equal(url,'http://127.0.0.1:4780/#atlas?repo=example&worktree=local&product=shop&section=cases&id=feature%3Arefund&path=amount');
  await field.evaluate(el=>{el.value='499.99';el.dispatchEvent(new Event('input',{bubbles:true}))});
  await page.getByText(/Send receipt/).waitFor();
  assert.equal(await branch.getAttribute('href'),pathUrl+'settled');
  await page.getByText('Refund below limit').waitFor();
  assert.equal(await page.getByText('Hold at equality').count(),0);
  await field.evaluate(el=>el.dataset.ctxActor='manager');
  await page.getByText(/No applicable local comparison/).waitFor();
  assert.equal(await branch.count(),0);
  assert.equal(await page.getByText('Refund below limit').count(),0);
  await page.keyboard.press('Escape');
  assert(await field.evaluate(el=>el===document.activeElement));
  await page.locator('main button').tap();
  assert.equal(await page.getByRole('button',{name:/Inspect Refund/}).count(),0);
  await field.focus();await page.keyboard.press('Alt+Shift+C');
  await page.evaluate(()=>{history.pushState(null,'','/new');dispatchEvent(new Event('contexture:navigate'))});
  await page.locator('aside').waitFor({state:'hidden'});
  await page.getByRole('button',{name:'Open page context'}).click();
  await page.getByText(/No visible components/).waitFor();
  await page.evaluate(()=>window.ContextureBlade.teardown());
  assert.equal(await page.locator('[data-contexture-blade]').count(),0);
  assert.deepEqual(requests.map(r=>r.url),[host+'/order/unique-test-value']);
  assert.deepEqual(errors,[]);
});

test('workflow decisions cross steps only on their screen and project to named components',async t=>{
  const {hosting,install,run}=host(t);
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const path=join(directory,'build.mjs'),file=join(directory,'inspector.json');
  const config=JSON.parse(readFileSync(file));
  const photo={key:'read',rule:'LABEL-001',category:'AI',stage:'Identify',title:'Label',note:'Read the label.',placements:['photo'],private:'not for display'};
  const save={...photo,key:'save',stage:'Confirm',category:'Validation',placements:['confirm']};
  const screen={kind:'screen',id:'screen:register',decisions:[photo,save],review:{paths:['app/private.cs'],digest:'private'}};
  config.routes={'/register':[screen,{id:screen.id,kind:'screen',placement:'photo',anchor:'data:choice=photo'},
    {id:screen.id,kind:'screen',placement:'manual',anchor:'data:choice=manual'},
    {id:screen.id,kind:'screen',placement:'confirm',anchor:'data:submit'}],
    '/other':[{kind:'screen',id:'screen:other',placement:'photo'}]};
  function build(){writeFileSync(file,JSON.stringify(config));return run(path,'--development')}
  const {mount}=build();
  const data=readFileSync(join(mount,version,'contexture-map.json'),'utf8');
  assert.doesNotMatch(data,/private|not for display/);
  const blade=(await import(join(directory,'contexture-blade.js'))).default;
  const normalized=blade.normalizeConfig({...config,worktree:'local',routes:JSON.parse(data).routes});
  const select=(placement,route='/register')=>blade.selection(normalized,config.origins[0],route,placement)[0].decisions.map(d=>d.key);
  assert.deepEqual(select(''),['read','save']);
  assert.deepEqual(select('photo'),['read']);
  assert.deepEqual(select('manual'),[]);
  assert.deepEqual(select('confirm'),['save']);
  assert.deepEqual(select('photo','/other'),[]);
  screen.decisions=[photo,photo];assert.throws(build,/duplicate/);
  screen.decisions=[{...photo,placements:['absent']}];assert.throws(build,/mapped placements/);
  screen.decisions=[{...photo,category:'guess'}];assert.throws(build,/invalid/);
  screen.decisions=[photo];config.routes['/register'][1].anchor='data:choice=x],input[foo';
  assert.throws(build,/anchor/);
});

test('wizard discovery follows script and controller constants to private classified leads',{skip:!process.env.CONTEXTURE_TEST_PARSERS},t=>{
  const {write,hosting,inspector}=host(t);
  hosting('--confirm','offline','enable');
  write('app/Issue.cshtml','<form data-reader="@Model.Root/read"><section data-form-step="Start"></section>\n<section hidden data-form-step="Review"></section></form><script src="/js/issue.js"></script>');
  write('app/issue.js','function wait(){ poll(); }');
  write('app/Controller.cs','class Api { const string Page = "issue"; const string Root = "{org:alpha}/" + Page;\n// Rule: READ-002\n[HttpPost(Root + "/read")] void Read(){ queue.SendAsync(); } }');
  write('app/Worker.cs','// Rule: READ-002\nclass Worker { void Run(){ if(confidence>75) Match(); } }');
  write('app/Other.cs','// Rule: OTHER-001\nclass Other { void Run(){ Save(); } }');
  inspector('prepare');
  const {workflows:[flow]}=inspector('analyze','--product','sample');
  assert.deepEqual(flow.steps.map(s=>s.key),['Start','Review']);
  assert.deepEqual(flow.requests[0].routes,['/:org/issue/read']);
  assert(flow.sources.some(s=>s.path==='app/issue.js'&&s.leads.some(l=>l.category==='Recovery')));
  const worker=flow.sources.find(s=>s.path==='app/Worker.cs');
  assert.equal(worker.via,'shared rule');
  assert.deepEqual(worker.leads.map(l=>l.category),['AI','Matching']);
  assert(!flow.sources.some(s=>s.path==='app/Other.cs'));
});
