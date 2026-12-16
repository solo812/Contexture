// Run on the generated offline file, in an isolated browser with fictional data.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright-core');
const executablePath = process.env.CONTEXTURE_CHROMIUM;
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' });
const url = pathToFileURL(resolve(process.argv[2] || 'target/contexture-atlas/index.html')).href;
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url());
  });
  p.setDefaultTimeout(4000);
  const button = (name) => p.getByRole('button', { name, exact: true }).last();
  const click = (name) => button(name).click();
  const see = (s) => p.getByText(s, { exact: true }).last().waitFor({ state: 'visible' });
  const escape = () => p.keyboard.press('Escape');
  const visit = async (path) => {
    await p.goto(url + '#' + path);
    await p.waitForFunction((path) => location.hash.slice(1) === path, path);
    await p.waitForTimeout(90);
  };

  const captureDir = process.env.CONTEXTURE_CAPTURE_DIR;
  const capture = async (name) => {
    if (!captureDir) return;
    await p.mouse.move(1, 1);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(125);
    await p.screenshot({ path: resolve(captureDir, name + '.png'), animations: 'disabled', fullPage: true });
  };
  const text = () => p.locator('body').innerText();
  const frame = () => p.locator('.cxwork').innerText();
  await visit('visit');
  await see('Wrong recipient detected');
  await capture('01-visit');
  await click('Support reply');
  assert.doesNotMatch(await p.locator('.fdreply').innerText(), /CASE-|FD-218|\.cs|SV-011/);
  await click('Call path');
  await see('Billing contact selected');
  await capture('02-trace');
  await click('Close blade');
  await p.locator('[aria-label="visit confirmation"]').focus();
  await p.keyboard.press('Alt+Shift+c');
  await see('Wrong recipient detected');
  await click('Report & investigate');
  await see('Owner review');
  await capture('03-owner');
  await click('Pause for review');
  await p.reload();
  await see('On hold');
  await click('Keep rule & prepare brief');
  await see('Generate AI proposal');
  await p.locator('.cxjson summary').click();
  assert.doesNotMatch(await p.locator('.cxjson pre').innerText(), /Harbor Drive|Lakeside|Northline|@|SV-10482/);
  await p.locator('.cxjson summary').click();
  await capture('04-brief');
  await click('Generate AI proposal');
  await see('Open test replay');
  await capture('05-patch');
  await click('Try shared policy instead');
  await click('Open test replay');
  await click('Run replay');
  await see('Restore worker fix');
  assert.equal(await button('Request approvals').count(), 0);
  await p.locator('.cxcols').filter({ hasText: 'Deliver payment receipts' }).click();
  await capture('06-blocked');
  await click('Restore worker fix');
  await click('Open test replay');
  await click('Run replay');
  await see('Request approvals');
  await capture('07-replay');
  await click('Request approvals');
  await click('Approve code');
  assert.ok(await button('Review release').isDisabled());
  await click('Request changes');
  await click('Send back to AI');
  await click('Generate AI proposal');
  await see('Open test replay');
  await p.locator('.cxexperiment summary').click();
  await click('Simulate new revision');
  await see('Refresh brief');
  assert.equal(await button('Generate AI proposal').count(), 0);
  await capture('08-expired');
  await click('Refresh brief');
  await click('Generate AI proposal');
  await click('Open test replay');
  await click('Run replay');
  await see('Request approvals');
  await click('Request approvals');
  await click('Accept test evidence');
  assert.ok(await button('Review release').isDisabled());
  await click('Approve code');
  await capture('09-approvals');
  await click('Review release');
  await see('Merge & release demo');
  await capture('10-release');
  await click('Merge & release demo');
  await see('Verify in FD Maintain');
  await p.reload();
  await see('Released and rechecked');
  await capture('11-context');
  await click('Agent brief');
  assert.match(await frame(), /c729af4/);
  await click('Records');
  await p.locator('.cxupdated button').filter({ hasText: 'DOC-004' }).click();
  assert.doesNotMatch(await p.locator('dialog[open]').innerText(), /current build disagrees/);
  assert.match(await p.locator('dialog[open]').innerText(), /CASE-005/);
  await escape();
  await click('Verify in FD Maintain');
  await see('Routing fix released');
  await click('Save visit');
  await see('Fix confirmed in FD Maintain');
  assert.match(await text(), /Visit saved · No email queued/);
  await capture('12-verified');
  await click('Support reply');
  await capture('13-support');
  await click('Overview');
  await click('View updated context');
  await see('Verified in FD Maintain');
  await click('Implementation');
  await p.locator('.seqcanvas svg').waitFor();
  assert.match(
    await p
      .locator('.seqcanvas')
      .innerText()
      .then(async (t) => t || (await p.locator('.seqcanvas').textContent())),
    /CASE-005/,
  );
  assert.doesNotMatch(await p.locator('.seqcanvas').textContent(), /Use billing contact/);
  await visit('feature?fid=F001&persona=AI+agent');
  await p.getByLabel('Agent objective').selectOption('Understand behavior');
  assert.match(await p.locator('main pre').innerText(), /c729af4/);
  await visit('feature?fid=F001&view=history');
  await p.locator('details summary').filter({ hasText: 'No site contact available' }).first().click();
  assert.match(await text(), /#8241/);
  await visit('case');
  await click('Restart walkthrough');
  await click('Restart demo');
  await see('Report & investigate');
  await visit('fdinbox');
  await see('Who gets the visit confirmation?');
  await visit('visit');
  await click('Try a new visit');
  await see('This would email billing');
  await p.getByRole('checkbox').uncheck();
  assert.equal(await p.locator('.fdflag.alert').count(), 0);
  await p.getByRole('checkbox').check();
  await p.getByRole('combobox', { name: 'Site contact' }).selectOption('named');
  await click('Save visit');
  assert.match(await text(), /Visit saved · One email queued/);
  assert.deepEqual(errors, []);
  console.log(
    'Passed · embedded incident, redaction, stale brief, blocked release, approvals, replay, history, updated records, verification, reset and valid contact',
  );
} finally {
  await browser.close();
}
