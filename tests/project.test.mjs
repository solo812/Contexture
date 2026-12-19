import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';

const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const translations = readdirSync('docs/readme').filter(f => f.endsWith('.md')).sort();
const pages = ['README.md', ...translations];
const readme = file => file === 'README.md' ? file : 'docs/readme/' + file;
const guide = file => 'docs/get-started/' + file;
// Always check the current sources, even on a fresh clone or after a guide edit.
test.before(() => execFileSync(process.execPath, ['web/docs/build.mjs']));

test('the portal, inspector, docs and README use the Facet mark and shared theme',()=>{
  const source='plugins/contexture/skills/setup/inspector/contexture-inspect.svg';
  const mark=read(source);
  const theme=read('web/src/theme.css');
  for(const color of ['#3FA9F5','#56E1E8','#5C58ED','#122D70']){
    assert.ok(mark.includes(color)&&theme.includes(color));
  }
  assert.doesNotMatch(mark,/stroke=/);
  const primary=theme.match(/--primary: (#[a-f0-9]{6});/i)[1];
  const inspector=read('plugins/contexture/skills/setup/inspector/contexture-blade.js');
  assert.ok(inspector.includes('--accent:'+primary));
  assert.ok(inspector.includes('--highlight:'+theme.match(/--violet: (#[a-f0-9]{6});/i)[1]));
  assert.equal(read('web/src/contexture-mark.svg'),mark);
  assert.equal(read('target/docs/assets/contexture-inspect.svg'),mark);
  assert.ok(read('web/src/style.css').includes("@import './theme.css'"));
  assert.ok(read('target/docs/web/docs/style.css').startsWith(theme));
  for(const path of ['docs/merge-review.html','docs/file-fingerprints.html']){
    assert.ok(read(path).includes(mark));
    assert.ok(read(path).includes(theme));
  }
  for(const file of pages)assert.ok(read(readme(file)).includes(source));
  assert.ok(!existsSync('assets/contexture.svg'));
  assert.ok(!existsSync('target/docs/assets/contexture.svg'));
  assert.match(read('target/docs/index.html'),/<img src="assets\/contexture-inspect.svg"/);
});

test('each language has a README, a runnable guide and reciprocal language links', () => {
  assert.ok(translations.length > 0);
  assert.deepEqual(readdirSync('docs/get-started').filter(f => f.endsWith('.md')).sort(), pages.slice().sort());
  for (const page of [readme, guide]) {
    for (const file of pages) {
      const path = page(file);
      const body = read(path);
      const targets = [...body.matchAll(/\]\(([^)]+)\)|(?:href|src)="([^"]+)"/g)]
        .map(([, md, html]) => md || html).filter(link => !/^(?:https?:|mailto:|#)/.test(link))
        .map(link => resolve(dirname(path), link.split('#')[0]));
      for (const target of targets) assert.ok(existsSync(target), path + ' → ' + target);
      for (const other of pages) {
        if (file !== other) assert.ok(targets.includes(resolve(page(other))), path + ' → ' + page(other));
      }
      if (page === readme) {
        assert.ok(targets.includes(resolve(guide(file))), path);
        // The README may show the one-line quick start; full commands stay in the setup guide.
        assert.doesNotMatch(body, /docker compose up|npx @solo812\/contexture install x\.x/);
      } else {
        assert.match(body, /npx @solo812\/contexture install\n/);
        assert.match(body, /npx @solo812\/contexture install x\.x\n/);
        assert.match(body, /npx @solo812\/contexture doctor/);
        assert.doesNotMatch(body, /assets\/screenshots|docker compose up --build/);
      }
    }
  }
});

test('installation, manual setup, maintenance and demo have separate instructions', () => {
  const setup = read(guide('README.md'));
  for (const name of ['manual-install', 'operations']) {
    assert.ok(setup.includes('../' + name + '.md'));
    assert.ok(read('target/docs/' + name + '/index.html').includes('data-copied'));
  }
  const manual = read('docs/manual-install.md');
  for (const path of ['latest/download', 'download/x.x']) {
    assert.ok(manual.includes('https://github.com/solo812/Contexture/releases/' + path));
  }
  const demo = read('examples/monorepo/README.md');
  assert.match(demo, /docker compose up --build --wait[\s\S]+docker compose exec -T contexture node \/verify.mjs/);
  assert.match(demo, /docker compose down/);
});

test('all READMEs share the screenshot tour and the Discord invite in the community guide', () => {
  const invite = read('docs/community.md').match(/https:\/\/discord\.gg\/[\w-]+/)?.[0];
  assert.ok(invite, 'Missing Discord invitation');
  const screenshots = body => new Set(body.match(/assets\/screenshots\/[\w-]+\.png/g));
  const tour = screenshots(read('README.md'));
  assert.ok(tour.has('assets/screenshots/oceanside-realty-rule.png'));
  const ui='assets/screenshots/oceanside-real-estate-inspector.png';
  const backend='assets/screenshots/oceanside-real-estate-backend.png';
  assert.ok(tour.has(ui)&&tour.has(backend));
  assert.match(read('README.md'),/!\[A locked Oceanside Realty business rule[^\]]*\]\(assets\/screenshots\/oceanside-realty-review\.png\)/);
  for (const file of pages) {
    const body = read(readme(file));
    const route=file==='README.md'?'':file.slice(0,-3)+'/get-started/';
    assert.ok(body.includes('href="https://contexture.tools/'+route+'"'),file+' must link to its hosted guide');
    assert.ok(existsSync('target/docs/'+route+'index.html'));
    assert.deepEqual(screenshots(body), tour, file);
    assert.ok(body.indexOf(ui)<body.indexOf(backend));
    const buttons = [...body.matchAll(/<a href="(https:\/\/discord\.gg\/[^"]+)">\s*<img\b/g)];
    assert.ok(buttons.length, 'Missing Discord button in ' + file);
    for (const [, url] of buttons) assert.equal(url, invite, file);
  }
});

test('release versions agree with the canonical manifest', () => {
  const version = json('manifest.json').version + '.0';
  for (const client of ['claude', 'codex']) {
    assert.equal(json('plugins/contexture/.' + client + '-plugin/plugin.json').version, version);
  }
  assert.equal(json('distribution/cli/package.json').version,version);
  const cargo = read('Cargo.toml').match(/^version = "([^"]+)"/m)[1];
  const portal = json('web/package.json').version;
  assert.equal(read('Cargo.lock').match(/name = "contexture"\nversion = "([^"]+)"/)[1], cargo);
  assert.equal(json('web/package-lock.json').version, portal);
  assert.equal(json('web/package-lock.json').packages[''].version, portal);
  assert.deepEqual([cargo,portal],[version,version]);
});

test('rendered pages keep local links and section targets valid under a path prefix', () => {
  const root = resolve('target/docs');
  for(const topic of ['mcp','change-approvals','deployment']){
    const html=read(resolve(root,topic,'index.html'));
    const source=topic==='mcp'?'docs/mcp/README.md':'docs/'+topic+'.md';
    assert.ok(html.includes('edit/main/'+source),topic+' needs a PR link');
    assert.ok(read(resolve(root,'guides/index.html')).includes('../'+topic+'/'));
  }
  for(const file of ['file-fingerprints.html','merge-review.html']){
    const article=read(resolve(root,'docs',file));
    assert.ok(article.includes(read('docs/'+file).match(/<figure>.*?<\/figure>/s)[0]));
    assert.ok(read(resolve(root,'guides/index.html')).includes('../docs/'+file));
  }
  const files = readdirSync(root, { recursive: true }).filter(f => f.endsWith('.html'));
  for (const lang of pages) {
    const prefix = lang === 'README.md' ? '' : lang.slice(0, -3) + '/';
    assert.ok(files.includes(prefix + 'get-started/index.html'), lang);
  }
  for (const file of files) {
    const path = resolve(root, file);
    const html = read(path);
    assert.doesNotMatch(html, /\[object Object\]|file:\/\/|\/Users\//);
    const version=file.startsWith('v/')?file.split('/')[1]:json('manifest.json').version;
    const options=[...html.matchAll(/<option value="([^"]+)" data-url="([^"]+)"( selected="")?>/g)];
    assert.deepEqual(options.filter(m=>m[3]).map(m=>m[1]),[version],file);
    assert.equal(options[0][1],json('manifest.json').version);
    assert.ok(html.includes('aria-label="Documentation version"'));
    assert.ok(html.includes('class="sidebar"'));
    assert.ok(html.includes('assets/contexture-inspect.svg'));
    const editable=html.match(/href="https:\/\/github.com\/solo812\/Contexture\/edit\/main\/([^"]+)"/)?.[1];
    assert.ok(editable?.endsWith('.md')&&existsSync(editable),file+' has no editable source');
    if(version!==json('manifest.json').version)assert.ok(editable.startsWith('web/docs/versions/'+version+'/'));
    for(const [,v,url] of options)assert.ok(resolve(dirname(path),url).startsWith(resolve(root,'v',v)+'/'));
    for (const [, link] of html.matchAll(/(?:src|href|data-url)="([^"]+)"/g)) {
      if (/^https?:/.test(link)) continue;
      const [relative, id] = link.split('#');
      const target = relative ? resolve(dirname(path), relative) : path;
      assert.ok(target.startsWith(root + '/') && existsSync(target), file + ' → ' + link);
      if (id) assert.ok(read(target).includes('id="' + decodeURIComponent(id) + '"'), file + ' → ' + link);
    }
  }
});

test('switching documentation versions keeps the page and locale, with an explicit missing-topic fallback',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    page.setDefaultTimeout(4000);
    const picker=page.getByLabel('Documentation version');
    for(const width of [1366,390,320]){
      await page.setViewportSize({width,height:844});
      await page.goto(pathToFileURL(resolve('target/docs/es/get-started/index.html')).href);
      assert.equal(await picker.inputValue(),json('manifest.json').version);
      await picker.selectOption('1.2');
      await page.waitForURL('**/v/1.2/es/get-started/index.html');
      assert.equal(await picker.inputValue(),'1.2');
      await page.getByRole('navigation').getByText('All guides').click();
      assert.ok(page.url().endsWith('/v/1.2/guides/index.html'));
      assert.ok((await page.getByText('Edit this page').getAttribute('href')).endsWith('/web/docs/versions/1.2/docs/README.md'));
      await page.goto(pathToFileURL(resolve('target/docs/docs/merge-review.html')).href);
      await page.getByRole('button',{name:'Keep B'}).click();
      assert.ok((await page.locator('.note:visible').innerText()).includes('Window change lost'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      assert.match(await picker.locator('option[value="1.2"]').innerText(),/All guides/);
      await picker.selectOption('1.2');
      await page.waitForURL('**/v/1.2/guides/index.html');
    }
  });

test('offline explanations show the effect of each choice on desktop and phone',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(4000);
    for(const width of [1366,390,320]){
      await page.setViewportSize({width,height:844});
      await page.goto(pathToFileURL(resolve('docs/merge-review.html')).href);
      for(const [name,expected] of [['Keep A','Fee change lost'],['Keep B','Window change lost'],['Both edits','Review required']]){
        await page.getByRole('button',{name}).press('Enter');
        assert.ok((await page.locator('.note:visible').innerText()).includes(expected));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
      await page.getByRole('link',{name:'File fingerprints'}).first().click();
      for(const [name,expected] of [['Touch only','Same contents'],['Restore time','Contents changed'],['Revert','Same contents']]){
        await page.getByRole('button',{name}).click();
        assert.ok((await page.locator('.note:visible').innerText()).includes(expected));
        await page.locator('summary:visible').click();
        assert.equal((await page.locator('.hash:visible').innerText()).length,64);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    assert.deepEqual(errors,[]);
  });

test('setup works on desktop and phone with a language switch and code copying',
  { skip: !process.env.CONTEXTURE_PLAYWRIGHT_MODULE }, async t => {
    const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser = await chromium.launch({ channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    // Exercise Copy without modifying the system clipboard.
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async value => { window.copied = value; } },
    }));
    for (const [width, height, colorScheme] of [[1366, 920, 'light'], [390, 844, 'dark'], [320, 640, 'light']]) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      await page.goto(pathToFileURL(resolve('target/docs/get-started/index.html')).href);
      assert.ok(await page.locator('nav').evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.CONTEXTURE_CAPTURE_DIR) {
        await page.screenshot({ path: resolve(process.env.CONTEXTURE_CAPTURE_DIR, 'setup-' + width + '.png') });
      }
      await page.getByRole('button', { name: 'Copy' }).first().click();
      assert.equal(await page.evaluate(() => window.copied), read(guide('README.md')).split('```bash\n')[1].split('\n```')[0]);
      await page.locator('aside').getByText('3. Verify the installation').click();
      assert.ok(page.url().endsWith('#3-verify-the-installation'));
      await page.locator('summary').click();
      await page.getByRole('link', { name: 'Español' }).click();
      await page.getByRole('heading', { name: 'Primeros pasos con Contexture' }).waitFor();
      for (const link of ['Showcases', 'All guides', 'Releases', 'Community']) {
        await page.getByRole('navigation').getByRole('link',{name:link,exact:true}).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), link);
      }
    }
    assert.deepEqual(errors, []);
  });

test('the showing simulator matches the Node rule and works with a keyboard on narrow screens',
  {skip:!process.env.CONTEXTURE_PLAYWRIGHT_MODULE},async t=>{
    const {tour}=await import('../examples/real-estate/apps/node/api/tours.mjs');
    const {chromium}=await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const page=await browser.newPage({offline:true,deviceScaleFactor:2});
    page.setDefaultTimeout(4000);
    await page.goto(pathToFileURL(resolve('target/docs/showcases/index.html')).href);
    const demo=page.getByRole('group',{name:'Showing notice simulator'});
    await demo.waitFor();
    if(process.env.CONTEXTURE_CAPTURE_DIR){
      await page.setViewportSize({width:1440,height:1024});
      const size=await page.addStyleTag({content:'.tour-rule{width:720px;padding:30px}'});
      await demo.screenshot({path:resolve(process.env.CONTEXTURE_CAPTURE_DIR,'oceanside-real-estate-backend.png')});
      await size.evaluate(el=>el.remove());
    }
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      const option=hours=>demo.getByRole('radio',{name:new RegExp(hours+' hours')});
      await option(24).click();
      for(const [key,hours] of [['ArrowLeft',23],['ArrowRight',24],['ArrowRight',48]]){
        await page.keyboard.press(key);
        assert.ok(await option(hours).isChecked());
        const [status]=tour([{id:'H001'}],{id:'H001',hours});
        assert.equal(await demo.locator('.tr-example:visible .tr-info').last().textContent(),'HTTP '+status);
        assert.ok(await demo.evaluate(el=>el.scrollWidth<=el.clientWidth));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
  });
