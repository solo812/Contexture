// Exercise both portal formats with public, in-memory fixture responses.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from '../web/node_modules/vite/dist/node/index.js';
const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright-core');
const server=await createServer({root:'web',configFile:false,server:{host:'127.0.0.1',port:24884}});
await server.listen();
const browser=await chromium.launch({channel:'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:950}});
page.setDefaultTimeout(6000);
const errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
const catalog=JSON.parse(readFileSync('tests/fixtures/contoso-air.json'));
const scope={repo:'contoso-air',product:'contoso-air',worktree:'local-c44fa31367fd884d0c26487c'};
const workspace={scope,inventory_id:1,has_context:false};
const record=(kind,key,title,fields,links=[])=>({id:kind+':'+key,kind,key,title,fields,links,summary:'Sample',source:'Fixture',row:1});
const records=[
  record('feature','profile','Profile form',{'Endpoints':'POST /profile'}),
  record('operation','save','Save profile',{'Business area':'People',Role:'Editor',Audience:'Staff'},['feature:profile']),
  record('operation','read','Read profile',{'Business area':'People',Role:'Reader',Audience:'Customers'}),
];
const url=server.resolvedUrls.local[0];
const select=(parent,name,value)=>parent.getByRole('combobox',{name,exact:true}).selectOption(value);
const results=page.getByRole('region',{name:'Catalog results'});
const quick=page.getByRole('search');
const search=page.getByRole('combobox',{name:'Search the workspace'});
const openFilters=()=>page.getByRole('button',{name:'Workspace search filters'}).click();
try{
  await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    const json=path.endsWith('/catalog')?catalog:path.endsWith('/context')?{records}:path.endsWith('/search')?[]:{workspaces:[workspace]};
    await route.fulfill({json});
  });
  await page.goto(url+'#operations?'+new URLSearchParams({...scope,kind:'business-operation',key:'search-flights',domain:'Flight planning'}));
  await results.getByText('Search for a flight',{exact:true}).waitFor();
  assert.equal(await results.getByRole('button').count(),2);
  await select(page,'Sort by','za');
  assert.match(await results.getByRole('button').first().innerText(),/Search for a flight/);
  await select(page,'Audience','Customers');
  await select(page,'Role','Traveler');
  await select(page,'Endpoint','endpoint:flight-search-api');
  assert.equal(await results.getByRole('button').count(),1);
  await select(page,'Feature','feature:airport-picker');
  await page.getByLabel('Filter catalog by name, ID or description').fill('flgiht');
  await page.reload();
  await results.getByText('Search for a flight',{exact:true}).waitFor();
  assert.equal(await results.getByRole('button').count(),1);
  if(process.env.CONTEXTURE_SCREENSHOT_DIR)await page.screenshot({path:process.env.CONTEXTURE_SCREENSHOT_DIR+'/filters.png'});
  await search.fill('flgiht');
  await openFilters();
  await select(quick,'Functional area','Flight information API');
  await select(quick,'Role','API caller');
  await quick.getByText('Show results').click();
  await results.getByText('Look up a flight by reference',{exact:true}).waitFor();
  assert.equal(await results.getByRole('button').count(),1);
  assert.match(page.url(),/by-role=API\+caller/);
  await page.setViewportSize({width:390,height:850});
  await openFilters();
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.keyboard.press('Escape');
  workspace.has_context=true;
  await page.goto(url+'#handbook?section=operations');
  await page.reload();
  await select(page,'Role','Editor');
  await select(page,'Endpoint','POST /profile');
  await page.getByText('Save profile',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('Read profile',{exact:true}).count(),0);
  await search.fill('proifle');
  await openFilters();
  await select(quick,'Role','Reader');
  await quick.getByText('Show results').click();
  await page.getByText('Read profile',{exact:true}).first().waitFor();
  assert.equal(await page.getByText('Save profile',{exact:true}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('Catalog and handbook filters, deep links, sort, fuzzy and workspace search passed');
}finally{await browser.close();await server.close()}
