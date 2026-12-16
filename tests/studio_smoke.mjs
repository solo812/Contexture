// Real owner sign-in to an isolated server. No browser profile or runner required.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explorerFixture } from './explorer-fixture.mjs';

const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright-core');
test('P03–P05 desktop authoring, conflict recovery, mobile reading, guide and test editors', async (t) => {
  const { base, scope, owner, path } = await explorerFixture(t);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const section = (name) => base + '/#atlas?' + new URLSearchParams({ ...scope, section: name });
  await page.goto(section('studio'));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const dialog = page.getByRole('dialog');
  const field = (name) => dialog.getByLabel(name, { exact: true });
  const fill = async (fields) => {
    for (const [name, value] of Object.entries(fields)) await field(name).fill(value);
  };
  const reason = () =>
    dialog.getByRole('textbox', { name: 'Reason for this change' }).fill('Review a synthetic record');
  const save = async () => {
    await reason();
    await button('Review change').click();
    await dialog.getByRole('heading', { name: 'Review this exact change' }).waitFor();
    await button('Confirm this exact change').click();
    await button('Edit').waitFor();
  };
  await button('New record').click();
  await fill({
    'Stable key': 'limit',
    Title: 'Refund boundary',
    'Plain-English rule': 'Require review above the limit.',
    'Why this matters': 'Keep the refund path available.',
    Authority: 'Payments',
  });
  await save();
  await button('Edit').click();
  await field('Title').fill('Local draft');
  // A second writer edits the same native version through a separate request.
  const api = async (s, body) => {
    const response = await fetch(base + path + '/context/studio' + s, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + owner, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const request = {
    id: 'business-rule:limit',
    version: 1,
    action: 'save',
    reason: 'External fixture edit',
    base: (await api('')).base,
    request_id: 'external',
    fields: { Title: 'Concurrent draft' },
  };
  await api('', { ...request, decision: 'accept', confirm: (await api('', request)).preview });
  await reason();
  await button('Review change').click();
  await button('Rebase and review again').click();
  assert.equal(await field('Title').inputValue(), 'Local draft');
  await save();
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth), true);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.goto(section('coverage'));
  await button('New test').click();
  await fill({
    'Stable key': 'boundary',
    Title: 'At the refund limit',
    Scenario: 'No review needed',
    Given: 'A request at the limit',
    When: 'A user confirms',
    'Then · expected outcome': 'Refund settles',
  });
  await save();
  await dialog.getByText('No assertion', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.goto(section('guides'));
  await button('New guide').click();
  await fill({
    'Stable key': 'refund',
    Title: 'Refund guide',
    Owner: 'Writer',
    Summary: 'Record a refund.',
    'Text section 1': 'Open the transaction.',
  });
  await button('Preview').click();
  await dialog.getByText('Open the transaction.', { exact: true }).waitFor();
  await button('Edit sections').click();
  await save();
  await dialog.getByText('Open the transaction.', { exact: true }).waitFor();
  assert.equal(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth), true);
  await button('Close record').click();
  await dialog.waitFor({ state: 'hidden' });
  const search = page.getByRole('searchbox', { name: 'Search records' });
  await search.click();
  await page.keyboard.type('Refund guide');
  assert.equal(await search.inputValue(), 'Refund guide');
  await page.getByText('1–1 of 1', { exact: true }).waitFor();
  assert.ok(await search.evaluate((input) => input === document.activeElement));
  await page.locator('.st-row').getByText('Refund guide', { exact: true }).click();
  await dialog.getByText('Open the transaction.', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
});
