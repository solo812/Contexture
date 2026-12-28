// Optional end-to-end check against the two running Compose services, in clean browser contexts.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {example} from './prepare.mjs';
import {requireLab} from './lab.mjs';

const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE||'playwright-core');
requireLab(join(example,'.lab'));
const {ports,worktree}=JSON.parse(readFileSync(join(example,'.lab/lab.json')));
const browser=await chromium.launch({channel:'chrome'});
try{
  for(const product of ['node','python']){
    const origin='http://127.0.0.1:'+ports[product];
    const page=await browser.newPage({viewport:{width:320,height:800}});
    page.setDefaultTimeout(8000);
    // Expose the inspector's shadow root in this disposable test page only.
    await page.addInitScript(()=>{
      const attach=Element.prototype.attachShadow;
      Element.prototype.attachShadow=function(options){
        return attach.call(this,this.hasAttribute('data-contexture-blade')?{...options,mode:'open'}:options);
      };
    });
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+'/');
    await page.getByText('100 homes',{exact:true}).waitFor();
    const logo=page.getByRole('link',{name:'Oceanside Realty home',exact:true});
    await logo.waitFor();
    assert.match(await page.title(),/Oceanside Realty/);
    // The last letters must remain clickable beside the floating inspector.
    await page.locator('[data-contexture-blade]').waitFor({state:'attached'});
    const box=await logo.boundingBox();
    await logo.click({trial:true,position:{x:box.width-3,y:box.height/2}});
    await page.setViewportSize({width:product==='node'?1440:395,height:930});
    const card=page.locator('article[data-id="H001"]');
    assert.ok(await card.locator('img').evaluate(async img=>{await img.decode();return img.naturalWidth>300;}));
    await card.getByRole('button',{name:'Save 124 Woodland Way'}).click();
    await page.locator('nav a[href="/?saved=1"]').click();
    await page.getByText('1 home',{exact:true}).waitFor();
    assert.equal(await page.locator('.card:visible').count(),1);
    await page.locator('nav a[href="/?open=1"]').click();
    await page.getByText('34 homes',{exact:true}).waitFor();
    await page.fill('[name=q]','124 Woodland');
    await page.getByRole('button',{name:'Search',exact:true}).click();
    await page.getByText('1 home',{exact:true}).waitFor();
    await card.locator('a').click();
    await page.locator('#tour').waitFor();
    assert.equal(await page.locator('[data-save]').getAttribute('aria-pressed'),'true');
    await page.getByRole('button',{name:'Kitchen'}).click();
    assert.match(await page.locator('#hero').getAttribute('alt'),/^Kitchen/);
    const book=page.getByRole('button',{name:'Schedule a showing'});
    for(const [hours,status] of [['23',422],['24',200]]){
      await page.selectOption('[name=hours]',hours);
      const result=page.waitForResponse(response=>response.url()===origin+'/api/tours');
      await book.click();
      assert.equal((await result).status(),status);
      await page.locator('#tour output').filter({hasText:status===200?'Tour requested':'Please give at least'}).waitFor();
    }
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
    await page.locator('[data-contexture-blade]').waitFor({state:'attached'});
    await book.focus();
    await page.keyboard.press('Alt+Shift+C');
    await page.getByText('Minimum notice',{exact:true}).first().waitFor();
    const link=page.locator('[data-contexture-blade] a[href*="#guide?"][href*="tour-01"]').first();
    const url=new URL(await link.getAttribute('href'));
    assert.equal(url.origin,'http://127.0.0.1:'+ports.portal);
    const target=new URLSearchParams(url.hash.split('?')[1]);
    assert.equal(target.get('repo'),'oceanside-realty');
    assert.equal(target.get('worktree'),worktree);
    assert.equal(target.get('product'),product);
    assert.equal(target.get('id'),'business-rule:tour-01');
    assert.deepEqual(errors,[]);
    console.log(product+' · shortlist, filters, kitchen photo, refused and accepted tours, inspector and scoped links passed');
    await page.close();
  }
}finally{await browser.close();}
