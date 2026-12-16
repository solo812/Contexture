import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';

const base = process.env.CONTEXTURE_URL ?? 'http://127.0.0.1:4780';
const output = process.env.CONTEXTURE_SCREENSHOT_DIR;
const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE ?? 'playwright-core');
const browser = await chromium.launch({channel: 'chrome', headless: true});
const page = await browser.newPage({viewport: {width: 1440, height: 1000}});
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const titles = [
  'Browse featured destinations', 'Compare flight itineraries',
  'Look up a flight by reference', 'Search for a flight',
];

async function screenshot(filename) {
  if (output) {
    await mkdir(output, {recursive: true});
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({path: path.join(output, filename)});
  }
}

async function openSearchOperation() {
  const results = page.getByRole('region', {name: 'Catalog results'});
  await results.getByRole('button', {name: /Search for a flight/}).click();
  await page.getByRole('button', {name: 'Open operation', exact: true}).click();
  await page.getByRole('heading', {name: 'Search for a flight', exact: true, level: 1}).waitFor();
}

try {
  await page.goto(base + '/#operations');
  await page.getByRole('heading', {name: 'Business Operations', level: 1, exact: true}).waitFor();
  assert.equal(await page.getByLabel('Local access token').count(), 0);
  for (const title of titles) {
    await page.getByRole('region', {name: 'Catalog results'}).getByRole('button', {name: new RegExp(title)}).waitFor();
  }
  await screenshot('contexture-operations.png');
  const featured = page.getByRole('region', {name: 'Catalog results'}).getByRole('button', {name: /Browse featured destinations/});
  await featured.click();
  await page.getByRole('button', {name: 'Open operation', exact: true}).click();
  const feature = page.locator('.operation-feature').filter({hasText: 'Featured destination grid'});
  assert.equal(await feature.getAttribute('open'), '');
  const ruleTable = feature.getByRole('table', {name: 'Business rules for Featured destination grid'});
  const rule = ruleTable.getByRole('row', {name: /Show only featured destinations/});
  await rule.getByText('Not committed').first().waitFor();
  assert.equal(await rule.getByText('Local owner', {exact: true}).count(), 2);
  assert.equal(await rule.locator('time').count(), 2);
  const rulePreview = rule.getByRole('button', {name: /Preview description/});
  await rulePreview.click();
  const tip = rule.getByRole('tooltip');
  await tip.waitFor();
  await rulePreview.press('Escape');
  await tip.waitFor({state: 'hidden'});
  await rule.getByRole('button', {name: /Details for/}).click();
  const dialog = page.getByRole('dialog', {name: 'Show only featured destinations'});
  await dialog.getByRole('heading', {name: 'Source evidence'}).waitFor();
  await dialog.getByRole('heading', {name: 'Linked records'}).waitFor();
  await dialog.getByRole('button', {name: 'Done'}).click();
  await dialog.waitFor({state: 'hidden'});
  await screenshot('operation-rules-after.png');
  if (output) {
    const bounds = await page.getByRole('region', {name: 'Features and business rules'}).boundingBox();
    console.log('Feature review bounds', JSON.stringify(bounds));
  }
  const operationNav = page.getByRole('navigation', {name: 'Workspace sections'}).getByRole('button', {name: 'Business Operations', exact: true});
  await operationNav.click();
  await openSearchOperation();
  await page.getByRole('heading', {name: 'What it does'}).waitFor();
  const operationRules = page.getByRole('table', {name: 'Business rules for Operation-wide rules'});
  const longRule = operationRules.getByRole('row', {name: /Choose both airports before searching|Use demo itineraries for the requested route/i}).first();
  await longRule.waitFor();
  const summaryText = longRule.locator('.rule-description > span').first();
  const fullButton = longRule.getByRole('button', {name: /Preview description/});
  await fullButton.click();
  const full = longRule.getByRole('tooltip');
  assert((await full.innerText()).length > 150);
  assert((await summaryText.innerText()).length <= 150);
  await fullButton.press('Escape');
  await page.getByRole('button', {name: 'Entry paths', exact: true}).click();
  const steps = page.getByRole('list', {name: 'Entry path steps'});
  assert((await steps.getByRole('button').count()) > 2);
  await steps.getByRole('button').nth(1).click();
  const selectedUrl = page.url();
  await page.reload();
  await page.getByRole('list', {name: 'Entry path steps'}).getByRole('button', {pressed: true}).waitFor();
  assert.equal(page.url(), selectedUrl);
  await screenshot('contexture-operation-entry-path.png');

  await page.getByRole('button', {name: 'Explore', exact: true}).click();
  await page.getByRole('heading', {name: 'Concept Explorer', level: 1, exact: true}).waitFor();
  await page.getByRole('button', {name: 'List', exact: true}).click();
  const relationships = page.getByRole('list', {name: 'Relationship list'});
  await relationships.locator('.relation-label').first().click();
  await page.getByRole('heading', {name: 'Relationship evidence', exact: true}).waitFor();
  await page.getByRole('button', {name: 'Graph', exact: true}).click();
  await screenshot('contexture-concept-explorer.png');

  await page.getByRole('button', {name: 'Source inventory', exact: true}).waitFor();
  await page.getByRole('navigation', {name: 'Workspace sections'}).getByRole('button', {name: 'Business Operations', exact: true}).click();
  await openSearchOperation();
  await page.getByRole('button', {name: 'Edit', exact: true}).click();
  await page.getByRole('dialog').getByLabel('Title').waitFor();
  assert.equal(await page.getByRole('dialog').getByLabel('Title').inputValue(), 'Search for a flight');
  await page.getByRole('dialog').getByRole('button', {name: 'Cancel', exact: true}).click();
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  await page.getByRole('navigation', {name: 'Workspace sections'}).getByRole('button', {name: 'Business Operations', exact: true}).click();
  await page.setViewportSize({width: 390, height: 844});
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Portal passed: public operations, authenticated editing, entry path links, graph/list, edge evidence and responsive layout.');
} finally {
  await browser.close();
}
