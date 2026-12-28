// A person's own commit, and the guide records that describe the code in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {project,script,sha} from './fixtures/change-project.mjs';
import {apply} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import {refreshed} from '../plugins/contexture/skills/contexture-maintain/scripts/commit-records.mjs';

const ship='src/ship.js',pack='src/pack.js';
const before='// Ships an order.\nexport function ship(order) {\n  return courier(order);\n}\n',after=before.replace('courier','drone');
const skip=spawnSync('python3',['--version']).status!==0&&'Needs Python for a terminal';
function shop(t){
  const host=project(t),{root,env,git,write,read,place,record}=host;
  delete env.CONTEXTURE_COMMIT_RECORDS;delete env.CONTEXTURE_RECORD_AGENT;
  write(ship,before);write(pack,'export const pack = order => box(order);\n');
  record('operation:ship','Ship','A courier takes the order.',[ship]);
  record('operation:pack','Pack','The order goes in a box.',[pack]);
  record('operation:label','Label','The courier reads the label.',[ship]);
  record('operation:quote','Quote','Shows how an order ships.',[pack],[],{'Source excerpts':JSON.stringify([{path:ship,code:'export function ship(order) {',line:2,start:2,end:2}])});
  const save=()=>{apply({root,product:'shop',workingTree:true});git('add','-A');assert.equal(git('commit','-qnm','Shipping').status,0)};
  save();
  const commit=(args=['-qam','x'],extra={})=>{const r=spawnSync('git',['commit',...args],{cwd:root,env:{...env,...extra},encoding:'utf8'});return {status:r.status,text:r.stderr}};
  const terminal=(answers,args=['-qam','x'],extra={})=>JSON.parse(spawnSync('python3',[resolve('tests/fixtures/terminal.py'),JSON.stringify(answers),'git','commit',...args],{cwd:root,env:{...env,...extra},encoding:'utf8'}).stdout);
  // Stands in for a coding agent. It gets the request on its input and prints one answer per record.
  const agent=body=>{const file=join(host.dir,'agent.mjs');writeFileSync(file,"import {readFileSync,writeFileSync} from 'node:fs';\nconst asked=readFileSync(0,'utf8');writeFileSync("+JSON.stringify(join(host.dir,'asked'))+",asked);\nconst rows=asked.split('\\nRecords:\\n')[1].trim().split('\\n').map(x=>JSON.parse(x));\n"+body);
    return {CONTEXTURE_RECORD_AGENT:JSON.stringify(process.execPath)+' '+JSON.stringify(file)}};
  return {...host,save,commit,terminal,agent,head:()=>git('rev-parse','HEAD').stdout.trim(),saved:id=>JSON.parse(git('show','HEAD:'+place(id)).stdout),
    asked:()=>readFileSync(join(host.dir,'asked'),'utf8'),clean:()=>git('status','--porcelain').stdout,now:id=>read(place(id))};
}
const settleAll="for(const r of rows)console.log(JSON.stringify({product:r.product,id:r.id,reason:'Compared '+r.id+' with the new carrier.',text:r.says.replace('courier','drone')}));";

test('without a terminal the commit says what is out of date, goes through and gains no fingerprint',t=>{
  const s=shop(t);
  s.write(ship,after);
  const {status,text}=s.commit();
  assert.equal(status,0,text);
  assert.match(text.split('\n')[0],/^Contexture: 2 guide records describe code in this commit and are now out of date\. 2 need rewording\.$/);
  // Each record by its kind, key and title, and the changed file once.
  assert.match(text,/\n  Changed file: src\/ship\.js\n  Operation (ship - Ship|label - Label)\n  Operation (ship - Ship|label - Label)\n/);
  assert.match(text,/The commit goes ahead without them\. .* settle\./);
  for(const id of ['operation:ship','operation:label'])assert.equal(s.saved(id).evidence[0].sha256,sha(before));
  // The regenerated index is mechanical, so it joins the commit.
  assert.match(text,/added the source index to this commit/);
  assert.equal(s.clean(),'');
  assert.equal(JSON.parse(s.git('show','HEAD:contexture/products/shop/index.json').stdout).fingerprint,JSON.parse(readFileSync(join(s.root,'contexture/products/shop/index.json'))).fingerprint);
});

