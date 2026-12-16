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
  await p.goto(url);
  await see('Execution path');
  await p.getByLabel('Execution branch').selectOption('true');
  await see('Notify manager');
  await click('List');
  await see('refund.pending');
  await click('Map');
  await click('Expand map');
  await p.locator('dialog').getByText('Notify manager').waitFor();
  await escape();
  await p.getByLabel('Execution branch').selectOption('false');
  await p.locator('.stage').nth(2).click();
  await p.locator('dialog h3').filter({ hasText: 'Where used' }).waitFor();
  assert.match(await p.locator('dialog').innerText(), /cents >= 50000/);
  await escape();
  await click('View impact');
  await click('$750.00');
  assert.equal(await p.locator('.compare .changed').count(), 3);
  await click('Draft a proposal');
  assert.match(await p.getByLabel('Proposed wording').inputValue(), /750/);
  await p.getByLabel('Reason and acceptance checks').fill('Review both entry points at the new threshold.');
  await click('Save request');
  await see('Change the refund threshold to $750.00');
  await p.getByText('Clarify the approval boundary').click();
  await p.getByRole('checkbox').check();
  await click('Accept demo wording');
  await visit('overview');
  await see('Support agents may refund up to and including $500. A manager must approve larger refunds.');
  await click('Open in app');
  await see('Mismatch at $500');
  await click('Call path');
  await p.getByText('3. Approval policy').click();
  await p.locator('.blade .source').waitFor();
  await click('Usage');
  await see('Returns desk · Refund panel');
  await p.locator('.blade nav button').last().click();
  await see('Exactly $500 clears without approval');
  await p.getByLabel('Refund amount', { exact: true }).focus();
  await p.keyboard.press('Alt+Shift+c');
  await p.locator('.blade h2').getByText('Refund amount').waitFor();
  await click('Issue refund');
  await see('202 Accepted');
  await click('$499.99');
  await click('Issue refund');
  await see('200 OK');
  await click('$500.01');
  await click('Backend');
  await click('Send mock request');
  await see('202 Accepted');
  await p.getByLabel('Acting role').selectOption('Manager');
  await click('Send mock request');
  await see('200 OK');
  await click('Inspect queued work');
  await p.locator('.blade h2').getByText('Receipt worker').waitFor();
  await click('Inspect on');
  assert.equal(await p.locator('.targeticon,.blade').count(), 0);
  await click('Contexture');
  await see('Execution path');
  await p.keyboard.press('Control+k');
  await p.getByLabel('Search workspace').fill('refnud');
  await click('Filters');
  await p.getByLabel('All · Functional area').selectOption('Orders & returns');
  await p.getByLabel('All · Role').selectOption('Support agent');
  await p.getByLabel('All · Endpoint').selectOption('POST /api/orders/:id/refunds');
  await click('Show all results');
  await p.locator('main h1').filter({ hasText: 'Search everything' }).waitFor();
  await p.locator('main .row').first().waitFor();
  assert.match(await p.locator('main .row').first().innerText(), /Issue a refund/);
  assert.doesNotMatch(await p.locator('main').innerText(), /Approve a return/);
  await p.reload();
  assert.equal(await p.getByLabel('All · Role').inputValue(), 'Support agent');
  await click('Agent memory');
  await p.getByLabel('Agent task').selectOption('Plan a change');
  assert.match(await p.locator('pre').innerText(), /G-03/);
  await p.getByLabel('Agent task').selectOption('Investigate a failure');
  assert.match(await p.locator('pre').innerText(), /G-08/);
  assert.doesNotMatch(await p.locator('pre').innerText(), /G-03/);
  const note = p.locator('textarea');
  const before = await note.inputValue();
  await note.fill('Demo guidance only');
  await click('Save');
  await p.reload();
  assert.equal(await note.inputValue(), 'Demo guidance only');
  await click('Restore');
  assert.equal(await note.inputValue(), before);
  await click('Ask Contexture');
  await click('Why did $500 need approval?');
  await p.locator('dialog .row').last().click();
  await p.getByRole('dialog', { name: 'Test evidence' }).waitFor();
  assert.match(await p.locator('dialog').last().innerText(), /Run #1842/);
  await escape();
  await escape();
  await click('Rules & decisions');
  await click('Architecture');
  await p.getByText('Publish after settlement').click();
  await see('Linked implementation');
  await escape();
  await click('Settings');
  await click('Reset demo changes');
  await click('Reset demo');
  await visit('fd');
  assert.match(await p.locator('main').innerText(), /3,300 rules/);
  const searchFeature = p.getByPlaceholder(/Find a feature/);
  await searchFeature.fill('SV-011');
  await searchFeature.press('Enter');
  await see('Missing contact');
  await escape();
  await click('Clear all');
  await click('Filters');
  await p.getByLabel('Shared component', { exact: true }).selectOption('part0');
  await click('Save view');
  await p.getByLabel('View name').fill('Email changes');
  await click('Save filters');
  await click('Clear all');
  await click('Email changes');
  assert.equal(await p.getByLabel('Shared component', { exact: true }).inputValue(), 'part0');
  await visit('fdinbox');
  await see('Who gets the visit confirmation?');
  await click('Compare fixes');
  await see('Compare fixes');
  await visit('shared?part=part0');
  await p.locator('.pills button').filter({ hasText: 'Needs attention' }).click();
  await p.getByLabel('All expectations').selectOption('Billing contact');
  assert.equal(await p.locator('.caller').count(), 1);
  await see('Send a payment receipt');
  await visit('shared?part=part0');
  await p.locator('.caller button').nth(1).click();
  await see('Confirmation recipients');
  await escape();
  await visit('feature?fid=F001');
  for (const role of ['Developer', 'QA lead', 'Stakeholder', 'AI agent', 'Product owner']) {
    await p.getByLabel('View as').selectOption(role);
    assert.match(await p.locator('main h1').innerText(), /Schedule a service visit/);
    if (role === 'Developer') await p.locator('.seqcanvas svg').first().waitFor();
    if (role === 'AI agent') {
      const packet = () => p.locator('main pre').innerText();
      assert.match(await packet(), /notes_to_recheck/);
      assert.doesNotMatch(await packet(), /The planner sends local time/);
      await p.getByLabel('Agent objective').selectOption('Plan a change');
      assert.match(await packet(), /Send a payment receipt/);
      await click('Expanded');
      assert.match(await packet(), /call_sequence/);
    }
  }
  await click('Investigation');
  await click('Shared policy');
  await see('52 callers to check');
  await see('View F144-007');
  await click('Visit worker');
  await see('1 visit workflow');
  await see('Unchecked');
  await click('Implementation');
  await p.locator('.seqcanvas svg').first().waitFor();
  await click('Source');
  assert.match(await p.locator('.sequence pre').innerText(), /sequenceDiagram/);
  await click('Diagram');
  await click('Expand sequence');
  await p.locator('dialog .seqcanvas svg').waitFor();
  await escape();
  await visit('feature?fid=F001&view=docs');
  const record = (title) => p.locator('.recordlist .recordmain').filter({ hasText: title }).first().click();
  await record('Scheduling a service visit');
  await see('The current build disagrees with this guide');
  await click('Edit');
  const editor = p.locator('dialog[open]').last();
  await editor.getByLabel('Title', { exact: true }).fill('Dispatch guide');
  await click('Diagram');
  await click('Preview');
  await editor.locator('.seqcanvas svg').waitFor();
  await click('Write');
  await click('Save document');
  await see('Dispatch guide');
  await click('History');
  await see('Restore original');
  await escape();
  await click('Delete');
  await click('Confirm deletion');
  await click('Restore');
  await click('Confirm restore');
  await escape();
  await p.reload();
  await record('Dispatch guide');
  await escape();
  await visit('feature?fid=F001&view=work');
  await click('New to-do');
  await editor.getByLabel('Title', { exact: true }).fill('Test the restored guide');
  await editor.getByLabel('Description', { exact: true }).fill('Compare steps with the QA plan');
  await click('Save to-do');
  await record('Test the restored guide');
  await escape();
  await p.locator('.recordtabs button').filter({ hasText: 'Future enhancements' }).click();
  await record('Offer the next three free slots');
  await click('Promote to immediate to-do');
  await click('Save to-do');
  await escape();
  await visit('feature?fid=F001&view=tests');
  await record('Save and notify the assigned site');
  await click('Edit');
  await editor.getByLabel(/Then · expected/).fill('Exactly one event goes to the verified site contact.');
  await click('Save test');
  await editor.getByText('Stale', { exact: true }).waitFor();
  await escape();
  await visit('feature?fid=F001&view=rules');
  await record('Missing contact');
  await click('Edit');
  await editor.getByLabel('Plain-English rule').fill('Save the visit and request a contact.');
  await click('Review change');
  assert.ok(await button('Apply to demo').isDisabled());
  await editor.getByLabel('Reason for change').fill('Confirm the owner controls wording');
  await click('Apply to demo');
  await escape();
  await visit('feature?fid=F001&view=tests');
  assert.match(
    await p.locator('.recordlist .recordmain').filter({ hasText: 'No site contact available' }).innerText(),
    /Recheck/,
  );
  await visit('fdhistory');
  assert.match(await p.locator('main').innerText(), /Missing contact/);
  await visit('feature?fid=F001&view=work&kind=Agent+note');
  await click('New agent note');
  await editor.locator('select').first().selectOption('fd:Service scheduling');
  await editor.getByLabel('Title', { exact: true }).fill('Trace the site contact');
  await editor
    .getByLabel('Note', { exact: true })
    .fill('Check the scheduling service and email worker together.');
  await click('Save agent note');
  await visit('feature?fid=F002&view=work&kind=Agent+note');
  await see('Trace the site contact');
  await visit('feature?fid=F063&view=work&kind=Agent+note');
  assert.doesNotMatch(await p.locator('main').innerText(), /Trace the site contact/);
  await visit('rules?op=refund');
  await p.locator('main .row').filter({ hasText: 'Refunds over $500' }).first().click();
  await click('Delete');
  await editor.getByLabel('Reason for change').fill('Verify the deleted rule in the embedded blade');
  await click('Confirm deletion');
  await escape();
  await visit('app?op=refund&place=submit');
  await p.locator('.blade').waitFor();
  assert.doesNotMatch(await p.locator('.blade').innerText(), /Refunds over \$500/);
  await click('Call path');
  await click('Mermaid sequence');
  await p.locator('dialog .seqcanvas svg').waitFor();
  await escape();
  await visit('journal');
  await p.locator('details summary').first().click();
  await click('View record');
  await click('Restore');
  await editor.getByLabel('Reason for change').fill('Restore the original policy');
  await click('Confirm restore');
  await escape();
  for (const width of [1366, 390]) {
    await p.setViewportSize({ width, height: 850 });
    for (const page of [
      'fd',
      'fdinbox',
      'fdindex',
      'fdrules',
      'fdwork',
      'shared',
      'fdtests',
      'fddocs',
      'fdhistory',
      'feature?fid=F001',
      'feature?fid=F001&view=implementation',
      'feature?fid=F001&view=tests',
      'feature?fid=F001&view=trace',
      'feature?fid=F001&persona=AI+agent',
      'feature?fid=F001&view=work',
      'documents',
      'work',
      'journal',
      'overview',
      'rules',
      'code',
      'tests',
      'history',
      'catalog',
      'decisions',
      'sources',
      'coverage',
      'issues',
      'review',
      'memory',
      'index',
      'settings',
      'research',
      'app?place=submit',
      'app?side=backend&place=endpoint',
    ]) {
      await visit(page);
      await p.locator('h1').first().waitFor();
      const gap = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(gap <= 1, page + ' overflows by ' + gap + ' pixels at ' + width);
    }
  }
  await click('Call path');
  await p.getByText('2. Approval policy').click();
  const clipped = await p.locator('.blade .source pre').evaluate((e) => e.scrollWidth > e.clientWidth);
  assert.equal(clipped, false, 'The policy comparison should fit the mobile blade');
  assert.deepEqual(errors, []);
  console.log(
    'Passed · both branches, impact, review, blade, boundary cases, search, memory, scale, filters, shared use, authoring, history, Mermaid, test edits, desktop & phone, offline',
  );
} finally {
  await browser.close();
}
