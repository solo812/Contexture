import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {apply,entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {digest} from '../plugins/contexture/skills/contexture-maintain/scripts/signatures.mjs';
import {deployment} from '../plugins/contexture/skills/contexture-maintain/scripts/deployment.mjs';

const script=resolve('plugins/contexture/skills/contexture-maintain/scripts/deployment.mjs');
const record='contexture/products/billing/tests/refund.json';
const rule='contexture/products/billing/business-rules/refund.json';
const source='billing/refund.js',spec='billing/refund.test.js';
const expectation={key:'fee',level:'Unit',setup:'On day ten',then:'Charge two dollars',path:spec,
  line:1,end:1,assertion:'assert.equal(fee, 2);',rule:'business-rule:refund'};

function fixture(t){
  const parent=realpathSync(mkdtempSync(join(tmpdir(),'contexture-deploy-')));
  t.after(()=>rmSync(parent,{recursive:true,force:true}));
  const root=join(parent,'candidate');
  mkdirSync(root);
  const git=(...args)=>execFileSync('git',['-C',root,'-c','core.hooksPath=/dev/null','-c','commit.gpgsign=false',
    '-c','user.name=Test','-c','user.email=test@example.invalid',...args],{encoding:'utf8',stdio:'pipe'}).trim();
  const save=(file,value)=>{
    mkdirSync(dirname(join(root,file)),{recursive:true});
    writeFileSync(join(root,file),typeof value==='string'?value:JSON.stringify(value,null,2)+'\n');
  };
  const read=file=>JSON.parse(readFileSync(join(root,file)));
  const commit=()=>{git('add','.');git('commit','--allow-empty','-qm','fixture');return git('rev-parse','HEAD')};
  const refresh=()=>{
    git('add','.');
    for(const product of ['shop','billing'])apply({root,repo:'demo',product,include:[product],staged:true});
  };
  const approve=()=>{
    const old=read(rule);
    const event={action:'approved',field:'Canonical text',previous:old.summary,value:'Charge two dollars.',
      actor:'Owner',reason:'Review the fee.',implications:'Check all refunds.',at:'2026-12-01T00:00:00Z',
      email:'owner@example.invalid',identity:'Git user email, typed confirmation',base_digest:digest(old),review_revision:1,fingerprint:'a'.repeat(64)};
    save(rule,{...old,version:2,history:[event],summary:event.value,fields:{...old.fields,'Canonical text':event.value}});
  };
  git('init','-q','-b','main');
  commit();
  save('shop/start.js','export const ok=true;');
  save(source,'export const fee=2;');
  save(spec,expectation.assertion+'\n');
  save(rule,entry('business-rule','refund','Refund','Charge $2.',[],{'Protected paths':source}));
  save(record,entry('test','refund','Refund','Fee applies.',[expectation.rule],{
    Given:'An eligible refund',When:'Paying the fee',Criteria:JSON.stringify([expectation])}));
  refresh();
  const base=commit();
  return {parent,root,base,git,read,save,approve,refresh,commit,run:extra=>deployment({root,base,...extra})};
}

test('a clean deployment reads all products and binds optional test results to HEAD',t=>{
  const {run,root,parent,base,commit,git}=fixture(t);
  const head=commit(),report=join(parent,'results.json');
  const ok=run({head});
  assert.equal(ok.ok,true,JSON.stringify(ok.issues));
  assert.deepEqual(ok.products.map(p=>[p.product,p.locked]),[['shop',0],['billing',1]]);
  assert.equal(ok.outcomes,1);
  assert.equal(ok.runnerReport,false);
  const row={product:'billing',test:'test:refund',criterion:'fee',status:'passed'};
  const check=(revision,results)=>{
    writeFileSync(report,JSON.stringify({format:'contexture-outcomes/1',revision,results}));
    return run({results:report}).issues.map(i=>i.code);
  };
  assert.deepEqual(check(head,[row]),[]);
  assert.deepEqual(check(base,[row]),['wrong-test-revision']);
  assert.deepEqual(check(head,[]),['missing-result']);
  assert.deepEqual(check(head,[row,row]),['unexpected-or-duplicate-result']);
  assert.deepEqual(check(head,[{...row,status:'failed'}]),['outcome-not-passed']);
  assert.throws(()=>run({results:join(root,'contexture/manifest.json')}),/outside/);
  assert.equal(git('status','--porcelain'),'');
});

test('an approved first change cannot authorize a later edit, even after regenerating every layer',t=>{
  const {run,save,approve,refresh,commit}=fixture(t);
  approve();save(source,'export const fee = 2;');refresh();
  const first=commit();
  assert.equal(run().ok,true);
  // Someone else committed it. That is worth a note and holds nothing.
  assert.deepEqual(run().decisions,[{commit:first,id:'business-rule:refund',reviewer:'Owner',email:'owner@example.invalid',
    identity:'Git user email, typed confirmation',note:'Decided by owner@example.invalid. The commit was written by test@example.invalid.'}]);
  save(source,'export const fee = 0;');refresh();
  const commitId=commit();
  // A warning for the pull request's reviewer. It does not hold the release.
  const result=run();
  assert.equal(result.ok,true);
  const warning=result.warnings.find(row=>row.code==='unapproved-change');
  assert.equal(warning.commit,commitId);
  assert.deepEqual(warning.edits,[source]);
});

test('a fresh reference does not repair a weakened outcome, missing test or stale assertion',t=>{
  const {run,save,git,refresh,commit,read}=fixture(t);
  save(spec,'assert.equal(fee, 0);');commit();
  const issues=run().issues.map(i=>i.code);
  assert.ok(issues.includes('stale-index'));
  assert.ok(issues.includes('stale-assertion'));
  const outcome=read(record);
  outcome.fields.Criteria=JSON.stringify([{...expectation,then:'No fee',assertion:'assert.equal(fee, 0);'}]);
  save(record,outcome);refresh();commit();
  assert.deepEqual(run().issues.map(i=>i.code),['changed-outcome']);
  git('rm','-q',record);refresh();commit();
  assert.ok(run().issues.some(i=>i.code==='removed-outcome'));
});

test('check the whole guide even if the modified product or its roots disappear',t=>{
  const {root,save,read,run,commit,git}=fixture(t);
  const config=read('contexture/manifest.json');
  config.products=['billing'];delete config.roots.shop;
  git('rm','-r','-q','contexture/products/shop','contexture/reference/shop');
  save('contexture/manifest.json',config);commit();
  assert.ok(run().issues.some(i=>i.code==='scope-reduced'&&i.product==='shop'));
  rmSync(join(root,'contexture/products/billing/reference.json'));commit();
  assert.ok(run().issues.some(i=>i.code==='stale-index'&&i.file.endsWith('reference.json')));
});

test('the CLI distinguishes invalid inputs, dirty candidates and policy failures',t=>{
  const {git,root,base,save,commit}=fixture(t);
  const head=commit();
  const check=(code,...args)=>{
    const r=spawnSync(process.execPath,[script,'--root',root,...args],{encoding:'utf8'});
    assert.equal(r.status,code,r.stderr+r.stdout.slice(0,300));
    return JSON.parse(r.stdout);
  };
  check(1);check(1,'--base','HEAD');check(1,'--base',base,'--head',base);
  assert.equal(check(0,'--base',base,'--head',head).to,head);
  save(source,'manual edit');
  assert.ok(check(2,'--base',base).issues.some(i=>i.code==='dirty-checkout'));
  git('add',source);commit();
  // The index is stale, which holds it. The missing approval is only a warning.
  const held=check(2,'--base',base);
  assert.ok(held.warnings.some(i=>i.code==='unapproved-change'));
  assert.ok(!held.issues.some(i=>i.code==='unapproved-change'));
  const said=spawnSync(process.execPath,[script,'--root',root,'--base',base],{encoding:'utf8'}).stderr;
  assert.match(said,/^Contexture warning: 1 change\(s\) to a locked rule have no recorded approval\. Check them in the pull request:\n  business-rule:refund in [a-f0-9]{12}: billing\/refund\.js/);
  git('replace','HEAD',head);
  assert.ok(check(2,'--base',base).warnings.some(i=>i.code==='unapproved-change'));
});

test('an overlapping clean merge is held even when its inventories are fresh',t=>{
  const {run,git,save,refresh,commit}=fixture(t);
  const code=(a,b)=>[a,'// one','// two','// three','// four',b].join('\n')+'\n';
  save('shop/start.js',code('const a=1;','const b=1;'));commit();
  git('checkout','-qb','other');
  save('shop/start.js',code('const a=2;','const b=1;'));commit();
  git('checkout','-q','main');
  save('shop/start.js',code('const a=1;','const b=2;'));commit();
  git('merge','--no-commit','other');refresh();commit();
  const issue=run().issues.find(i=>i.code==='merge-review');
  assert.deepEqual(issue.paths,['shop/start.js']);
});

test('GitHub and Azure steps run the shipped CLI and only warn when protected code changes',t=>{
  const {parent,root,base,commit,save,refresh}=fixture(t);
  mkdirSync(join(parent,'s'));
  symlinkSync(root,join(parent,'s/candidate'),'dir');
  symlinkSync(process.cwd(),join(parent,'s/contexture-auditor'),'dir');
  const output=join(parent,'output');
  const commands=[
    readFileSync('ci/action.yml','utf8').split('      run: |\n')[1],
    readFileSync('ci/azure-pipelines.yml','utf8').split('  - bash: |\n')[1].split('\n    displayName:')[0]
  ];
  const run=(revision,expected)=>{
    writeFileSync(output,'');
    for(const command of commands){
      const r=spawnSync('bash',['-c',command],{cwd:parent,encoding:'utf8',env:{...process.env,
        TRUSTED_BASE:base,REPORT:'',GITHUB_WORKSPACE:root,GITHUB_ACTION_PATH:resolve('ci'),GITHUB_SHA:revision,
        GITHUB_OUTPUT:output,PIPELINE_WORKSPACE:parent,BUILD_SOURCEVERSION:revision}});
      assert.equal(r.status,expected,r.stderr+r.stdout.slice(0,300));
      assert.equal(JSON.parse(r.stdout).ok,expected===0);
    }
    assert.equal(readFileSync(output,'utf8'),expected===0?'revision='+revision+'\n':'');
  };
  run(commit(),0);
  save(source,'export const fee=0;');refresh();run(commit(),0);
});

test('missing history or a baseline outside the first-parent chain cannot pass',t=>{
  const {parent,root,base,git,commit,run,save}=fixture(t);
  git('checkout','-qb','other');
  save('shop/start.js','separate branch');const other=commit();
  git('checkout','-q','main');
  commit();
  assert.throws(()=>run({base:other}),/first-parent|distinct/);
  const shallow=join(parent,'shallow');
  git('clone','--quiet','--depth','1','file://'+root,shallow);
  assert.throws(()=>deployment({root:shallow,base}),/full Git history/);
});

test('a locked rule cannot be silently edited, and an owner’s unlock is reported without failing the release',t=>{
  const {read,save,commit,run,refresh,base}=fixture(t);
  const id='business-rule:refund';
  const lock=(value,reason)=>{const old=read(rule);save(rule,{...old,version:old.version+1,fields:{...old.fields,Locked:value},
    history:[{field:'Locked',previous:old.fields.Locked??'',value,reason,actor:'pat@example.invalid',email:'pat@example.invalid',at:'2026-12-15T12:00:00Z'},...old.history]})};
  save(rule,{...read(rule),title:'Other title'});const silent=commit();
  assert(run({base}).warnings.some(w=>w.code==='unapproved-change'&&w.commit===silent));
  save(rule,{...read(rule),title:'Refund'});const back=commit();
  // An unlock is the person's choice, and so is the work in the same commit.
  lock('no','Locked by mistake.');save(source,'export const fee=2; // with the unlock');refresh();const unlocked=commit();
  const later=run({base:back});
  assert.deepEqual(later.warnings,[]);
  assert.deepEqual(later.decisions,[{commit:unlocked,id,reviewer:'pat@example.invalid',
    note:'Unlocked in this commit. Reason: Locked by mistake.'}]);
  // Free to edit until it is locked again.
  save(source,'export const fee=2; // free');refresh();commit();
  lock('yes','Settled.');const relocked=commit();
  assert.deepEqual(run({base:back}).warnings,[]);
  save(source,'export const fee=0;');refresh();const after=commit();
  assert(run({base:relocked}).warnings.some(w=>w.code==='unapproved-change'&&w.commit===after));
  assert.equal(run({base:relocked}).ok,true);
});

test('a trusted unlocked rule retains file references without requiring approval',t=>{
  const {read,save,commit,run,refresh}=fixture(t);
  const id='business-rule:refund',old=read(rule);
  save(rule,{...old,version:old.version+1,fields:{...old.fields,Locked:'no'},
    history:[{field:'Locked',previous:'',value:'no',reason:'Unlocked in Contexture.',actor:'Local owner',at:'2026-12-16T11:00:00Z'},...old.history]});
  const base=commit();
  save(rule,{...read(rule),title:'Refunds for returning customers'});
  save(source,'export const fee=2; // clarified');
  refresh();commit();
  const result=run({base});
  assert.equal(result.ok,true,JSON.stringify(result.issues));
  assert.equal(result.products.find(p=>p.product==='billing').locked,0);
  // From before the unlock, the change of policy stays visible as the owner's choice.
  const whole=run();
  assert.equal(whole.ok,true,JSON.stringify(whole.issues));
  assert.deepEqual(whole.decisions,[{commit:base,id,reviewer:'Local owner',note:'Unlocked in this commit. Reason: Unlocked in Contexture.'}]);
});
