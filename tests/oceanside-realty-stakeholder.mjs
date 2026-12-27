// Use Oceanside Realty's visible navigation and rendered answers. Only the disposable
// fixture may provide credentials for the write portion of this walkthrough.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {confirmDecision} from './fixtures/decision.mjs';

const rows=readFileSync(new URL('../docs/oceanside-realty-stakeholder-review.md',import.meta.url),'utf8')
  .split('\n').filter(line=>/^\| \d+ \|/.test(line))
  .map(line=>line.slice(2,-2).split(' | '));
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const link=(page,name)=>page.getByRole('link',{name,exact:true});
const visible=(page,text)=>page.getByText(text,{exact:true}).first().waitFor();
const main=page=>page.locator('main');
const text=async page=>(await main(page).innerText()).replace(/\s+/g,' ');

async function find(page,query,title,kind='Business rule'){
  const search=page.getByRole('combobox',{name:'Search the workspace'});
  // Synchronize with debounced search, without reading the response body.
  const ranking=page.waitForResponse(response=>{
    const url=new URL(response.url());
    return url.pathname.endsWith('/context/search') && url.searchParams.get('q')===query;
  });
  if(await search.inputValue()===query)await search.click();
  else await search.fill(query);
  assert.equal(await (await ranking).finished(),null);
  const options=page.getByRole('listbox',{name:'Matching records'}).getByRole('option');
  const option=options.filter({has:page.getByText(title,{exact:true})})
    .filter({has:page.locator('small').filter({hasText:new RegExp('^'+kind+' ·')})});
  await option.waitFor();
  const rank=(await options.allInnerTexts()).findIndex(t=>t.startsWith(title+'\n'+kind+' ·'))+1;
  assert(rank>=1 && rank<=6,query+' → '+title);
  await option.click();
  await main(page).getByRole('heading',{name:title,exact:true}).first().waitFor();
  return rank;
}

export async function policies(page,capture){
  assert.deepEqual(rows.map(row=>Number(row[0])),Array.from({length:75},(_,i)=>i+1));
  assert.equal(new Set(rows.map(row=>row[1])).size,75);
  const ranks=[];
  for(const [id,question,rule,answer] of rows.slice(0,50)){
    const rank=await find(page,question,rule);
    const wording=main(page).locator('.hb-wording-full');
    await wording.waitFor();
    assert.equal(await wording.innerText(),answer,'Q'+id+' '+question);
    ranks.push(rank);
  }
  await find(page,'Minimum notice','Minimum notice');
  for(const phrase of ['Owner Showing desk','Authority Oceanside Realty demonstration policy',
    'A buyer who gave exactly one full day of notice was turned away.'])
    assert.ok((await text(page)).includes(phrase),phrase); // 66–67
  await button(page,'Review').click();
  await visible(page,'File changes require approval');
  await button(page,'Rule').click();
  for(const label of ['Private showings','Schedule a showing','A full day of notice is enough'])
    assert.ok((await text(page)).includes(label),label); // 68
  const title='TOUR-01 A full day of notice is enough';
  await find(page,'A full day of notice',title,'Test');
  await page.getByRole('definition').filter({hasText:'No recorded run.'}).waitFor();
  assert.match(await text(page),/exactly 24 hours away.*succeeds with HTTP 200/);
  await find(page,'A full day of notice',title,'Source analysis');
  await page.getByRole('definition').filter({hasText:'No run evidence from source analysis.'}).waitFor();
  assert.match(await text(page),/response status equals 200/); // 69
  if(capture) {
    await capture('generated');
    const input=page.getByRole('combobox',{name:'Search the workspace'});
    await input.fill(rows[40][1]);
    await page.getByRole('option',{name:/Minimum notice.*Business rule.*24 hours/i}).waitFor();
    await capture('question');
    await input.press('Escape');
  }
  return ranks;
}

