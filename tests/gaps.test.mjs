// Source that no guide record describes, in throwaway projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {LARGE,functionsOf,openSummary,pattern} from '../plugins/contexture/skills/contexture-maintain/scripts/gaps.mjs';
import {ignored} from '../plugins/contexture/skills/contexture-maintain/scripts/ignored.mjs';
import {project as shop,fee,mail,newFee,refund,script,sha} from './fixtures/change-project.mjs';

const order='src/order.js',body='export const place = () => true;\n',long='// line\n'.repeat(LARGE+1);
const folder='contexture/products/shop/claims/';
function project(t){
  const at=shop(t);
  const save=(message='Saved')=>{at.git('add','-A');at.git('-c','core.hooksPath=/dev/null','commit','-qm',message);return at.git('rev-parse','HEAD').stdout.trim()};
  const raw=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:at.root,env:at.env,encoding:'utf8'});
  const check=(base,head='HEAD')=>{const {status,stdout,stderr}=raw('gaps','--check','--base',base,'--head',head);return {status,stderr,...JSON.parse(stdout||'{}')}};
  const refresh=()=>apply({root:at.root,product:'shop',workingTree:true});
  const files=kind=>existsSync(join(at.root,folder+kind))?readdirSync(join(at.root,folder+kind)).map(name=>folder+kind+'/'+name):[];
  const open=()=>at.agent('gaps').results.map(r=>r.path);
  return {...at,save,raw,check,refresh,files,open};
}

test('every application file is in one of three states, and only the open ones are listed',t=>{
  const {agent,write,open}=project(t);
  write('src/order.test.js','test();\n');write('src/notes.md','# Notes\n');write('src/style.css','a{}\n');
  let now=agent('gaps');
  assert.deepEqual([now.files,now.described.files,now.set_aside.files,now.open.files],[3,2,0,1]);
  // A rule that only names a file is a lead, not a description.
  assert.deepEqual(now.results,[{path:mail,lines:2,named_by:['business-rule:mail']}]);
  assert.equal(now.products[0].open.lines,2);
  write(order,body);
  assert.deepEqual(open(),[mail,order]);
  agent('set-aside',order,'--reason','A placeholder that always answers yes.');
  now=agent('gaps','--state','set-aside');
  assert.deepEqual(now.results,[{path:order,lines:1,reason:'A placeholder that always answers yes.'}]);
  assert.deepEqual([now.described.files,now.set_aside.files,now.open.files],[2,1,1]);
  // It counts for this version only.
  write(order,body+'export const cancel = () => false;\n');
  assert.equal(agent('gaps').results.find(r=>r.path===order).set_aside_before,'A placeholder that always answers yes.');
  assert.throws(()=>agent('gaps','--state','other'),/Use --state/);
});

test('long lists come in pages',t=>{
  const {agent,write}=project(t);
  for(let i=0;i<60;i++)write('src/n'+String(i).padStart(2,'0')+'.js',body);
  const first=agent('gaps'),second=agent('gaps','--offset','50');
  assert.equal(first.total,61);assert.equal(first.results.length,50);assert.equal(first.next_offset,50);
  assert.equal(second.results.length,11);assert.equal(second.next_offset,undefined);
});

