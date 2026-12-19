import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,realpathSync,rmSync,readFileSync,writeFileSync,mkdirSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {apply,entry,sha} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {trace} from '../plugins/contexture/skills/contexture-maintain/scripts/trace.mjs';

const audit=resolve('plugins/contexture/skills/audit-product/scripts/audit-product.mjs');
const dir='contexture/products/shop/';
function fixture(t){
  const tmp=realpathSync(mkdtempSync(join(tmpdir(),'audit fixture ')));
  t.after(()=>rmSync(tmp,{recursive:true,force:true}));
  const root=join(tmp,'store');
  const write=(path,data)=>{
    mkdirSync(dirname(join(root,path)),{recursive:true});
    writeFileSync(join(root,path),typeof data==='string'?data:JSON.stringify(data));
  };
  const read=path=>JSON.parse(readFileSync(join(root,path)));
  const git=(...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8'});
  const refresh=(product='shop')=>apply({root,product,workingTree:true});
  const run=(expected=2,previous,compact=false)=>{
    const args=[audit];
    if(previous){
      const file=join(tmp,'notes.json');
      writeFileSync(file,JSON.stringify(previous));
      args.push('--reviews',file);
    }
    if(compact)args.push('--inspect');
    const {status,stdout,stderr}=spawnSync(process.execPath,args,{cwd:join(root,'app'),encoding:'utf8',
      env:{...process.env,XDG_CONFIG_HOME:join(tmp,'settings'),CONTEXTURE_STATE_DIR:join(tmp,'state')}});
    assert.equal(status,expected,stderr||stdout.slice(0,1200));
    return stdout?JSON.parse(stdout):stderr;
  };
  write('app/Features/Orders/policy.md','# Orders\nOnly paid orders ship.\n');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['app']}});
  git('init','-q');
  refresh();
  return {root,write,read,git,refresh,run,tmp};
}

test('a clean refresh still needs complete, cited review and a fresh scope check',t=>{
  const {root,write,read,refresh,run}=fixture(t);
  const feature=entry('feature','orders','Ship orders','Only paid orders ship.',[],{'Business area':'Orders'});
  write(dir+'features/orders.json',feature);
  refresh();
  const [task]=read(dir+'trace-work.json').items;
  const [path]=task.paths;
  const opts={root,product:'shop',worker:'test',id:task.id};
  const claim=trace('claim',opts).task.claim.token;
  trace('submit',{...opts,claim},{finding:feature.summary,context:'Single source of policy.',gaps:'No application in scope.',
    evidence:[{path,start:2,end:2,role:'Shipping policy'}],providers:[path],complete:true});
  const first=run();
  const [shop]=first.products;
  assert.deepEqual(shop.findings,[]);
  assert.equal(shop.counts.remaining,3);
  assert.equal(first.status,'incomplete');
  for(const row of shop.checks)row.review={status:'checked',basis:'The only policy specifies paid orders.',citations:[path+':2']};
  assert.equal(run(0,first).status,'reviewed');
  const invalid=structuredClone(first);
  invalid.products[0].checks[0].review.citations=[path+':500'];
  assert.equal(run(2,invalid).products[0].counts.remaining,1);
  const blocked=structuredClone(first);
  blocked.products[0].checks[0].review={status:'blocked',basis:'Owner clarification pending.'};
  assert.equal(run(2,blocked).products[0].findings[0].code,'review-blocked');
  const forged=structuredClone(first);
  forged.products[0].checks=[];
  forged.status='reviewed';
  forged.products[0].counts.remaining=0;
  assert.equal(run(2,forged).products[0].counts.checked,0);
  feature.summary=feature.fields.Description='Ship every order.';
  write(dir+'features/orders.json',feature);
  refresh();
  const changed=run(2,first).products[0];
  assert.ok(changed.checks.find(c=>c.id==='feature:orders').recheck);
  assert.ok(changed.checks.find(c=>c.id==='scope').recheck);
  write(path,'# Orders\nUnpaid orders can ship.\n');
  refresh();
  const stale=run(2,first).products[0];
  assert.equal(stale.counts.checked,0);
  assert.equal(stale.counts.traces.review,1);
});