export async function buyers(browser,page,app){
  await page.goto(app+'/');
  const cards=p=>p.locator('#results .card:visible');
  const count=async(p,n)=>{
    await visible(p,n+(n===1?' home':' homes'));
    assert.equal(await cards(p).count(),n);
  };
  const submit=async()=>{
    await Promise.all([page.waitForEvent('domcontentloaded'),button(page,'Search').click()]);
    await page.locator('#count').filter({hasText:/\d+ homes?/}).waitFor();
  };
  await count(page,100); // 51
  await link(page,'Open houses').click();
  await count(page,34);
  await page.getByLabel('Find a home').fill('Park Hill');
  await page.getByLabel('Bedrooms').selectOption({label:'3+ beds'});
  await page.getByRole('combobox',{name:'Price',exact:true}).selectOption({label:'Up to $750k'});
  await submit();
  await count(page,5);
  const matches=await cards(page).allInnerTexts();
  for(const card of matches){
    assert.match(card,/Park Hill/);
    assert.match(card,/Open (Saturday|Sunday)/);
    assert(Number(card.match(/(\d+) beds/)[1])>=3);
    assert(Number(card.match(/\$([\d,]+)/)[1].replaceAll(',',''))<=750000);
  }
  const colleague=await browser.newPage();
  try {
    await colleague.goto(page.url()); // 54. Copy only the address the buyer sees.
    await count(colleague,5);
    assert.deepEqual(await cards(colleague).allInnerTexts(),matches);
    for(const [label,value] of [['Find a home','Park Hill'],['Price','750000'],['Bedrooms','3'],['View','open']])
      assert.equal(await colleague.getByRole(label==='Find a home'?'searchbox':'combobox',{name:label,exact:true}).inputValue(),value);
  } finally {await colleague.close()}
  await page.getByLabel('Find a home').fill('Nowhere');
  await submit();
  await count(page,0);
  await link(page,'Browse all homes').click();
  await count(page,100);
  for(const [sort,name,detail] of [['Price ↑','150 Bay Street','$238,000'],['Price ↓','761 Lowell Place','$1,117,000'],
    ['Newest','1203 Fairmont Avenue','0 days on market']]){
    await page.getByLabel('Sort by').selectOption({label:sort});
    await submit();
    const first=await cards(page).first().innerText();
    assert(first.includes(name) && first.includes(detail),first);
  }
  await link(page,'Buy').click();
  await count(page,100);
  await page.getByRole('link',{name:/124 Woodland Way/}).first().click();
  await visible(page,'124 Woodland Way');
  const facts=await text(page);
  assert.match(facts,/Park Hill.*H001.*\$567,000.*3 beds.*2\.5 baths.*1,813 sq ft/);
  assert.match(facts,/Modern farmhouse.*Built 2016.*Parking spaces 1/);
  assert.match(facts,/Saturday, June 13 · 13:00–15:00 UTC/);
  const slot=page.getByLabel('Request a private tour');
  assert.equal(await slot.inputValue(),'24');
  await slot.selectOption('48');
  for(const room of ['Kitchen','Living room','Exterior']){
    await button(page,room).press('Enter');
    const photo=page.locator('#hero');
    assert.equal(await photo.getAttribute('alt'),room+' at 124 Woodland Way');
    await photo.evaluate(img=>img.decode());
    assert.equal(await slot.inputValue(),'48');
  }
  for(const [hours,message] of [['23','Please give at least 24 hours’ notice.'],['24','Tour requested for H001 in 24 hours. Simulation only.']]){
    await slot.selectOption(hours);
    await button(page,'Schedule a showing').click();
    await visible(page,message);
  }
  await button(page,'Save 124 Woodland Way').click();
  await link(page,'Saved 1').click();
  await count(page,1);
  await page.reload();
  await count(page,1);
  assert.match(await cards(page).first().innerText(),/124 Woodland Way/);
  assert(!page.url().includes('H001'));
  await button(page,'Save 124 Woodland Way').click();
  await count(page,0);
  await link(page,'Saved 0').waitFor();
  const popup=page.waitForEvent('popup');
  await page.getByRole('link',{name:/Guide/}).click();
  const guide=await popup;
  guide.setDefaultTimeout(5500);
  await guide.getByRole('heading',{name:'Product map'}).waitFor();
  return guide;
}

