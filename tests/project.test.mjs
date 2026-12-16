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
  for (const file of pages) {
    const body = read(readme(file));
    assert.deepEqual(screenshots(body), tour, file);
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
  const files = readdirSync(root, { recursive: true }).filter(f => f.endsWith('.html'));
  for (const lang of pages) {
    const prefix = lang === 'README.md' ? '' : lang.slice(0, -3) + '/';
    assert.ok(files.includes(prefix + 'get-started/index.html'), lang);
  }
  for (const file of files) {
    const path = resolve(root, file);
    const html = read(path);
    assert.doesNotMatch(html, /\[object Object\]|file:\/\/|\/Users\//);
    for (const [, link] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (/^https?:/.test(link)) continue;
      const [relative, id] = link.split('#');
      const target = relative ? resolve(dirname(path), relative) : path;
      assert.ok(target.startsWith(root + '/') && existsSync(target), file + ' → ' + link);
      if (id) assert.ok(read(target).includes('id="' + decodeURIComponent(id) + '"'), file + ' → ' + link);
    }
  }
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
      for (const link of ['Showcases', 'Guides', 'Releases', 'Community']) {
        await page.getByRole('navigation').getByText(link).click();
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), link);
      }
    }
    assert.deepEqual(errors, []);
  });
