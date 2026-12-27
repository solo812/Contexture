import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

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
  // Empty values stay out of the download. The blade fills them in again.
  assert.equal(routes['/orders/:id'][0].coverage,undefined);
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
  assert.throws(()=>blade.normalizeConfig({...config,origins:['http://localhost:5100/path']}),/the origins setting has "http:\/\/localhost:5100\/path", which must be the site root/);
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
  await page.getByText(release,{exact:true}).waitFor();
  const initial=await overview.boundingBox();
  const content=await section.boundingBox();
  await overview.click();
  await page.getByRole('heading',{name:'Home'}).waitFor();
  await page.getByText('On this page · 3').waitFor();
  assert.match(await page.getByRole('link',{name:/New request/}).getAttribute('href'),/#guide\?.*feedback=1$/);
  if(process.env.CONTEXTURE_SCREENSHOT_DIR) {
    mkdirSync(process.env.CONTEXTURE_SCREENSHOT_DIR,{recursive:true});
    await page.screenshot({path:join(process.env.CONTEXTURE_SCREENSHOT_DIR,'inspector.png')});
  }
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
  assert.equal(await page.locator('article h2',{hasText:'Draft required'}).count(),1);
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
  await page.getByText('On this page · 3').waitFor();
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
  const highlight=page.locator('.ring');
  assert.ok(await highlight.isVisible());
  assert.equal(await highlight.evaluate(el=>getComputedStyle(el).outlineColor),'rgb(92, 88, 237)');
  assert.equal(await highlight.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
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
  await page.addScriptTag({path:'plugins/contexture/skills/setup/inspector/contexture-blade.js'});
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
  await page.getByRole('heading',{name:'This page is not documented yet'}).waitFor();
  assert.equal(await page.getByText(/Business rules ·/).count(),0);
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

// Product records as an authoring session and the refresh leave them.
function records({write}){
  const json=(file,value)=>write('contexture/products/sample/'+file,JSON.stringify(value));
  json('screens/orders.json',{id:'screen:orders',kind:'screen',key:'orders',title:'Orders',summary:'Review open orders.',links:['operation:save-order'],
    fields:{Title:'Orders',Description:'Review open orders.',Route:'/:tenant/orders','Source excerpts':JSON.stringify([{path:'app/Orders.cshtml',code:'SECRET-SOURCE'}])}});
  json('operations/save-order.json',{id:'operation:save-order',kind:'operation',title:'Save an order',summary:'Saves the draft.',links:['feature:orders'],
    fields:{Description:'Saves the draft.','Coverage gap':'Tracer note: another tracer owns this.'}});
  json('business-rules/ord-1.json',{id:'business-rule:ord-1',kind:'business-rule',title:'ORD-1 — Order limit',summary:'At most ten lines.',links:['operation:save-order'],
    fields:{'Rule ID':'ORD-1','Where the product differs':'The code allows eleven.','Conditions checked':'Checked at Orders.cs:12'}});
  json('business-rules/ord-5.json',{id:'business-rule:ord-5',kind:'business-rule',title:'Draft wording',summary:'Old wording.',links:['operation:save-order'],fields:{'Rule ID':'ORD-5'}});
  json('business-rules/hidden.json',{id:'business-rule:hidden',kind:'business-rule',title:'Owner only',links:['operation:save-order'],fields:{Access:'Owner'}});
  const rule=(id,extra)=>({id:'business-rule:'+id,kind:'business-rule',key:id,title:id.toUpperCase()+' title',summary:'Text of '+id+'.',source:'Rule page',
    links:['feature:orders'],generated:true,fields:{'Rule ID':id.toUpperCase(),Scope:'feature:orders',...extra}});
  const reference={format:'contexture-reference/1',repo:'demo',product:'sample',pages:[],
    coverage:{features:{documented:1,undocumented:0},rules:{total:2,implemented:1,tested:1},screens:{total:1,described:1,withRules:0},undocumented:[]},links:{'business-rule:ord-1':['feature:orders']},
    drift:[{id:'business-rule:ord-5',rule:'ORD-5',source:'docs/orders.html#ORD-5',text:'New wording.'}],records:[
      {id:'feature:orders',kind:'feature',key:'orders',title:'Orders',summary:'Take and change orders.',links:[],generated:true,
        fields:{Title:'Orders',Description:'Take and change orders.','Documentation status':'Documented'}},
      rule('ord-2',{'Implemented in':'app/Orders.cshtml',Tests:'tests/orders.test.js · keeps drafts\ntests/other.test.js'}),
      rule('ord-3',{}),
      {id:'screen:orders-history',kind:'screen',key:'orders-history',title:'Order history',summary:'Past orders.',links:['feature:orders'],generated:true,
        fields:{Title:'Order history',Description:'Past orders.',Route:'/:tenantSlug/orders/:id??view=history',Feature:'feature:orders',Files:'app/History.cshtml'}}]};
  json('reference.json',reference);
  return reference;
}

test('an empty routes map still publishes every page from the product records, each record once',t=>{
  const fixture=host(t);
  const {hosting,install,run}=fixture;
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const reference=records(fixture);
  const build=()=>run(join(directory,'build.mjs'),'--development');
  const {coverage,mount}=build();
  const map=JSON.parse(readFileSync(join(mount,version,'contexture-map.json'),'utf8'));
  // The authored route and the refresh's tab route are one page with its tab.
  assert.deepEqual(Object.keys(map.routes).sort(),['/:tenantSlug/orders/:id?','/:tenantSlug/orders/:id??view=history']);
  assert.deepEqual(map.routes['/:tenantSlug/orders/:id?'].map(e=>e.id),['screen:orders','feature:orders','operation:save-order']);
  const screen=map.records['screen:orders'];
  assert.deepEqual(screen.features,['feature:orders']);
  // Own rules: linked through the operation, or cited by the page's own files.
  assert.deepEqual(screen.rules,['business-rule:ord-1','business-rule:ord-5','business-rule:ord-2']);
  assert.deepEqual(map.records['feature:orders'].rules.sort(),['business-rule:ord-1','business-rule:ord-2','business-rule:ord-3']);
  assert.deepEqual(map.records['business-rule:ord-1'],{kind:'business-rule',title:'ORD-1 — Order limit',note:'At most ten lines.',rule:'ORD-1',flag:'differs',detail:'The code allows eleven.'});
  assert.equal(map.records['business-rule:ord-5'].flag,'drift');
  assert.deepEqual([map.records['business-rule:ord-2'].tests,map.records['business-rule:ord-2'].testCount],[['keeps drafts','other.test.js'],2]);
  const text=JSON.stringify(map);
  for(const hidden of ['SECRET-SOURCE','Tracer note','Orders.cs:12','Owner only','business-rule:hidden'])assert(!text.includes(hidden),hidden);
  assert.deepEqual(coverage,{pages:2,withoutDescription:0,withoutRules:1,records:8,mapBytes:Buffer.byteLength(text),unmatchedRoutes:[]});
  // A hand-written entry adds detail and wins over the generated one with the same record and placement.
  const file=join(directory,'inspector.json');
  const config=JSON.parse(readFileSync(file));
  config.routes={'/:tenant/orders':[{kind:'screen',id:'screen:orders',title:'Orders (hand)',calculations:[{label:'Total',explanation:'Sum of lines.'}]},
    {placement:'save',kind:'operation',id:'operation:save-order'}],'/nowhere':[{placement:'x',kind:'feature',id:'feature:orders'}]};
  writeFileSync(file,JSON.stringify(config));
  const second=build();
  const routes=JSON.parse(readFileSync(join(mount,version,'contexture-map.json'),'utf8')).routes;
  assert.deepEqual(routes['/:tenantSlug/orders/:id?'].map(e=>[e.id,e.placement||'',e.title||'']),
    [['screen:orders','','Orders (hand)'],['operation:save-order','save',''],['feature:orders','',''],['operation:save-order','','']]);
  assert.deepEqual(second.coverage.unmatchedRoutes,['/nowhere']);
  // Two routes that reach the same addresses equally well stop the build.
  reference.records.push({...reference.records[3],id:'screen:orders-tab',fields:{...reference.records[3].fields,Route:'/:tenant/orders/:id??tab=:name'}},
    {...reference.records[3],id:'screen:orders-mode',fields:{...reference.records[3].fields,Route:'/:tenant/orders/:id??mode=:name'}});
  writeFileSync(join(fixture.root,'contexture/products/sample/reference.json'),JSON.stringify(reference));
  assert.throws(build,/match the same addresses equally well: .*(tab=:name and .*mode=:name|mode=:name and .*tab=:name)/);
});

async function automaticMap(t){
  const {scanner,build,screensFor}=await import('../plugins/contexture/skills/contexture-maintain/scripts/reference.mjs');
  const {root,write,hosting,install,run}=host(t);
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const scan=scanner(),layers={frontend:[],backend:[],documentation:[]};
  function add(path,text,layer='frontend'){
    scan.visit(path,layer,Buffer.from(text));
    layers[layer].push({path});
  }
  add('docs/rules/orders.md','# Orders\n\n### ORD-001: Date range\nUse local dates.\n\n### ORD-002: Due list\nOnly due items.\n\n### ORD-003: Pending review\nOldest first.','documentation');
  add('app/Controllers.cs',`
    [Route("{state}/{department}")]
    public class ChecksController : Controller {
      [HttpGet("checks")] public IActionResult Index() => View("~/Views/Checks/Index.cshtml");
    }
    [Route("{tenant}/Administration/WorkQueue")]
    public class WorkQueueController : Controller {
      [HttpGet] public IActionResult Index(string tab) => View("~/Views/Queue/Index.cshtml");
    }`,'backend');
  add('app/Views/Checks/Index.cshtml','@* Rule: ORD-001 *@ <input id="due-from"><button name="shared">Find</button><div data-results><partial name="_List" /></div>');
  add('app/Views/Checks/_List.cshtml','@* Rule: ORD-002 *@ <section id="due-list"><button name="shared">All</button><input id="item-@row.Id"></section>');
  add('app/Views/Queue/Index.cshtml','<a role="tab" href="?tab=admin-review">Admin review</a><a role="tab" href="?tab=done">Done</a>'+
    '@switch(Model.Tab){case "admin-review": <partial name="_Review" /> break; case "done": break;}');
  add('app/Views/Queue/_Review.cshtml','@* Rule: ORD-003 *@ <section id="due-list"><input name="search"></section>');
  const screens=screensFor(root,layers,['app'],scan);
  const {reference}=build({repo:'demo',product:'sample',roots:['app'],layers,scan,screens,rules:['docs/rules']});
  write('contexture/products/sample/reference.json',JSON.stringify(reference));
  const {mount}=run(join(directory,'build.mjs'),'--development');
  return JSON.parse(readFileSync(join(mount,version,'contexture-map.json')));
}

test('automatic template hints publish only unambiguous keys and rules on the matching screen',async t=>{
  const map=await automaticMap(t);
  const {default:blade}=await import('../plugins/contexture/skills/setup/inspector/contexture-blade.js');
  const hints=route=>map.records[map.routes[route][0].id].hints;
  const checks=hints('/:state/:department/checks');
  const review=hints('/:tenant/Administration/WorkQueue?tab=admin-review');
  assert.deepEqual(checks[blade.fingerprint('input#due-from')],['business-rule:ord-001']);
  assert.deepEqual(checks[blade.fingerprint('div[data-results]')],['business-rule:ord-001']);
  assert.deepEqual(checks[blade.fingerprint('section#due-list')],['business-rule:ord-002']);
  assert.deepEqual(review[blade.fingerprint('section#due-list')],['business-rule:ord-003']);
  assert.equal(Object.keys(checks).length,3);
  assert.doesNotMatch(JSON.stringify(map),/due-from|due-list|data-results|@row|cshtml|docs\/rules|Documented on/);
  // Even an inconsistent map cannot select another screen's rule.
  checks[blade.fingerprint('input#due-from')].push('business-rule:ord-003');
  const screen=blade.normalizeRecords(map.records)['screen:checks'];
  assert.deepEqual(screen.hints.get(blade.fingerprint('input#due-from')),['business-rule:ord-001']);
});

test('unmarked controls and replaced partials show template or page context without changing host actions',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const map=await automaticMap(t);
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3500);
  const origin='http://localhost:5100';
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:
    '<main style="margin-top:120px"><input id="due-from" value="sensitive"><button name="shared" onclick="window.ran=true">Find</button>'+
    '<section id="due-list">Nothing due</section><div data-ctx-placement="missing"><button>Unknown</button></div></main>'}));
  await page.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
  });
  await page.goto(origin+'/ny/example/checks?loc=private&due=today&q=');
  await page.addScriptTag({path:'plugins/contexture/skills/setup/inspector/contexture-blade.js'});
  await page.evaluate(map=>{window.ContextureBlade.init({...map,repo:'demo',product:'sample',worktree:'local',
    portal:'http://localhost:4780',origins:[location.origin]})},map);
  await page.locator('#due-from').focus();
  await page.keyboard.press('Alt+Shift+c');
  await page.getByText('Use local dates.').waitFor();
  assert.equal(await page.getByText('Only due items.').count(),0);
  assert.doesNotMatch(await page.locator('aside').innerHTML(),/sensitive|private&|due-from/);
  await page.keyboard.press('Escape');
  await page.getByText('Find',{exact:true}).click();
  assert.equal(await page.evaluate(()=>window.ran),true);
  const picker=page.locator('button.picker');
  await picker.click();
  await page.getByText('Page context',{exact:true}).waitFor();
  await page.getByText('Only due items.').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('#due-list').hover();
  await picker.click();
  await page.getByText('Only due items.').waitFor();
  assert.equal(await page.getByText('Use local dates.').count(),0);
  await page.keyboard.press('Escape');
  await page.getByText('Unknown').hover();
  assert.equal(await picker.isVisible(),false);
  await page.evaluate(()=>{
    history.pushState(null,'','/tenant/Administration/WorkQueue?tab=admin-review');
    document.querySelector('main').innerHTML='<section id="due-list"><button>Pending</button></section>';
  });
  await page.getByText('Pending',{exact:true}).hover();
  await picker.click();
  await page.getByText('Oldest first.').waitFor();
  assert.equal(await page.getByText('Only due items.').count(),0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>history.pushState(null,'','/tenant/Administration/Unknown?tab=other'));
  await page.locator('#due-list').dispatchEvent('pointerover');
  assert.equal(await picker.isVisible(),false);
  assert.deepEqual(errors,[]);
});