test('a quote that only moved is refreshed and added, and nothing else in the record changes',t=>{
  const s=shop(t);
  // Its evidence is another file, so the quote is all this commit touches.
  s.write(ship,'// Added above.\n'+before);
  const old=s.now('operation:quote'),{status,text}=s.commit();
  assert.equal(status,0,text);
  assert.match(text,/3 guide records .* 1 can be refreshed automatically\. 2 need rewording\./);
  assert.match(text,/added 1 refreshed record and the source index to this commit/);
  const now=s.saved('operation:quote');
  assert.deepEqual(JSON.parse(now.fields['Source excerpts']),[{path:ship,code:'export function ship(order) {',line:3,start:3,end:3}]);
  assert.deepEqual({...now,fields:0},{...old,fields:0});
  assert.equal(s.clean(),'');
});

test('a changed line ending keeps the reviewed text, and a changed word never does',t=>{
  const s=shop(t);
  s.write(ship,before.replaceAll('\n','\r\n'));
  const {text}=s.commit();
  assert.match(text,/2 guide records .* 2 can be refreshed automatically\./);
  assert.equal(s.saved('operation:ship').evidence[0].sha256,sha(before.replaceAll('\n','\r\n')));
  assert.match(s.saved('operation:ship').history[0].reason,/Only the line endings/);
  s.write(ship,after);
  assert.deepEqual(refreshed(s.root,s.now('operation:ship')),s.now('operation:ship'));
});

test('other files, other records and an unrelated edit are left alone',t=>{
  const s=shop(t);
  s.write('notes.txt','Nothing here.\n');s.git('add','-A');
  assert.equal(s.commit(['-qm','x']).text,'');
  // An edit that is not staged is not in this commit, and it pauses the index.
  s.write(ship,after);s.write(pack,'export const pack = order => bag(order);\n');s.git('add',pack);
  const {status,text}=s.commit(['-qm','x']);
  assert.equal(status,0);
  assert.match(text,/2 guide records/);
  assert.doesNotMatch(text,/operation:ship/);
  assert.match(text,/source index of shop was left as it is/);
  assert.equal(s.clean().trim(),'M '+ship);
});

test('a corrected record that is not staged is named, and one that is staged says nothing',t=>{
  const s=shop(t);
  s.write(ship,after);s.git('add',ship);
  for(const id of ['operation:ship','operation:label'])s.write(s.place(id),{...s.now(id),summary:'A drone takes it.',evidence:[{...s.now(id).evidence[0],sha256:sha(after)}]});
  assert.match(s.commit(['-qm','x']).text,/2 are already corrected in your files but not staged/);
  const t2=shop(t);
  t2.write(ship,after);
  for(const id of ['operation:ship','operation:label'])t2.write(t2.place(id),{...t2.now(id),summary:'A drone takes it.',evidence:[{...t2.now(id).evidence[0],sha256:sha(after)}]});
  assert.doesNotMatch(t2.commit().text,/out of date/);
});

test('the setting selects warn, hold and off, and an unknown value is named',t=>{
  const s=shop(t),head=s.head();
  s.write(ship,after);
  const held=s.commit(undefined,{CONTEXTURE_COMMIT_RECORDS:'hold'});
  assert.equal(held.status,1);
  assert.match(held.text,/stopped, because CONTEXTURE_COMMIT_RECORDS is set to hold/);
  assert.equal(s.head(),head);
  assert.match(s.commit(undefined,{CONTEXTURE_COMMIT_RECORDS:'maybe'}).text,/is not one of ask, warn, hold, off/);
  s.write(ship,before);
  assert.equal(s.commit(undefined,{CONTEXTURE_COMMIT_RECORDS:'off'}).text,'');
  s.write(ship,after);
  assert.equal(s.commit(undefined,{CONTEXTURE_COMMIT_RECORDS:'warn'}).status,0);
});

