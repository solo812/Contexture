// The YAML list of protected rules, and the one yes or no question about unlocked
// business logic, in throwaway projects.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fee,project,refund,script} from './fixtures/change-project.mjs';
import {backfill,format,parse,createList,protectionsPath as list,declinedPath,weaker} from '../plugins/contexture/skills/contexture-maintain/scripts/protections.mjs';
import {inspect,nobody,similar,versionOf} from '../plugins/contexture/skills/contexture-maintain/scripts/suggestions.mjs';
import {spawnSync} from 'node:child_process';

const late='src/late.js',lateFee=`export function lateFee(balance, daysOverdue, dailyRate) {
  if (daysOverdue <= 5) return 0;
  return Math.round(Math.min(balance * dailyRate * daysOverdue, 250));
}
`;
function listed(t){
  const at=project(t);
  for(const k of Object.keys(at.env))if(/^CLAUDE_CODE_|^CONTEXTURE_UNATTENDED/.test(k))delete at.env[k];
  // A refresh may already have made the file. These tests start before that.
  if(existsSync(join(at.root,list))){rmSync(join(at.root,list));at.git('add','-A');at.git('commit','-q','--amend','--no-verify','--no-edit')}
  const run=(args,env={})=>{const r=spawnSync(process.execPath,[script,'protections',...args],{cwd:at.root,env:{...at.env,...env},encoding:'utf8'});return {...r,json:r.status===0?JSON.parse(r.stdout):null}};
  const text=(path=list)=>readFileSync(join(at.root,path),'utf8'),put=(value,path=list)=>writeFileSync(join(at.root,path),value);
  // End a turn after the guide work is done.
  const stop=(session='one',more={})=>at.event('Stop',{session_id:session,...more});
  const save=()=>{at.git('add','-A');assert.equal(at.git('commit','-qm','Save','--no-verify').status,0)};
  return {...at,protections:run,text,put,stop,save};
}
const entry=(more={})=>({id:'business-rule:late-fee',product:'shop',protection:'wording and code',files:[late],left_open:[],...more});