test('investigates stale claims, exact assertions, overrides of generated wording and omissions without writing',t=>{
  const {write,read,run,refresh,git,root}=fixture(t);
  const src='app/Features/Orders/Ship.cs',test='app/tests/ship.test.js',page='app/docs/shipping.md';
  write(src,'// ORD-01\nreturn false;');
  write(test,"test('ORD-01 shipping',()=>{\nassert.ok(paid);\n});");
  write(page,'### ORD-01: Ship\nRequire payment.\n### ORD-02: Cancel\nNever ship after cancellation.');
  const rule=entry('business-rule','ship','Payment','Unpaid orders ship.',['feature:orders','feature:gone'],
    {'Rule ID':'ORD-01','Implemented in':src,'Where the product differs':'Payment is checked.'});
  rule.evidence=[{path:src,sha256:sha('old'),start:2,end:2,quote:'return true;'}];
  write(dir+'business-rules/ship.json',rule);
  write(dir+'tests/ship.json',entry('test','ship','Verify shipping','Checks payment.',[rule.id],{
    Criteria:JSON.stringify([{key:'paid',rule:rule.id,setup:'Unpaid order',level:'Unit',then:'Refuse',assertion:'assert.ok(!paid);',path:test,line:2,end:2}])}));
  write(dir+'features/orders.json',entry('feature','orders','Orders',''));
  write(dir+'documents/orders.json',entry('document','orders','Order guide','Shipping details.',[rule.id]));
  write(dir+'architecture-rules/cache.json',entry('architecture-rule','cache','Cache','Cache only public fields.'));
  write('contexture/inspector/shop/inspector.json',{routes:{'/ship':[{id:'screen:missing',kind:'screen',review:{paths:[src]}}]}});
  refresh();
  const before=git('status','--short','-uall'),saved=read(dir+'trace-work.json');
  const report=run().products[0];
  const codes=new Set(report.findings.map(f=>f.code));
  for(const code of ['missing-description','broken-link','rule-wording-drift','stale-assertion','stale-evidence','stale-excerpt',
    'stale-workflow','missing-placement-record','product-disagrees','no-mapped-assertion','open-trace'])assert.ok(codes.has(code),code);
  assert.ok(!codes.has('stale-index'));
  assert.equal(report.counts.records.document,1);
  assert.equal(report.counts.records['architecture-rule'],1);
  assert.equal(report.checks.flatMap(row=>row.generatedTests??[]).length,1);
  assert.equal(git('status','--short','-uall'),before);
  assert.deepEqual(read(dir+'trace-work.json'),saved);
  write('app/new.cs','public class New {}');
  rmSync(join(root,src));
  const drift=run().products[0].findings;
  assert.ok(drift.some(f=>f.code==='new-file'&&f.path==='app/new.cs'));
  assert.ok(drift.some(f=>f.code==='removed-file'&&f.path===src));
  assert.ok(drift.some(f=>f.code==='stale-index'&&f.file==='reference.json'));
});

test('includes every batch and product, isolates private policy and refuses partial success on malformed input',t=>{
  const {run,write,read,root,tmp,refresh}=fixture(t);
  for(let i=0;i<210;i++)write('app/Features/Orders/'+i+'.cs','pay();');
  write('app/secret.cs','private');
  write('AGENTS.md','Read the workbook.');
  write('back/only.cs','ship();');
  write('shared/part.cs','shared();');
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop','back'],
    roots:{shop:['app','shared'],back:['back','shared']}});
  refresh();
  refresh('back');
  const full=run(),[shop,back]=full.products;
  assert.ok(shop.checks.filter(row=>row.kind==='backend').length>8);
  assert.equal(shop.counts.files,212);
  assert.equal(shop.counts.skipped.filtered,1);
  assert.ok(!JSON.stringify(shop).includes('back/only.cs'));
  assert.ok(!JSON.stringify(shop).includes('secret.cs'));
  assert.ok(shop.checks.some(row=>row.providers?.includes('spreadsheet')));
  for(const p of [shop,back])assert.ok(p.checks.some(row=>row.paths?.includes('shared/part.cs')));
  const preview=run(2,null,true).products[0];
  assert.equal(preview.findings.length,8);
  assert.equal(preview.findingCount,shop.findings.length);
  const scope='/api/v1/workspaces/demo/local-'+full.checkout+'/shop';
  const file=join(tmp,'state',sha(scope),'documentation-override.json');
  mkdirSync(dirname(file),{recursive:true});
  writeFileSync(file,JSON.stringify({scope,format:'contexture-documentation-override/1',history:[{enabled:true,at:'2025-01-01',reason:''}]}));
  const overridden=run();
  assert.deepEqual(overridden.products.map(p=>p.status),['overridden','incomplete']);
  assert.equal(overridden.status,'incomplete');
  const bad=read(dir+'trace-work.json');
  bad.items[0].paths=[];
  write(dir+'trace-work.json',bad);
  const broken=run(1);
  assert.equal(broken.status,'error');
  assert.equal(run(1,broken).products[1].counts.files,2);
  write(dir+'features/bad.json',{});
  assert.match(run(1).products[0].error,/Invalid record/);
  rmSync(join(root,dir+'features'),{recursive:true});
  symlinkSync(join(root,'app'),join(root,dir+'features'));
  assert.match(run(1).products[0].error,/link/);
  write('contexture/manifest.json',{format:'contexture/1',repo:'demo',products:['shop'],roots:{shop:['../']}});
  assert.match(run(1),/valid source roots/);
});