test('an agent or a build sees and changes nothing here',t=>{
  const s=shop(t);
  for(const extra of [{CLAUDECODE:'1'},{CI:'true'},{CODEX_THREAD_ID:'x'}]){
    s.write(ship,s.now('operation:ship')&&readFileSync(join(s.root,ship),'utf8')===after?before:after);
    const {status,text}=s.commit(undefined,extra);
    assert.equal(status,0);assert.equal(text,'');
  }
});

test('a protected rule is counted for its owner and never refreshed',t=>{
  const s=shop(t),id='business-rule:refund',rule=s.now(id);
  s.write('src/refund.js','export const needsManager = amount => amount > 50; // same\n');
  const {status,text}=s.commit();
  assert.equal(status,1);
  assert.match(text.split('\n')[0],/1 is a protected or locked rule and waits for its owner/);
  assert.deepEqual(s.now(id),rule);
});

test('a terminal can commit anyway or cancel, and a wrong key asks again',{skip},t=>{
  const s=shop(t),head=s.head();
  s.write(ship,after);
  const no=s.terminal([['>','q'],['>','x']]);
  assert.notEqual(no.status,0);
  assert.match(no.text,/Please answer/);
  assert.match(no.text,/This commit was stopped\. Nothing was changed\./);
  assert.equal(s.head(),head);
  const yes=s.terminal([['>','c']]);
  assert.equal(yes.status,0,yes.text);
  assert.notEqual(s.head(),head);
  assert.equal(s.saved('operation:ship').summary,'A courier takes the order.');
});

test('update now runs the agent on the listed records only, shows each one and adds them after a yes',{skip},t=>{
  const s=shop(t);
  s.write(ship,after);
  const {status,text,unasked}=s.terminal([['>','u'],['Commit now with 2 updated records? [y/n]','y']],undefined,s.agent(settleAll));
  assert.equal(status,0,text);
  assert.deepEqual(unasked,[]);
  assert.match(text,/1 of 2 · Operation label - Label: reworded[^]*2 of 2 · Operation ship - Ship: reworded/);
  assert.match(text,/added 2 updated records and the source index to this commit/);
  const {summary,evidence,history}=s.saved('operation:ship');
  assert.equal(summary,'A drone takes the order.');
  assert.equal(evidence[0].sha256,sha(after));
  assert.match(history[0].reason,/^Compared operation:ship/);
  assert.equal(s.clean(),'');
  assert.doesNotMatch(s.asked(),/operation:pack|operation:charge/);
});

test('a no after the update stops the commit and keeps the updated records as files',{skip},t=>{
  const s=shop(t),head=s.head();
  s.write(ship,after);
  const {status,text}=s.terminal([['>','u'],['[y/n]','n']],undefined,s.agent(settleAll));
  assert.notEqual(status,0);
  assert.match(text,/This commit was stopped\. 2 updated records stay in your files\./);
  assert.equal(s.head(),head);
  assert.equal(s.now('operation:ship').summary,'A drone takes the order.');
});

test('an answer without a usable reason, for another record or from a failing agent changes nothing',{skip},t=>{
  const s=shop(t),pack=s.now('operation:pack');
  s.write(ship,after);
  const body="console.log(JSON.stringify({product:'shop',id:'operation:ship',reason:'ok',text:'Short reason.'}));console.log(JSON.stringify({product:'shop',id:'operation:pack',reason:'Nobody asked for this one.',text:'Changed.'}));console.error('No credit left');process.exitCode=3;";
  const {status,text}=s.terminal([['>','u'],['>','c']],undefined,s.agent(body));
  assert.equal(status,0,text);
  assert.match(text,/not updated · Operation ship - Ship · Give --reason/);
  assert.match(text,/stopped early \(exit 3\)\. "No credit left"/);
  assert.deepEqual(s.now('operation:pack'),pack);
  assert.equal(s.saved('operation:ship').evidence[0].sha256,sha(before));
});