test('a hand-written file is read, sorted and written the same way every time',()=>{
  const text='# Ours\nversion: 1\nprotections:\n  - id: business-rule:zeta\n    product: shop\n    protection: wording\n\n  # Ask finance first\n  - id: business-rule:alpha\n    product: shop\n    protection: "wording and code"\n    files:\n    - src/a b.js\n    - \'src/it\'\'s.js\'\n    note: "Fee: 5 # not a comment"\n    # Last reviewed in May\n';
  const doc=parse(text),out=format(doc);
  assert.deepEqual(doc.entries.map(e=>e.id),['business-rule:zeta','business-rule:alpha']);
  assert.deepEqual(doc.entries[1].files,['src/a b.js',"src/it's.js"]);
  assert.equal(doc.entries[1].note,'Fee: 5 # not a comment');
  assert(out.startsWith('# Ours\nversion: 1\nprotections:\n  # Ask finance first\n  - id: business-rule:alpha\n'));
  assert.match(out,/# Last reviewed in May\n$/);
  assert.equal(format(parse(out)),out);
  assert.equal(format(parse(text.replaceAll('\n','\r\n'))),out);
  assert.match(format({entries:[]}),/version: 1\nprotections: \[\]\n$/);
  for(const note of ['yes','12.5','- x','a: b','#x','"q"','é ok','x:','2026-01-01'])assert.equal(parse(format({entries:[entry({note})]})).entries[0].note,note);
});

test('anything outside the small format is refused with its line',()=>{
  const head='version: 1\nprotections:\n  - id: business-rule:fee\n    product: shop\n    protection: wording\n';
  for(const [text,line,why] of [
    ['protections: []\n',1,/version: 1/],['version: 2\nprotections: []\n',1,/cannot read/],
    [head+'\tfiles:\n',6,/tab/],[head+'    colour: red\n',6,/unknown field "colour"/],[head+'    note: &a text\n',6,/does not support/],[head+'    note: |\n',6,/does not support/],
    [head+'    note: hello # later\n',6,/own line/],[head+'    note: "open\n',6,/Close the quote/],[head+'    files: [a.js]\n',6,/one file per line/],
    [head+'   note: x\n',6,/indentation/],[head+'    product: desk\n',6,/repeats "product"/],[head+'<<<<<<< HEAD\n',6,/Git conflict/],
    [head+'  - id: business-rule:fee\n    product: shop\n    protection: wording\n',6,/repeats business-rule:fee/],
    [head+'    files:\n      - src/a.js\n',3,/covers only wording but lists files/],
    [head.replace('wording','none'),3,/"wording" or "wording and code"/],[head.replace('    product: shop\n',''),3,/without "product"/],
    [head.replace('wording','wording and code')+'    files:\n      - ../out.js\n',3,/not a path inside/]])
    assert.throws(()=>parse(text),error=>error.message.startsWith('Line '+line+' of '+list)&&why.test(error.message)||assert.fail(error.message));
});

test('the file is created from the rules that are protected today, once',t=>{
  const at=listed(t);
  assert.equal(at.protections(['list']).json.exists,false);
  const first=at.protections(['backfill']).json;
  assert.deepEqual(first.added,[{product:'shop',id:'business-rule:refund'}]);
  const [row]=parse(at.text()).entries;
  assert.deepEqual([row.protection,row.files,row.source,row.added_by],['wording and code',[refund],'backfilled','fixture@example.invalid']);
  assert.match(row.added,/^\d{4}-\d\d-\d\dT[\d:]+Z$/);
  const before=at.text();
  assert.equal(at.protections(['backfill']).json.changed,0);assert.equal(at.text(),before);
  // Another computer with the same history writes the same bytes.
  rmSync(join(at.root,list));at.protections(['backfill']);assert.equal(at.text(),before);
  const shown=at.protections(['list']).json;
  assert.equal(shown.protections[0].enforced,true);assert.deepEqual(shown.differences,[]);
});

test('locked wording, an open file and an unlocked rule each become what they are',t=>{
  const at=listed(t),index='contexture/products/shop/index.json',lock=(locked,digest)=>({digest,history:[{at:'2026-02-03T04:05:06.123456789Z',locked}]});
  at.record('business-rule:refund','Refund approval','Refunds over $50 need a manager.',[refund],[],{'Rule ID':'SHOP-REFUND','Protected paths':refund+'\n!'+mailPath,'Implemented in':refund+'\n'+mailPath});
  at.write(index,{...at.read(index),rule_locks:{'business-rule:fee':lock(true,'a'.repeat(64))}});
  at.protections(['backfill']);
  assert.deepEqual(parse(at.text()).entries.map(e=>[e.id,e.protection,e.files,e.left_open,e.added_by]),[
    ['business-rule:fee','wording',[],[],'unknown'],['business-rule:refund','wording and code',[refund],[mailPath],'fixture@example.invalid']]);
  assert.match(at.text(),/added: 2026-02-03T04:05:06Z/);
  rmSync(join(at.root,list));
  at.write(index,{...at.read(index),rule_locks:{'business-rule:refund':lock(false,null)}});
  at.protections(['backfill']);
  assert.match(at.text(),/protections: \[\]/);
});
const mailPath='src/mail.js';

test('a backfill keeps hand-written entries and comments, and reports where the two sides differ',t=>{
  const at=listed(t);
  at.put('version: 1\nprotections:\n  # From the finance team\n  - id: business-rule:late-fee\n    product: shop\n    protection: wording and code\n    files:\n      - src/fee.js\n  - id: business-rule:refund\n    product: shop\n    protection: wording and code\n    files:\n      - src/mail.js\n');
  const out=at.protections(['backfill']).json;
  assert.deepEqual([out.changed,out.added],[1,[]]);
  assert.match(at.text(),/  # From the finance team\n  - id: business-rule:late-fee/);
  assert.deepEqual(out.differences.map(d=>[d.id,d.kind]),[['business-rule:late-fee','no rule record'],['business-rule:refund','differs']]);
  assert.match(out.differences[1].say,/The file covers src\/mail\.js\. The rule record covers src\/refund\.js\./);
  assert.equal(at.protections(['backfill']).json.changed,0);
  // An entry that a person took out is not quietly put back.
  at.save();at.put('version: 1\nprotections: []\n');
  assert.deepEqual(at.protections(['backfill']).json.differences.map(d=>[d.id,d.kind]),[['business-rule:refund','removed']]);
  assert.match(at.text(),/protections: \[\]/);
  // Work in progress is left alone.
  at.put('version: 1\nprotections:\n  - id\n');
  assert.match(backfill(at.root).problem,/^Line 3 of /);assert.match(at.text(),/  - id\n$/);
});

// What the upgrade gives a step: the guide's files by path, and no Git.
const guideOf=at=>{const data=join(at.root,'contexture');return {products:['shop'],exists:p=>existsSync(join(data,p)),text:p=>readFileSync(join(data,p),'utf8'),
  read:p=>JSON.parse(readFileSync(join(data,p),'utf8')),list:p=>{if(!existsSync(join(data,p)))throw Error('Missing '+p);return readdirSync(join(data,p))},write:(p,text)=>writeFileSync(join(data,p),text)}};
test('an upgrade creates the file from every existing lock, leaves an existing one alone and lets a backfill add the dates',t=>{
  const at=listed(t),guide=guideOf(at),index='contexture/products/shop/index.json';
  at.write(index,{...at.read(index),rule_locks:{'business-rule:fee':{digest:'a'.repeat(64),history:[{at:'2026-02-03T04:05:06Z',locked:true}]}}});
  createList(guide);
  assert.deepEqual(parse(at.text()).entries.map(e=>[e.id,e.protection,e.source,e.added]),[['business-rule:fee','wording','backfilled',undefined],['business-rule:refund','wording and code','backfilled',undefined]]);
  const filled=at.protections(['backfill']).json;assert.deepEqual([filled.changed,filled.added,filled.differences],[1,[],[]]);
  assert.deepEqual(parse(at.text()).entries.map(e=>[e.added_by,/Z$/.test(e.added)]),[['unknown',true],['fixture@example.invalid',true]]);
  assert.equal(at.protections(['backfill']).json.changed,0);
  // A team's own version stays byte for byte, readable or not.
  for(const text of ['version: 1\nprotections: []\n','version: 1\nprotections:\n  - id\n']){at.put(text);createList(guide);assert.equal(at.text(),text)}
});

test('an agent can add and strengthen an entry, and is refused when it would weaken one',t=>{
  const at=listed(t),as={CLAUDECODE:'1'};
  at.protections(['backfill'],as);
  const added=at.protections(['add','--id','SHOP-FEE','--file',fee],as).json;
  assert.equal(added.added.id,'business-rule:fee');assert.equal(added.added.source,'added by hand');assert.equal(added.enforced,false);
  assert.match(added.notice,/nothing stops an edit yet/);
  assert.equal(at.protections(['change','--id','SHOP-FEE','--file',fee,'--file','src/mail.js'],as).status,0);
  at.save();const before=at.text();
  for(const args of [['remove','--id','SHOP-REFUND'],['remove','--id','business-rule:fee'],['change','--id','SHOP-FEE','--file',fee],['change','--id','SHOP-REFUND','--protection','wording'],['change','--id','SHOP-REFUND','--open','src/mail.js']]){
    const r=at.protections(args,as);
    assert.equal(r.status,1,args.join(' '));
    assert.match(r.stderr,/^Protected rule\. Human review required before this edit\.\nshop · business-rule:(?:fee|refund) .*section=business-rules&id=business-rule%3A(?:fee|refund)&review=1/);
    assert.match(r.stderr,/Never decide for them/);
  }
  assert.equal(at.text(),before);
  // A person is sent to the same review.
  assert.match(at.protections(['remove','--id','SHOP-REFUND']).stderr,/Decide there, then run this again/);
  assert.match(at.protections(['add','--id','business-rule:x','--file','src/none.js'],as).stderr,/There is no file/);
});

test('after the owner unlocked the rule, its entry can go',t=>{
  const at=listed(t),index='contexture/products/shop/index.json';
  at.protections(['backfill']);at.save();
  const unlock={digest:null,history:[{at:new Date(Date.now()+60000).toISOString(),locked:false}]};
  at.write(index,{...at.read(index),rule_locks:{'business-rule:refund':unlock}});
  // The index on disk alone proves nothing. An agent could have written it.
  assert.equal(at.protections(['remove','--id','SHOP-REFUND'],{CLAUDECODE:'1'}).status,1);
  at.save();
  assert.equal(at.protections(['remove','--id','SHOP-REFUND'],{CLAUDECODE:'1'}).status,0);
  assert.match(at.text(),/protections: \[\]/);
  assert.equal(at.commit(),undefined);
});

test('a direct edit by an agent is refused, and a commit cannot carry a weaker list',t=>{
  const at=listed(t);
  at.protections(['backfill']);at.save();
  const said=at.event('PreToolUse',{tool_name:'Write',tool_input:{file_path:join(at.root,list),content:'x'}}).hookSpecificOutput;
  assert.equal(said.permissionDecision,'deny');assert.match(said.permissionDecisionReason,/protections add --product/);
  at.put('version: 1\nprotections: []\n');
  assert.match(at.commit(),/This commit would weaken a protected rule[^]*business-rule:refund no longer protects the rule/);
  // A person's own commit is stopped by Git's hook with the same link.
  at.git('add','-A');
  const own=at.git('commit','-qm','Unlock');
  assert.notEqual(own.status,0);assert.match(own.stderr,/this commit would weaken the list of protected rules[^]*review=1[^]*Your files are unchanged/);
  // With conflict markers the agent has to edit the file. The commit still checks it.
  at.put('version: 1\n<<<<<<< HEAD\nprotections: []\n');
  assert.equal(at.event('PreToolUse',{tool_name:'Write',tool_input:{file_path:join(at.root,list),content:'x'}}),null);
  assert.match(at.commit(),/cannot read\. Line 2 of/);
});

test('a person may take out an entry that no rule stands behind, and an agent may not',t=>{
  const at=listed(t);
  at.protections(['add','--id','business-rule:idea','--file',fee]);at.save();
  at.put('version: 1\nprotections: []\n');
  assert.match(at.commit(),/no rule record yet[^]*Only a person may take it out/);
  at.git('add','-A');assert.equal(at.git('commit','-qm','Drop').status,0);
});

test('calculations are found in three languages and ordinary code is not',()=>{
  const found=(path,text)=>inspect(path,text).map(c=>c.name+' '+c.why);
  assert.deepEqual(found('api/Fees.cs','public class Fees {\n  // price * 2\n  public decimal CalculateLateFee(decimal balance, int daysOverdue, decimal dailyRate) {\n    return Math.Round(balance * dailyRate * daysOverdue, 2);\n  }\n  public decimal TierRate(string tier) => tier switch { "a" => 0.15m, "b" => 0.1m, "c" => 0.05m, _ => 0m };\n  public bool NeedsManager(decimal refundAmount) => refundAmount > 50;\n  public async Task<Invoice> GetInvoice(int id) {\n    var invoice = await _repo.Find(id);\n    return invoice ?? throw new Missing("price * rate / 5");\n  }\n}\n'),
    ['CalculateLateFee computes the late fee from balance, days overdue and daily rate, using rounding','TierRate looks up the tier rate using a table of fixed values and the fixed values 0.15, 0.1 and 0.05','NeedsManager decides "needs manager" from refund amount, using the fixed value 50']);
  assert.match(found('svc/tax.py','def sales_tax(amount, state):\n    """tax * 5"""\n    if state == "OR":\n        return 0\n    return round(amount * 0.0825, 2)\n')[0],/^sales_tax computes the sales tax from amount/);
  assert.match(found('web/cart.ts','export const shippingCost = (subtotal: number, weight: number) => subtotal > 75 ? 0 : 4.99 + weight * 0.35;\n')[0],/^shippingCost computes the shipping cost from subtotal and weight/);
  assert.deepEqual(found('web/list.tsx','export function PriceList({prices}) {\n  return <ul>{prices.map(p => <li key={p.id}>{p.price}</li>)}</ul>;\n}\nexport function pages(total, size) { return Math.ceil(total / size); }\nexport const clean = s => s.replace(/fee\\/cost*2/g, "").split("/");\nexport function scrollLimit(offset, height) { const limit = height * 0.8; return offset > limit; }\n'),[]);
  for(const path of ['tests/late.test.js','api/Migrations/late.js','src/late.spec.ts','api/late.g.cs','examples/late.js'])assert.deepEqual(found(path,lateFee),[]);
  assert.deepEqual(found('src/late.js','// <auto-generated>\n'+lateFee),[]);
});

test('a small edit keeps an answer and a different calculation does not',()=>{
  const code=versionOf(lateFee);
  assert(similar(code,versionOf(lateFee.replace('250','300'))));
  assert(similar(code,versionOf(lateFee.replace(/\n +/g,'\n\t'))));
  assert(!similar(code,versionOf('export function lateFee(order) { return tiers.lookup(order.kind).fee + region.surcharge - credits.sum(); }')));
});

// Start a session, write a calculation and end the turn until only the question is left.
function calculate(at,session='one',text=lateFee,path=late){
  at.event('UserPromptSubmit',{session_id:session,prompt:'Add it'});
  at.write(path,text);
  let said;
  for(let i=0;i<4;i++){said=at.stop(session);if(!said||/nobody has locked/.test(said.reason??''))break}
  return said;
}
const idIn=text=>/--id (lock-[a-f0-9]{10})/.exec(text)[1];

test('the end of a turn asks once about a new calculation, and yes adds it to the file',t=>{
  const at=listed(t);
  at.event('SessionStart',{source:'startup'});
  const said=calculate(at);
  assert.equal(said.decision,'block');
  assert.match(said.reason,/Ask the user this one question now[^]*AskUserQuestion in Claude Code[^]*Question: Lock lateFee in src\/late\.js\? It computes the late fee from balance, days overdue and daily rate[^]*Yes, lock it\. No, leave it open\.[^]*Never answer for the user/);
  assert.equal(at.stop('one',{stop_hook_active:true}),null);
  const id=idIn(said.reason),yes=at.protections(['answer','--id',id,'--answer','yes']).json;
  assert.equal(yes.enforced,false);assert.match(yes.next,/Draft the record[^]*Only the owner approves it[^]*nothing stops an edit/);
  const rows=parse(at.text()).entries;
  assert.deepEqual(rows.map(r=>[r.id,r.source,r.added_by]),[['business-rule:late-fee','accepted suggestion','fixture@example.invalid'],['business-rule:refund','backfilled','fixture@example.invalid']]);
  assert.match(at.protections(['answer','--id',id,'--answer','no']).stderr,/already said yes/);
  // The next session is told that the rule still needs words.
  assert.match(at.event('SessionStart',{session_id:'two',source:'startup'}).hookSpecificOutput.additionalContext,/1 rule the user agreed to lock still needs a written record: shop business-rule:late-fee \(src\/late\.js\)/);
  assert.equal(at.protections(['suggest']).json.total,0);
});

test('a no is logged with who, when and which code, and is asked again only for different code',t=>{
  const at=listed(t),id=idIn(calculate(at).reason);
  const no=at.protections(['answer','--id',id,'--answer','no']).json;
  assert.equal(no.recorded,'declined');assert(!existsSync(join(at.root,list))||!parse(at.text()).entries.some(e=>e.files.includes(late)));
  const [row]=parse(at.text(declinedPath),'declined').entries;
  assert.deepEqual([row.product,row.file,row.function,row.answered_by,row.answer],['shop',late,'lateFee','fixture@example.invalid','declined']);
  assert.match(row.code,/^[a-f0-9]{12}\.[a-f0-9]{32}$/);assert.match(row.when,/Z$/);
  assert.equal(at.protections(['suggest']).json.total,0);
  at.write(late,lateFee.replace('250','300'));assert.equal(at.protections(['suggest']).json.total,0);
  at.write(late,'export function lateFee(rent, tier) {\n  const rate = tier > 3 ? 0.15 : 0.05;\n  const base = rent * rate + 12.5;\n  return Math.floor(base / 100) * 100;\n}\n');
  assert.equal(at.protections(['suggest']).json.total,1);
});

test('nobody is asked twice, during a build, in a helper agent or too often',t=>{
  const at=listed(t),two='src/tax.js',tax='export function salesTax(amount, taxRate) {\n  return Math.round(amount * taxRate * 100) / 100;\n}\n';
  assert.match(calculate(at).reason,/lateFee/);
  // Not answered, so nothing is recorded and nobody is asked about this code again.
  assert(!existsSync(join(at.root,declinedPath)));
  assert.doesNotMatch(JSON.stringify(calculate(at,'two')??''),/nobody has locked/);
  // A second question in the same session waits.
  assert.doesNotMatch(JSON.stringify(calculate(at,'one',tax,two)??''),/nobody has locked/);
  assert.deepEqual([{CI:'1'},{CONTEXTURE_UNATTENDED:'1'},{CLAUDE_CODE_ENTRYPOINT:'sdk-cli'},{CLAUDE_CODE_ENTRYPOINT:'cli'},{CLAUDE_CODE_ENTRYPOINT:'sdk-ts',CLAUDE_CODE_SESSION_ATTENDED:'1'}].map(env=>nobody({},env)),[true,true,true,false,false]);
  assert(nobody({agent_id:'a'},{})&&nobody({permission_mode:'dontAsk'},{})&&!nobody({permission_mode:'default'},{}));
  at.env.CONTEXTURE_UNATTENDED='1';
  assert.doesNotMatch(JSON.stringify(calculate(at,'three',tax,two)??''),/nobody has locked/);
  const [open]=at.protections(['suggest']).json.suggestions;
  assert.match(at.protections(['answer','--id',open.id,'--answer','yes']).stderr,/Nobody is here to answer/);
  delete at.env.CONTEXTURE_UNATTENDED;
  assert.match(at.event('SessionStart',{session_id:'four',source:'startup'}).hookSpecificOutput.additionalContext,/Do the user’s first request, then ask them this one question[^]*Lock salesTax/);
  assert.doesNotMatch(at.event('SessionStart',{session_id:'five',source:'compact'}).hookSpecificOutput.additionalContext,/nobody has locked/);
});

test('protected files are skipped, and a rule that describes the code is named',t=>{
  const at=listed(t);
  // The wording is listed already. A yes adds the code and says who agreed to that.
  at.protections(['add','--id','SHOP-FEE','--protection','wording']);
  at.write(refund,lateFee.replace('lateFee','refundFee'));
  at.write(fee,'// Rule: SHOP-FEE\n'+lateFee.replace('lateFee','orderFee'));
  const {suggestions}=at.protections(['suggest']).json;
  assert.deepEqual(suggestions.map(s=>[s.name,s.rule]),[['orderFee','business-rule:fee']]);
  assert.match(suggestions[0].question,/The rule “Fee” describes it/);
  const yes=at.protections(['answer','--id',suggestions[0].id,'--answer','yes']).json;
  assert.deepEqual([yes.entry.id,yes.entry.source],['business-rule:fee','accepted suggestion']);assert.match(yes.next,/protect --input/);
  assert.deepEqual(weaker(entry(),entry({files:[late,fee]})),[]);
});