test('upgrade refreshes released assets, keeps inspector.json and stops at a host edit',t=>{
  const {hosting,install,inspector,root}=host(t);
  hosting('--confirm','offline','enable');
  const {directory}=install();
  const config=readFileSync(join(directory,'inspector.json'),'utf8');
  // An integration that already exists needs no new setup answer.
  hosting('--inspector','skip');
  assert.deepEqual(inspector('upgrade','--product','sample').unchanged.length,4);
  const released=readFileSync(new URL('./fixtures/inspector-0.14.1/contexture-blade.js',import.meta.url));
  writeFileSync(join(directory,'contexture-blade.js'),released);
  writeFileSync(join(directory,'package.json'),JSON.stringify({name:'contexture-inspector-sample',private:true,version:'0.14.1',type:'commonjs'}));
  writeFileSync(join(directory,'contexture.css'),'.mark{background:blue}\n');
  const refused=()=>{try{inspector('upgrade','--product','sample')}catch(error){return error.stderr.toString()}};
  assert.match(refused(),/Not upgraded\. contexture\.css was edited here: it differs from this release from line 1[\s\S]*\.mark\{background:blue\}[\s\S]*--accept FILE/);
  assert.equal(readFileSync(join(directory,'contexture-blade.js')).equals(released),true);
  const result=inspector('upgrade','--product','sample','--accept','contexture.css');
  assert.deepEqual([result.from,result.to,result.replaced],['0.14.1',release.split('-')[0],['contexture.css','contexture-blade.js']]);
  assert.equal(readFileSync(join(directory,'inspector.json'),'utf8'),config);
  assert.equal(JSON.parse(readFileSync(join(directory,'package.json'))).version,release.split('-')[0]);
  assert.throws(()=>inspector('upgrade','--product','sample','--accept','inspector.json'),/--accept takes/);
  assert.throws(()=>inspector('install','--product','sample','--origin','http://localhost:5100','--accept','build.mjs'),/embed and upgrade only/);
  assert(existsSync(join(root,'contexture/inspector/sample/build.mjs')));
});