test('submitted operations use the stored record digest and reopen when the operation changes',t=>{
  const {root,run,refresh,read,write}=fixture(t);
  const path='app/Features/Orders/Ship.cs';
  write(path,'send();');
  const operation=entry('operation','ship','Ship an order','Send the package.',['feature:orders']);
  operation.evidence=[{path,role:'Shipping handler',sha256:sha('send();')}];
  write(dir+'operations/ship.json',operation);
  refresh();
  const task=read(dir+'trace-work.json').items.find(i=>i.layer==='backend');
  const opts={root,product:'shop',worker:'test',id:task.id};
  const claim=trace('claim',opts).task.claim.token;
  trace('submit',{...opts,claim},{finding:operation.summary,context:'Checked the policy.',gaps:'No runtime evidence.',
    evidence:[{path,start:1,end:1,role:'Call the shipping service'}],operation:'ship',
    providers:['app/Features/Orders/policy.md'],complete:true});
  assert.equal(run().products[0].counts.traces.traced,1);
  operation.summary='Send the package after payment.';
  write(dir+'operations/ship.json',operation);
  assert.equal(run().products[0].counts.traces.review,1);
});

test('a cited scenario needs the current test excerpt and the correct scope',t=>{
  const {write,refresh,run}=fixture(t);
  const path='app/tests/paid.test.js';
  const code="test('paid',()=>assert.ok(paid));";
  write(path,code);
  const rule=entry('business-rule','pay','Payment','Collect payment.',['feature:orders'],{'Rule ID':'PAY-1'});
  const clip={kind:'test',path,code,line:1,start:1,end:1,digest:sha(code)};
  const scenario={id:'paid',target:'checkout',level:'Unit',state:'written',assertion:'Payment required.',
    test:path+':1',scope:[rule.id]};
  function check(){
    rule.fields['Source excerpts']=JSON.stringify([clip]);
    rule.fields['Behavior scenarios']=JSON.stringify([scenario]);
    write(dir+'business-rules/pay.json',rule);
    refresh();
    return run().products[0].findings.filter(f=>f.id===rule.id).map(f=>f.code);
  }
  assert.deepEqual(check(),['no-implementation']);
  scenario.scope=['feature:orders'];
  assert.ok(check().includes('no-mapped-assertion'));
  scenario.scope=[rule.id];
  clip.code='assert.ok(true);';
  const findings=check();
  for(const code of ['stale-excerpt','unverified-scenario','no-mapped-assertion'])assert.ok(findings.includes(code));
  const op=entry('operation','pay','Pay','Collect payment.',[rule.id,'feature:orders']);
  scenario.scope=[rule.id,op.id];
  op.fields['Behavior scenarios']=JSON.stringify([scenario]);
  op.fields['Source excerpts']=JSON.stringify([{...clip,code}]);
  write(dir+'operations/pay.json',op);
  assert.ok(!check().includes('no-mapped-assertion'));
  scenario.assertion='A different outcome.';
  op.fields['Source excerpts']=JSON.stringify([{...clip,code,applies_to:[op.id]}]);
  write(dir+'operations/pay.json',op);
  assert.ok(check().includes('no-mapped-assertion'));
});
