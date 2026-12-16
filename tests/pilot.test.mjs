import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, symlinkSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { check, plan } from '../tools/pilot.mjs';

const sha = (text) => createHash('sha256').update(text).digest('hex');
const write = (path, object) => writeFileSync(path, JSON.stringify(object));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'contexture-pilot-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const snapshot = { product: 'example', id: 'synthetic', inventory: {}, tabs: [] };
  const tab = (role, rows, extra = {}) => {
    const gid = snapshot.tabs.length + 10;
    snapshot.inventory[role] = gid;
    snapshot.tabs.push({
      role,
      name: role,
      gid,
      hidden: false,
      versions: ['rev-a'],
      header: 1,
      rows,
      last_row: rows.length,
      table_end: 2,
      ...extra,
    });
  };
  tab('start', [['Do not execute this private sentinel']], { header: 0 });
  for (const [role, id] of Object.entries({
    feature: 'Feature ID',
    'business-rule': 'Rule ID',
    'architecture-rule': 'Rule ID',
    todo: 'To-do ID',
    idea: 'Future ID',
    gap: 'Gap ID',
    tag: 'Tag',
    note: 'Note ID',
    design: 'Item ID',
    'agent-rule': 'No.',
    job: 'Job ID',
  })) {
    tab(role, [
      [id, 'Authored count'],
      [role, 0],
    ]);
  }
  tab('work', [['Work ID', 'Step'], ['work', 1], null, ['work', 2]]);
  tab(
    'lists',
    [
      ['Rules', 'To-do', 'Work'],
      ['business-rule', 'todo', 'work'],
      ['architecture-rule', null, null],
    ],
    { targets: ['rules', 'todo', 'work'], hidden: true }
  );
  const source = join(dir, 'input.json'),
    path = join(dir, 'pilot.json');
  write(source, snapshot);
  const p = plan(source);
  p.scope = 'repo/local/example';
  p.sourceOnlyScope = 'repo/local/plain';
  for (const role of Object.keys(p.actors)) p.actors[role] = role;
  const artifact = (activity, actor) => {
    const id = activity.replaceAll('/', '-'),
      file = id + '.txt';
    writeFileSync(join(dir, file), activity);
    p.artifacts[id] = {
      file,
      actor,
      snapshot: p.snapshot.sha256,
      sha256: sha(activity),
      activity,
      mode: p.mode,
      scope: activity === 'source-only-product' ? p.sourceOnlyScope : p.scope,
      observedAt: '2026-01-01T00:00:00Z',
      result: 'Synthetic evidence only',
    };
    return id;
  };
  for (const work of p.workflows) {
    work.owner = artifact(work.id + '/owner', 'owner');
    work.reader = artifact(work.id + '/reader', 'reader');
    const ref = artifact(work.id + '/mapping', 'reader');
    for (const r of p.rows.filter((r) => r.locator.startsWith(work.id + '/')))
      Object.assign(r, { disposition: 'mapped', destination: r.locator, artifact: ref });
  }
  for (const check of p.checks)
    Object.assign(check, { artifact: artifact(check.name, check.role), observed: 'pass' });
  p.study.build = 'synthetic-a';
  p.study.hardware = 'fixture';
  for (const persona of ['dispatcher', 'support', 'owner', 'developer', 'qa', 'writer', 'maintainer'])
    for (let i = 0; i < 5; i++) {
      const person = persona + i;
      p.study.people.push({
        person,
        persona,
        human: true,
        unfamiliar: true,
        task: 'Fixture task',
        seconds: 3,
        unassisted: true,
        correct: true,
        mistookApprovalForRelease: false,
        wrongTurns: 0,
        recovery: 'None needed',
        seeded: ['intent', 'path', 'run'],
        artifact: artifact('participant/' + person, 'reader'),
      });
    }
  p.study.searches = Array.from({ length: 20 }, (_, n) => ({
    id: 'q' + n,
    rank: (n % 4) + 1,
    exact: n % 4 === 0,
  }));
  for (const name of ['cold-import', 'incremental-edit', 'warm-search', 'callers', 'detail', 'replay'])
    for (const ms of [100, 70, 90, 40]) p.study.timings.push({ name, ms, bytes: 1024 });
  for (const mode of ['bounded', 'full', 'none'])
    p.study.comparisons.push({
      mode,
      task: 'fixture',
      model: 'offline',
      permissions: 'none',
      tokens: 200,
      seconds: 10,
      costUsd: 0,
      regressions: 0,
      unsupportedClaims: 0,
      staleInputs: 0,
      correct: true,
      stoppedAtCandidate: true,
    });
  const verify = () => {
    write(path, p);
    return check(path);
  };
  return { dir, path, source, snapshot, p, verify };
}