test('a build reports an old inspector and an unknown checkout, and keeps to-dos through a symbolic link',async t=>{
  const fixture=host(t);
  const {hosting,install,run,env,root}=fixture;
  hosting('--confirm','offline','enable');
  const {directory}=install();
  records(fixture);
  const key=createHash('sha256').update(root).digest('hex').slice(0,24);
  const config=join(env.XDG_CONFIG_HOME,'contexture');
  mkdirSync(join(config,'ports'),{recursive:true});
  mkdirSync(join(config,'marketplaces',key,'marketplace'),{recursive:true});
  writeFileSync(join(config,'marketplaces',key,'marketplace/receipt.json'),JSON.stringify({version:'99.0.0-local.abc'}));
  const {warnings}=run(join(directory,'build.mjs'),'--development');
  assert.equal(warnings.length,2);
  assert.match(warnings[0],/does not know this checkout/);
  assert.match(warnings[1],/installed Contexture plugin is 99\.0\.0\. Run the plugin's inspector\.mjs upgrade --product sample/);
  const dev=join(directory,'dev');
  const script=readdirSync(dev).map(v=>readFileSync(join(dev,v,'contexture-blade.js'),'utf8'))[0];
  assert.match(script,/"ctxWorkspace":"unknown"/);
  writeFileSync(join(config,'ports',key),'4780\n');
  assert.equal(run(join(directory,'build.mjs'),'--development').warnings.length,1);
  // A checkout reached through a symbolic link still shows its to-dos.
  const todo=saveTodo(fixture,'orders',['--id','operation:save-order']);
  const link=join(dirname(root),'linked');
  execFileSync('ln',['-s',root,link]);
  const {development}=await import(join(directory,'build.mjs'));
  const map=JSON.parse(development(join(link,'contexture/inspector/sample')).files['contexture-map.json']);
  assert.deepEqual(Object.values(map.routes).flat().filter(e=>e.todos).map(e=>e.id),['feature:orders','operation:save-order','feature:orders']);
  assert.equal(map.routes['/:tenantSlug/orders/:id?'].find(e=>e.todos).todos[0].id,todo.id);
});

test('page view: purpose, own and feature rules, tabs follow the address, records and change requests',{skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const host='http://localhost:4243';
  await page.route('**/*',route=>route.request().url().startsWith(host+'/')?route.fulfill({contentType:'text/html',
    body:'<main style="margin-top:120px"><button data-ctx-placement="save">Save</button> <button data-ctx-placement="limit">Limit</button>'+
      '<p data-ctx-record="business-rule:ord-4" style="padding:20px;width:200px">Wording</p></main>'}):route.abort());
  await page.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
  });
  await page.goto(host+'/acme/orders/7?view=history');
  await page.addScriptTag({path:'plugins/contexture/skills/setup/inspector/contexture-blade.js'});
  await page.evaluate(()=>{
    const rule=(title,rule,extra)=>({kind:'business-rule',title,rule,note:title+' text.',...extra});
    window.ContextureBlade.init({repo:'example',worktree:'local',product:'shop',portal:'http://127.0.0.1:4780',origins:[location.origin],routeCase:'insensitive',
      records:{
        'screen:orders':{kind:'screen',title:'Orders',note:'Review open orders.',features:['feature:orders'],rules:['business-rule:ord-1']},
        'screen:history':{kind:'screen',title:'Order history',note:'Past orders.',features:['feature:orders'],rules:['business-rule:ord-3']},
        'feature:orders':{kind:'feature',title:'Orders',rules:['business-rule:ord-1','business-rule:ord-2','business-rule:ord-3','business-rule:ord-4']},
        'business-rule:ord-1':rule('ORD-1 — Order limit','ORD-1',{flag:'differs',detail:'The code allows eleven.'}),
        'business-rule:ord-2':rule('Draft only','ORD-2'),
        'business-rule:ord-3':rule('History kept','ORD-3',{tests:['keeps history'],testCount:2}),
        'business-rule:ord-4':rule('Wording rule','ORD-4',{flag:'drift'})},
      routes:{'/:tenant/orders/:id?':[{id:'screen:orders'},{id:'feature:orders',kind:'feature'},
        {id:'operation:save',kind:'operation',placement:'save',title:'Save order'},{id:'business-rule:ord-1',placement:'save'},
        {id:'business-rule:ord-1',placement:'limit',title:'Limit'},{id:'business-rule:ord-2',placement:'limit'}],
        '/:tenant/orders/:id??view=history':[{id:'screen:history'}]}});
  });
  const overview=page.getByRole('button',{name:'Open page context'});
  await overview.click();
  await page.getByRole('heading',{name:'Order history'}).waitFor();
  await page.getByText('Past orders.').waitFor();
  // Visible controls bring their rules, the data-ctx-record marker included.
  await page.getByText('On this page · 4').waitFor();
  assert.equal(await page.getByText(/Also applies/).count(),0);
  await page.getByText('Test coverage · 2 written').waitFor();
  // Disagreements sort first. Titles drop the code, which shows beside them.
  const headings=await page.locator('article h2').allTextContents();
  assert.equal(headings[0],'Order limitORD-1');
  assert.equal(await page.getByText('Product and rule disagree').count(),1);
  assert.ok(headings.every(title=>!title.includes('ORD-1 —')));
  await page.getByText('ORD-1 — Order limit text.',{exact:true}).waitFor();
  await page.getByText('Applies to Save order, Limit').waitFor();
  // Switching tabs in the page updates the open drawer.
  await page.evaluate(()=>history.pushState(null,'','/acme/orders/7'));
  await page.getByRole('heading',{name:'Orders',exact:true}).waitFor();
  await page.getByText('On this page · 3').waitFor();
  await page.getByText('Also applies: Orders · 1').waitFor();
  const select=page.locator('aside select');
  await page.getByText('Request a change').click();
  await select.selectOption('business-rule:ord-2');
  await page.locator('aside textarea').fill('Allow drafts to be copied.');
  const formUrl=await page.getByRole('link',{name:/Open request form/}).getAttribute('href');
  assert.match(formUrl,/id=business-rule%3Aord-2.*feedback=1$/);
  assert.doesNotMatch(formUrl,/drafts/);
  await page.getByRole('button',{name:'Copy change request'}).click();
  await page.getByText(/Copied\./).waitFor();
  const copied=JSON.parse(await page.evaluate(()=>window.copied));
  assert.deepEqual([copied.id,copied.placement],['business-rule:ord-2','limit']);
  // An undocumented address says so and points to the nearest page.
  await page.evaluate(()=>history.pushState(null,'','/acme/orders/7/lines'));
  await page.getByRole('heading',{name:'This page is not documented yet'}).waitFor();
  await page.getByText('Nearest documented page:').waitFor();
  assert.equal(await page.getByText(/Business rules ·|On this page ·/).count(),0);
  await page.keyboard.press('Escape');
  // A data-ctx-record marker opens its record.
  await page.evaluate(()=>history.pushState(null,'','/acme/orders/7'));
  await page.getByText('Wording',{exact:true}).hover();
  await page.getByRole('button',{name:'Inspect Wording rule'}).click();
  await page.getByText('Wording has changed').waitFor();
  assert.deepEqual(errors,[]);
});

