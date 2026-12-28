import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {analyzeSource,buildGraph} from '../plugins/contexture/skills/contexture-maintain/scripts/solution-graph.mjs';
import {messages,spans} from '../plugins/contexture/skills/contexture-maintain/scripts/solution-view.mjs';
import {diagrams} from '../plugins/contexture/skills/contexture-maintain/scripts/diagrams.mjs';
import {workingState} from '../plugins/contexture/skills/contexture-maintain/scripts/drift.mjs';
import {decode,encode,linkFiles} from '../plugins/contexture/skills/contexture-maintain/scripts/solution-files.mjs';
import {explorerFixture} from './explorer-fixture.mjs';
import {savedDiagrams} from './fixtures/saved-diagrams.mjs';

function graph(inputs){
  return buildGraph(Object.entries(inputs).map(([path,text])=>({...analyzeSource(path,text),products:['commerce']})),{});
}

test('trace a literal route, parallel await, event delivery, store and test without copying payloads',()=>{
  const g=graph({
    'web/visit.ts':"async function book() { await fetch('/visit', {method:'POST'}); }",
    'api/visit.ts':`router.post('/visit', schedule);
      // Rule: VISIT-1
      async function schedule(){
        await Promise.all([charge(),check()]);
        bus.publish("scheduled", "do not retain me");
      }`,
    'app/charge.ts':"function charge(){ db.save(); }",
    'app/check.ts':"function check(){ fetch('https://billing.example/route?private'); }",
    'worker/send.ts':"bus.subscribe('scheduled',notify); function notify(){ sendEmail(); }",
    'tests/billing.test.ts':"charge();",
  });
  const byName=name=>g.nodes.find(n=>n.name===name);
  const entry=byName('book'),rows=messages(g.nodes,entry);
  assert.equal(entry.edges[0].to,byName('schedule').id);
  assert.deepEqual(byName('schedule').rules,['VISIT-1']);
  assert.equal(byName('schedule').edges[0].parallel,byName('schedule').edges[1].parallel);
  assert(rows.findIndex(e=>e.mode==='join')>rows.findIndex(e=>e.name==='check'));
  assert.equal(byName('db').kind,'Data store');
  assert.equal(byName('billing.example').kind,'External service');
  assert.equal(byName('charge').tests[0].line,1);
  assert.equal(rows.filter(e=>e.mode==='delivery').length,1);
  assert.equal(byName('scheduled').edges[0].to,byName('notify').id);
  assert(!rows.some(e=>e.mode==='return'&&e.from===byName('scheduled').id));
  assert.doesNotMatch(JSON.stringify(g),/private|retain me/);
});

test('C# controller and Python handler preserve await, source line and ambiguous targets',()=>{
  const g=graph({
    'BookingsController.cs':`[Route("api/[controller]")]
class BookingsController {
  [HttpPost("book")]
  public async Task Book() { await SaveAsync(); Check(); }
}`,
    'Storage.cs':'class Storage { public Task SaveAsync() { db.SaveChanges(); } }',
    'A.cs':'class A { void Check() {} }',
    'B.cs':'class B { void Check() {} }',
    'app.py':'@app.get("/orders")\nasync def orders():\n  await load()\n\ndef load():\n  return 1',
  });
  const book=g.nodes.find(n=>n.name==='Book');
  assert.equal(book.route,'POST /api/Bookings/book');
  assert.equal(book.edges[0].line,4);
  assert.equal(book.edges[0].mode,'await');
  assert.equal(book.edges[1].to,undefined);
  assert.equal(book.edges[1].unresolved,'2 possible targets');
  assert.equal(g.nodes.find(n=>n.route==='GET /orders').edges[0].mode,'await');
});

test('long stacks and cycles remain finite, OTLP timings stay separate',()=>{
  const g=graph({'src/run.js':Array.from({length:180},(_,i)=>'function f'+i+'(){ f'+((i+1)%180)+'(); }').join('\n')});
  assert.equal(messages(g.nodes,g.nodes[0]).length,360);
  const rows=spans({resourceSpans:[{scopeSpans:[{spans:[{traceId:'a',spanId:'b',name:'worker',startTimeUnixNano:'1800000000000000000',endTimeUnixNano:'1800000000000000017'}]}]}]});
  assert.equal(rows[0].end-rows[0].start,17n);
  assert.throws(()=>spans({resourceSpans:[]}));
});

