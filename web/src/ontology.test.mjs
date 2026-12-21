// node --test web/src/ontology.test.mjs
// Bundles ontology.ts with the shared ontology.json through the portal's own esbuild.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildSync } from '../node_modules/esbuild/lib/main.js';

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL('./ontology.ts', import.meta.url))],
  bundle: true, format: 'esm', write: false, platform: 'neutral',
});
const m = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const o = m.ontology;
const record = (id, links = [], Relations) => ({ id, kind: id.split(':')[0], links, fields: Relations ? { Relations } : {} });

test('a Relations field reads one relation per line and reports malformed lines', () => {
  const { rows, errors } = m.parseRelations('governs feature:tour\n\n  verifies business-rule:deposit  \nnot a relation');
  assert.deepEqual(rows.map(r => [r.key, r.target, r.line]), [['governs', 'feature:tour', 1], ['verifies', 'business-rule:deposit', 3]]);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 4);
});

test('checks name unknown relations, wrong kinds, unknown kinds and self links', () => {
  assert.deepEqual(m.checkRelations(o, 'business-rule:deposit', 'governs feature:tour\ncovered-by test:deposit'), []);
  const messages = m.checkRelations(o, 'business-rule:deposit', 'owns feature:tour\ngoverns test:x\nverifies business-rule:deposit\ngoverns widget:x').map(p => p.message);
  assert.equal(messages.length, 4);
  assert.match(messages[0], /not a known relation/);
  assert.match(messages[1], /cannot connect business-rule to test/);
  assert.match(messages[2], /itself/);
  assert.match(messages[3], /not a record kind/);
  // supersedes only joins records of the same kind.
  assert.equal(m.checkRelations(o, 'decision:a', 'supersedes business-rule:b').length, 1);
  assert.deepEqual(m.checkRelations(o, 'decision:a', 'supersedes decision:b'), []);
});

test('an untyped link is read as the only relation its kinds allow, otherwise relates to', () => {
  assert.deepEqual(m.infer(o, 'business-rule:deposit', 'test:deposit'), { from: 'business-rule:deposit', to: 'test:deposit', relation: 'covered-by' });
  assert.deepEqual(m.infer(o, 'test:deposit', 'business-rule:deposit'), { from: 'business-rule:deposit', to: 'test:deposit', relation: 'covered-by' });
  assert.equal(m.infer(o, 'feature:a', 'term:lease').relation, 'uses-term');
  // feature and feature allow part-of and depends-on, so the link stays untyped.
  assert.equal(m.infer(o, 'feature:a', 'feature:b').relation, 'related-to');
});

test('edges between two records prefer authored lines and read labels from either side', () => {
  const rule = record('business-rule:deposit', ['feature:tour'], 'governs feature:tour');
  const feature = record('feature:tour');
  const [authored] = m.edgesBetween(o, feature, rule);
  assert.equal(authored.origin, 'authored');
  assert.equal(authored.from, 'feature:tour');
  assert.equal(m.labelFrom(authored, 'feature:tour'), 'is governed by');
  assert.equal(m.labelFrom(authored, 'business-rule:deposit'), 'governs');

  const [inferred] = m.edgesBetween(o, record('test:t', ['business-rule:deposit']), record('business-rule:deposit'));
  assert.equal(inferred.origin, 'inferred');
  assert.equal(m.labelFrom(inferred, 'test:t'), 'verifies');

  const [link] = m.edgesBetween(o, record('feature:a', ['feature:b']), record('feature:b'));
  assert.equal(link.origin, 'link');
  assert.equal(link.label, 'relates to');
  assert.deepEqual(m.edgesBetween(o, record('feature:a'), record('feature:b')), []);
});

test('relation choices list both directions for a kind', () => {
  const keys = m.relationChoices(o, 'business-rule').map(c => c.key);
  for (const key of ['governs', 'covered-by', 'appears-on', 'decided-by', 'supersedes', 'uses-term', 'documented-by', 'related-to'])
    assert.ok(keys.includes(key), key);
  assert.ok(!keys.includes('governed-by'));
  assert.deepEqual(m.relationChoices(o, 'business-rule').find(c => c.key === 'supersedes').targets, ['business-rule']);
  assert.deepEqual(m.termList('Lease, rental agreement\ncontract'), ['Lease', 'rental agreement', 'contract']);
});
