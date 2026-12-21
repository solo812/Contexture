// node --test web/src/navigation.test.mjs
// Bundles navigation.ts with the context index through the portal's own esbuild.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from '../node_modules/esbuild/lib/main.js';

const web = fileURLToPath(new URL('..', import.meta.url));
const { outputFiles } = buildSync({
  stdin: { contents: 'export * from "./src/navigation.ts"; export {buildIndex} from "./src/context-model.ts";', resolveDir: web, loader: 'ts' },
  bundle: true, format: 'esm', write: false, platform: 'neutral',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

const r = (id, links = [], fields = {}, extra = {}) => ({ id, kind: id.split(':')[0], key: id.split(':')[1], title: id.split(':')[1], summary: '', links, fields, ...extra });
// Two screens. "cart" shows an operation whose rules come through two features and one operation-only rule;
// "help" shows a feature directly and has one directly governed rule. Two features depend on each other.
const records = [
  r('screen:cart', ['operation:checkout', 'business-rule:direct'], { Relations: 'shows operation:checkout\ngoverned-by business-rule:direct' }),
  r('screen:help', ['feature:faq'], { Relations: 'shows feature:faq' }),
  r('operation:checkout', ['feature:pay', 'feature:ship', 'business-rule:pay-1', 'business-rule:ship-1', 'business-rule:op-only'],
    { Relations: 'has-feature feature:pay\nhas-feature feature:ship\ngoverned-by business-rule:pay-1\ngoverned-by business-rule:ship-1\ngoverned-by business-rule:op-only' }),
  r('feature:pay', ['business-rule:pay-1', 'business-rule:pay-2', 'feature:ship', 'test:pay-1'],
    { Relations: 'governed-by business-rule:pay-1\ngoverned-by business-rule:pay-2\ndepends-on feature:ship\ncovered-by test:pay-1' }),
  r('feature:ship', ['business-rule:ship-1', 'feature:pay'], { Relations: 'governed-by business-rule:ship-1\ndepends-on feature:pay' }),
  r('feature:faq', ['business-rule:faq-1'], { Relations: 'governed-by business-rule:faq-1' }),
  r('business-rule:pay-1', ['test:pay-1', 'test:gen-pay-1', 'test:pay-1-copy', 'term:charge'], { Relations: 'covered-by test:pay-1\ncovered-by test:gen-pay-1\ncovered-by test:pay-1-copy\nuses-term term:charge' }),
  r('test:pay-1-copy', [], {}, { title: 'pay-1' }),
  // Direct screen links written from the rule's side.
  r('business-rule:shown', ['screen:help'], { Relations: 'appears-on screen:help' }),
  r('business-rule:names-screen', ['screen:help'], { Relations: 'governs screen:help' }),
  r('business-rule:pay-2'), r('business-rule:ship-1'), r('business-rule:op-only'), r('business-rule:direct'), r('business-rule:faq-1', ['term:charge'], { Relations: 'uses-term term:charge' }),
  r('test:pay-1'), r('test:gen-pay-1', [], {}, { title: 'pay-1', generated: true }),
  r('term:charge', [], { Avoid: 'fee', Aliases: 'payment' }),
  r('term:refund', ['term:charge'], { Relations: 'broader term:charge' }),
];
const index = m.buildIndex({ records, source: 'test', revision: '1' });
const g = id => index.byId.get(id);
const ids = list => list.map(x => (x.record ?? x).id);

test('a screen lists its tasks and the union of operation, feature and direct rules', () => {
  const a = m.screenAnswer(index, g('screen:cart'));
  assert.deepEqual(ids(a.tasks.map(t => t.operation)), ['operation:checkout']);
  // pay-2 governs feature pay but not this task, so the task does not list it.
  assert.deepEqual(a.tasks[0].features.map(f => [f.feature.id, ids(f.rules)]), [['feature:pay', ['business-rule:pay-1']], ['feature:ship', ['business-rule:ship-1']]]);
  assert.deepEqual(ids(a.tasks[0].rules), ['business-rule:op-only']);
  assert.deepEqual(ids(a.rules), ['business-rule:direct', 'business-rule:op-only', 'business-rule:pay-1', 'business-rule:ship-1']);
  assert.deepEqual(a.rules.find(x => x.record.id === 'business-rule:direct').via, [[]]);
  const help = m.screenAnswer(index, g('screen:help'));
  assert.deepEqual(help.features.map(f => [f.feature.id, ids(f.rules)]), [['feature:faq', ['business-rule:faq-1']]]);
  assert.deepEqual(ids(help.rules), ['business-rule:faq-1', 'business-rule:names-screen', 'business-rule:shown'], 'links written from the rule side count');
});

test('a rule reaches its screens through each record it governs, and says which', () => {
  const screens = m.screensOf(index, g('business-rule:pay-1'));
  assert.deepEqual(ids(screens), ['screen:cart']);
  assert.deepEqual(screens[0].via.map(p => ids(p)), [['operation:checkout']]);
  assert.equal(m.viaText(screens[0].via), 'via checkout');
  assert.deepEqual(ids(m.screensOf(index, g('business-rule:faq-1'))), ['screen:help']);
  assert.deepEqual(m.screensOf(index, g('business-rule:pay-2')), [], 'feature pay appears on no screen by itself');
  assert.deepEqual(ids(m.screensOf(index, g('business-rule:shown'))), ['screen:help']);
  assert.deepEqual(ids(m.screensOf(index, g('business-rule:names-screen'))), ['screen:help']);
  assert.deepEqual(ids(m.screensOf(index, g('business-rule:direct'))), ['screen:cart'], 'a screen that names the rule');
});

test('mutual dependencies keep both directions', () => {
  const labels = m.connections(index, g('feature:pay')).filter(c => c.edge.relation === 'depends-on').map(c => c.label).sort();
  assert.deepEqual(labels, ['depends on', 'is needed by']);
});

test('authored tests and source analysis are told apart and counted once', () => {
  const v = m.verification(index, g('business-rule:pay-1'));
  assert.deepEqual(ids(v.authored), ['test:pay-1', 'test:pay-1-copy']);
  assert.deepEqual(ids(v.analysis), ['test:gen-pay-1']);
  assert.equal(m.testCount(index, g('business-rule:pay-1')), 2, 'two authored tests with one title stay two; the analysis of that check adds none');
  const feature = m.verification(index, g('feature:pay'));
  assert.deepEqual(ids(feature.authored), ['test:pay-1']);
  assert.deepEqual(ids(feature.throughRules), ['test:pay-1-copy'], 'a direct test is not repeated, and an analysis of a listed check is not a further test');
});

test('terms reach features, operations and screens, and search suggests the preferred word', () => {
  const u = m.termUsage(index, g('term:charge'));
  assert.deepEqual(ids(u.uses), ['business-rule:faq-1', 'business-rule:pay-1']);
  assert.deepEqual(ids(u.features), ['feature:faq', 'feature:pay']);
  assert.deepEqual(ids(u.operations), ['operation:checkout']);
  assert.deepEqual(ids(u.screens), ['screen:cart', 'screen:help']);
  assert.deepEqual(ids(u.narrower), ['term:refund']);
  assert.deepEqual(ids(m.termsOf(index, g('feature:pay'))), ['term:charge']);
  assert.equal(m.preferredTerm(index, 'fees')?.term.id, 'term:charge');
  assert.equal(m.preferredTerm(index, 'fees')?.avoided, true);
  assert.equal(m.preferredTerm(index, 'payment')?.avoided, false);
  assert.equal(m.preferredTerm(index, 'fe'), undefined);
});

test('older explorer record links open the matching part of the record page', async () => {
  const { outputFiles: routes } = buildSync({
    stdin: { contents: 'export {recordFromExplorer} from "./src/routes.ts";', resolveDir: web, loader: 'ts' },
    bundle: true, format: 'esm', write: false, platform: 'neutral', external: ['react'],
  });
  const code = routes[0].text.replace(/^import .* from "react";$/m, 'const useEffect = () => {}, useState = v => [v, () => {}];');
  const { recordFromExplorer } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const sectionOf = kind => ({ feature: 'features', operation: 'operations', test: 'tests', 'business-rule': 'business-rules' })[kind];
  const at = changes => recordFromExplorer({ view: 'atlas', section: 'features', ...changes }, sectionOf);
  assert.deepEqual(pick(at({ id: 'feature:tour', only: 'tests' })), { view: 'guide', section: 'features', id: 'feature:tour', part: 'verification' });
  assert.deepEqual(pick(at({ section: 'operations', id: 'operation:refund', path: 'held', step: 3 })),
    { view: 'guide', section: 'operations', id: 'operation:refund', part: 'implementation', path: 'held', step: 3 });
  assert.equal(at({ id: 'feature:tour' }).part, undefined);
  assert.equal(at({ id: 'feature:tour', only: 'rules' }).part, 'related');
  // A rule's History link opens the rule's own history, with approvals and lock changes.
  const rule = at({ section: 'rules', id: 'business-rule:tour-01', only: 'history' });
  assert.equal(rule.ruleHistory, true);
  assert.equal(rule.part, undefined);
  // Tools keep their own destination, and an id there means something inside the tool.
  for (const section of ['coverage', 'cases', 'studio', 'tasks', 'guides', 'indexing']) assert.equal(at({ section, id: 'test:tour-01' }), undefined);
  // Records with no guide section, such as shared code, stay on their investigation page.
  assert.equal(at({ section: 'shared', id: 'component:policy' }), undefined);
  assert.equal(recordFromExplorer({ view: 'guide', section: 'features', id: 'feature:tour' }, sectionOf), undefined);
});

function pick(route) {
  return Object.fromEntries(Object.entries(route).filter(([, value]) => value !== undefined));
}
