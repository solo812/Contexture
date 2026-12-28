import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {load} from '../plugins/contexture/skills/contexture-maintain/scripts/reference-parts.mjs';

const skills=resolve('plugins/contexture/skills');

test('a miss is re-scanned in the next session, closes when found and is otherwise profiled first',t=>{
  const base=realpathSync(mkdtempSync(join(tmpdir(),'usage-')));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const root=join(base,'host'),state=join(base,'state');
  const env={...process.env,XDG_CONFIG_HOME:join(base,'config'),CONTEXTURE_STATE_DIR:state,NODE_ENV:'development',CONTEXTURE_INSPECTOR:'1'};
  const write=(file,body)=>{mkdirSync(dirname(join(root,file)),{recursive:true});writeFileSync(join(root,file),typeof body==='string'?body:JSON.stringify(body))};
  const run=(file,args,input)=>JSON.parse(execFileSync(process.execPath,[join(skills,file),...args],{cwd:root,env,input,encoding:'utf8',stdio:'pipe'}));
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['app']},agent:{enabled:true}});
  const controller=extra=>'using Microsoft.AspNetCore.Mvc;\n[Route("orders")]\npublic class OrdersController : Controller {\n  [HttpGet("")] public IActionResult Index() => View();\n'+extra+'}\n';
  write('app/Controllers/OrdersController.cs',controller(''));
  write('app/Views/Orders/Index.cshtml','<h1>Orders</h1><form id="saveOrder"><button name="Save">Save</button></form>');
  const git=(...args)=>execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=test@example.org','-c','commit.gpgsign=false','-c','core.hooksPath=/dev/null',...args]);
  git('init','-q');git('add','.');git('commit','-qm','fixture');
  run('setup/scripts/hosting.mjs',['--confirm','offline','enable']);
  run('setup/scripts/inspector.mjs',['install','--product','shop','--origin','http://localhost:5100','--portal','http://localhost:4780']);
  execFileSync(process.execPath,[join(skills,'contexture-maintain/scripts/apply.mjs'),'--root','.','--working-tree'],{cwd:root,env,stdio:'pipe'});
  run('contexture-maintain/scripts/agent.mjs',['enable']);
  execFileSync(process.execPath,[join(root,'contexture/inspector/shop/build.mjs'),'--development'],{cwd:root,env,stdio:'pipe'});

  // What the local service stores after a visit.
  const hash=value=>createHash('sha256').update(value).digest('hex');
  const dir=join(state,hash('/api/v1/workspaces/demo/local-'+hash(root).slice(0,24)+'/shop'));
  mkdirSync(dir,{recursive:true});
  const seen=at=>({count:3,first:at,last:at,index:'0123456789abcdef'});
  const store=items=>writeFileSync(join(dir,'usage.json'),JSON.stringify({format:'contexture-usage/1',items}));
  const list=()=>run('contexture-maintain/scripts/agent.mjs',['lookup','--product','shop','--missed']);
  const start=()=>run('contexture-maintain/scripts/agent.mjs',['hook'],JSON.stringify({cwd:root,hook_event_name:'SessionStart',session_id:'one'})).hookSpecificOutput.additionalContext;
  assert.equal(list().total,0);
  assert.doesNotMatch(start(),/Real use found/);

  store([{kind:'action',page:'/orders',shape:'/orders/:value/print',...seen('2026-12-15T10:00:00.000Z')},
    {kind:'action',page:'/orders',shape:'/built/at/runtime',...seen('2026-12-15T10:00:00.000Z')},
    {kind:'control',page:'/orders',shape:'#saveOrder',...seen('2026-12-15T10:00:00.000Z')},
    {kind:'thin',page:'/orders',shape:'description,rules',...seen('2026-12-15T10:00:00.000Z')}]);
  // The named control is known already, so it needs nothing.
  assert.deepEqual(list().missed.map(item=>[item.kind,item.shape,item.tried]),
    [['action','/built/at/runtime',false],['action','/orders/:value/print',false],['thin','description,rules',false]]);

  // The action was written after the last refresh. The session finds it without an agent.
  write('app/Controllers/OrdersController.cs',controller('  [HttpPost("{id}/print")] public IActionResult Print(int id) => Ok();\n'));
  const told=start();
  assert.match(told,/Real use found areas/);
  assert.match(told,/1 used but unknown, 1 used pages not fully described/);
  const left=list().missed;
  assert.deepEqual(left.map(item=>[item.kind,item.shape,item.tried]),[['action','/built/at/runtime',true],['thin','description,rules',false]]);
  assert.match(left[0].summary,/Server action: \/built\/at\/runtime on \/orders \(3 visits, not found in the source\)/);
  const reference=load(join(root,'contexture/products/shop'));
  assert(reference.surface.actions.some(action=>action.route==='/orders/:id/print'));
  assert(!JSON.stringify(reference).includes('built/at/runtime'),'use never writes a record');

  // A gap that was tried once does not cost a scan in every session.
  const mark=readFileSync(join(dir,'usage-refresh.json'),'utf8');
  start();
  assert.equal(readFileSync(join(dir,'usage-refresh.json'),'utf8'),mark);

  const report=run('document-product/scripts/document-product.mjs',[]);
  assert.deepEqual(report.products[0].next.slice(0,2).map(item=>[item.kind,item.missing]),[['used','action'],['used','thin']]);

  // A page's default action written out is the page itself, here and in the open application.
  write('app/Program.cs','app.MapControllerRoute("default", "{controller=Home}/{action=Index}/{id?}");');
  write('app/Controllers/StockController.cs','public class StockController : Controller { public IActionResult Index() => View(); }');
  write('app/Views/Stock/Index.cshtml','<h1>Stock</h1>');
  execFileSync(process.execPath,[join(skills,'contexture-maintain/scripts/apply.mjs'),'--root','.','--working-tree'],{cwd:root,env,stdio:'pipe'});
  const before=JSON.parse(readFileSync(join(dir,'usage.json'))).items;
  store([...before,{kind:'page',page:'/Stock/Index',shape:'/Stock/Index',...seen('2026-12-15T10:00:00.000Z')},
    {kind:'page',page:'/Stock/Other',shape:'/Stock/Other',...seen('2026-12-15T10:00:00.000Z')}]);
  assert.deepEqual(list().missed.filter(item=>item.kind==='page').map(item=>item.shape),['/Stock/Other']);
  const governed=address=>run('contexture-maintain/scripts/agent.mjs',['lookup','--product','shop','--path',address]).screens.map(s=>s.route);
  assert.deepEqual(governed('/Stock/Index'),['/Stock']);
  assert.deepEqual(governed('/stock/index?view=late'),['/Stock']);
  assert.deepEqual(governed('/Stock/Other'),[]);
  store(before);

  // The owner leaves out what is not part of the product.
  const file='contexture/inspector/shop/inspector.json',config=JSON.parse(readFileSync(join(root,file)));
  write(file,{...config,notOurs:[{path:'/built/*',reason:'Third-party widget'}]});
  assert.deepEqual(list().missed.map(item=>item.kind),['thin']);
  assert(existsSync(join(root,'contexture/inspector/shop/dev')));
});
