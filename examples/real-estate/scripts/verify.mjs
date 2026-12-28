import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createInterface} from 'node:readline';
import {pathToFileURL} from 'node:url';
import {agentPath,environment,example} from './prepare.mjs';
import {requireLab} from './lab.mjs';

const read=path=>JSON.parse(readFileSync(path));
const address=port=>'http://127.0.0.1:'+port;

// The lab's Docker bridge by default, or a given server such as the local binary.
async function mcp(host,env,worktree,server){
  const config=server??read(join(host,'.mcp.json')).mcpServers.contexture_oceanside_realty;
  const proc=spawn(config.command,config.args,{cwd:host,env,stdio:['pipe','pipe','inherit'],timeout:25000});
  const lines=createInterface({input:proc.stdout})[Symbol.asyncIterator]();
  async function send(method,params,id){
    proc.stdin.write(JSON.stringify({jsonrpc:'2.0',method,params,id})+'\n');
    if(!id)return;
    const {value}=await lines.next();
    assert.ok(value,'MCP closed without a response.');
    const result=JSON.parse(value);
    assert.equal(result.id,id);
    assert.ok(!result.error&&!result.result.isError,JSON.stringify(result.error||result.result));
    return result.result.structuredContent??result.result;
  }
  try{
    await send('initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'oceanside-realty-verifier',version:'1'}},1);
    await send('notifications/initialized',{});
    const {workspaces}=await send('tools/call',{name:'list_documentation_workspaces',arguments:{}},2);
    // The relationship view is an MCP App: the tool names a ui:// page the client renders.
    const {tools}=await send('tools/list',{},10);
    const explore=tools.find(t=>t.name==='explore_product_ontology');
    assert.equal(explore?._meta?.ui?.resourceUri,'ui://contexture/ontology.html');
    const {contents:[page]}=await send('resources/read',{uri:'ui://contexture/ontology.html'},11);
    assert.equal(page.mimeType,'text/html;profile=mcp-app');
    assert.match(page.text,/ui\/initialize/);
    for(const [i,product] of ['node','python'].entries()){
      const {scope:workspace}=workspaces.find(row=>row.scope.product===product);
      assert.deepEqual(workspace,{repo:'oceanside-realty',product,worktree});
      const search=await send('tools/call',{name:'get_product_context',arguments:{
        workspace,lookup:{query:'Minimum notice'}
      }},3+i*2);
      assert.ok(search.matches.some(match=>match.id==='business-rule:tour-01'));
      const result=await send('tools/call',{name:'get_product_context',arguments:{
        workspace,lookup:{id:'business-rule:tour-01'}
      }},4+i*2);
      assert.equal(result.record.id,'business-rule:tour-01');
      const implementation=product==='node'?'apps/node/api/tours.mjs':'apps/python/tours.py';
      assert.deepEqual(result.record.fields['Protected paths'].split('\n'),[implementation,'!shared/market.mjs']);
      const view=await send('tools/call',{name:'explore_product_ontology',arguments:{workspace,focus:'business-rule:tour-01'}},12+i);
      assert.equal(view.format,'contexture-ontology-view/1');
      assert.ok(view.edges.some(e=>e.from==='feature:tour'&&e.relation==='governed-by'&&e.to==='business-rule:tour-01'&&e.origin==='authored'));
      assert.ok(view.edges.some(e=>e.relation==='covered-by'&&e.to==='test:tour-01'));
      const term=await send('tools/call',{name:'explore_product_ontology',arguments:{workspace,focus:'term:tour',view:'glossary'}},14+i);
      assert.ok(term.edges.some(e=>e.relation==='uses-term'&&e.to==='term:tour'&&e.from.startsWith('business-rule:tour-')));
      assert.deepEqual(term.terms.find(t=>t.id==='term:tour').avoid,['showing']);
      assert.ok(view.findings.some(f=>f.code==='avoided-wording'&&f.id==='feature:tour'&&f.word==='showing'));
    }
  }finally{proc.stdin.end();}
}

export async function verify(lab,{compose=true,quiet=false,server}={}){
  requireLab(lab);
  const {host,ports,worktree,version}=read(join(lab,'lab.json'));
  const env=environment(lab);
  const reports=[];
  for(const product of ['node','python']){
    const origin=address(ports[product]);
    const check=async(path,status=200)=>{
      const response=await fetch(origin+path);
      assert.equal(response.status,status,origin+path);
      return response;
    };
    const response=await check('/');
    const page=await response.text();
    assert.match(page,/<title>Oceanside Realty · Homes for sale<\/title>/);
    assert.match(page,/aria-label="Oceanside Realty home"/);
    assert.doesNotMatch(page,/{{\w+}}/);
    assert.equal(page.includes('124 Woodland Way'),product==='python','Expected a different rendering architecture');
    assert.match(page,new RegExp('repo=oceanside-realty.*worktree='+worktree+'.*product='+product));
    const listings=await (await check('/api/listings')).json();
    assert.equal(listings.length,100);
    const photos=[...new Set(listings.flatMap(home=>home.photos))];
    assert.equal(photos.length,16);
    for(const file of photos){
      const image=await check(file);
      assert.match(image.headers.get('content-type'),/^image\/jpeg/);
      assert.ok((await image.arrayBuffer()).byteLength>10000);
    }
    for(const file of ['/shared/reviewed.json','/shared/feed.json','/.git/config','/contexture/manifest.json'])await check(file,404);
    await check('/homes/H001');
    await check('/homes/H999',404);
    const prefix='/__contexture/'+version+'.0/';
    const blade=await (await check(prefix+'contexture-blade.js')).text();
    assert.ok(blade.includes(worktree));
    const map=await (await check(prefix+'contexture-map.json')).json();
    assert.ok(map.routes['/homes/:id'].some(row=>row.placement==='tour'&&row.id==='business-rule:tour-01'));
    const id='business-rule:tour-01';
    const guide=address(ports.portal)+'/api/v1/workspaces/oceanside-realty/'+worktree+'/'+product+'/context';
    const book=await fetch(guide);
    assert.equal(book.status,200);
    const {records}=await book.json();
    const rules=records.filter(r=>r.kind==='business-rule');
    assert.equal(rules.length,100);
    const protectedRules=rules.filter(r=>r.fields['Protected paths']);
    assert.equal(protectedRules.length,3);
    assert.ok(protectedRules.every(r=>r.history.length>=2));
    assert.equal(records.filter(r=>r.kind==='feature'&&!r.generated).length,10);
    assert.equal(records.filter(r=>r.kind==='test'&&r.fields.Criteria).length,14);
    assert.ok(records.some(r=>r.kind==='test'&&r.fields['Test analysis']));
    assert.equal(records.filter(r=>r.kind==='term').length,12);
    const ontology=await (await fetch(guide+'/ontology')).json();
    assert.equal(ontology.summary.terms,12);
    assert.equal(ontology.summary.errors,0,JSON.stringify(ontology.findings.filter(f=>f.severity==='error')));
    assert.ok(ontology.summary.origins.authored>=340);
    assert.deepEqual(ontology.constraints.filter(c=>c.team).map(c=>c.id),['screen-shows-feature','protected-rule-decided','feature-governed']);
    assert.equal(ontology.findings.filter(f=>f.team).length,0);
    assert.equal(ontology.findings.filter(f=>f.code==='avoided-wording').length,5);
    assert.deepEqual(ontology.findings.filter(f=>f.code==='technical-rule-wording'||f.code==='avoided-wording'&&f.id.startsWith('business-rule:')),[]);
    const review=JSON.parse(execFileSync(process.execPath,[agentPath,'protection','--product',product,'--id',id],{cwd:host,env}));
    const file=review.paths[0];
    assert.ok(file.startsWith('apps/'+product+'/'));
    for(const [settings,tool_name,tool_input] of [
      ['.codex/hooks.json','apply_patch',{command:'*** Begin Patch\n*** Update File: '+file+'\n*** End Patch'}],
      ['.claude/settings.json','Edit',{file_path:join(host,file)}]
    ]){
      const {command}=read(join(host,settings)).hooks.PreToolUse[0].hooks[0];
      const input=JSON.stringify({hook_event_name:'PreToolUse',cwd:host,tool_name,tool_input});
      const output=execFileSync('sh',['-c',command],{cwd:host,env,input,encoding:'utf8'});
      if(review.revisions[0]?.state!=='approved'){
        const decision=JSON.parse(output).hookSpecificOutput;
        assert.equal(decision.permissionDecision,'deny');
        assert.ok(decision.permissionDecisionReason.includes(review.portal));
      }
    }
    execFileSync(process.execPath,['--test','--test-reporter=spec','shared/tests/market.test.mjs'],
      {cwd:host,env:{...env,MARKET_ORIGIN:origin},stdio:quiet?'pipe':'inherit'});
    reports.push({product,rules:rules.length,protected:protectedRules.length,homes:listings.length,photos:photos.length,review:review.portal});
  }
  for(const query of ['','?open=1','?sort=high&beds=4&max=750000','?q=park&sort=new']){
    const [client,server]=await Promise.all(['node','python'].map(async key=>(await fetch(address(ports[key])+'/api/listings'+query)).json()));
    assert.deepEqual(client,server);
  }
  if(compose||server)await mcp(host,{...env,...server?.env},worktree,server);
  return reports;
}

if(import.meta.url===pathToFileURL(process.argv[1]||'').href)
  console.log(JSON.stringify(await verify(join(example,'.lab')),null,2));