export async function govern(page,product,{owner,reviewLink,hook},capture){
  const click=name=>button(main(page),name).click();
  const nav=name=>page.getByText(name,{exact:true}).first().click();
  const checkHooks=(path,rule)=>{
    for(const client of ['codex','claude']){
      const route=new URLSearchParams(new URL(reviewLink(client,path)).hash.split('?')[1]);
      assert.equal(route.get('review'),'1');
      assert.equal(route.get('product'),product);
      assert.equal(route.get('id'),'business-rule:'+rule);
    }
  };
  await find(page,'Minimum notice','Minimum notice');
  await click('Requests');
  const request=page.getByRole('region',{name:'Stakeholder requests'});
  const subject='Keep notice visible beside the picker';
  await request.getByLabel('Subject').fill(subject);
  await request.getByLabel('Your name').fill('Synthetic buyer advocate');
  await request.getByLabel('Type').selectOption({label:'Must change'});
  await request.getByLabel('Priority').selectOption({label:'High'});
  await request.getByLabel('Details').fill('Show the minimum next to every option. Keep the exact 24-hour cutoff.');
  await request.getByLabel('Owner credential').fill(owner);
  await button(request,'Send request').click();
  await visible(request,'Request sent.');
  await nav('Stakeholder requests');
  await visible(main(page),subject);
  const summary=main(page).locator('summary').filter({hasText:subject});
  assert.match(await summary.innerText(),/High.*Must change.*tour-01/s);
  await summary.click();
  await link(page,'View business-rule:tour-01').click();
  await visible(main(page),rows[40][3]);
  await button(page,'Review').waitFor();
  const noApprovals=async()=>{
    await nav('Rule approvals');
    await visible(main(page),'No protected rules are waiting for approval.');
    assert.equal(await main(page).locator('.pr-list button').count(),0);
  };
  await noApprovals();
  const submit=async(reason,checks)=>{
    await page.getByLabel('Why this change',{exact:true}).fill(reason);
    await page.getByLabel('Implications and checks').fill(checks);
    await click('Submit for review');
    await button(page,'Deny change').waitFor();
    assert((await text(page)).includes(reason));
    assert((await text(page)).includes(checks));
  };
  const reviewer='Synthetic Oceanside Realty owner';
  const decide=async(accept,note)=>{
    await click(accept?'Approve change':'Deny change');
    if(await page.getByLabel('Your name').count()){
      await page.getByLabel('Your name').fill(reviewer);
      await page.getByLabel('New approval passcode').fill('synthetic oceanside realty phrase');
      await page.getByLabel('Repeat passcode').fill('synthetic oceanside realty phrase');
    }else await page.getByLabel('Approval passcode').fill('synthetic oceanside realty phrase');
    await page.getByLabel('Decision note').fill(note);
    await page.getByLabel('Owner token').fill(owner);
    await confirmDecision(page,accept);
    await visible(page,(accept?'Approved':'Denied')+' by '+reviewer);
    await visible(page,note);
    assert.match(await page.locator('.pr-signed small').first().innerText(),/\d{4}.*\d+:\d+:\d+/);
  };
  const appPath=product==='node'?'apps/node/api/search.mjs':'apps/python/search.py';
  const sharedPath='shared/market.mjs';
  const approval='Keep this protection in place.';
  const locks=[
    ['Homes at the maximum price',appPath,'Honor a buyer’s budget boundary.','Include a home priced at the exact ceiling.'],
    ['Where saved homes are kept',sharedPath,'Keep shortlists private.','Check that sharing a link never discloses the buyer’s shortlist.'],
  ];
  for(const [rule,path,reason,checks] of locks){
    // Ordinary rules can be shown with an edit that is allowed.
    assert.equal(hook('codex',path)?.hookSpecificOutput.permissionDecision,undefined);
    await find(page,rule,rule);
    await click('Lock');
    await button(page,'Unlock').waitFor();
    await click('Review');
    await click('Protect files');
    await visible(page,'Request protection');
    const choice=page.getByRole('checkbox',{name:/Primary implementation/});
    await choice.check();
    const files=page.getByLabel(/^Protected files/);
    assert.equal(await files.inputValue(),path);
    // Every implementing file is covered together. Leaving one open is explicit.
    const others=page.locator('.pr-choices input:not(:checked)');
    assert.equal(await others.count(),0);
    let mapping=path;
    if(rule==='Homes at the maximum price'){
      await page.getByRole('checkbox',{name:new RegExp(sharedPath.replaceAll('.','\\.'))}).uncheck();
      mapping+='\n!'+sharedPath;
      assert.equal(await files.inputValue(),mapping);
    }
    assert.match(await text(page),/whole file.*does not approve a code change/);
    const draft=page.locator('.pr-draft');
    assert.match(await draft.innerText(),/No previous value/);
    if(capture && rule==='Homes at the maximum price')await capture('protect');
    await submit(reason,checks);
    await click('View exact changes and evidence');
    assert.equal(await page.locator('.pr-compare ins').first().innerText(),mapping);
    if(mapping!==path)await visible(page,'Left open (1)');
    await click('Done');
    // Ordinary rules can be shown with an edit that is allowed.
    assert.equal(hook('codex',path)?.hookSpecificOutput.permissionDecision,undefined);
    await decide(true,approval);
    await click('Rule');
    await visible(page,'Changes to this rule require approval.');
    checkHooks(path,rule==='Homes at the maximum price'?'search-04':'saved-01');
    await noApprovals();
  }
  if(capture)await capture('protected');
  await find(page,'Where saved homes are kept','Where saved homes are kept');
  await click('Review');
  await click('Propose change');
  await page.getByLabel('Change to').selectOption({label:'Protected paths'});
  await page.getByRole('checkbox',{name:/Primary implementation/}).uncheck();
  await submit('Test removal of the shortlist safeguard.','Check whether the saved IDs would still be protected.');
  await visible(page,'Approval removes the file mapping. The rule stays locked until an owner unlocks it.');
  checkHooks(sharedPath,'saved-01');
  const note='Retain the privacy safeguard.';
  await decide(false,note);
  await page.reload();
  await visible(page,'Denied by '+reviewer);
  await visible(page,note);
  await click('History');
  await page.locator('.pr-history button').filter({hasText:'Approved'}).first().click();
  await visible(page,'Approved by '+reviewer);
  await visible(page,approval);
  await click('View exact changes and evidence');
  assert.match(await page.getByRole('dialog').innerText(),/shared\/market\.mjs/);
  await click('Done');
  if(capture)await capture('denied-removal');
  checkHooks(sharedPath,'saved-01');
  await noApprovals();
}