test('embed connects a whole ASP.NET Core application once and names what is left',t=>{
  const {hosting,install,inspector,write,root}=host(t);
  hosting('--confirm','offline','enable');
  assert.throws(()=>inspector('embed','--product','sample'),/Use install first/);
  install();
  const project=(refs='',sdk='Web')=>'<Project Sdk="Microsoft.NET.Sdk.'+sdk+'"><ItemGroup>'+refs+'</ItemGroup></Project>';
  write('app/portal/Portal.csproj',project('<ProjectReference Include="..\\shared\\Shared.csproj" />'));
  write('app/worker/Worker.csproj',project('<ProjectReference Include="../portal/Portal.csproj" />'));
  write('app/shared/Shared.csproj',project('','Razor'));
  write('app/shared/Views/_Layout.cshtml','<!DOCTYPE html><html><body><script src="/__contexture/0.14.1/contexture-blade.js"></script></body></html>');
  write('app/portal/Program.cs','// app.UseContexture(x) is only mentioned here\napp.UseInspector();');
  const check=()=>inspector('embed','--product','sample','--check');
  const before=check();
  assert.equal(before.connected,false);
  assert.deepEqual(before.notConnected,[{kind:'aspnet',file:'app/portal/Portal.csproj',pages:1}]);
  assert.deepEqual(before.withoutPages,['app/worker/Worker.csproj']);
  assert.match(before.steps[0],/--into FOLDER.*first middleware/);
  // An integration from an earlier release hears about it from the upgrade.
  assert.equal(inspector('upgrade','--product','sample').embedding.connected,false);
  assert.throws(()=>inspector('embed','--product','sample','--into','../outside'),/folder of this repository/);
  const outside=join(dirname(root),'outside');
  mkdirSync(outside);symlinkSync(outside,join(root,'app/link'));
  assert.throws(()=>inspector('embed','--product','sample','--into','app/link/new'),/leaves this repository/);
  assert.deepEqual(readdirSync(outside),[]);
  assert.equal(inspector('embed','--product','sample','--into','app/shared/Development').adapter.state,'added');
  const file=join(root,'app/shared/Development/ContextureEmbedding.cs');
  assert(readFileSync(file).equals(readFileSync('plugins/contexture/skills/setup/inspector/ContextureEmbedding.cs')));
  // The portal reaches the connection through the host's own extension method.
  write('app/shared/Inspector.cs','public static class Inspector { public static void UseInspector(this WebApplication app) => app.UseContexture("/dev"); }');
  const open=check();
  // Without a build switch the same code would reach production.
  assert.deepEqual([open.connected,open.shipsToProduction],[false,['app/shared/Inspector.cs']]);
  write('app/shared/Inspector.cs','public static class Inspector { public static void UseInspector(this WebApplication app) {\n#if CONTEXTURE_INSPECTOR\napp.UseContexture("/dev");\n#endif\n} }');
  assert.match(check().steps.join(),/No project defines CONTEXTURE_INSPECTOR/);
  write('app/shared/Shared.csproj','<Project Sdk="Microsoft.NET.Sdk.Razor"><PropertyGroup><DefineConstants Condition="\'$(Inspector)\' == \'true\'">CONTEXTURE_INSPECTOR</DefineConstants></PropertyGroup></Project>');
  const after=check();
  assert.equal(after.connected,true);
  assert.deepEqual(after.perPage,['app/shared/Views/_Layout.cshtml']);
  assert.match(after.steps.join(),/Remove the script/);
  write('app/shared/Views/_Layout.cshtml','<!DOCTYPE html><html><body></body></html>');
  assert.deepEqual(check().steps.map(step=>/verify --release/.test(step)),[true]);
  // A host edit is never overwritten without a review.
  writeFileSync(file,'// edited');
  assert.throws(()=>inspector('embed','--product','sample'),/edited here/);
  assert.equal(inspector('embed','--product','sample','--accept','ContextureEmbedding.cs').adapter.state,'replaced');
  const config=join(root,'contexture/inspector/sample/inspector.json');
  writeFileSync(config,JSON.stringify({...JSON.parse(readFileSync(config)),enabled:false}));
  assert.throws(check,/switched this integration off/);
});