test('owner API isolates the selected product and rejects stale scopes',async t=>{
  const {base,path,owner,agent,root}=await explorerFixture(t);
  const manifest=join(root,'contexture/manifest.json'),dir=join(root,'contexture/diagrams');
  const data=JSON.parse(readFileSync(manifest));
  writeFileSync(manifest,JSON.stringify({...data,roots:{commerce:['app'],other:['desk']}}));
  const get=async(token,status)=>{
    const res=await fetch(base+path+'/context/diagrams',{headers:{Authorization:'Bearer '+token}});
    assert.equal(res.status,status);return res;
  };
  await get(agent,403);await get(owner,404);
  mkdirSync(dir);
  const value={format:'contexture-diagrams/1',product:'commerce',products:['commerce'],repo:'sample',roots:['app'],nodes:[]};
  const file=join(dir,'product-commerce.json');
  writeFileSync(file,JSON.stringify(value));
  assert.deepEqual(await (await get(owner,200)).json(),value);
  writeFileSync(file,JSON.stringify({...value,roots:['desk']}));
  await get(owner,409);
  // The files a refresh saves now. The older finished graph above is still served.
  rmSync(file);const at=realpathSync(root);execFileSync('git',['init','-q',at]);
  for(const [folder,name] of [['app','AppOnly'],['desk','DeskOnly']]){mkdirSync(join(root,folder),{recursive:true});writeFileSync(join(root,folder,name+'.cs'),'class '+name+' { void Run'+name+'() { db.SaveChanges(); } }')}
  const scope={...data,products:['commerce','other'],roots:{commerce:['app'],other:['desk']}},{snapshots}=workingState(at,scope,scope.products,{full:true});
  diagrams(at,scope,snapshots);
  const saved=await (await get(owner,200)).json();
  assert.equal(saved.format,'contexture-diagrams/2');
  assert(saved.files.some(f=>f.path==='app/AppOnly.cs')&&!JSON.stringify(saved).includes('DeskOnly'));
  // The portal links them into the same graph as the offline page.
  assert.deepEqual(linkFiles(saved),savedDiagrams(root).graph('commerce'));
  await get(agent,403);
  const index=join(dir,'index.json'),before=readFileSync(index,'utf8');
  writeFileSync(index,before.replace('"app"','"desk"'));await get(owner,409);writeFileSync(index,before);
  const part=join(dir,'parts',readdirSync(join(dir,'parts')).find(name=>name.startsWith('app-')));
  writeFileSync(part,'<<<<<<< HEAD\n');await get(owner,409);
});

test('what is saved about a file gives back the same graph, and moved code keeps its line',()=>{
  const inputs={'web/visit.ts':"async function book() { await fetch('/visit', {method:'POST'}); if(x)track(); }",
    'api/visit.ts':"router.post('/visit', schedule);\n// Rule: VISIT-1\nasync function schedule(){\n  await Promise.all([charge(),check()]);\n  bus.publish('scheduled');\n}",
    'app/charge.ts':"import {check} from './check';\nexport function charge(){ db.save(); check(); }",'app/check.ts':"export function check(){ fetch('https://billing.example/route'); }",
    'worker/send.ts':"bus.subscribe('scheduled',notify); function notify(){ retry(()=>sendEmail()); }",'web/Cart.tsx':'export function Cart(){ return <Row/> }\nfunction Row(){ return null }',
    'Storage.cs':'class Storage { public Task SaveAsync() { db.SaveChanges(); } }','tests/billing.test.ts':'charge();','notes.sql':'select 1'};
  const files=Object.entries(inputs).map(([path,text])=>analyzeSource(path,text)),roots=['.'];
  const saved=JSON.parse(JSON.stringify(files.map(encode)));
  const plain=value=>JSON.parse(JSON.stringify(value));
  // The last line of a function is only for the local code map, which reads the source itself.
  const strip=nodes=>plain(nodes).map(({last,...n})=>({...n,edges:n.edges.map(({parallel,...e})=>({...e,together:!!parallel}))}));
  const direct=buildGraph(files.map(f=>({...f,products:['a']})),{}),read=linkFiles({repo:'r',products:['a'],roots,files:saved,records:[]});
  assert.deepEqual(strip(read.nodes),strip(direct.nodes));
  assert.deepEqual([plain(read.gaps),plain(read.interfaces)],[plain(direct.gaps),plain(direct.interfaces)]);
  // A line added above leaves everything but the first distance as it was.
  const moved=encode(analyzeSource('app/charge.ts','\n'+inputs['app/charge.ts']));
  assert.equal(decode(moved).functions[0].line,3);
  assert.deepEqual(moved.functions.map(f=>f[2]),saved.find(f=>f.path==='app/charge.ts').functions.map(f=>f[2]));
});

test('inline event handlers preserve retry callbacks',()=>{
  const g=graph({'app.js':`function submit(){bus.publish('placed');}
    bus.subscribe('placed', async () => { await retry(() => notify()); });
    function notify(){ audit(); }`});
  const channel=g.nodes.find(n=>n.kind==='Queue');
  const listener=g.nodes[channel.edges[0].to];
  assert.equal(listener.topic,'placed');
  assert.equal(listener.edges[0].mode,'retry');
  assert.equal(g.nodes[listener.edges[0].to].name,'notify');
});