test('a set-aside needs a reason, can be undone, and is stored one entry a line',t=>{
  const {agent,write,read,files,root,open}=project(t);
  write(order,body);write('src/dto/a.js',body);write('src/dto/deep/b.js',body);
  assert.throws(()=>agent('set-aside',order),/--reason/);
  assert.throws(()=>agent('set-aside',order,'--reason','short'),/12 to 600/);
  assert.throws(()=>agent('set-aside',fee,'--reason','Nothing to see in here.'),/already has a record/);
  assert.throws(()=>agent('set-aside','../x.js','--reason','Nothing to see in here.'),/inside this checkout/);
  assert.throws(()=>agent('set-aside','src/**/*.js','--reason','Nothing to see in here.'),/owner’s choice/);
  assert.throws(()=>agent('set-aside','--pattern','**','--reason','Nothing to see in here.'),/names a folder/);
  assert.throws(()=>agent('set-aside','--pattern','lib/**','--reason','Nothing to see in here.'),/matches no application file/);
  agent('set-aside',order,'src/dto/a.js','--reason','Plain data without behavior.');
  assert.equal(agent('set-aside','--pattern','src/dto/**','--reason','Generated shapes. The owner agreed.').set_aside[0].files,2);
  assert.deepEqual(open(),[mail]);
  for(const file of files('set-aside')){
    const text=readFileSync(join(root,file),'utf8');
    for(const key of Object.keys(read(file).entries).filter(Boolean))assert.match(text,new RegExp('^'+JSON.stringify(key).replace(/[*]/g,'\\*')+':\\{.*\\},$','m'));
  }
  // A pattern still counts after an edit. A file does not.
  write('src/dto/deep/b.js',body+body);
  assert.deepEqual(open(),[mail]);
  assert.throws(()=>agent('set-aside','--undo',fee),/is not set aside/);
  agent('set-aside','--undo','--pattern','src/dto/**');
  assert.deepEqual(open(),['src/dto/deep/b.js',mail].sort());
  agent('set-aside','--undo',order,'src/dto/a.js');
  assert.deepEqual(files('set-aside'),[]);
  assert(pattern('app/**/Dto/*.cs').test('app/Dto/A.cs')&&pattern('app/**/Dto/*.cs').test('app/x/y/Dto/A.cs')&&!pattern('app/*.cs').test('app/x/A.cs'));
});

test('two branches that set files aside merge, and a conflict still reads',t=>{
  const {agent,write,root,git,save,open,files}=project(t);
  const many=[...Array(40).keys()].map(i=>'src/m'+i+'.js');
  for(const path of many)write(path,body);
  save();git('checkout','-qb','other');
  agent('set-aside',...many.slice(0,20),'--reason','Reviewed on one branch.');save();
  git('checkout','-q','main');
  agent('set-aside',...many.slice(20),'--reason','Reviewed on another branch.');save();
  git('merge','-q','other');
  assert.deepEqual(open(),[mail]);
  assert(files('set-aside').some(file=>readFileSync(join(root,file),'utf8').includes('<<<<<<<'))||git('status','--short').stdout==='');
});

test('the refresh, the ignore guard and the record readers accept the stored files',t=>{
  const {agent,write,root,refresh,files}=project(t);
  write(order,body);agent('set-aside',order,'--reason','Plain data without behavior.');agent('pin');
  assert.equal(refresh().review.length,0);
  assert.deepEqual(agent('outdated').records,[]);
  // The service rejects any other JSON directly inside a record folder.
  assert.deepEqual(readdirSync(join(root,folder)).filter(name=>name.endsWith('.json')),[]);
  writeFileSync(join(root,'.gitignore'),'.contexture-runtime/\nclaims/\n');
  assert.deepEqual(ignored(root).filter(r=>r.path.startsWith(folder)).map(r=>r.kind),[...files('pins'),...files('set-aside')].map(()=>'authored'));
});

