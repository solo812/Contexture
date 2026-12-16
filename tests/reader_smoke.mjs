/** Exercise the reviewed sample's real clips and diagrams in Chrome at desktop and tablet widths. */
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright-core');
const origin=process.env.CONTEXTURE_URL || 'http://127.0.0.1:4789';
const browser=await chromium.launch({channel:'chrome'});
try {
  const page=await browser.newPage({viewport:{width:1678,height:814}});
  const {workspaces}=await (await fetch(origin+'/api/v1/preview/workspaces')).json();
  const workspace=workspaces.find(w=>w.scope.repo==='contoso-real-estate');
  assert.ok(workspace);
  const url=(section,id)=>origin+'/#handbook?'+new URLSearchParams({...workspace.scope,section,id});
  for(const [width,height] of [[1678,814],[1440,900]]) {
    await page.setViewportSize({width,height});
    for(const [key,count] of [['review-payment-history',0],['reserve-listing',9]]) {
      await page.goto(url('operations','operation:'+key));
      const rules=page.locator('#operation-rules');
      await rules.getByText(new RegExp('^'+count+' mapped')).first().waitFor();
      const first=await rules.locator('li button,p').first().boundingBox();
      assert.ok(first && first.y+first.height<=height,key+' rules are below the first screen');
    }
  }
  await page.setViewportSize({width:1678,height:814});
  await page.goto(url('operations','operation:open-profile'));
  const profileRules=page.locator('#operation-rules');
  const profileFeature=profileRules.locator('section').filter({has:page.getByRole('heading',{name:'My Profile',exact:true})});
  const signIn='The profile area is for signed-in people only';
  await profileFeature.getByRole('button',{name:signIn,exact:true}).waitFor();
  await profileFeature.getByRole('button',{name:'My Profile',exact:true}).click();
  await page.getByRole('heading',{name:'Rules for Open My Profile',exact:true}).waitFor();
  await page.getByRole('button',{name:signIn,exact:true}).click();
  assert.equal(new URLSearchParams(new URL(page.url()).hash.split('?')[1]).get('feature'),'feature:user-profile');
  const path=page.getByRole('navigation',{name:'Product guide path'});
  await path.getByRole('button',{name:'My Profile',exact:true}).waitFor();
  for (const current of [page.url(), url('business-rules','business-rule:profile-requires-sign-in')]) {
    await page.goto(current);
    await path.getByRole('button',{name:'Open My Profile',exact:true}).waitFor();
    const article=page.getByRole('article',{name:signIn});
    const applies=article.getByRole('heading',{name:'Where this rule applies'});
    const tests=article.getByRole('heading',{name:'What the tests check'});
    assert.ok((await applies.boundingBox()).y < (await tests.boundingBox()).y);
    assert.equal(await article.getByRole('button',{name:'View test source',exact:true}).count(),3);
    assert.equal(await article.locator('details').filter({hasText:'Enforcement and source'}).getAttribute('open'),null);
  }
  const directory=(section)=>origin+'/#guide?'+new URLSearchParams({...workspace.scope,section});
  await page.goto(directory('features'));
  await page.getByRole('heading',{name:'Features',exact:true,level:1}).waitFor();
  assert.equal(await page.locator('.hb-dossier').count(),0);
  await page.getByRole('combobox',{name:'Business area',exact:true}).selectOption('Accounts & Access');
  await page.getByRole('searchbox',{name:'Filter features'}).fill('feature:user-profile');
  await page.getByText('1 of 19 features',{exact:true}).waitFor();
  await page.getByRole('button',{name:'A–Z',exact:true}).click();
  await page.locator('.hb-directory-row').getByRole('button',{name:'My Profile',exact:true}).waitFor();
  await page.goto(directory('business-rules'));
  await page.getByText('36 of 36 business rules',{exact:true}).waitFor();
  // Rules open grouped by feature; the operation view stays one click away.
  await page.locator('.hb-directory-group').first().waitFor();
  await page.getByRole('button',{name:'By operation',exact:true}).click();
  await page.getByRole('heading',{name:'Without a linked operation'}).waitFor();
  await page.getByRole('heading',{name:'Rules linked directly to this operation'}).first().waitFor();

  await page.goto(url('operations','operation:review-payment-history'));
  const source=page.locator('.cx-source-reader').first();
  await source.waitFor();
  const active=source.locator('.cx-source-pane');
  const menu=source.getByRole('combobox',{name:'Source',exact:true});
  const choices=await menu.locator('option').allTextContents();
  const api=choices.find(x=>/· payments\.ts:\d+$/i.test(x));
  const caller=choices.find(x=>/· payment\.service\.ts:\d+$/i.test(x));
  assert.ok(api && caller,choices.join('\n'));
  assert.ok(!choices.some(text=>text.includes('reservation.service.ts')));
  await menu.selectOption({label:api});
  await active.locator('.cx-source-line .token.keyword').first().waitFor();
  assert.match(await active.locator('.cx-source-anchor').innerText(),/userId/);
  assert.match(await active.getByRole('link',{name:'Open pinned source'}).getAttribute('href'),/\/blob\/[a-f\d]{40}\/.*payments\.ts#L\d+/);
  assert.equal(await active.locator('pre').evaluate(el=>getComputedStyle(el).whiteSpace),'pre');
  await source.getByRole('checkbox',{name:'Wrap lines'}).check();
  assert.equal(await active.locator('pre').evaluate(el=>getComputedStyle(el).whiteSpace),'pre-wrap');
  await menu.selectOption({label:caller});
  assert.match(await active.locator('pre').textContent(),/await fetch/);
  const width=(await active.boundingBox()).width;
  assert.ok(width>380,'expected broad single-pane source, got '+width);
  await page.setViewportSize({width:2400,height:1050});
  if(await source.locator('.cx-source-reader').count()) throw Error('Nested reader');
  if(await source.evaluate(el=>el.clientWidth>=1250)) {
    await source.getByRole('button',{name:'Compare files'}).click();
    assert.equal(await active.count(),2);
    assert.ok((await active.first().boundingBox()).width>=600);
  }
  await page.setViewportSize({width:834,height:814});
  await active.nth(1).waitFor({state:'detached'});
  assert.equal(await active.count(),1);
  assert.equal(await source.getByRole('button',{name:'Compare files'}).count(),0);
  await source.getByRole('checkbox',{name:'Related issue evidence'}).check();
  assert.ok((await menu.locator('option').allTextContents()).some(text=>text.includes('reservation.service.ts')));

  const diagrams=page.locator('.hb-block:has(> .cx-diagram)');
  assert.equal(await diagrams.count(),2);
  for(const detail of await diagrams.all()) {
    await detail.locator(':scope > summary').click();
    const pane=detail.locator('.cx-diagram-viewport');
    const diagram=detail.locator('img.hb-diagram');
    await diagram.waitFor();
    assert.ok(await diagram.evaluate(el=>el.decode().then(()=>el.naturalWidth>0)));
    const bounds=await pane.boundingBox();
    assert.ok(bounds.height>=410 && bounds.height<=422,'expected 420px reader, got '+bounds.height);
    assert.equal(await detail.locator('output').textContent(),'100%');
    await detail.getByRole('button',{name:'Zoom in'}).click();
    assert.equal(await detail.locator('output').textContent(),'125%');
    await pane.focus();
    await page.keyboard.press('ArrowDown');
    const top=await pane.evaluate(el=>[el.scrollTop,el.scrollHeight>el.clientHeight]);
    if(top[1])assert.ok(top[0]>0);
    await detail.getByRole('button',{name:'Fit',exact:true}).click();
    assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+2 && el.scrollHeight<=el.clientHeight+2));
    await detail.getByRole('button',{name:'Reset',exact:true}).click();
    assert.equal(await detail.locator('output').textContent(),'100%');
    await detail.getByRole('button',{name:'Full screen',exact:true}).click();
    await detail.getByRole('button',{name:'Exit full screen'}).click();
    await detail.locator('.cx-diagram-text > summary').click();
    assert.ok(await detail.locator('.cx-diagram-text li').count()>0);
    await detail.locator(':scope > summary').click();
  }
  await page.goto(url('documents','document:readme'));
  const outline=page.locator('.cx-document-outline');
  await outline.locator('summary').click();
  const anchor=outline.getByRole('link').first();
  const href=await anchor.getAttribute('href');
  await anchor.click();
  assert.equal(page.url(),href);
  await page.reload();
  await page.locator('[id^=doc-heading-]').first().waitFor({state:'attached'});
  assert.ok(page.url().includes('docHeading='));
  // Simulate a second captured source shape without writing to the workspace database.
  await page.route('**/api/v1/preview/workspaces/*/*/*/context',async route=>{
    const original=await route.fetch();
    const data=await original.json();
    const target=data.records.find(r=>r.id==='operation:review-payment-history');
    const nodes=Array.from({length:16},(_,i)=>'  N'+i+'["Inspect section '+i+' with a long condition before sending the delivery confirmation"]');
    const edges=nodes.slice(1).map((_,i)=>'  N'+i+' --> N'+(i+1));
    target.fields['Process flow']=['flowchart TD',...nodes,...edges].join('\n');
    target.fields['Process flow title']='Delivery verification';
    target.fields['Source excerpts']=JSON.stringify([{kind:'implementation',path:'Views/Orders/Status.cshtml',role:'Order status view',
      line:2,start:1,end:3,code:'@if (Model.Ready) {\n    <strong>Ready</strong>\n}'}]);
    await route.fulfill({response:original,json:data});
  });
  await page.goto(url('operations','operation:review-payment-history'));
  await page.reload();
  const chart=page.locator('details.hb-block').filter({has:page.locator(':scope > summary',{hasText:'Delivery verification'})}).first();
  await chart.locator(':scope > summary').click();
  await chart.getByRole('button',{name:'Fit',exact:true}).click();
  assert.ok(Number.parseInt(await chart.locator('output').textContent())<50);
  await chart.locator('.cx-diagram-text > summary').click();
  const jump=chart.getByRole('button',{name:/^Inspect section 14 /});
  await jump.click();
  assert.equal(await chart.locator('output').textContent(),'100%');
  assert.ok(await chart.locator('.cx-diagram-viewport').evaluate(el=>el.scrollTop>500));
  const viewport=chart.locator('.cx-diagram-viewport');
  const before=await viewport.evaluate(el=>el.scrollTop);
  const frame=await viewport.boundingBox();
  await page.mouse.move(frame.x+frame.width/2,frame.y+frame.height/2);
  await page.mouse.down();
  await page.mouse.move(frame.x+frame.width/2,frame.y+frame.height/2+75,{steps:4});
  await page.mouse.up();
  assert.ok(await viewport.evaluate(el=>el.scrollTop)<before);
  await chart.getByRole('button',{name:'Zoom in'}).click();
  const alt=await page.locator('.cx-source-reader select').first().locator('option').allTextContents();
  const razor=alt.find(x=>x.includes('Order status view'));
  assert.ok(razor);
  await page.locator('.cx-source-reader select').first().selectOption({label:razor});
  await page.locator('.cx-source-pane .token.tag').first().waitFor();
  assert.match(await page.locator('.cx-source-pane header').innerText(),/Razor/);
  await page.goto(url('documents','document:readme'));
  await page.locator('.cx-document-outline').waitFor();
  await page.goto(url('operations','operation:review-payment-history'));
  await chart.locator(':scope > summary').click();
  await chart.locator('img').waitFor();
  assert.equal(await chart.locator('output').textContent(),'125%');
  assert.ok(await chart.locator('.cx-diagram-viewport').evaluate(el=>el.scrollTop>500));
  console.log('PASS tall-flow node navigation, mouse pan, restored zoom and scroll, Razor tokens, payment evidence, indentation, source highlighting, pinned links, responsive comparison, diagram sizing, zoom and navigation, document outline and pinned heading.');
}finally{await browser.close();}