test('the Node middleware adds the script to every full page and leaves everything else alone',async t=>{
  const fixture=host(t);
  fixture.hosting('--confirm','offline','enable');
  const {directory,src}=fixture.install();
  const {createServer,request}=await import('node:http');
  const page='<!doctype html><html><body>Hi é</body></html>',tag='<script src="'+src+'" defer></script>';
  const routes={
    '/end':res=>{res.setHeader('Content-Type','text/html');res.setHeader('Content-Length',Buffer.byteLength(page));res.end(page)},
    '/head':res=>{res.writeHead(404,{'Content-Type':'text/html; charset=utf-8','Content-Length':Buffer.byteLength(page)});res.end(page)},
    '/chunks':res=>{res.writeHead(200,'Fine',['Content-Type','text/html','Set-Cookie','a=1','Set-Cookie','b=2']);res.write('\n ');res.write(Buffer.from(page.slice(0,20)));res.end(page.slice(20))},
    '/tagged':res=>{res.setHeader('Content-Type','text/html');res.end(page+tag)},
    '/fragment':res=>{res.setHeader('Content-Type','text/html');res.end('<div>Row</div>')},
    '/json':res=>{res.setHeader('Content-Type','application/json');res.end(page)},
    '/download':res=>{res.setHeader('Content-Type','text/html');res.setHeader('Content-Disposition','attachment');res.end(page)},
    '/redirect':res=>{res.writeHead(302,{Location:'/end'});res.end()}
  };
  const server=createServer((req,res)=>middleware(req,res,()=>routes[req.url](res)));
  t.after(()=>{server.closeAllConnections();server.close()});
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const origin='http://127.0.0.1:'+server.address().port;
  const file=join(directory,'inspector.json');
  writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file)),origins:[origin]}));
  const saved=[process.env.NODE_ENV,process.env.CONTEXTURE_INSPECTOR];
  [process.env.NODE_ENV,process.env.CONTEXTURE_INSPECTOR]=['development','1'];
  t.after(()=>['NODE_ENV','CONTEXTURE_INSPECTOR'].forEach((name,i)=>saved[i]===undefined?delete process.env[name]:process.env[name]=saved[i]));
  const {middleware}=await import(pathToFileURL(join(directory,'build.mjs')));
  const get=(path,accept='text/html,*/*',method='GET')=>new Promise((done,fail)=>request(origin+path,{method,headers:{accept}},res=>{
    let body='';res.setEncoding('utf8').on('data',d=>body+=d).on('end',()=>done({status:res.statusCode,message:res.statusMessage,...(res.headers['set-cookie']?{cookies:res.headers['set-cookie']}:{}),body}))}).on('error',fail).end());
  // Without any record there is no map yet. The page still loads.
  assert.equal((await get('/end')).body,page);
  records(fixture);
  assert.equal((await get('/end')).body,page+tag);
  assert.deepEqual(await get('/head'),{status:404,message:'Not Found',body:page+tag});
  assert.deepEqual(await get('/chunks'),{status:200,message:'Fine',cookies:['a=1','b=2'],body:'\n '+page+tag});
  assert.equal((await get('/end','application/json')).body,page);
  assert.equal((await get('/end','text/html','HEAD')).body,'');
  assert.equal((await get('/tagged')).body,page+tag);
  assert.equal((await get('/fragment')).body,'<div>Row</div>');
  assert.equal((await get('/json')).body,page);
  assert.equal((await get('/download')).body,page);
  assert.deepEqual(await get('/redirect'),{status:302,message:'Found',body:''});
  assert.equal((await get(src)).status,200);
});

test('verify finds any trace of the inspector in a production build of any stack',async t=>{
  const {inspector,write,root}=host(t);
  const {gzipSync,brotliCompressSync}=await import('node:zlib');
  const tag='<html><script src="/__contexture/1.0.0/contexture-blade.js" defer></script></html>';
  const failed=(...args)=>{try{inspector('verify',...args)}catch(error){return JSON.parse(error.stdout)}throw Error('Expected a failure')};
  write('out/index.html','<html><button data-ctx-placement="save">Save</button></html>');
  // Placement markers are plain attributes, not the inspector.
  assert.deepEqual(inspector('verify','--release',join(root,'out')).release,{clean:true,files:1,found:[],unread:[]});
  write('out/app.dll',Buffer.concat([Buffer.from([0,1,2]),Buffer.from('contexture-blade.js','utf16le')]));
  write('out/page.html.gz',gzipSync(tag));
  write('out/page.html.br',brotliCompressSync(tag));
  write('out/assets/main.js','load("/__contexture/x")');
  write('out/app.war','zip');
  const {release}=failed('--release',join(root,'out'));
  assert.deepEqual([release.clean,release.found,release.unread],[false,['app.dll','assets/main.js','page.html.br','page.html.gz'],['app.war']]);
  assert.throws(()=>inspector('verify'),/--page ADDRESS/);
  assert.throws(()=>inspector('verify','--page','https://example.com/'),/on this computer/);
});