test('a pin stores a fingerprint, keeps its label, and flags a later edit until someone compares it',t=>{
  const {agent,write,edit,event,commit,save,open}=project(t);
  assert.deepEqual(agent('pin').pinned,1);
  assert.deepEqual(open(),[]);
  let now=agent('gaps','--state','pinned');
  assert.equal(now.described.pinned_not_reviewed.files,1);
  assert.deepEqual(now.results,[{path:mail,lines:2,pinned_not_reviewed:['business-rule:mail']}]);
  save();
  event('UserPromptSubmit',{prompt:'Change mail'});
  edit(mail,'// Rule: SHOP-MAIL\nexport const send = to => [to];\n');
  assert.match(event('Stop').reason,/1 pinned file changed\.[\s\S]*src\/mail\.js.*named by business-rule:mail\. It was pinned, not reviewed/);
  assert.match(commit(),/1 pinned file changed/);
  // Pinning again does not hide the change.
  assert.equal(agent('pin').pinned,0);
  assert.match(commit(),/1 pinned file changed/);
  assert.throws(()=>agent('pin','--path',mail),/--reason/);
  agent('pin','--path',mail,'--reason','Still one message for each order.');
  now=agent('gaps','--state','described');
  assert.equal(now.described.pinned_not_reviewed.files,0);
  assert.equal(now.described.out_of_date,0);
  assert.doesNotMatch(commit()??'',/pinned/);
  // The rule itself was never touched.
  assert.equal(agent('lookup','--id','SHOP-MAIL').results[0].fields['Canonical text'],'Every order sends one message.');
  write(mail,'export const send = to => to;\n');
});

test('in a large described file each function is claimed by name, by quote or by a reason',t=>{
  const {agent,write,record,read,place}=project(t);
  const big='export function placeOrder(a) {\n  return a;\n}\nexport function cancelOrder(a) {\n  return a - 1;\n}\nexport function send(a) {\n  const inner = b => {\n    return b;\n  };\n  return inner(a);\n}\nexport function lostOne(a) {\n  return a + 7;\n}\nexport function quotedOne(a) {\n  return a + 41;\n}\n'+'// line\n'.repeat(LARGE);
  write(order,big);
  record('operation:order','Order','placeOrder saves it. Then it can send word.',[order],[],{'Source excerpts':JSON.stringify([{path:order,code:'return a + 41;'}])});
  record('operation:other','Other','cancelOrder is explained here.',[fee]);
  const [row]=agent('gaps','--state','functions').results;
  assert.deepEqual(row.open_functions.map(f=>f.name),['lostOne']);
  // A plain word, or a name in a record about other files, is not proof.
  assert.deepEqual(row.uncertain_functions,['cancelOrder','send']);
  agent('set-aside',order+'#lostOne','--reason','Adds seven for a retired screen.');
  assert.equal(agent('gaps').functions.open,0);
  write(order,big.replace('a + 7','a + 8'));
  assert.equal(agent('gaps').functions.open,1);
  const saved=read(place('operation:order'));
  write(place('operation:order'),{...saved,fields:{...saved.fields,Functions:'lostOne, send, cancelOrder'}});
  assert.deepEqual(agent('gaps').functions,{open:0,uncertain:0});
});

test('functions are read in C#, TypeScript and Python, and other languages stay at file level',()=>{
  const list=(path,text)=>functionsOf(path,text).map(f=>f.name);
  assert.deepEqual(list('app/Pay.cs','class Pay {\n  public Pay(int a) {\n    x = a;\n  }\n  public int Charge(int a) {\n    return a;\n  }\n}\n'),['Charge']);
  assert.deepEqual(list('app/Pay.cs','class Other {\n  public int Charge(int a) {\n    return a;\n  }\n}\n'),['Other.Charge']);
  assert.deepEqual(list('app/a.tsx','export function Cart() {\n  return null;\n}\n'),['Cart']);
  assert.deepEqual(list('app/a.py','def charge(a):\n    return a\n'),['charge']);
  assert.deepEqual(list('app/a.sql','create function x() begin end'),[]);
});

