// Capture each route in its own clean, offline browser context. No host session is used.
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const [file = 'design/atlas/snapshot/Contexture.html', out = 'design/atlas/snapshot/screens', ...ids] =
  process.argv.slice(2);
const scenes = JSON.parse(await readFile(new URL('./screens.json', import.meta.url)));
const selected = ids.length ? scenes.filter((s) => ids.includes(s.id)) : scenes;
assert.equal(selected.length, ids.length || scenes.length, 'Unknown or repeated capture ID');
const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright-core');
const executablePath = process.env.CONTEXTURE_CHROMIUM;
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
try {
  await mkdir(out, { recursive: true });
  for (const { id, route, actions = [], mobile } of selected) {
    const page = await browser.newPage({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      reducedMotion: 'reduce',
      locale: 'en-US',
      timezoneId: 'America/Chicago',
      offline: true,
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    page.setDefaultTimeout(3500);
    try {
      await page.goto(pathToFileURL(resolve(file)).href + '#' + route);
      await page.locator('h1').first().waitFor({ state: 'attached' });
      for (const action of actions) {
        if (action.startsWith('@')) {
          const rows = page.locator('.recordlist .recordmain');
          await (action === '@#first' ? rows : rows.filter({ hasText: action.slice(1) })).first().click();
        } else {
          await page.getByRole('button', { name: action, exact: true }).last().click();
        }
      }
      if (await page.locator('.seqcanvas').count()) await page.locator('.seqcanvas svg').first().waitFor();
      await page.mouse.move(1, 1);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        return document.fonts.ready;
      });
      await page.waitForTimeout(160);
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
        'Horizontal overflow',
      );
      assert.deepEqual(errors, []);
      const open = await page.locator('dialog[open]').count();
      await page.screenshot({
        path: resolve(out, id + '.png'),
        animations: 'disabled',
        fullPage: !open && !mobile,
      });
      console.log(id, await page.locator('h1').first().innerText());
    } catch (error) {
      console.error(id, error.message, errors);
      process.exitCode = 1;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