test('the usage index is short, keyed like the published pages and limited to 100 KB',async()=>{
  const {usageIndex,notOurs,fnv}=await import(pathToFileURL(resolve('plugins/contexture/skills/setup/inspector/build.mjs')).href);
  assert.equal(fnv(''),(0x811c9dc5).toString(36));
  assert.equal(fnv('a'),(0xe40c292c).toString(36));
  const routes={'/:tenant/orders/:id?':[],'/:tenant/orders/:id??view=history':[],'/:tenant/a':[],'/:tenant/b':[],'/:tenant/c':[]};
  const pages={'/:tenantSlug/orders/:id?':{actions:['/:tenantSlug/api/orders/:orderId/print','/api/log','/:tenantSlug/orders/:id?']},
    '/:tenantSlug/orders/:id??view=history':{actions:['/:tenantSlug/api/orders/:orderId/print','/api/log','/api/history']},
    '/:tenantSlug/a':{actions:['/api/log']},'/:tenantSlug/b':{actions:['/api/log']},'/:tenantSlug/c':{actions:['/api/log','/x/:id']}};
  const surface={actions:['/api/log','/:tenantSlug/api/orders/:orderId/print','/:tenantSlug/api/orders/:id/print','/api/history','/x/:id','/:tenantSlug/orders/:id?','/api/unused','bad route']
    .map(route=>({route,methods:['GET'],path:'app/x.cs'})),controls:['#save','#row-*','@name'],scripts:['js/app.js'],outputs:['/dist/'],pages};
  const screens=new Map([['screen:orders',{route:'/:tenant/orders/:id?',rules:[],features:['feature:orders']}],
    ['screen:orders-history',{route:'/:tenant/orders/:id??view=history',rules:['business-rule:x'],features:['feature:orders']}],
    ['screen:a',{route:'/:tenant/a',rules:['business-rule:x'],features:['feature:a']}]]);
  const published={'screen:orders':{undocumented:true},'screen:orders-history':{undocumented:true},'screen:a':{}};
  const usage=usageIndex(surface,{routes,screens,published,excluded:notOurs([{path:'/vendor/*',reason:'Third-party widget.'}])});
  // Page addresses are known as pages; parameter names read :v; the most linked action comes first.
  assert.deepEqual(usage.actions,['/api/log','/:v/api/orders/:v/print','/api/history','/x/:v','/api/unused']);
  // Every page has links["*"]; a tab lists its links only when they differ from its page's.
  assert.deepEqual(usage.links,{'*':[0],'/:tenant/c':[3],'/:tenant/orders/:id?':[1],'/:tenant/orders/:id??view=history':[1,2]});
  assert.deepEqual([usage.controls,usage.patterns,usage.scripts,usage.outputs],[[fnv('#save'),fnv('@name')].sort(),['#row-*'],[fnv('js/app.js')],['/dist/']]);
  assert.deepEqual(usage.thin,{'/:tenant/orders/:id?':['description','rules'],'/:tenant/orders/:id??view=history':['description']});
  assert.deepEqual(usage.notOurs,['/vendor/*']);
  const {digest,...rest}=usage;
  assert.equal(digest,createHash('sha256').update(JSON.stringify(rest)).digest('hex').slice(0,16));
  assert.deepEqual(usageIndex(surface,{routes,screens,published}),{...usageIndex(surface,{routes,screens,published})},'repeatable');
  // Another spelling of a page has the same links and the same missing marks.
  const spelled=usageIndex(surface,{routes:{...routes,'/:tenant/orders/index':[]},screens,published,added:new Map([['/:tenant/orders/index','/:tenant/orders/:id?']])});
  assert.deepEqual([spelled.links['/:tenant/orders/index'],spelled.thin['/:tenant/orders/index']],[usage.links['/:tenant/orders/:id?'],usage.thin['/:tenant/orders/:id?']]);
  // A very large product gives up the links, never the build.
  assert.equal(usageIndex(surface,{routes,screens,published,limit:200}).links,null);
  for(const bad of [{path:'/x'},{path:'x',reason:'r'},{path:'/x?q=1',reason:'r'},{path:'/x',reason:' '},{path:'/x',reason:'r',extra:1},'/x'])
    assert.throws(()=>notOurs([bad]),/notOurs/,JSON.stringify(bad));
  assert.deepEqual(notOurs([{path:'#chat-*',reason:'Support chat.'},{path:'vendor/widget.js',reason:'Vendor.'}]),['#chat-*','vendor/widget.js']);
});

test('a host build publishes usage only for a product whose reference has a surface',t=>{
  const fixture=host(t);
  const {hosting,install,run}=fixture;
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const reference=records(fixture);
  const build=()=>run(join(directory,'build.mjs'),'--development');
  const map=()=>JSON.parse(readFileSync(join(directory,'dev',version,'contexture-map.json'),'utf8'));
  build();
  assert.equal(map().usage,undefined);
  reference.surface={actions:[{route:'/:tenantSlug/api/orders/:id/save',methods:['POST'],path:'app/Orders.cs'}],controls:['#save'],scripts:[],outputs:[],
    pages:{'/:tenantSlug/orders/:id?':{actions:['/:tenantSlug/api/orders/:id/save']}}};
  writeFileSync(join(fixture.root,'contexture/products/sample/reference.json'),JSON.stringify(reference));
  const file=join(directory,'inspector.json'),config=JSON.parse(readFileSync(file));
  writeFileSync(file,JSON.stringify({...config,notOurs:[{path:'/vendor/*',reason:'A third-party widget.'}]}));
  const {coverage}=build();
  const usage=map().usage;
  assert.deepEqual(usage.actions,['/:v/api/orders/:v/save']);
  assert.deepEqual(usage.links,{'/:tenantSlug/orders/:id?':[0]});
  assert.deepEqual(usage.notOurs,['/vendor/*']);
  assert.equal(coverage.usageBytes,Buffer.byteLength(JSON.stringify(usage)));
  writeFileSync(file,JSON.stringify({...config,notOurs:[{path:'/vendor/*'}]}));
  assert.throws(build,/exactly a path and a reason/);
});

