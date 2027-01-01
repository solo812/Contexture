// Hosts at several releases upgraded to this one, with steps that rewrite files, problems
// that cannot be converted, and the tasks and old files an upgrade leaves or clears.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {copyFileSync,cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {dirname,join,relative,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {compare,hash,migrate,read,registry,save,validateSteps} from '../migrations/engine.mjs';
import {restoreSnapshot,scopeDirectory} from '../migrations/recovery.mjs';
import {transforms} from '../migrations/transforms.mjs';
import {olderVersions,removeOlderReleases} from '../migrations/versions.mjs';
import {stageBundle} from '../distribution/package.mjs';
import {synchronize} from '../distribution/version.mjs';
import {entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {authoredRecords} from '../plugins/contexture/skills/contexture-maintain/scripts/reference.mjs';
import {organize} from '../plugins/contexture/skills/contexture-maintain/scripts/organization.mjs';
import {save as saveLink} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {completeTasks,conversionNotice,openErrors,openTasks,resolveError} from '../plugins/contexture/skills/contexture-maintain/scripts/conversion.mjs';
import {assets} from '../plugins/contexture/skills/setup/scripts/upgrade.mjs';

const current=read('manifest.json').version,helper=resolve('plugins/contexture/skills/contexture-maintain/scripts/conversion.mjs');
const manage=resolve('distribution/manage.mjs'),documents=resolve('plugins/contexture/skills/document-product/scripts/document-product.mjs');
const put=(file,text)=>{mkdirSync(dirname(file),{recursive:true});writeFileSync(file,text)};
const tree=dir=>Object.fromEntries(readdirSync(dir,{recursive:true}).map(f=>join(dir,f)).filter(f=>statSync(f).isFile())
  .map(f=>[relative(dir,f),hash(readFileSync(f))]).sort());

// What approval passcodes left on a computer before 1.10.
const approver={name:'Ana Ruiz',salt:'5a'.repeat(16),iterations:600000,key:'ab'.repeat(32),added_at:'2026-01-01T00:00:00Z'};
const register={format:'contexture-approvers/1',approvers:[approver]};
const receipt={state:'approved',revision:1,reviewer:'Ana Ruiz',reviewed_at:'2026-02-01T00:00:00Z',note:'Agreed',field:'Canonical text',before:'Refunds need a manager.',after:'Refunds over $50 need a manager.'};
const mentions=(dir,text)=>readdirSync(dir,{recursive:true}).filter(f=>statSync(join(dir,f)).isFile()&&readFileSync(join(dir,f)).includes(text)).sort();

// Everything a release writes into a host, as release `version` left it.
function host(t,version){
  const work=realpathSync(mkdtempSync(join(tmpdir(),'ctx-upgrade-')));
  t.after(()=>rmSync(work,{recursive:true,force:true}));
  const root=join(work,'app'),data=join(root,'contexture'),state=join(work,'state'),worktree='local-'+hash(root).slice(0,24);
  const legacy=version==='0.14',products=['shop','desk'],semver=legacy?'0.14.2':version+'.0';
  const manifest={format:'contexture/1',repo:'suite',products,roots:{shop:['src'],desk:['desk']},agent:{enabled:true},...(legacy?{}:{schemaVersion:version})};
  save(join(data,'manifest.json'),manifest);
  if(!legacy)save(join(data,'config.json'),{application:'suite',version});
  for(const product of products){
    const dir=join(data,'products',product);
    for(const layer of ['frontend','backend','tests','documentation'])save(join(dir,layer+'.json'),[]);
    save(join(dir,'index.json'),{revision:'unindexed'});
    const own=join(data,'inspector',product);
    for(const asset of assets)copyInto(join('plugins/contexture/skills/setup/inspector',asset),join(own,asset));
    // The desk copy is switched off, so only its development builds are software output.
    save(join(own,'inspector.json'),{enabled:product==='shop',product,repo:'suite',portal:'http://localhost:4780',origins:['http://localhost:5001'],routes:{'/home':[{kind:'feature',id:product==='shop'?'feature:money':'feature:calls'}]}});
    save(join(own,'package.json'),{name:'contexture-inspector-'+product,version:semver});
    for(const build of ['0.14.1',semver])for(const file of ['contexture-blade.js','contexture-map.json','contexture.css','contexture-inspect.svg'])put(join(own,'dev',build,file),'{}');
    save(join(scopeDirectory(state,'suite',worktree,product),'schema.json'),{version});
  }
  const rule={...entry('business-rule','refund','Refund approval','Refunds over $50 need a manager.',['feature:money'],{'Rule ID':'SHOP-1','Business steps':'Ask\nApprove\nPay'}),
    version:2,history:[{actor:'Ana Ruiz',at:'2026-02-01T00:00:00Z',field:'Canonical text',previous:'Refunds need a manager.',value:'Refunds over $50 need a manager.',reason:'Small refunds wait too long · Agreed',
      action:'approved',review_revision:1,identity:'approval passcode',implications:'Desk staff refund small amounts.',key:approver.key,signature:'c'.repeat(128)},
    {field:'Title',previous:'Refund',value:'Refund approval',version:2,at:'2026-01-01T00:00:00Z',actor:'Contexture',action:'edit',reason:'Regenerated during upgrade to 1.0'}]};
  save(join(data,'products/shop/business-rules/refund.json'),rule);
  save(join(data,'approvers.json'),register);
  const secret=join(scopeDirectory(state,'suite',worktree,'shop'),'private.json');
  save(secret,{protections:{'business-rule:refund':[{...receipt,key:approver.key,signature:'d'.repeat(128)}]},decisions:{kept:true}});
  save(join(data,'products/shop/business-rules/fee.json'),entry('business-rule','fee','Service fee','Every order pays a fee of $1.',['feature:money'],{'Rule ID':'SHOP-2','Business steps':'Add the fee'}));
  save(join(data,'products/shop/features/money.json'),entry('feature','money','Money','Refunds and fees since release 1.2.'));
  save(join(data,'products/desk/features/calls.json'),entry('feature','calls','Calls','Answer a customer.'));
  put(join(data,'.gitignore'),'# Local Contexture releases\n/[0-9]*.[0-9]*/\nnotes/\n');
  if(!legacy)release(data,version);
  release(data,'1.0');
  execFileSync('git',['init','-q',root]);
  let n=0;
  const run=(target=current,options={})=>migrate({data,state,worktree,repo:'suite',target,backup:join(work,'backup-'+n++),
    onOrganize:(dir,product)=>organize(dir,product,saveLink),...options});
  const env={PATH:process.env.PATH,HOME:work,XDG_CONFIG_HOME:join(work,'config'),CONTEXTURE_STATE_DIR:state,CONTEXTURE_REGENERATION_CLIENT:'off'};
  return {work,root,data,run,rule,env,secret,file:path=>join(data,'products',path),
    node:(script,...args)=>spawnSync(process.execPath,[script,...args],{cwd:root,env,encoding:'utf8'})};
}
function copyInto(from,to){mkdirSync(dirname(to),{recursive:true});copyFileSync(from,to)}
function release(data,version){
  save(join(data,version,'manifest.json'),{version,images:{api:'a',atlas:'b'}});
  for(const file of ['compose.yaml','LICENSE','plugins/contexture/.mcp.json','migrations/engine.mjs','tools/hosting.mjs'])put(join(data,version,file),'x');
}
// Any name that carries a release older than this one, whatever wrote it.
const stamped=data=>readdirSync(data,{recursive:true}).filter(path=>{
  const found=/(?:^|[^\d.])(\d+\.\d+)(?:\.\d+)?(?=$|[^\d])/.exec(path.split('/').at(-1));
  return found&&compare(found[1],current)<0;
});

for(const version of ['0.14','1.0','1.5','1.6','1.8','1.9'])test('a '+version+' host upgrades to this release with valid records, no older files and nothing left to change',t=>{
  const {data,run,rule,file,secret}=host(t,version);
  assert(stamped(data).length);
  const plan=run(current,{plan:true}),before=tree(data);
  assert(plan.removes.includes('1.0')&&plan.removes.includes('inspector/desk/dev/0.14.1'));
  assert.deepEqual(tree(data),before,'A preview writes nothing');
  const result=run();
  assert.deepEqual(removeOlderReleases(data,current).kept,[]);
  assert.deepEqual([result.problems,openErrors(data)],[[],[]]);
  assert.deepEqual(stamped(data),[],'No file or folder carries an older version');
  assert.deepEqual(olderVersions(data,current),[]);
  assert.equal(read(join(data,'manifest.json')).schemaVersion,current);
  assert.equal(read(join(data,'config.json')).version,current);
  assert.equal(read(join(data,'inspector/shop/package.json')).version,current+'.0');
  assert(existsSync(join(data,'inspector/shop/dev',current+'.0','contexture-blade.js')));
  for(const product of ['shop','desk'])assert(authoredRecords(join(data,'products',product)).records.length);
  // The words, decisions and history a team wrote stay, also where they name an old release.
  assert.deepEqual(read(file('shop/business-rules/refund.json')),rule);
  assert.match(read(file('shop/features/money.json')).summary,/since release 1\.2/);
  // Nothing of the old passcodes is left but the names, times and words of past decisions.
  assert(!existsSync(join(data,'approvers.json')));
  assert.deepEqual(read(secret),{protections:{'business-rule:refund':[receipt]},decisions:{kept:true}});
  assert.equal(readFileSync(join(data,'.gitignore'),'utf8'),'# Local Contexture releases\n/[0-9]*.[0-9]*/*\n!/[0-9]*.[0-9]*/conversion_errors/\nnotes/\n');
  const after=tree(data);
  assert.deepEqual(run().steps,[]);
  assert.deepEqual(tree(data),after,'A second upgrade changes nothing');
});

// Two releases in a row that change formats: steps as one string become a list, and then
// one file for the whole guide is derived from every rule.
const listSteps={
  changes:'Business steps move from one text field to a list.',
  outdated:{record:({record})=>typeof record.fields['Business steps']==='string'},
  up:{record({record}){
    const {'Business steps':text,...fields}=record.fields;
    if(!text.trim())throw Error('Business steps is empty, so there is nothing to list.');
    return {...record,fields,steps:text.split('\n').map((words,i)=>({order:i+1,words}))};
  }},
  down:{record({record}){
    const {steps,...rest}=record;
    return steps?{...rest,fields:{...rest.fields,'Business steps':steps.map(s=>s.words).join('\n')}}:record;
  }}
};
const ruleList={
  changes:'rules.yaml lists every rule of the guide.',
  writes:['rules.yaml'],
  outdated:{guide:guide=>guide.exists('rules.yaml')?[]:['rules.yaml']},
  up:{guide(guide){
    const rows=guide.products.flatMap(product=>!guide.exists('products/'+product+'/business-rules')?[]:guide.list('products/'+product+'/business-rules')
      .map(name=>guide.read('products/'+product+'/business-rules/'+name)).map(rule=>'- id: '+rule.fields['Rule ID']+'\n  steps: '+rule.steps.length));
    guide.write('rules.yaml','rules:\n'+rows.join('\n')+'\n');
  }},
  down:{guide(guide){guide.remove('rules.yaml')}}
};
function changing(){
  const entries=structuredClone(registry).filter(e=>compare(e.to,'1.9')<=0),available=new Map([...transforms,['list-steps',listSteps],['rule-list',ruleList]]);
  for(const [to,id] of [['1.8','list-steps'],['1.9','rule-list']]){
    const step=entries.find(e=>e.to===to);
    for(const side of ['up','down'])step[side].products.transforms=[id];
  }
  return {entries,available};
}

test('steps that rewrite records and files run in order across releases, repeat safely and go back',t=>{
  const {data,run,rule,file}=host(t,'1.6'),options=changing(),fee=read(file('shop/business-rules/fee.json'));
  const result=run('1.9',options);
  assert.deepEqual(result.steps.map(s=>s.to),['1.7','1.8','1.9']);
  assert.deepEqual(read(join(data,'approvers.json')),register,'Only the step to 1.10 erases it');
  const changed=read(file('shop/business-rules/refund.json'));
  assert.deepEqual(changed.steps,[{order:1,words:'Ask'},{order:2,words:'Approve'},{order:3,words:'Pay'}]);
  assert(!('Business steps' in changed.fields));
  assert.deepEqual([changed.summary,changed.history,changed.version],[rule.summary,rule.history,rule.version]);
  assert.equal(readFileSync(join(data,'rules.yaml'),'utf8'),'rules:\n- id: SHOP-2\n  steps: 1\n- id: SHOP-1\n  steps: 3\n');
  const after=tree(data);
  run('1.9',options);
  assert.deepEqual(tree(data),after);
  run('1.6',options);
  assert.deepEqual([read(file('shop/business-rules/refund.json')),read(file('shop/business-rules/fee.json'))],[rule,fee]);
  assert(!existsSync(join(data,'rules.yaml')));
  // A failed start puts back every file a step wrote.
  const old=tree(data);
  run('1.9',options).restore();
  assert.deepEqual(tree(data),old);
});

test('a step cannot leave the old format behind, lose history, change an ID or write outside its files',t=>{
  const options=changing(),wrong=step=>({...options,available:new Map([...options.available,['list-steps',{...listSteps,...step}]])});
  const reason=(step)=>{
    const {data,run}=host(t,'1.6');
    run('1.8',wrong(step));
    return openErrors(data).find(e=>e.record==='business-rule:refund'||e.step)?.reason;
  };
  assert.match(reason({up:{record:({record})=>record}}),/still in the old format/);
  assert.match(reason({up:{record:({record})=>({...listSteps.up.record({record}),history:[]})}}),/dropped history/);
  assert.match(reason({up:{record:({record})=>({...listSteps.up.record({record}),id:'business-rule:x'})}}),/changed the record ID/);
  const outside={changes:'x',outdated:{guide:()=>['rules.yaml']},down:{guide(){}}};
  for(const [path,why] of [['approvers.json',/does not list approvers.json/],['../x.json',/inside contexture/],['manifest.json',/does not list/]]){
    const {data,run}=host(t,'1.6'),before=tree(data)['manifest.json'];
    run('1.8',{...options,available:new Map([...options.available,['list-steps',{...outside,up:{guide:g=>{g.write('products/shop/half.json',{});g.write(path,{})}}}]])});
    assert.match(openErrors(data)[0].reason,why);
    assert(!existsSync(join(data,'products/shop/half.json')),'A step that fails writes nothing');
    assert.notEqual(before,undefined);
  }
});

test('upgrading again converts what a merged branch brought back and never repeats a finished step',t=>{
  const {data,run,file}=host(t,'1.6'),options=changing(),fee=file('shop/business-rules/fee.json'),old=read(fee);
  run('1.9',options);
  // The team edits the derived list. A finished step must not undo that.
  put(join(data,'rules.yaml'),'rules: ours\n');
  save(fee,old);
  const again=run('1.9',options);
  assert.deepEqual([again.steps,again.problems],[[],[]]);
  assert.deepEqual(read(fee).steps,[{order:1,words:'Add the fee'}]);
  assert.equal(readFileSync(join(data,'rules.yaml'),'utf8'),'rules: ours\n');
  run();
  save(join(data,'approvers.json'),register);
  run();
  assert(!existsSync(join(data,'approvers.json')));
});

test('what cannot be converted is listed once, moves with the next upgrade and closes when it is corrected',t=>{
  const {data,root,run,file}=host(t,'1.6'),options=changing(),fee=file('shop/business-rules/fee.json'),torn=file('desk/features/torn.json');
  save(fee,{...read(fee),fields:{...read(fee).fields,'Business steps':' '}});
  put(torn,'{"id":"feature:torn",');
  const original=readFileSync(fee);
  const result=run('1.8',options);
  assert.equal(result.problems.length,2);
  assert.equal(read(file('shop/business-rules/refund.json')).steps.length,3,'The rest is converted');
  assert.deepEqual([readFileSync(fee),readFileSync(torn,'utf8')],[original,'{"id":"feature:torn",'],'The live files stay');
  const [text,format]=openErrors(data);
  assert.equal(format.path,'contexture/1.8/conversion_errors/shop-business-rules-fee-'+hash('contexture/products/shop/business-rules/fee.json').slice(0,8)+'.json');
  assert.deepEqual([format.file,format.record,format.from,format.to],['contexture/products/shop/business-rules/fee.json','business-rule:fee','1.7','1.8']);
  assert.match(format.reason,/Business steps is empty/);
  assert.match(format.todo,/Correct contexture\/products\/shop/);
  assert.deepEqual(format.payload,JSON.parse(original));
  assert.equal(text.payload,'{"id":"feature:torn",');
  assert.equal(text.from,'1.6','An unreadable file starts at the first step');
  const same=tree(join(data,'1.8'));
  run('1.8',options);
  assert.deepEqual(tree(join(data,'1.8')),same,'Trying again without a change keeps one file per problem');
  const said=conversionNotice(root);
  assert.match(said.user,/could not convert 2 guide items\. They are unchanged and listed in contexture\/1\.8\/conversion_errors\//);
  assert.match(said.agent,/errors to see each reason[\s\S]+resolve ID/);
  // The text file is repaired by hand. The other is still wrong at the next upgrade.
  assert.throws(()=>resolveError(root,text.id),/still exactly what the upgrade could not convert/);
  put(torn,'{"id":"feature:other"}');
  assert.throws(()=>resolveError(root,text.id),/not a complete guide record yet/);
  assert.throws(()=>resolveError(root,'missing'),/No open conversion error/);
  save(torn,entry('feature','torn','Torn','Whole again.'));
  run('1.9',options);
  assert(!existsSync(join(data,'1.8')),'The previous folder is gone');
  const left=openErrors(data);
  assert(left.every(e=>e.at==='1.9'));
  const carried=left.find(e=>e.id===format.id);
  assert.deepEqual([carried.from,carried.to,carried.found],['1.7','1.9',format.found]);
  assert(!left.some(e=>e.id===text.id),'The repaired file was converted');
  // The rule list depends on the rule that is still wrong, so that step is listed too.
  const step=left.find(e=>e.step==='rule-list');
  assert(step&&step.payload===null);
  assert(!existsSync(join(data,'rules.yaml')));
  // Correct the record in its old format. The same command then finishes both.
  save(fee,{...read(fee),fields:{...read(fee).fields,'Business steps':'Add the fee'}});
  assert.deepEqual(run('1.9',options).problems,[]);
  assert.deepEqual(read(fee).steps,[{order:1,words:'Add the fee'}]);
  assert.match(readFileSync(join(data,'rules.yaml'),'utf8'),/SHOP-2/);
  assert(!existsSync(join(data,'1.9')),'An empty folder goes away');
  assert.doesNotMatch(conversionNotice(root)?.user??'',/could not convert/);
});

test('an agent closes a corrected problem, and going back or a failed start leaves no folder',t=>{
  const {data,root,run,file,node}=host(t,'1.7'),options=changing(),fee=file('shop/business-rules/fee.json');
  const old=read(fee);
  save(fee,{...old,fields:{...old.fields,'Business steps':''}});
  const before=tree(data);
  run('1.8',options).restore();
  assert.deepEqual(tree(data),before);
  assert(!existsSync(join(data,'1.8')));
  run('1.8',options);
  const [row]=JSON.parse(node(helper,'errors').stdout);
  assert.equal(row.payload,undefined,'The list stays short');
  const {'Business steps':_,...fields}=old.fields;
  save(fee,{...old,id:'business-rule:else',fields,steps:[]});
  assert.match(node(helper,'resolve',row.id).stderr,/must keep the ID business-rule:fee/);
  save(fee,{...old,fields,steps:[{order:1,words:'Add the fee'}]});
  assert.deepEqual(JSON.parse(node(helper,'resolve',row.id).stdout),{resolved:row.id,left:0});
  assert(!existsSync(join(data,'1.8')));
  save(fee,{...old,fields:{...old.fields,'Business steps':''}});
  run('1.7',options);run('1.8',options);
  assert.equal(openErrors(data).length,1);
  run('1.7',options);
  assert.deepEqual(openErrors(data),[]);
  assert.equal(conversionNotice(root,{...read(join(data,'manifest.json')),format:'other'}),undefined);
});

test('upgrade tasks are reported at session start, close one by one and then stay quiet',t=>{
  const {data,root,run,file,node}=host(t,'1.5');
  const money=file('shop/features/money.json');
  for(const [key,summary] of [['gap',undefined],['old',undefined]])save(file('shop/features/'+key+'.json'),{...entry('feature',key,'Gap '+key,'x'),summary});
  const entries=structuredClone(registry);
  entries.at(-1).up.products.analyze=['summary'];
  const retired=file('shop/business-rules/fee.json');
  run(current,{entries});
  const manifest=read(join(data,'manifest.json')),tasks=openTasks(root,manifest);
  assert.deepEqual(tasks.map(t=>t.entity+' '+(t.field??t.fields)).sort(),['business-rule:fee Title,Canonical text','business-rule:refund Title,Canonical text','feature:gap summary','feature:old summary']);
  assert.deepEqual(conversionNotice(root).backlog,['4 upgrade tasks (shop 4)']);
  assert.equal(JSON.parse(node(helper,'tasks','--product','shop').stdout).open,4);
  assert.deepEqual([completeTasks(root,manifest).closed,openTasks(root,manifest).length],[0,4],'Nothing closes without proof');
  const id=entity=>tasks.find(t=>t.entity===entity).id;
  assert.match(node(helper,'complete',id('feature:gap')).stderr,/still has no summary/);
  save(file('shop/features/gap.json'),{...read(file('shop/features/gap.json')),summary:'A real sentence.'});
  assert.equal(node(helper,'complete',id('feature:gap')).status,0);
  // Records nobody uses any more need no new wording.
  rmSync(file('shop/features/old.json'));
  save(retired,{...read(retired),fields:{...read(retired).fields,Lifecycle:'Retired'}});
  assert.equal(JSON.parse(node(helper,'complete').stdout).closed,2);
  const draft={Title:'Refund approval','Canonical text':'Refunds over $50 need a manager.'};
  assert.match(node(helper,'complete',id('business-rule:refund')).stderr,/--verify-regeneration/);
  save(join(root,'done.json'),{product:'shop',id:id('business-rule:refund'),draft});
  put(join(root,'src/a.js'),'1');put(join(root,'desk/a.js'),'1');
  const verified=node(documents,'--verify-regeneration','done.json');
  assert.equal(verified.status,0,verified.stderr);
  assert.equal(conversionNotice(root),undefined);
  assert.equal(read(money).title,'Money');
  // The finished rows stay as the record of what was done, and are never asked again.
  const done=read(file('shop/migration-tasks.json'));
  assert(done.every(t=>t.status==='completed'));
  run(current,{entries});
  assert.deepEqual(read(file('shop/migration-tasks.json')),done);
});

// Rules a team finished in different ways after the upgrade to 1.6.
function finished(file){
  const wording=(key,extra)=>{const r=entry('business-rule',key,'Rule '+key,'Text of '+key,['feature:money'],{'Rule ID':'X-'+key});save(file('shop/business-rules/'+key+'.json'),{...r,...extra})};
  const edit=(field,at,more={})=>({field,previous:'Old',value:'New',version:2,at,actor:'Codex',action:'edit',reason:'Checked',...more});
  wording('byscript',{history:[edit('Canonical text','2026-01-02',{actor:'Contexture',reason:'Regenerated during upgrade to 1.6'})]});
  wording('byagent',{history:[edit('Evidence','2026-01-04'),edit('Title','2026-01-03'),edit('Canonical text','2026-01-03')]});
  wording('halfway',{history:[edit('Title','2026-01-03')]});
  wording('apart',{history:[edit('Title','2026-01-03'),edit('Canonical text','2026-01-04')]});
  wording('otherstep',{history:[edit('Title','2026-01-02',{actor:'Contexture',reason:'Regenerated during upgrade to 1.7'})]});
  wording('d1',{title:'D1',fields:{Title:'D1','Canonical text':'A coded title.','Rule ID':'D1'}});
  wording('retired',{fields:{Title:'Retired','Canonical text':'Gone','Rule ID':'X-r',Lifecycle:'Retired'}});
}
const unfinished=['apart','d1','fee','halfway','otherstep','refund'].map(key=>'business-rule:'+key);

test('a deleted task list comes back with the unfinished tasks only, also when the same release is upgraded again',t=>{
  const {data,root,run,file,node}=host(t,'1.5'),list=file('shop/migration-tasks.json');
  run();
  finished(file);
  const original=read(list).filter(t=>t.version==='1.6');
  assert.equal(read(join(data,'manifest.json')).firstVersion,'1.5');
  rmSync(list);
  const before=tree(data);
  assert.deepEqual(run(current,{plan:true}).rebuilt,{shop:6});
  assert.deepEqual(tree(data),before,'A preview writes nothing');
  let asked;
  const result=run(current,{onRegenerate:work=>{asked=work}});
  assert.deepEqual([result.rebuilt,asked],[{shop:6},undefined],'Putting a list back calls no model');
  const back=read(list);
  assert.equal(back.find(t=>t.version==='1.7').status,'completed','The folders are built at once');
  assert.deepEqual(back.filter(t=>t.version==='1.6').map(t=>t.entity).sort(),unfinished);
  assert(back.filter(t=>t.version==='1.6').every(t=>t.status==='pending'&&t.version==='1.6'));
  for(const task of original)assert.deepEqual(back.find(t=>t.id===task.id),{...task,rebuilt:true},'The same task keeps its ID');
  assert.deepEqual(conversionNotice(root).backlog,['6 upgrade tasks (shop 6)']);assert.match(conversionNotice(root).user,/The list for shop was missing, so the upgrade put back 6 open tasks\./);
  assert.match(conversionNotice(root).agent,/The list for shop was missing/);
  const after=tree(data);
  assert.deepEqual(run().rebuilt,{});
  assert.deepEqual(tree(data),after);
  rmSync(list);run();
  assert.deepEqual(tree(data),after,'The same guide always gives the same list');
  // A deleted list is also noticed when only another step still has rows.
  save(list,[{id:'x',entity:'product:shop',action:'organize-feature-folders',field:'Feature folders',version:'1.7',status:'completed'}]);
  assert.deepEqual(run().rebuilt,{shop:6});
  // One record that cannot be read holds the rebuild back. Repairing it brings the whole list.
  rmSync(list);
  const fee=readFileSync(file('shop/business-rules/fee.json'));
  put(file('shop/business-rules/fee.json'),'{');
  assert.deepEqual(run().rebuilt,{});
  assert(!existsSync(list));
  put(file('shop/business-rules/fee.json'),fee);
  assert.deepEqual(run().rebuilt,{shop:6});
  assert.equal(node(helper,'tasks').status,0);
});

test('Git shows which steps a guide passed, and a newer guide is never asked for older tasks',t=>{
  const commit=root=>{for(const args of [['add','-A'],['-c','user.name=t','-c','user.email=t@example.com','commit','-qm','guide']])execFileSync('git',['-C',root,...args])};
  const old=host(t,'1.5');
  commit(old.root);
  old.run('1.6');
  const manifest=join(old.data,'manifest.json'),{firstVersion,...bare}=read(manifest);
  save(manifest,bare);
  finished(old.file);
  rmSync(old.file('shop/migration-tasks.json'));
  const done=old.node(manage,'migrate',current);
  assert.equal(done.status,0,done.stderr);
  assert.match(done.stdout,/The upgrade tasks of shop were missing\. Put back 6 that are still open\./);
  assert.deepEqual(openTasks(old.root,read(manifest)).map(t=>t.entity).sort(),unfinished);
  assert.equal(read(manifest).firstVersion,'1.5');
  const recent=host(t,'1.8');
  commit(recent.root);
  assert.equal(recent.node(manage,'migrate',current).status,0);
  assert.deepEqual(openTasks(recent.root,read(join(recent.data,'manifest.json'))),[]);
});

test('a person can accept the existing wording in bulk, except for protected rules',t=>{
  const {data,root,run,file,node}=host(t,'1.5'),list=file('shop/migration-tasks.json');
  finished(file);
  save(file('shop/business-rules/named.json'),entry('business-rule','named','Named files','Named files need care.',[],{'Rule ID':'X-n','Protected paths':'src/a.js'}));
  // Old locks are removed by the 1.10 step: the rule that names no files is free again.
  // One that names files stays with its owner, even if it was unlocked.
  save(file('shop/index.json'),{revision:'unindexed',rule_locks:{'business-rule:apart':{digest:'a'.repeat(64),history:[{at:'2026-01-01',locked:true}]},'business-rule:named':{digest:null,history:[{at:'2026-01-01',locked:false}]}}});
  run();
  const words=tree(join(data,'products/shop/business-rules')),total=openTasks(root,read(join(data,'manifest.json'))).length;
  const accept=(...args)=>node(helper,'accept',...args);
  for(const args of [[],['--product','shop'],['--kind','business-rule'],['--product','other','--kind','business-rule']])
    assert.match(accept(...args).stderr,/Name one product and one kind/);
  assert.match(accept('--product','shop','--kind','business-rule').stderr,/no user\.email/);
  execFileSync('git',['-C',root,'config','user.email','ana@example.com']);
  for(const name of ['GIT_INDEX_FILE','CLAUDE_PROJECT_DIR'])
    assert.match(spawnSync(process.execPath,[helper,'accept','--product','shop','--kind','business-rule'],{cwd:root,env:{...process.env,[name]:join(root,'x')},encoding:'utf8'}).stderr,/hook cannot accept/);
  assert.equal(openTasks(root,read(join(data,'manifest.json'))).length,total,'A refusal changes nothing');
  const done=JSON.parse(accept('--product','shop','--kind','business-rule').stdout);
  assert.deepEqual(done.skipped.map(s=>s.entity).sort(),['business-rule:named']);
  assert(done.skipped.every(s=>/protected/.test(s.why)));
  assert.equal(read(file('shop/index.json')).rule_locks,undefined);
  assert.deepEqual([done.accepted,done.open,done.by],[total-1,1,'ana@example.com']);
  assert.deepEqual(tree(join(data,'products/shop/business-rules')),words,'No record changes');
  const row=read(list).find(t=>t.entity==='business-rule:refund');
  assert.deepEqual([row.status,row.accepted.by,row.accepted.bulk],['completed','ana@example.com',true]);
  assert(Number.isFinite(Date.parse(row.accepted.at)));
  const kept=readFileSync(list,'utf8');
  assert.deepEqual(run().rebuilt,{});
  assert.equal(readFileSync(list,'utf8'),kept,'Accepted wording is not asked again');
  // Neither does a later step ask for the title of a rule whose wording was accepted.
  save(list,read(list).filter(t=>t.version!=='1.7'));
  assert.deepEqual(run().rebuilt,{});
  // Nothing that runs by itself may reach this command.
  const scripts=resolve('plugins/contexture');
  const callers=readdirSync(scripts,{recursive:true}).filter(f=>/\.(mjs|sh|json|cjs)$/.test(f)&&/acceptWording|conversion\.mjs.{0,40}\baccept\b/.test(readFileSync(join(scripts,f),'utf8')));
  assert.deepEqual(callers,['skills/contexture-maintain/scripts/conversion.mjs']);
});

test('the manual command upgrades, clears old releases, keeps unknown files and warns when Git hides problems',t=>{
  const {data,root,node,file}=host(t,'1.6');
  put(join(data,'1.0/compose.override.yaml'),'mine');
  put(join(data,'inspector/desk/dev/0.14.1/mine.txt'),'mine');
  put(join(data,'1.2/notes.txt'),'not a release');
  put(file('desk/features/torn.json'),'{');
  put(join(root,'.gitignore'),'/contexture/[0-9]*.[0-9]*/\n');
  const done=node(manage,'migrate',current);
  assert.equal(done.status,0,done.stderr);
  assert.match(done.stdout,/Could not convert 1 guide item\. It is unchanged and listed in contexture\/[\d.]+\/conversion_errors\//);
  assert.match(done.stdout,/Removed older release files: contexture\/1\.6/);
  assert.match(done.stderr,/Git ignores contexture\/[\d.]+\/conversion_errors\/[\s\S]+use these two lines/);
  assert.match(done.stderr,/Kept contexture\/1\.0/);
  assert.match(done.stderr,/Kept contexture\/inspector\/desk\/dev\/0\.14\.1/);
  assert.deepEqual([readdirSync(join(data,'1.0')),readdirSync(join(data,'1.2'))],[['compose.override.yaml'],['notes.txt']]);
  assert.deepEqual(readdirSync(join(data,'inspector/desk/dev/0.14.1')),['mine.txt']);
  const ignores=()=>spawnSync('git',['check-ignore','-q',openErrors(data)[0].path],{cwd:root}).status;
  assert.equal(ignores(),0);
  rmSync(join(root,'.gitignore'));
  assert.equal(ignores(),1,'The line Contexture writes lets the folder into Git');
  assert.equal(spawnSync('git',['check-ignore','-q','contexture/'+current+'/manifest.json'],{cwd:root}).status,0);
});

test('upgrading erases old passcodes from the checkout, this computer and its backups, and a failed start puts them back',t=>{
  const {data,root,work,run,node,secret,rule,file}=host(t,'1.9'),config=join(work,'config/contexture');
  const before=tree(data),held=read(secret),pin=join(config,'agents/approvers','e'.repeat(64)+'.json');
  run().restore();
  assert.deepEqual([tree(data),read(secret)],[before,held]);
  rmSync(join(work,'backup-0'),{recursive:true});
  save(pin,register);
  put(join(config,'agents/sessions/keep.json'),'{}');
  const done=node(manage,'migrate',current);
  assert.equal(done.status,0,done.stderr);
  assert.deepEqual(mentions(work,approver.salt),[],'No salt is left anywhere');
  assert(!existsSync(dirname(pin))&&existsSync(join(config,'agents/sessions/keep.json')));
  assert.deepEqual(read(file('shop/business-rules/refund.json')),rule,'The history of a decision stays as written');
  assert.equal(node(manage,'migrate',current).status,0);
  // The snapshot is still whole without the register.
  const [key]=readdirSync(join(config,'recovery')),base=join(config,'recovery',key),[first]=readdirSync(base).filter(n=>/^\d+$/.test(n)).sort();
  const worktree='local-'+hash(root).slice(0,24),meta=read(join(base,first,'snapshot.json'));
  assert.equal(meta.version,'1.9');
  restoreSnapshot({data,state:join(work,'state'),worktree,backup:join(base,first)});
  assert.equal(read(join(data,'manifest.json')).schemaVersion,'1.9');
  assert(!existsSync(join(data,'approvers.json')));
});

test('a computer whose teammate already upgraded the guide still loses its own receipts, and going back restores no passcode',t=>{
  const {data,run,secret}=host(t,'1.9'),held=read(secret);
  run();
  save(secret,held);
  save(join(dirname(secret),'schema.json'),{version:'1.9'});
  assert.deepEqual(run(current,{localVersion:'1.9'}).steps,[]);
  assert.deepEqual(read(secret).protections['business-rule:refund'],[receipt]);
  run('1.9');
  assert(!existsSync(join(data,'approvers.json')));
  assert.deepEqual(read(secret).protections['business-rule:refund'],[receipt]);
  run();
  assert.deepEqual(openErrors(data),[]);
});

test('every file of a release bundle is known, so clearing an old one leaves nothing behind',t=>{
  const {data,work}=host(t,'1.9'),bundle=stageBundle(join(work,'stage'));
  cpSync(bundle,join(data,'1.8'),{recursive:true});
  save(join(data,'1.8/manifest.json'),{version:'1.8',images:{api:'a'}});
  assert.deepEqual(removeOlderReleases(data,'1.9'),{removed:['1.0','1.8'],kept:[]});
});

test('a release cannot ship without its upgrade step',t=>{
  validateSteps(current);
  const change=(edit,available)=>()=>{const entries=structuredClone(registry);edit(entries);validateSteps(entries.at(-1).to,entries,available)};
  assert.throws(()=>validateSteps('99.0'),/Release 99\.0 has no entry/);
  assert.throws(change(e=>e.splice(4,1)),/Missing or ambiguous/);
  // The newest release with steps, wherever later releases only say that nothing changed.
  const stepped=e=>e.findLast(x=>x.up?.products?.transforms?.length);
  assert.throws(change(e=>{delete e.at(-1).changes;for(const s of ['up','down'])delete e.at(-1)[s].products.transforms}),/has no upgrade step yet/);
  change(e=>{for(const s of ['up','down'])delete e.at(-1)[s].products.transforms;e.at(-1).changes='No format changed.'})();
  assert.throws(change(e=>{stepped(e).down.products.transforms=[]}),/must undo the same/);
  assert.throws(change(e=>{for(const s of ['up','down'])e.at(-1)[s].products.transforms=['nowhere']}),/has no file/);
  assert.throws(change(()=>{},new Map([...transforms,['forgotten',listSteps]])),/forgotten belongs to no release/);
  assert.throws(change(e=>{for(const s of ['up','down'])stepped(e)[s].products.transforms.push('half')},new Map([...transforms,['half',{...listSteps,down:undefined}]])),/needs a down function/);
  // The version tool fills a new release with an empty step. That alone never passes.
  const root=mkdtempSync(join(tmpdir(),'ctx-bump-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  for(const path of ['manifest.json','Cargo.toml','Cargo.lock','web/package.json','web/package-lock.json','distribution/cli/package.json','migrations/registry.json',
    'plugins/contexture/.codex-plugin','plugins/contexture/.claude-plugin','plugins/contexture/gemini-extension.json','plugins/contexture/skills/setup/inspector'])cpSync(path,join(root,path),{recursive:true});
  const [major,minor]=current.split('.').map(Number),next=major+'.'+(minor+1);
  save(join(root,'manifest.json'),{...read('manifest.json'),version:next});
  synchronize(root,true);
  assert.throws(()=>validateSteps(next,read(join(root,'migrations/registry.json'))),new RegExp('Release '+next.replace('.','\\.')+' has no upgrade step yet'));
});
