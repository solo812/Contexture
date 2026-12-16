// node --test web/src/guide-model.test.mjs
// Loads guide-model.ts through the portal's own esbuild, so no extra dependency or build step is needed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { transformSync } from '../node_modules/esbuild/lib/main.js';

const source = readFileSync(fileURLToPath(new URL('./guide-model.ts', import.meta.url)), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const m = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));

test('product names treat short vowel-less tokens as initialisms and prefer a title from the data', () => {
  assert.equal(m.productName('fd-maintain'), 'FD Maintain');
  assert.equal(m.productName('fd-command'), 'FD Command');
  assert.equal(m.productName('contoso-air'), 'Contoso Air');
  assert.equal(m.productName('crm_sync'), 'CRM Sync');
  assert.equal(m.productName('billing'), 'Billing');
  assert.equal(m.productName('fd-maintain', ' Field Maintain '), 'Field Maintain');
});

test('the checkout code shows only when one repository has two checkouts listed', () => {
  const a = { repo: 'suite', worktree: 'local-1' };
  assert.equal(m.checkoutShown(a, [a, { repo: 'suite', worktree: 'local-1' }]), false);
  assert.equal(m.checkoutShown(a, [a, { repo: 'other', worktree: 'local-2' }]), false);
  assert.equal(m.checkoutShown(a, [a, { repo: 'suite', worktree: 'local-2' }]), true);
});

test('rule titles lose their codes everywhere', () => {
  assert.equal(m.plainTitle('MISSED-APPOINTMENT — Missed appointments come up when booking'), 'Missed appointments come up when booking');
  assert.equal(m.plainTitle('SM-013: Missed appointments'), 'Missed appointments');
  assert.equal(m.plainTitle('SM-013 Missed appointments'), 'Missed appointments');
  assert.equal(m.plainTitle('SM-009 same-day service-date combination'), 'Same-day service-date combination');
  assert.equal(m.plainTitle('MP3 players are allowed'), 'MP3 players are allowed');
  assert.equal(m.plainTitle('Missed appointments (SM-013)'), 'Missed appointments');
  assert.equal(m.plainTitle('CMD-ACCESS-009 - station scope'), 'Station scope');
  assert.equal(m.plainTitle('sm-013-missed-appointment rule', 'SM-013-MISSED-APPOINTMENT'), 'Rule');
  assert.equal(m.plainTitle('API keys expire after a year'), 'API keys expire after a year');
  assert.equal(m.plainTitle('SM-013'), 'SM-013');
  assert.equal(m.ruleCode({ title: 'MISSED-APPOINTMENT — Missed', fields: {} }), 'MISSED-APPOINTMENT');
  assert.equal(m.ruleCode({ title: 'Anything', fields: { 'Rule ID': 'SM-013' } }), 'SM-013');
  assert.equal(m.recordTitle({ kind: 'feature', key: 'x', title: 'SM-1 — Kept for features', fields: {} }), 'SM-1 — Kept for features');
  assert.equal(m.recordTitle({ kind: 'business-rule', key: 'x', title: 'SM-1 — Rule', fields: {} }), 'Rule');
});

test('role values become short names and the rest is grouped under Other', () => {
  assert.deepEqual(m.roleNames('Administrator (SchedulingQueueController)'), ['Administrator']);
  assert.deepEqual(m.roleNames('Signed-in Administrator or Global Administrator (AuthorizeUser on the controller; the same check lets a request'),
    ['Administrator', 'Global Administrator']);
  assert.deepEqual(m.roleNames('Administrator or Global Administrator, with Clutch turned on and assigned; only the person who asked may review or confirm'),
    ['Administrator', 'Global Administrator']);
  assert.deepEqual(m.roleNames('Administrator or Global Administrator of the company (AuthorizeUser Roles=Admin, which always adds Global Administrator'),
    ['Administrator', 'Global Administrator']);
  assert.deepEqual(m.roleNames('Administrator for office adds; the technician path is handed to the technician tracer. Add services: Administrator or Service Technician'),
    ['Administrator', 'Service Technician']);
  assert.deepEqual(m.roleNames('System job, Administrators'), ['System job', 'Administrators']);
  assert.deepEqual(m.roleNames('Editor\nReader'), ['Editor', 'Reader']);
  assert.deepEqual(m.roleNames('Runs inside every save by any signed-in person, customer answer or background job'), []);
  assert.deepEqual(m.roleChoices('runs inside every save'), ['Other']);
  assert.deepEqual(m.roleChoices('  '), []);
  assert.deepEqual(m.roleChoices('Editor; Editor'), ['Editor']);
});