test('a page answers with its default action written out and never becomes ambiguous',t=>{
  const fixture=host(t);
  const {hosting,install,run,root}=fixture;
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const reference=records(fixture);
  const build=()=>run(join(directory,'build.mjs'),'--development');
  const routes=()=>JSON.parse(readFileSync(join(directory,'dev',version,'contexture-map.json'),'utf8')).routes;
  build();
  const before=routes(),[page]=Object.keys(before).filter(route=>!route.includes('?')||/\/:\w+\?$/.test(route));
  assert(page,JSON.stringify(Object.keys(before)));
  const other=Object.keys(before).find(route=>route!==page)||page;
  reference.surface={actions:[],controls:[],scripts:[],outputs:[],pages:{},
    aliases:{'/spelled/out':page,[other]:page,'/nowhere':'/not-a-page','bad address':page}};
  writeFileSync(join(root,'contexture/products/sample/reference.json'),JSON.stringify(reference));
  build();
  const after=routes();
  assert.deepEqual(after['/spelled/out'],before[page]);
  // A page keeps its own records even if another page claims the address. An unknown target adds nothing.
  assert.deepEqual(after[other],before[other]);
  assert.equal(after['/nowhere'],undefined);
  assert.deepEqual(Object.keys(after).filter(route=>!(route in before)&&!route.startsWith('/spelled/out')),[]);
});

test('inspector shows its release and docks on either edge until pulled back out',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:1080,height:640},hasTouch:true});
    page.setDefaultTimeout(4000);
    const origin='http://localhost:4242';
    const assets=resolve(setup,'../inspector');
    await page.route('**/*',route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==='/contexture-blade.js'||path==='/contexture-inspect.svg')
        return route.fulfill({path:join(assets,path)});
      return route.fulfill({contentType:'text/html',body:`<!doctype html><body style="height:200vh">
        <img src="/contexture-inspect.svg" style="position:fixed;inset:0;width:100%;height:100%" alt="">
        <script src="/contexture-blade.js" data-ctx-version="${release}" data-ctx-origins="${origin}"
          data-ctx-portal="http://localhost:4780" data-ctx-repo="demo"
          data-ctx-product="sample" data-ctx-worktree="local"></script>`});
    });
    await page.addInitScript(()=>{
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(options){return attach.call(this,{...options,mode:'open'})};
    });
    // Existing rightmost positions must keep their switch and preference.
    await page.context().addCookies([{name:'ctx_demo_sample',value:'0,1,0',url:origin}]);
    await page.goto(origin);
    const icon=page.getByRole('button',{name:'Open page context'});
    const toggle=page.getByRole('switch',{name:'Contexture hover'});
    const label=page.getByText(release,{exact:true});
    const paint=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const drag=async (x,y)=>{
      const box=await icon.boundingBox();
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down();
      await page.mouse.move(x,y,{steps:12});
      await page.mouse.up();
    };
    const checkEdge=async side=>{
      await paint();
      const box=await icon.boundingBox();
      assert.deepEqual([box.width,box.height],[22,20]);
      if (side==='left') assert.equal(box.x,0);
      else assert.equal(box.x+box.width,await page.evaluate(()=>document.documentElement.clientWidth));
      assert.equal(await toggle.isVisible(),false);
      assert.equal(await label.isVisible(),false);
      assert.ok(await icon.locator('img').isVisible());
      assert.ok(box.y>=0 && box.y+box.height<=page.viewportSize().height);
      return box;
    };
    assert.equal(await label.evaluate(el=>getComputedStyle(el).fontSize),'10px');
    const sw=await toggle.boundingBox(),number=await label.boundingBox();
    assert.ok(number.y>=sw.y+sw.height);
    assert.ok(Math.abs((number.x+number.width/2)-(sw.x+sw.width/2))<1);
    const switchColors=()=>toggle.evaluate(el=>[getComputedStyle(el).backgroundColor,
      getComputedStyle(el,'::before').backgroundColor]);
    assert.equal(await toggle.isChecked(),false);
    assert.deepEqual(await switchColors(),['rgb(82, 101, 139)','rgb(255, 255, 255)']);
    await drag(1,320);
    const left=await checkEdge('left');
    await drag(left.width/2+4,500);
    const lower=await checkEdge('left');
    assert.ok(lower.y>left.y);
    const bottomGap=640-lower.y-lower.height;
    await page.goto(origin+'/another-page');
    assert.deepEqual(await checkEdge('left'),lower);
    await icon.click();
    await page.getByRole('button',{name:'Close Contexture'}).waitFor();
    await page.keyboard.press('Escape');
    await checkEdge('left');
    await page.setViewportSize({width:320,height:568});
    assert.equal((await checkEdge('left')).y,568-lower.height-bottomGap);
    await page.setViewportSize({width:320,height:90});
    assert.equal((await checkEdge('left')).y,0);
    await icon.press('ArrowLeft');
    await page.setViewportSize({width:320,height:568});
    assert.equal((await checkEdge('left')).y,568-lower.height-bottomGap);
    await drag(11,1);
    assert.equal((await checkEdge('left')).y,0);
    await drag(11,567);
    assert.equal((await checkEdge('left')).y,568-lower.height);
    await drag(11,80);
    const upper=await checkEdge('left');
    await page.setViewportSize({width:320,height:480});
    assert.equal((await checkEdge('left')).y,upper.y);
    await page.setViewportSize({width:320,height:568});
    await checkEdge('left');
    await drag(140,240);
    assert.equal(await toggle.isChecked(),false);
    await toggle.click();
    await page.mouse.move(150,380);
    assert.deepEqual(await switchColors(),['rgb(86, 225, 232)','rgb(16, 32, 75)']);
    await drag(319,300);
    const pinned=await checkEdge('right');
    await page.evaluate(()=>{scrollTo(0,180);history.pushState(null,'','/next');});
    assert.deepEqual(await checkEdge('right'),pinned);
    await page.reload();
    await page.setViewportSize({width:768,height:360});
    const resized=await checkEdge('right');
    assert.equal(360-resized.y-resized.height,568-pinned.y-pinned.height);
    const session=await page.context().newCDPSession(page);
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
    await paint();
    const zoomed=await icon.boundingBox();
    const view=await page.evaluate(()=>({right:visualViewport.offsetLeft+visualViewport.width,
      top:visualViewport.offsetTop,bottom:visualViewport.offsetTop+visualViewport.height}));
    assert.equal(zoomed.x+zoomed.width,view.right);
    assert.ok(zoomed.y>=view.top && zoomed.y+zoomed.height<=view.bottom);
    await session.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
    assert.deepEqual(await checkEdge('right'),resized);
    await icon.press('ArrowLeft');
    assert.ok(await toggle.isChecked());
    assert.ok(await label.isVisible());
    await icon.press('ArrowRight');
    await icon.press('ArrowRight');
    const right=await checkEdge('right');
    const touch=(type,x)=>session.send('Input.dispatchTouchEvent',{type,
      touchPoints:type==='touchEnd'?[]:[{x,y:right.y+right.height/2}]});
    await touch('touchStart',right.x+right.width/2);
    await touch('touchMove',400);
    await touch('touchEnd');
    await label.waitFor();
    assert.ok(await toggle.isChecked());
    assert.equal(await page.getByRole('button',{name:'Close Contexture'}).count(),0);
  });