test('with no coding agent it says so and still offers to commit or cancel',{skip},t=>{
  const s=shop(t);
  s.write(ship,after);
  const {text}=s.terminal([['>','x']],undefined,{CONTEXTURE_RECORD_AGENT:'none'});
  assert.match(text,/No coding agent was found/);
  assert.doesNotMatch(text,/\[u\]/);
});

test('an update is not offered for a file that is only partly staged',{skip},t=>{
  const s=shop(t);
  s.write(ship,after);s.git('add',ship);s.write(ship,after+'// more\n');
  const {text}=s.terminal([['>','c']],['-qm','x'],s.agent(settleAll));
  assert.match(text,/Only part of "src\/ship\.js" is staged/);
  assert.doesNotMatch(text,/\[u\]/);
});

test('git commit FILE takes no extra files, so the records wait for the next commit',{skip},t=>{
  const s=shop(t);
  s.write(ship,after);
  const {status,text}=s.terminal([['>','u'],['records in your next commit? [y/n]','y']],['-qm','x',ship],s.agent(settleAll));
  assert.equal(status,0,text);
  assert.equal(s.saved('operation:ship').summary,'A courier takes the order.');
  assert.match(s.clean(),/operation|ship\.json/);
});

test('a guide that cannot be read never holds the commit',t=>{
  const s=shop(t);
  s.write(ship,after);writeFileSync(join(s.root,s.place('operation:ship')),'{');
  const {status,text}=s.commit(['-qm','x',ship]);
  assert.equal(status,0,text);
  assert.match(text,/1 guide record describes/);
});

test('the summary comes first and in time on a large guide',t=>{
  const s=shop(t);
  for(let i=0;i<1500;i++)s.write('contexture/products/shop/operations/n'+i+'.json',{...s.now('operation:pack'),id:'operation:n'+i,summary:'Packs an order. '.repeat(40)});
  s.save();
  s.write(ship,after);s.git('add','-A');
  // From the module itself, without the start of Node. A busy computer slows single runs, so take the best of three.
  const timed=spawnSync(process.execPath,['--input-type=module','-e',"const {announce}=await import("+JSON.stringify(join(script,'../commit-records.mjs'))+");const took=[];for(let i=0;i<3;i++){const at=Date.now();announce(process.cwd());took.push(Date.now()-at)}console.log(Math.min(...took))"],{cwd:s.root,env:s.env,encoding:'utf8'});
  assert.match(timed.stderr,/^Contexture: 2 guide records/m);
  assert.ok(Number(timed.stdout)<1000,timed.stdout+' ms');
});

test('one more line can join the summary without changing it',async t=>{
  const s=shop(t),{announce}=await import('../plugins/contexture/skills/contexture-maintain/scripts/commit-records.mjs');
  s.write(ship,after);s.git('add','-A');
  const said=[],was=console.error,env={...process.env};
  for(const key of ['CI','CLAUDECODE','CODEX_SANDBOX','CODEX_THREAD_ID','GEMINI_CLI'])delete process.env[key];
  process.env.XDG_CONFIG_HOME=s.env.XDG_CONFIG_HOME;console.error=line=>said.push(line);
  t.after(()=>{console.error=was;for(const key of Object.keys(process.env))if(!(key in env))delete process.env[key];Object.assign(process.env,env)});
  announce(s.root,{omissionsLine:files=>files.length+' changed file has no record.'});
  assert.match(said[0],/2 guide records/);
  assert.equal(said[1],'1 changed file has no record.');
});