test('P12.1–P12.4 complete synthetic bundle stays fixture-only, private and read-only', (t) => {
  const { source, path, p, verify } = fixture(t);
  assert.deepEqual(p.counts['WB-10'], { rows: 2, identityRows: 2, distinct: 1, outside: 1 });
  const before = readFileSync(source);
  const result = verify();
  assert.deepEqual(
    Object.values(result.gates).map((g) => g.status),
    Array(4).fill('fixture-only')
  );
  assert.equal(result.reviewable, false);
  assert.equal(result.metrics.timings.detail.ms.p95, 100);
  assert.equal(result.metrics.timings.detail.ms.p50, 70);
  const cli = spawnSync(process.execPath, ['tools/pilot.mjs', '--check', path], { encoding: 'utf8' });
  assert.equal(cli.status, 1);
  assert.doesNotMatch(cli.stdout, /private sentinel|participant\/|Synthetic evidence/);
  assert.deepEqual(before, readFileSync(source));
  p.mode = 'pilot';
  assert.equal(verify().reviewable, false, 'relabeling synthetic evidence is insufficient');
});
test('P12.1 row content, physical positions, lookup sets, exception and revision drift', (t) => {
  const { p, source, snapshot, verify } = fixture(t);
  p.rows[0].digest = p.rows[1].digest;
  p.rows[2].disposition = 'exception';
  const work = p.rows.find((r) => r.outside);
  work.outside = false;
  const at = verify().gates['P12.1'];
  assert.equal(at.status, 'incomplete');
  assert.ok(at.issues.some((v) => v.includes('WB-10')));
  snapshot.tabs.find((t) => t.role === 'lists').rows[1][0] = 'different';
  write(source, snapshot);
  assert.ok(verify().gates['P12.1'].issues.some((v) => v.includes('WB-13')));
  snapshot.tabs.at(-1).versions.push('rev-b');
  write(source, snapshot);
  assert.throws(() => plan(source), /revision changed/);
});
test('P12.4 requires measured cost and explicit unsupported-claim and stale-input counts, even at zero', (t) => {
  const { p, verify } = fixture(t);
  const trial = p.study.comparisons[0];
  assert.equal(verify().metrics.comparisons.bounded.costUsd, 0);
  for (const field of ['costUsd', 'unsupportedClaims', 'staleInputs']) {
    for (const value of [undefined, null, '0', -1, ...(field === 'costUsd' ? [] : [0.5, 2 ** 54])]) {
      trial[field] = value;
      const result = verify();
      assert.equal(result.gates['P12.4'].status, 'incomplete', field + ' must be measured');
      assert.equal(result.metrics.comparisons, undefined);
    }
    trial[field] = 0;
  }
  Object.assign(trial, { costUsd: 0.004, unsupportedClaims: 2, staleInputs: 1 });
  const { metrics } = verify();
  assert.equal(metrics.comparisons.bounded.costUsd, 0.004);
  assert.equal(metrics.comparisons.bounded.unsupportedClaims, 2);
  assert.equal(metrics.comparisons.bounded.staleInputs, 1);
});
test('P12.2–P12.3 catch missing workflow proof, role collisions, symlinks, tampering and critical disclosures', (t) => {
  const { p, dir, verify } = fixture(t);
  p.workflows.pop();
  p.sourceOnlyScope = p.scope;
  p.outstanding.push({ severity: 'critical', issue: 'Leak', owner: 'reviewer', next: 'Stop' });
  p.artifacts['clean-restore'].file = '../outside';
  symlinkSync('old-links.txt', join(dir, 'not-allowed.txt'));
  p.artifacts['old-links'].file = 'not-allowed.txt';
  writeFileSync(join(dir, 'rollback.txt'), 'altered');
  let result = verify();
  assert.ok(result.gates['P12.2'].issues.some((v) => v.includes('old-links')));
  assert.ok(result.gates['P12.2'].issues.some((v) => v.includes('clean-restore')));
  assert.ok(result.gates['P12.3'].issues.some((v) => v.includes('rollback')));
  assert.ok(result.gates['P12.3'].issues.some((v) => v.includes('high-risk')));
  p.actors.reader = p.actors.owner;
  result = verify();
  assert.ok(Object.values(result.gates).every((g) => g.issues.some((v) => v.includes('principals'))));
});
test('P12.4 reject duplicate or coached participants, unsafe interpretations and unmeasured claims', (t) => {
  const { p, verify } = fixture(t);
  p.study.people[0].person = p.study.people[1].person;
  p.study.people[1].mistookApprovalForRelease = true;
  p.study.people[2].unassisted = false;
  p.study.people[3].correct = false;
  p.study.searches[0].rank = 2;
  p.study.timings.find((v) => v.name === 'detail').ms = 2000;
  p.study.comparisons[2].model = 'other';
  const { issues } = verify().gates['P12.4'];
  for (const signal of [
    'distinct participants',
    'dangerous',
    'target for dispatcher',
    'twenty searches',
    'detail p95',
    'three agent contexts',
  ])
    assert.ok(
      issues.some((v) => v.includes(signal)),
      signal
    );
});