test('the component icon and outline stay in the target layer below modals and work inside them',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage(),errors=[];
  page.setDefaultTimeout(3500);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:`<!doctype html>
    <style>
      main{position:relative;z-index:2;margin:130px;width:330px;transform:translate(10px,20px)}
      section{position:relative;z-index:9000;background:white;height:100px}
      #cover{position:fixed;inset:0;background:#333;z-index:3}
      #sheet{margin:200px;padding:50px;background:white;transform:scale(.8)}
      button{position:relative;z-index:4}
    </style>
    <main><section tabindex="0" data-ctx-placement="photo">Photo</section></main>
    <div id="cover" hidden><div id="sheet" role="dialog" aria-modal="true"><button>Retake</button></div></div>
    <dialog><button>Confirm</button></dialog>
    <div popover id="menu"><button>Menu item</button></div>`}));
  await page.addInitScript(()=>{
    const attach=Element.prototype.attachShadow;
    Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})};
  });
  await page.goto('http://localhost:5100/equipment');
  await page.addScriptTag({path:'plugins/contexture/skills/setup/inspector/contexture-blade.js'});
  await page.evaluate(()=>{
    window.ContextureBlade.init({repo:'demo',product:'sample',worktree:'local',origins:[location.origin],
      portal:'http://localhost:4780',routes:{'/equipment':[
        {kind:'screen',id:'screen:equipment',title:'Equipment'},
        {kind:'feature',id:'feature:photo',title:'Take a photo',placement:'photo'}]}});
  });
  const picker=page.locator('.picker'),ring=page.locator('.ring');
  async function checkHint(selector){
    const element=page.locator(selector);
    await element.hover();
    await picker.waitFor();
    const box=await element.boundingBox(),highlight=await ring.boundingBox();
    for(const key of ['x','y','width','height'])assert.ok(Math.abs(box[key]-highlight[key])<1,key);
    const z=await element.evaluate(el=>getComputedStyle(el).zIndex);
    for(const part of [picker,ring])assert.equal(await part.evaluate(el=>getComputedStyle(el).zIndex),z);
    await picker.click();
    const close=page.getByRole('button',{name:'Close Contexture'});
    await close.waitFor();
    if(selector.startsWith('dialog')){
      await page.keyboard.press('Escape');
      await close.waitFor({state:'hidden'});
      assert.ok(await page.locator('dialog:modal').isVisible());
    }else await close.click();
  }
  const tab=page.getByRole('button',{name:'Open page context'});
  const photo=page.locator('section');
  for(const side of ['Right','Left']){
    await photo.hover();
    await picker.waitFor();
    if(side==='Right')await tab.press('ArrowRight');
    else{
      const box=await tab.boundingBox();
      await page.mouse.move(box.x+5,box.y+5);
      await page.mouse.down();
      await page.mouse.move(0,220);
      await page.mouse.up();
    }
    assert.equal(await tab.evaluate(e=>e.closest('[data-edge]')?.dataset.edge),side.toLowerCase());
    await photo.focus();
    await photo.hover();
    await page.keyboard.press('Alt+Shift+c');
    assert.equal(await picker.isVisible(),false);
    assert.equal(await ring.isVisible(),false);
    assert.equal(await page.getByRole('button',{name:'Close Contexture'}).isVisible(),false);
    await tab.press(side==='Right'?'ArrowLeft':'ArrowRight');
    await page.mouse.move(50,50);
  }
  await page.locator('section').hover();
  const icon=await picker.boundingBox();
  // The app opens a modal while the pointer is stationary, over a high-z child of a low-z parent.
  const front=await page.evaluate(({x,y})=>{
    document.querySelector('#cover').hidden=false;
    return document.elementFromPoint(x+16,y+16).id;
  },icon);
  assert.equal(front,'cover');
  // With equal levels, the later overlay wins by document order. Restyling
  // the target while it is selected should move its hint with it.
  await page.evaluate(()=>{
    document.querySelector('main').style.cssText='z-index:auto;transform:none';
    document.querySelector('section').style.zIndex='3';
  });
  assert.equal(await picker.evaluate(el=>getComputedStyle(el).zIndex),'3');
  assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x+16,y+16).id,await picker.boundingBox()),'cover');
  await page.locator('#cover').evaluate(el=>el.hidden=true);
  await checkHint('section');
  await page.locator('#cover').evaluate(el=>el.hidden=false);
  await checkHint('#sheet > button');
  await page.locator('#cover').evaluate(el=>el.hidden=true);
  await page.locator('dialog').evaluate(el=>el.showModal());
  await checkHint('dialog > button');
  await page.locator('dialog').evaluate(el=>el.close());
  await page.locator('#menu').evaluate(el=>el.showPopover());
  await checkHint('#menu > button');
  await page.evaluate(()=>window.ContextureBlade.teardown());
  assert.equal(await page.locator('.picker,.ring,[data-contexture-blade]').count(),0);
  assert.deepEqual(errors,[]);
});

test('the development map follows standalone rule citations without publishing source paths',t=>{
  const fixture=host(t);
  const {hosting,install,write,run}=fixture;
  hosting('--confirm','offline','enable');
  const {directory,version}=install();
  const reference=records(fixture);
  write('contexture/products/sample/business-rules/extra.json',JSON.stringify({
    id:'business-rule:extra',kind:'business-rule',title:'Line total',links:[],fields:{'Rule ID':'ORD-9'}}));
  reference.ruleEvidence={'business-rule:extra':{ruleId:'ORD-9','Implemented in':'app/Orders.cshtml',Tests:'tests/internal.test.js · sums lines'}};
  write('contexture/products/sample/reference.json',JSON.stringify(reference));
  const {mount}=run(join(directory,'build.mjs'),'--development');
  const map=JSON.parse(readFileSync(join(mount,version,'contexture-map.json'),'utf8'));
  assert.ok(map.records['screen:orders'].rules.includes('business-rule:extra'));
  assert.deepEqual(map.records['business-rule:extra'].tests,['sums lines']);
  assert.ok(!JSON.stringify(map).includes('tests/internal.test.js'));
});
