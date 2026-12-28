// A commit and an agent that wait for a person, against the real service.
// The answers use the same requests as the portal. The last test uses the portal itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {request as send} from 'node:http';
import {createServer} from 'node:net';
import {once} from 'node:events';
import {chmodSync,existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {broken,fee,mail,newFee,project,refund,script,sha} from './fixtures/change-project.mjs';
import {apply,entry} from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';

const binary=resolve(process.env.CONTEXTURE_TEST_BIN||'target/debug/contexture'),skip=!existsSync(binary)&&'Build the service first';
// Git already knows who works in the checkout.
const who='Fixture',email='fixture@example.invalid';
async function serving(t,prepare=()=>{}){
  const host=project(t),{root,env,dir}=host;
  prepare(host);
  const socket=createServer().listen(0,'127.0.0.1');
  await once(socket,'listening');
  const {port}=socket.address();
  await new Promise(done=>socket.close(done));
  const proc=spawn(binary,['serve','--bind','127.0.0.1:'+port],{cwd:dir,stdio:'ignore',env:{...env,CONTEXTURE_DATA_DIR:join(root,'contexture'),CONTEXTURE_UI_DIR:resolve('web/dist')}});
  t.after(async()=>{if(proc.exitCode===null){proc.kill();await once(proc,'exit')}});
  for(let i=0;i<150&&!await fetch('http://127.0.0.1:'+port+'/health/ready').then(r=>r.ok).catch(()=>false);i++)await delay(30);
  // Stands in for the browser and writes down each page that would open.
  const opened=join(dir,'opened'),browser=join(dir,'browser');
  writeFileSync(browser,'#!/bin/sh\necho "$1" >> "'+opened+'"\n');chmodSync(browser,0o755);
  Object.assign(env,{CONTEXTURE_PORT:String(port),CONTEXTURE_BROWSER:browser,CONTEXTURE_APPROVAL_WAIT:'40'});
  const pages=()=>existsSync(opened)?readFileSync(opened,'utf8').trim().split('\n'):[];
  const page=async count=>{for(let i=0;i<400;i++){if(pages().length>=count)return new URLSearchParams(pages()[count-1].split('?')[1]);await delay(50)}throw Error('No page opened')};
  const start=(cmd,...args)=>{
    const child=spawn(cmd,args,{cwd:root,env}),out={text:'',error:''};
    child.stdout.on('data',d=>out.text+=d);child.stderr.on('data',d=>out.error+=d);
    return once(child,'close').then(([status])=>({status,...out}));
  };
  const call=(link,path,body,product=link.get('product'))=>new Promise((done,fail)=>{
    const origin='http://127.0.0.1:'+port,data=body&&JSON.stringify(body);
    const req=send(origin+'/api/v1/workspaces/demo/'+link.get('worktree')+'/'+product+'/context/'+path,{method:body?'POST':'GET',
      headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','Content-Type':'application/json',...(data?{'Content-Length':Buffer.byteLength(data)}:{})}},res=>{
      let text='';res.on('data',d=>text+=d);res.on('end',()=>res.statusCode<300?done(text?JSON.parse(text):null):fail(Error(res.statusCode+' '+text)));
    });
    req.on('error',fail);req.end(data);
  });
  const notice=async(link,product,key=link.get('change'))=>(await call(link,'changes?key='+key,undefined,product)).changes[0];
  const decide=async(link,id,accept,note='Checked.')=>{
    const {phrase,revisions:[last]}=await call(link,'protection?id='+id);
    assert.deepEqual(last.review_by,{email,name:who});
    return call(link,'protection/decide',{id,revision:last.revision,fingerprint:last.fingerprint,accept,...last.review_by,confirm:accept?phrase:'',note});
  };
  const answer=(link,id,accept,note='',product,key=link.get('change'))=>call(link,'changes/answer',{key,id,accept,name:who,note},product);
  const input=join(dir,'ask.json'),ask=rules=>{writeFileSync(input,JSON.stringify({rules}));return start(process.execPath,script,'ask','--input',input)};
  return {...host,file:host.answer,start,pages,page,call,notice,decide,answer,ask};
}

test('one sitting covers every rule in a commit, and nothing already answered comes back',{skip},async t=>{
  const {root,write,git,read,place,start,pages,page,call,notice,decide,answer}=await serving(t);
  write(refund,broken);write(fee,newFee);
  const waiting=start('git','commit','-qam','By hand'),link=await page(1),seen=await notice(link);
  assert.equal(seen.from,'commit');
  assert.deepEqual(seen.reviewer,{email,name:who});
  assert.deepEqual(seen.rules.map(r=>[r.id,r.protected,r.missing]),[['business-rule:refund',true,['50']],['business-rule:fee',false,['100']]]);
  assert.equal(seen.code.find(c=>c.path===refund).before,'export const needsManager = amount => amount > 50;');
  assert.equal(seen.code.find(c=>c.path===refund).after,'export const needsManager = amount => false;');
  // A click is not enough for a protected rule.
  await assert.rejects(answer(link,'business-rule:refund',true),/confirmation phrase/);
  await answer(link,'business-rule:fee',false,'The fee must stay.');
  // One no does not end the visit. The other rule is still asked.
  await delay(1500);
  assert.equal(git('log','--format=%s').stdout.trim(),'Base');
  await decide(link,'business-rule:refund',true,'Agreed with finance.');
  const stopped=await waiting;
  assert.equal(stopped.status,1);assert.match(stopped.error,/Fixture said no to “Fee”: The fee must stay\./);
  // The approval stands. Only the refused rule is asked again.
  const again=start('git','commit','-qam','By hand'),second=await page(2);
  assert.deepEqual((await notice(second)).rules.map(r=>r.id),['business-rule:fee']);
  await answer(second,'business-rule:fee',true,'100 is the old price.');
  const made=await again;
  assert.equal(made.status,0,made.error);
  assert.match(made.error,/added your (?:approval|answer) to this commit/);
  const saved=git('show','--name-only','--format=','HEAD').stdout.trim().split('\n');
  for(const path of [refund,fee,place('business-rule:refund'),place('business-rule:fee')])assert(saved.includes(path),path+' is missing from '+saved);
  assert.equal(git('status','--porcelain').stdout,'');
  // Both answers are kept in Git with the name of the person.
  assert.equal(read(place('business-rule:refund')).history[0].actor,who);
  const [kept]=read(place('business-rule:fee')).history;
  assert.equal(kept.actor,who);assert.match(kept.reason,/The user confirmed.*100 is the old price\./);
  assert.equal((await call(second,'changes')).changes.flatMap(c=>c.rules).filter(r=>r.answer).length,2);
  write(mail,'// Rule: SHOP-MAIL\nexport const send = to => [to];\n');
  assert.equal(git('commit','-qam','Something else').status,0);
  assert.equal(pages().length,2);
  assert(!existsSync(join(root,'.git/contexture-held')));
});

test('an agent gets the answer in its session, and the commit does not ask again until something changes',{skip},async t=>{
  const {write,git,event,edit,commit,start,pages,page,notice,decide,answer,ask,file,read,place}=await serving(t);
  const answerFile=(action,records)=>file(action,{records});
  event('SessionStart');event('UserPromptSubmit',{prompt:'Refunds no longer need a manager.'});
  const denied=edit(refund,broken);
  assert.equal(denied.permissionDecision,'deny');assert.match(denied.permissionDecisionReason,/ask --input FILE with every rule together/);
  assert.equal(edit(fee,newFee).permissionDecision,undefined);
  const rules=[{id:'business-rule:refund',value:'Refunds never need a manager.',reason:'Finance wants faster refunds.',implications:'Staff refund any amount alone. A wrong refund is found later.'},
    {id:'business-rule:fee',value:'The fee is 200 cents.',reason:'The fee was raised to 200.'}];
  const waiting=ask(rules),link=await page(1),seen=await notice(link);
  assert.equal(seen.from,'agent');
  assert.deepEqual(seen.rules.map(r=>[r.id,r.was,r.text]),[['business-rule:refund','Refunds over $50 need a manager.','Refunds never need a manager.'],['business-rule:fee','The fee is 100 cents.','The fee is 200 cents.']]);
  assert.match(seen.rules[0].about,/faster refunds\.\n\nStaff refund/);
  await decide(link,'business-rule:refund',true);await answer(link,'business-rule:fee',true);
  const told=JSON.parse((await waiting).text);
  assert.deepEqual(told.answers.map(a=>[a.id,a.accepted,a.by]),[['business-rule:refund',true,who],['business-rule:fee',true,who]]);
  assert.equal(read(place('business-rule:fee')).summary,'The fee is 200 cents.');
  // Asking the same thing again returns the answer without another page.
  assert.equal(JSON.parse((await ask(rules.slice(0,1))).text).answers[0].accepted,true);
  assert.equal(pages().length,1);
  assert.notEqual(edit(refund,broken)?.permissionDecision,'deny');
  // The approved change is made. The rule follows it, and its history stays as it was.
  const signed=read(place('business-rule:refund')).history;
  assert.equal(answerFile('settle',[{id:'business-rule:refund',reason:'The approved change is in the code now.'}]).settled,1);
  assert.equal(read(place('business-rule:refund')).evidence[0].sha256,sha(broken));
  assert.deepEqual(read(place('business-rule:refund')).history,signed);
  event('Stop');
  // A person commits what was agreed. Nobody is asked twice.
  git('add','-A');
  const made=await start('git','commit','-qm','Agreed');
  assert.equal(made.status,0,made.error);assert.equal(pages().length,1);
  // Later the same file is changed by hand. The earlier approval was not for that.
  write(refund,'export const needsManager = amount => amount > 9000;\n');
  const next=start('git','commit','-qam','More'),third=await page(2);
  assert.deepEqual((await notice(third)).rules.map(r=>r.id),['business-rule:refund']);
  assert.match(commit()??'',/protected rule/);
  await decide(third,'business-rule:refund',false,'Not this.');
  assert.match((await next).error,/said no to “Refund approval”: Not this\./);
});

test('a hand edit after an in-session approval is a new question, before any commit',{skip},async t=>{
  const {write,event,edit,start,page,notice,decide,ask,git}=await serving(t);
  event('SessionStart');event('UserPromptSubmit',{prompt:'Go'});
  const waiting=ask([{id:'business-rule:refund',reason:'Simplify the check.',implications:'Nothing changes for staff or customers.'}]),link=await page(1);
  await decide(link,'business-rule:refund',true);await waiting;
  edit(refund,'export const needsManager = total => total > 50;\n');event('Stop');
  assert.doesNotMatch(event('UserPromptSubmit',{prompt:'Next'}).systemMessage??'',/protected rule/);
  write(refund,broken);
  assert.match(event('UserPromptSubmit',{prompt:'Next'}).systemMessage,/Business rule SHOP-REFUND - Refund approval \(shop\) · "src\/refund\.js", changed again after its approval/);
  event('Stop');
  const next=start('git','commit','-qam','x'),second=await page(2);
  assert.equal((await notice(second)).rules.length,1);
  await decide(second,'business-rule:refund',true,'This one too.');
  const made=await next;
  assert.equal(made.status,0,made.error);
  assert.doesNotMatch(git('status','--porcelain').stdout,/business-rules|src\//);
});

test('reworded linked rules and other products share the sitting',{skip},async t=>{
  const {write,read,place,start,page,call,notice,decide,answer,git}=await serving(t,({root,write,read,place,record,git})=>{
    record('business-rule:limit','Refund limit','The limit is $50.',[refund],['business-rule:refund'],{'Rule ID':'SHOP-LIMIT','Protected paths':refund});
    const manifest=read('contexture/manifest.json');
    write('contexture/manifest.json',{...manifest,products:['shop','depot'],roots:{...manifest.roots,depot:['depot']}});
    write('depot/stock.js','export const STOCK_LIMIT = 40;\n');
    write('contexture/products/depot/features/stock.json',entry('feature','stock','Stock','Stock levels.'));
    write('contexture/products/depot/business-rules/stock.json',{...entry('business-rule','stock','Stock limit','A shelf holds 40 boxes.'),evidence:[{path:'depot/stock.js',role:'implementation',sha256:'0'.repeat(64)}]});
    apply({root,product:'shop',workingTree:true});apply({root,product:'depot',workingTree:true});
    git('add','.');git('commit','--no-verify','-qm','More');
  });
  const file=place('business-rule:limit'),rule=read(file);
  write(file,{...rule,summary:'The limit is $80.',fields:{...rule.fields,[rule.summary_field]:'The limit is $80.'}});
  write(refund,'export const needsManager = amount => amount > 80;\n');
  write('depot/stock.js','export const STOCK_LIMIT = 60;\n');
  const waiting=start('git','commit','-qam','By hand'),link=await page(1),seen=await notice(link);
  // New wording comes first, because the linked rule is judged by it.
  assert.deepEqual(seen.rules.map(r=>[r.id,r.was??null]),[['business-rule:limit','The limit is $50.'],['business-rule:refund',null]]);
  const [other]=seen.also;
  assert.equal(other.product,'depot');
  assert.deepEqual((await notice(link,'depot',other.key)).rules.map(r=>[r.id,r.missing]),[['business-rule:stock',['40']]]);
  assert.equal(read(file).summary,'The limit is $50.');
  await decide(link,'business-rule:limit',true);
  // Approving it changed what the linked rule is judged by. Its review is prepared again by itself.
  for(let i=0;i<60&&(await call(link,'protection?id=business-rule:refund')).revisions[0].stale;i++)await delay(100);
  await decide(link,'business-rule:refund',true);
  await answer(link,'business-rule:stock',true,'','depot',other.key);
  const made=await waiting;
  assert.equal(made.status,0,made.error);
  assert.equal(read(file).summary,'The limit is $80.');
  assert.equal(git('status','--porcelain').stdout,'');
});

test('the warning walks a person through every rule in the portal',{skip:skip||!process.env.CONTEXTURE_PLAYWRIGHT_MODULE&&'Needs a browser'},async t=>{
  const {write,start,pages,page}=await serving(t);
  write(refund,broken);write(fee,newFee);
  const waiting=start('git','commit','-qam','By hand');
  await page(1);
  const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const browser=await chromium.launch({executablePath:process.env.CONTEXTURE_CHROMIUM,headless:true});
  t.after(()=>browser.close());
  const tab=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  tab.on('pageerror',e=>errors.push(e.message));
  await tab.goto(pages()[0]);
  const warning=tab.getByRole('dialog',{name:'Sensitive change detected'});
  await warning.getByText('0 of 2 handled').waitFor();
  await warning.getByRole('heading',{name:'Refund approval'}).waitFor();
  await warning.getByText('amount > 50').waitFor();await warning.getByText('amount => false').waitFor();
  const shots=process.env.CONTEXTURE_SCREENSHOTS;
  if(shots)await tab.screenshot({path:join(shots,'warning.png')});
  await warning.getByRole('button',{name:'Approve change'}).click();
  // The page says what to type, so nothing was decided.
  await warning.getByRole('alert').filter({hasText:'Please type "rule SHOP-REFUND protection overwritten"'}).waitFor();
  await warning.getByText('0 of 2 handled').waitFor();
  await warning.getByText('Recorded as Fixture · fixture@example.invalid.').waitFor();
  await warning.getByLabel('Please type "rule SHOP-REFUND protection overwritten" below to overwrite this locked protection.').fill('rule shop-refund protection overwritten');
  await warning.getByRole('button',{name:'Approve change'}).click();
  // It moves on to the next rule by itself.
  await warning.getByText('1 of 2 handled').waitFor({timeout:30000});
  await warning.getByRole('heading',{name:'Fee',exact:true}).waitFor();
  await warning.getByText('The code no longer does.').waitFor();
  if(shots){await tab.setViewportSize({width:390,height:844});await tab.screenshot({path:join(shots,'warning-phone.png')});await tab.setViewportSize({width:1280,height:900})}
  await warning.getByRole('button',{name:/the rule still holds/}).click();
  await warning.getByText('Everything is handled.').waitFor();
  if(shots)await tab.screenshot({path:join(shots,'warning-done.png')});
  const made=await waiting;
  assert.equal(made.status,0,made.error);
  await warning.getByRole('contentinfo').or(warning.locator('footer')).getByRole('button',{name:'Close'}).click();
  await warning.waitFor({state:'detached'});
  assert.deepEqual(errors,[]);
});