test('Fieldwork prepares a fresh, incomplete private study with real search results and no human evidence', async (t) => {
  const { createStudy } = await import('../examples/monorepo/scripts/pilot-study.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'fieldwork-study-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const first = createStudy(dir);
  const text = readFileSync(first, 'utf8');
  assert.notEqual(first, createStudy(dir));
  assert.equal(readFileSync(first, 'utf8'), text);
  const p = JSON.parse(text);
  assert.equal(p.mode, 'fixture');
  assert.equal(p.study.people.length, 35);
  assert.equal(new Set(p.study.people.map((row) => row.person)).size, 35);
  assert.ok(
    p.study.people.every(
      (row) => row.human === null && row.seconds === null && row.correct === null && !row.artifact
    )
  );
  const result = check(first);
  assert.equal(result.reviewable, false);
  assert.equal(result.metrics.searchHits, 20);
  assert.equal(result.metrics.personas.owner.total, 0);
  assert.ok(Object.values(result.gates).every((g) => g.status === 'incomplete'));
});

test('study metrics count supported observations, wrong turns and detections even for unsafe outcomes', (t) => {
  const { p, verify } = fixture(t);
  Object.assign(p.study.people[0], { wrongTurns: 3, seeded: ['path'], mistookApprovalForRelease: true });
  p.study.people[1].artifact = '';
  const result = verify();
  const counts = result.metrics.personas.dispatcher;
  assert.equal(counts.total, 4);
  assert.equal(counts.successful, 3);
  assert.equal(counts.mistookApprovalForRelease, 1);
  assert.equal(counts.wrongTurns, 3);
  assert.deepEqual(counts.detected, { intent: 3, path: 4, run: 3 });
  assert.equal(result.gates['P12.4'].status, 'incomplete');
});