test('a turn names each changed file without a record once, and the agent’s commit waits for it',t=>{
  const {event,edit,commit,agent,write,record}=project(t);
  event('UserPromptSubmit',{prompt:'Add orders'});
  edit(order,body);
  const first=event('Stop');
  assert.equal(first.decision,'block');
  assert.match(first.reason,/1 changed file \(1 line\) has no guide record\. This is said once\. The commit waits for it\./);
  assert.match(first.reason,/one background subagent.*gaps --changed --batch 10/);
  assert.equal(event('Stop',{stop_hook_active:true})?.decision,undefined);
  event('UserPromptSubmit',{prompt:'And now?'});
  assert.equal(event('Stop'),null);
  assert.match(commit(),/^This commit would save code that nothing in the guide accounts for\. 1 changed file \(1 line\) has no guide record/);
  record('operation:order','Order','Saves an order.',[order]);
  // A record of a small file covers its functions. In a large file each new one is named.
  assert.equal(commit(),undefined);
  write(order,body+long);
  record('operation:order','Order','Saves an order.',[order]);
  assert.match(commit(),/1 new function is not named in any record[\s\S]*"src\/order\.js" line 1 · new function "place"/);
  record('operation:order','Order','`place` saves an order.',[order]);
  assert.equal(commit(),undefined);
  // Another file that nothing describes, untouched by the commit, does not hold it.
  write('src/later.js',body);
  assert.equal(commit('git add src/order.js contexture && git commit -qm x'),undefined);
  assert.match(commit(),/src\/later\.js/);
  agent('set-aside','src/later.js','--reason','An experiment that nothing calls.');
  assert.equal(commit(),undefined);
});

test('a person gets one line and is never held',t=>{
  const {root,write,git,read}=project(t),manifest=read('contexture/manifest.json');
  write(order,body);write(mail,'// Rule: SHOP-MAIL\nexport const send = to => to;\n\n');write(fee,'export const FEE = 100;\nexport const tax = a => a;\n'+long);
  git('add','-A');
  assert.equal(openSummary(root,manifest,[order,mail]),'2 changed files, 4 lines, have no record');
  assert.equal(openSummary(root,manifest,[order,mail,fee]),'2 changed files, 4 lines, have no record, and 1 new function is not named in one');
  assert.equal(openSummary(root,manifest,[fee]),'1 new function is not named in a record');
  // The staged version counts, not what is on disk now.
  write(order,body.repeat(9));
  assert.equal(openSummary(root,manifest,[order]),'1 changed file, 1 line, has no record');
  assert.equal(openSummary(root,manifest,['README.md']),'');
  assert.equal(git('commit','-qm','By hand').status,0);
});

test('a pull request fails only for what it adds',t=>{
  const {write,record,save,check,git,agent,place,root,raw}=project(t),base=git('rev-parse','HEAD').stdout.trim();
  write(mail,'// Rule: SHOP-MAIL\nexport const send = to => [to];\n');
  const touched=save();
  let result=check(base);
  assert.equal(result.status,0);assert.equal(result.already_open,1);assert.equal(result.files_read,1);
  write(order,body);const bare=save();
  result=check(touched);
  assert.equal(result.status,2);assert.deepEqual(result.open_files.map(f=>f.path),[order]);assert.match(result.summary,/adds 1 file \(1 line\) with no guide record/);
  record('operation:order','Order','Saves an order.',[order]);save();
  assert.equal(check(touched).status,0);
  write(order,body+long);record('operation:order','Order','Saves an order.',[order]);save();
  result=check(touched);
  assert.equal(result.status,2);assert.deepEqual(result.open_functions.map(f=>f.name),['place']);
  agent('set-aside',order+'#place','--reason','Always answers yes for now.');const settled=save();
  assert.equal(check(touched).status,0);assert.equal(check(bare).status,0);
  // Taking a record away opens its file, although the file did not change.
  rmSync(join(root,place('operation:order')));save();
  result=check(settled);
  assert.equal(result.status,2);assert.deepEqual(result.open_files.map(f=>f.path),[order]);
  // Uncommitted work is not part of a pull request.
  write('src/more.js',body);assert.equal(check('HEAD').status,0);
  for(const args of [['--base','nope','--head','HEAD'],['--base','HEAD'],['--base','--all','--head','HEAD']]){const bad=raw('gaps','--check',...args);assert.equal(bad.status,1,args.join(' '));assert(bad.stderr.trim())}
});