test('notes between agents never reach an owner', () => {
  assert.equal(m.ownerText('Customer notices that follow a date change belong to the appointment notice tracer.'), '');
  assert.equal(m.ownerText('Visits move together. Other records sit in files not opened for this trace.'), 'Visits move together.');
  assert.equal(m.ownerText('No endpoint test was read for either action in this pass; the server tracer should confirm.\nThe customer sees an error.'),
    'The customer sees an error.');
  assert.equal(m.ownerText('Trace imports fail when the file is empty.'), 'Trace imports fail when the file is empty.');
  assert.equal(m.agentField('Verification status'), true);
  assert.equal(m.agentField('Coverage gap '), true);
  assert.equal(m.agentField('Consequence'), false);
});

test('documentation status comes from the record, and old placeholders count as undocumented', () => {
  assert.equal(m.isDocumented({ summary: 'Lets the office book visits.', fields: {} }), true);
  assert.equal(m.isDocumented({ summary: 'Not documented yet.', fields: {} }), false);
  assert.equal(m.isDocumented({ summary: 'Source map for Customers. The feature behavior needs review.', fields: {} }), false);
  assert.equal(m.isDocumented({ summary: 'Anything', fields: { 'Documentation status': 'Undocumented' } }), false);
  assert.equal(m.isDocumented({ summary: '', fields: { 'Documentation status': 'Documented' } }), true);
  assert.equal(m.isGenerated({ generated: true }), true);
  assert.equal(m.isGenerated({}), false);
  assert.deepEqual(m.listed('a.cs\n\n b.cs \na.cs'), ['a.cs', 'b.cs']);
  assert.deepEqual(m.testEntry('tests/A.cs · Books a visit'), { path: 'tests/A.cs', name: 'Books a visit' });
  assert.deepEqual(m.testEntry('tests/A.cs'), { path: 'tests/A.cs', name: '' });
  assert.equal(m.disagreement({ fields: { 'Where the product differs': ' The page refuses. ' } }), 'The page refuses.');
  assert.equal(m.disagreement({ fields: { 'Verification status': 'The product differs from the rule page.' } }), 'The record does not say where.');
  assert.equal(m.disagreement({ fields: {} }), '');
});

test('coverage and drift are read from whichever response carries them, and tolerated when absent', () => {
  const coverage = { features: { documented: 2, undocumented: 1 }, rules: { total: 3, implemented: 1, tested: 2 },
    screens: { total: 4, described: 3, withRules: 1 }, undocumented: ['feature:x'] };
  assert.deepEqual(m.guideStatus(undefined, null, {}), { coverage: undefined, drift: [], agentFields: [] });
  assert.deepEqual(m.guideStatus({ coverage: { features: {} } }), { coverage: undefined, drift: [], agentFields: [] });
  const status = m.guideStatus({ records: [] }, { coverage, drift: [{ id: 'business-rule:a', rule: 'A-1', source: 'p.html#A-1', text: 'New' }, { bad: 1 }] });
  assert.deepEqual(status.coverage, coverage);
  assert.deepEqual(status.drift, [{ id: 'business-rule:a', rule: 'A-1', source: 'p.html#A-1', text: 'New' }]);
  assert.deepEqual(status.agentFields, []);
  const plan = m.guideStatus(undefined, { inventory: {}, agent_fields: ['Agent context'], reference: { coverage, drift: [{ id: 'business-rule:b', rule: 'B-1', source: 'p.html#B-1', text: 'Now', title: 'B' }] } });
  assert.deepEqual(plan, { coverage, drift: [{ id: 'business-rule:b', rule: 'B-1', source: 'p.html#B-1', text: 'Now' }], agentFields: ['Agent context'] });
});

test('coverage counted from records matches the contract for a service that does not send it', () => {
  const r = (id, fields = {}, summary = 'Described.', links = []) => ({ id, kind: id.split(':')[0], key: id.split(':')[1], title: id, summary, fields, links, source: '', row: 0 });
  const records = [
    r('feature:a', { 'Documentation status': 'Documented' }), r('feature:b', { 'Documentation status': 'Undocumented' }, 'Not documented yet.'),
    r('business-rule:one', { 'Implemented in': 'a.cs', Tests: 'a.test.cs · works' }), r('business-rule:two'),
    r('screen:home', {}, 'Shows home.', ['business-rule:one']), r('screen:empty', {}, ''),
  ];
  const byId = new Map(records.map(x => [x.id, x]));
  const neighbors = x => [...x.links.map(id => byId.get(id)), ...records.filter(y => y.links.includes(x.id))];
  assert.deepEqual(m.countCoverage(records, neighbors), {
    features: { documented: 1, undocumented: 1 }, rules: { total: 2, implemented: 1, tested: 1 },
    screens: { total: 2, described: 1, withRules: 1 }, undocumented: ['feature:b'],
  });
});
