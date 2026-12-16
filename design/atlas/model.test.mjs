import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  buildLibrary,
  resolveLibrary,
  northProjection,
  isFD,
  ruleEvidence,
  documentWarnings,
} from './model.mjs';

const read = (name) => JSON.parse(readFileSync(new URL('./' + name + '.json', import.meta.url), 'utf8'));
const data = { ...read('workspace'), scale: read('scale'), library: read('library') };
const model = buildLibrary(data);
const resolve = (edits = {}) => resolveLibrary(model, { edits, decisions: {} });
const base = resolve();

test('Every seed has a unique id and a valid scope and resolves all linked records', () => {
  assert.equal(model.seed.length, base.byId.size);
  for (const entry of model.seed) {
    assert.ok(
      base.perFeature.get(entry.scope)?.some((r) => r.id === entry.id),
      entry.id,
    );
    if (entry.rule) assert.equal(base.byId.get(entry.rule)?.kind, 'Rule', entry.id);
    for (const [kind, value] of entry.blocks || []) {
      if (kind === 'Rule' || kind === 'Test') assert.equal(base.byId.get(value)?.kind, kind, value);
    }
    if (entry.kind === 'Test') {
      assert.ok(entry.given && entry.when && entry.body, entry.id);
      if (['Passed', 'Failed'].includes(entry.status))
        assert.ok(entry.assertion && entry.run && entry.commit, entry.id);
      if (entry.status === 'Gap') assert.ok(!entry.assertion && !entry.run, entry.id);
    }
  }
});

test('Scale workload supports area, component and feature navigation', () => {
  assert.equal(model.features.length, 300);
  assert.equal(new Set(model.features.map((f) => f.area)).size, 15);
  assert.equal(base.current.filter((r) => isFD(r.scope) && r.kind === 'Rule').length, 3300);
  for (const f of model.features) {
    assert.equal(
      base.perFeature.get(f.id).filter((r) => r.kind === 'Rule').length,
      data.scale.ruleCounts[(Number(f.id.substring(1)) - 1) % 20],
    );
    for (const index of f.parts) assert.ok(model.parts[index]);
  }
  const callers = model.features.filter((f) => f.parts.includes(0));
  assert.equal(callers.length, 52);
  assert.ok(callers.find((f) => f.id === 'F144'));
  assert.ok(base.byId.get('F144-007').body.includes('verified billing contact'));
  assert.notEqual(base.byId.get('SV-007').body, base.byId.get('F002-007').body);
});

test('Area and product notes are visible only in the chosen scope', () => {
  const note = { id: 'one', kind: 'Agent note', scope: 'fd:Service scheduling' };
  const product = { id: 'two', kind: 'To-do', scope: 'fd' };
  const { perFeature } = resolve({ one: note, two: product });
  assert.equal([...perFeature.values()].filter((rs) => rs.includes(note)).length, 20);
  assert.equal([...perFeature.values()].filter((rs) => rs.includes(product)).length, 300);
});

test('Changed or deleted rules flag dependent evidence while the original run stays intact', () => {
  const rule = base.byId.get('SV-011');
  const altered = resolve({ 'SV-011': { ...rule, body: 'Edited locally' } });
  assert.equal(altered.byId.get('CASE-003').needsReview, 'Rule wording changed');
  assert.equal(altered.byId.get('CASE-003').status, 'Failed');
  assert.deepEqual(
    altered.byId.get('CASE-003').checks.map((c) => c[1]),
    ['Passed', 'Failed', 'Unchecked'],
  );
  const removed = resolve({ 'SV-011': { ...rule, deleted: true } });
  assert.ok(!removed.perFeature.get('F001').some((r) => r.id === rule.id));
  assert.equal(removed.byId.get('CASE-003').needsReview, 'Linked rule removed');
  assert.ok(!base.byId.get('CASE-003').needsReview);
});

test('Northstar changes project to every affected operation without modifying the seed', () => {
  const rule = base.byId.get('R-42');
  const fresh = northProjection(data, base);
  assert.equal(fresh.ops.filter((o) => o.rules.includes(rule.id)).length, 2);
  const next = northProjection(data, resolve({ [rule.id]: { ...rule, deleted: true } }));
  assert.ok(!next.ops.some((o) => o.rules.includes(rule.id)));
  assert.ok(next.tests.find((r) => r.id === 'T-03').needsReview);
  const deleted = northProjection(data, resolve({ 'T-03': { ...base.byId.get('T-03'), deleted: true } }));
  assert.ok(!deleted.issues.some((r) => r.test === 'T-03'));
});

test('Approval and assertion state remain independent across linked records', () => {
  assert.equal(base.byId.get('SV-011').status, 'Approved');
  assert.equal(ruleEvidence(base, 'SV-011').label, 'Failing');
  assert.equal(ruleEvidence(base, 'SV-007').label, 'Partial');
  assert.equal(ruleEvidence(base, 'SV-001').label, 'Untested');
  assert.ok(
    documentWarnings(base, base.byId.get('DOC-004')).some(
      (w) => w.test === 'CASE-003' && w.label === 'Failing',
    ),
  );
  const changed = resolve({ 'CASE-003': { ...base.byId.get('CASE-003'), deleted: true } });
  assert.equal(ruleEvidence(changed, 'SV-011').label, 'Untested');
  assert.ok(documentWarnings(changed, changed.byId.get('DOC-004')).some((w) => w.label === 'Link unavailable'));
});

test('The recorded examples retain the exact previous content for history', () => {
  for (const { before, after } of model.history) {
    assert.equal(before.id, after.id);
    assert.ok(after.version > before.version);
    assert.equal(base.byId.get(after.id).version, after.version);
  }
});
