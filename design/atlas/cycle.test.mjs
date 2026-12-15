import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { buildLibrary, resolveLibrary, ruleEvidence, documentWarnings } from './model.mjs';
import { initialCycle, transition, suiteFor, buildOf, releaseChanges } from './cycle.mjs';
const read = (name) => JSON.parse(readFileSync(new URL('./' + name + '.json', import.meta.url), 'utf8'));
const w = read('workflow'),
  d = { ...read('workspace'), scale: read('scale'), library: read('library') },
  model = buildLibrary(d);
const advance = (c, ...types) => types.reduce((prev, name) => transition(w, prev, name, 'sample'), c);
const start = initialCycle(),
  draft = advance(start, 'report', 'confirm', 'generate');
const pass = advance(draft, 'test', 'replay', 'review');
const approved = advance(pass, 'engineer', 'qa', 'release');
const released = advance(approved, 'ship');

test('A shared policy experiment blocks approval until the worker fix is replayed', () => {
  const failed = advance(draft, 'switch', 'test', 'replay', 'review', 'engineer', 'qa', 'release', 'ship');
  assert.deepEqual(failed.run.failures, ['CASE-005', 'CASE-F144']);
  assert.equal(failed.stage, 3);
  const retried = advance(failed, 'switch', 'test', 'replay', 'review');
  assert.equal(retried.stage, 4);
  assert.equal(retried.runs.length, 2);
  assert.ok(retried.run.passed);
  assert.equal(retried.runs[1].passed, false);
});

test('No release until the owner, engineer, QA lead and replay all agree', () => {
  const hold = advance(start, 'report', 'hold', 'generate');
  assert.equal(hold.stage, 1);
  assert.ok(hold.hold);
  for (const state of [
    start,
    draft,
    advance(draft, 'test', 'review'),
    pass,
    advance(pass, 'engineer'),
    advance(pass, 'qa'),
  ]) {
    assert.ok(!advance(state, 'release', 'ship').released);
  }
  assert.ok(released.released);
  assert.ok(advance(released, 'verify').verified);
});

test('A changed base invalidates candidate evidence and both technical approvals', () => {
  const moved = advance(approved, 'expire', 'generate', 'ship');
  assert.equal(moved.stage, 2);
  assert.ok(moved.stale && !moved.run && !moved.qa && !moved.engineer && !moved.proposal);
  assert.equal(buildOf(w, moved), w.moved);
  const next = advance(moved, 'refresh', 'generate', 'test', 'replay');
  assert.equal(next.run.base, w.moved);
  assert.ok(next.run.attempt > approved.run.attempt);
});
test('Engineering feedback adds a new check and requires a new test run', () => {
  const revised = advance(pass, 'engineer', 'qa', 'revise', 'generate', 'test');
  assert.ok(!revised.run && !revised.qa && !revised.engineer);
  assert.equal(suiteFor(w, revised).length, 6);
  assert.equal(advance(revised, 'replay').run.total, 6);
});
test('A verified release updates only linked demo facts and preserves both the failure and unrelated gaps', () => {
  const events = releaseChanges(w, released, model, {});
  const after = resolveLibrary(model, {
    cycle: { updates: Object.fromEntries(events.map((e) => [e.after.id, e.after])) },
    edits: {},
    decisions: {},
  });
  assert.equal(ruleEvidence(after, w.rule).label, 'Tests passed');
  assert.equal(after.byId.get(w.work).status, 'Done');
  assert.equal(after.byId.get(w.rule).version, model.byId.get(w.rule).version);
  assert.equal(after.byId.get('NOTE-002').commit, w.revision);
  assert.equal(after.byId.get('CASE-004').status, 'Gap');
  assert.equal(after.byId.get('CASE-005').status, 'Passed');
  assert.ok(!documentWarnings(after, after.byId.get('DOC-004')).some((w) => w.label === 'Failing'));
  assert.equal(events.find((e) => e.after.id === w.test).before.run, w.run);
  assert.equal(model.byId.get(w.test).status, 'Failed');
  const local = releaseChanges(w, released, model, { 'DOC-004': { title: 'My changes' } });
  assert.ok(!local.find((e) => e.after.id === 'DOC-004'));
});