test('the check needs no opt-in on the computer that runs it',t=>{
  const {write,save,git,root,env}=project(t),base=git('rev-parse','HEAD').stdout.trim(),dir=mkdtempSync(join(tmpdir(),'contexture-build-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  write(order,body);save();
  spawnSync('git',['clone','-q',root,join(dir,'copy')],{env});
  const run=spawnSync(process.execPath,[script,'gaps','--check','--base',base,'--head','HEAD'],{cwd:join(dir,'copy'),env:{...env,XDG_CONFIG_HOME:join(dir,'none')},encoding:'utf8'});
  assert.equal(run.status,2,run.stderr);
});

test('a batch gives an agent what it needs to decide, and session start asks for one in the background',t=>{
  const {agent,write,event,open}=project(t);
  write(order,'// Rule: SHOP-FEE\nexport function placeOrder(a) {\n  return a;\n}\n');
  write('src/page.js',"import {placeOrder} from './order.js';\nexport function page() {\n  return placeOrder(1);\n}\n");
  write('src/order.test.js',"import {placeOrder} from './order.js';\ntest('places', () => { placeOrder(2); });\n");
  const {items,remaining,next}=agent('gaps','--batch','1');
  assert.equal(items.length,1);assert.equal(remaining,2);
  const [item]=items;
  assert.equal(item.path,order);
  assert.deepEqual(item.functions.map(f=>f.name),['placeOrder']);
  assert.deepEqual(item.callers.map(c=>c.name),['page']);
  assert.deepEqual(item.tests,['src/order.test.js']);
  assert.deepEqual(item.rules,['SHOP-FEE']);
  assert(item.nearby_records.includes('operation:charge'));
  assert.equal(item.evidence.sha256,sha('// Rule: SHOP-FEE\nexport function placeOrder(a) {\n  return a;\n}\n'));
  assert.match(next,/Never write, reword or approve a rule/);
  const start=event('SessionStart');
  assert.match(start.systemMessage,/^Contexture guide backlog: 3 source files without a guide record\. Nothing is broken/m);
  assert.match(start.hookSpecificOutput.additionalContext,/3 source files have no guide record, 1 of them is only named by a rule\. This is backlog: mention it once and start only when the user asks\./);
  agent('pin');agent('set-aside',...open(),'--reason','Sample code for this test only.');
  assert.doesNotMatch(event('SessionStart').hookSpecificOutput.additionalContext,/no guide record/);
  assert.equal(agent('gaps','--batch','5').items.length,0);
});

test('--changed lists what the uncommitted work still owes',t=>{
  const {agent,write}=project(t);
  write(fee,newFee+'export const roundUp = a => a;\n'+long);write(refund,'export const needsManager = amount => amount > 50;\n\n');
  const now=agent('gaps','--changed');
  assert.deepEqual(now.results.map(r=>[r.path,r.open_functions.map(f=>f.name)]),[[fee,['roundUp']]]);
  assert.deepEqual(agent('gaps','--changed','--batch','5').items.map(i=>i.open),['functions']);
});

test('code that arrives with a pull belongs to its author, not to this turn',t=>{
  const {event,git,write,save,agent}=project(t);
  save();git('checkout','-qb','theirs');write(order,body);save();
  git('checkout','-q','main');
  event('UserPromptSubmit',{prompt:'Update this branch'});
  const command='git merge -q theirs';
  event('PreToolUse',{tool_name:'Bash',tool_use_id:'pull',tool_input:{command}});
  assert.equal(git('merge','-q','theirs').status,0);
  event('PostToolUse',{tool_name:'Bash',tool_use_id:'pull',tool_input:{command}});
  assert.equal(event('Stop')?.decision,undefined);
  // It is still counted for everyone.
  assert(agent('gaps').results.some(r=>r.path===order));
});
