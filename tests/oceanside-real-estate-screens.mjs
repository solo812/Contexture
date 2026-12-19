// The fictional booking example in the READMEs. Only synthetic records are served.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { explorerFixture } from './explorer-fixture.mjs';

const output = process.env.CONTEXTURE_CAPTURE_DIR;
const product = 'oceanside-real-estate';
const notice = 'Buyers can schedule or move a showing at least 24 hours in advance. Exactly 24 hours qualifies.';
const gap = 'The calendar hides the first eligible time. Add a test for a showing exactly 24 hours from now.';

function seed(record) {
  const rules = ['business-rule:notice', 'business-rule:available'];
  const changes = ['feature:schedule', 'feature:reschedule'];
  const book = 'operation:book';
  const screen = 'screen:listings';
  const fields = { 'Business area': 'Showings', Roles: 'Buyer', Owner: 'Scheduling' };
  record(book, 'Book a visit', 'Choose a home, select an available time and confirm the showing.',
    { ...fields, 'Coverage gap': gap }, [screen, ...rules, ...changes]);
  record(screen, 'My listings', 'Buyers can search saved homes, schedule a showing or move an existing visit.',
    fields, [book, ...changes, ...rules]);
  record(rules[0], 'Minimum notice', notice, { ...fields, 'Coverage gap': gap }, [book, ...changes, screen]);
  record(rules[1], 'Agent availability', 'Only offer times when the listing agent is available.',
    fields, [book, ...changes]);
  record(changes[0], 'Schedule a showing', 'Book a visit from the listing card and notify the agent.',
    fields, [book, screen, ...rules]);
  record(changes[1], 'Reschedule a showing', 'Move a confirmed visit after checking the new time.',
    fields, [book, screen, ...rules]);
}

test('Capture the Oceanside Real Estate booking example for the READMEs', {
  skip: !output || !process.env.CONTEXTURE_PLAYWRIGHT_MODULE,
}, async t => {
  const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE);
  const { base, scope } = await explorerFixture(t, { sample: { product, seed } });
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  mkdirSync(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(5000);
  async function capture(name) {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: join(output, product + '-' + name + '.png'), animations: 'disabled' });
  }
  for (const [section, id, text] of [
    ['operations', 'operation:book', 'Book a visit'],
    ['business-rules', 'business-rule:notice', 'Minimum notice'],
    ['screens', 'screen:listings', 'My listings'],
    ['features', '', 'Reschedule a showing'],
    ['tasks', 'business-rule:notice', 'Agent tasks'],
  ]) {
    const view = ['features', 'tasks'].includes(section) ? 'atlas' : 'guide';
    await page.goto(base + '/#' + view + '?' + new URLSearchParams({ ...scope, section, id }));
    await page.locator('main').getByText(text, { exact: true }).first().waitFor();
    if (section === 'tasks') {
      await page.getByLabel('Objective').selectOption('investigate');
      await page.getByLabel('Task', { exact: true }).fill(
        'Which booking and rescheduling checks would change if we reduced minimum notice from 24 to 12 hours?'
      );
      await page.getByText(/Inspect brief/).waitFor();
      await page.keyboard.press('Tab');
    }
    await capture(section);
  }
});
