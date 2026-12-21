import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { entry } from '../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';

const binary = resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture');
const [owner, agent, customer, runner] = Array.from({ length: 4 }, () => randomBytes(32).toString('hex'));
const product = 'demo/local/studio';
const statePath = (root) =>
  join(
    root,
    'state',
    createHash('sha256')
      .update('/api/v1/workspaces/' + product)
      .digest('hex'),
  );
async function host(t) {
  const root = mkdtempSync(join(tmpdir(), 'studio-')),
    data = join(root, 'contexture');
  const file = (path, value) => writeFileSync(path, JSON.stringify(value));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(data);
  file(join(data, 'manifest.json'), { format: 'contexture/1', repo: 'demo', products: ['studio', 'other'] });
  for (const name of ['studio', 'other']) {
    const dir = join(data, 'products', name);
    mkdirSync(join(dir, 'features'), { recursive: true });
    file(join(dir, 'index.json'), { source: 'Fixture', revision: 'synthetic-a' });
    for (const layer of ['frontend', 'backend', 'documentation']) file(join(dir, layer + '.json'), []);
    file(join(dir, 'tests.json'), [{ path: 'visit.test.js', digest: 'a'.repeat(64) }]);
    file(
      join(dir, 'features', 'visit.json'),
      entry('feature', 'visit', 'Visit ' + name, 'Schedule a visit', [], { 'Business area': 'Service' }),
    );
  }
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  const child = spawn(binary, ['serve', '--bind', '127.0.0.1:' + port], {
    cwd: root,
    env: {
      CONTEXTURE_DATA_DIR: data,
      CONTEXTURE_STATE_DIR: join(root, 'state'),
      CONTEXTURE_WORKTREE: 'local',
      CONTEXTURE_UI_DIR: resolve('web/dist'),
      CONTEXTURE_OWNER_TOKEN: owner,
      CONTEXTURE_AGENT_TOKEN: agent,
      CONTEXTURE_CUSTOMER_TOKEN: customer,
      CONTEXTURE_CUSTOMER_SCOPE: product,
      CONTEXTURE_CASE_SCOPE: product,
      CONTEXTURE_RUNNER_TOKEN: runner,
    },
  });
  t.after(async () => {
    if (child.exitCode === null && !child.signalCode) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
  });
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(base + '/health/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(25);
  }
  const call = async (path = '', body, credential = owner, expected = 200, scope = product) => {
    const url = path.startsWith('/api/') ? path : '/api/v1/workspaces/' + scope + '/context/studio' + path;
    const res = await fetch(base + url, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + credential, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    assert.equal(res.status, expected, path + ' ' + text.slice(0, 350));
    return JSON.parse(text);
  };
  const get = async (id) => (await call('?id=' + encodeURIComponent(id))).detail;
  const change = async (id, fields = {}, action = 'save', extra = {}) => {
    const { base } = await call();
    const rows = (await call('/api/v1/workspaces/' + product + '/context')).records;
    const version = rows.find((r) => r.id === id)?.version || 0;
    return { id, base, version, request_id: randomUUID(), reason: 'Fixture review', action, fields, ...extra };
  };
  const confirm = async (c) => ({ ...c, confirm: (await call('', c)).preview, decision: 'accept' });
  const save = async (...args) => call('', await confirm(await change(...args)));
  const publicRead = (q = {}) => call('/api/v1/customer/knowledge', q, customer);
  return {
    base,
    root,
    call,
    save,
    get,
    change,
    confirm,
    publicRead,
    drift: () => file(join(data, 'products/studio/tests.json'), [{ path: 'visit.test.js', digest: 'b'.repeat(64) }]),
  };
}

const rule = 'business-rule:SV-011',
  feature = 'feature:visit',
  scenario = 'test:CASE-003';
const policy = {
  Title: 'Missing contact',
  'Canonical text': 'Do not send.',
  Authority: 'Policy owner',
  Rationale: 'No contact.',
  Scope: '@area:Service',
};
const fields = {
  Title: 'No contact',
  Description: 'Save without email',
  Given: 'A billing address only',
  When: 'A visit is saved',
  'Related records': rule,
  Criteria: JSON.stringify([
    {
      key: 'saved',
      then: 'Visit saved',
      level: 'Integration',
      setup: 'Visit fixture',
      assertion: 'assert(saved)',
      path: 'visit.test.js',
      line: 1,
      end: 1,
    },
    {
      key: 'queue',
      then: 'No email',
      level: 'Unit',
      setup: 'Fake queue',
      assertion: 'assert(empty)',
      path: 'visit.test.js',
      line: 2,
      end: 2,
    },
    { key: 'warning', then: 'Warning visible', level: 'Browser', path: 'visit.test.js' },
  ]),
};
test('P03.1–P03.4 scoped preflight, role checks, competing saves, recoverable versions, promotion and note limits', async (t) => {
  const { call, save, get, change, confirm } = await host(t);
  const original = await get(feature);
  assert.equal(original.record.source, 'Repository');
  const create = await change(rule, policy);
  await call('', create, agent, 403);
  const preview = await call('', create);
  assert.deepEqual(
    preview.affected.map((r) => r.id),
    [feature],
  );
  const apply = { ...create, confirm: preview.preview, decision: 'accept' };
  await call('', apply, agent, 403);
  await call('', { ...apply, reason: 'Edited after preview' }, owner, 409);
  const ok = await call('', apply);
  assert.deepEqual(await call('', apply), ok);
  await call('?id=' + rule, undefined, agent, 404, 'demo/local/other');
  const decision = await confirm(await change(rule, { 'Canonical text': 'Unreviewed' }));
  await call('', { ...decision, decision: 'defer', review_reason: 'Needs a decision' });
  assert.equal((await get(rule)).record.version, 1);
  const c1 = await confirm(await change(rule, { Title: 'First' })),
    c2 = await confirm(await change(rule, { Title: 'Second' }));
  await call('', c1);
  await call('', c2, owner, 409);
  await save(rule, {}, 'retire');
  await save(rule, {}, 'restore', { restore: 1 });
  const restored = (await get(rule)).record;
  assert.equal(restored.version, 4);
  assert.equal(restored.title, policy.Title);
  assert.equal(restored.history[0].actor, 'Local owner');
  await save('idea:receipts', { Title: 'Receipts', Description: 'Add receipts' });
  await save('idea:receipts', {}, 'promote');
  await call('', await change('idea:receipts', {}, 'promote'), owner, 409);
  assert.deepEqual((await get('todo:receipts')).record.links, ['idea:receipts']);
  const note = {
    Title: 'Check',
    Description: 'Review',
    Type: 'Reminder',
    Scope: feature,
    Origin: 'Fixture',
    Revision: 'old',
    Freshness: 'Current',
    'Last verified': '2026-12-13',
  };
  for (let i = 0; i < 7; i++) await save('note:n' + i, note);
  await call('', await change('note:extra', note), owner, 409);
  assert.equal((await get('note:n1')).stale, true);
  await save('agent-skill:review', {
    Title: 'Review',
    Description: 'Review a plan',
    'Source path': 'skills/review/SKILL.md',
    Lifecycle: 'Draft',
  });
  const job = {
    Title: 'Review changes',
    Description: 'Review prior decisions',
    Schedule: '0 9 * * 1',
    'Time zone': 'America/Chicago',
    Enabled: 'No',
    Provider: 'fixture',
    'External ID': 'review-01',
  };
  await call('', await change('job:review', { ...job, 'External ID': '' }), owner, 422);
  await save('job:review', job);
  assert.equal((await get('job:review')).record.fields.Enabled, 'No');
  await save('agent-skill:review', {}, 'delete');
  assert.equal((await get('agent-skill:review')).record.fields.Lifecycle, 'Deleted');
});
test('P04.1–P04.4 runner identity, partial outcomes, conflicts, stale and replay', async (t) => {
  const { call, save, get, drift } = await host(t);
  await save(rule, policy);
  await save(scenario, fields);
  const { fingerprint, revision } = await call();
  const run = {
    id: '8241',
    test: scenario,
    version: 1,
    revision,
    fingerprint,
    suite: 'Visit',
    input: 'fixture-a',
    environment: 'local',
    observed_at: new Date(Date.now() - 60000).toISOString(),
    evidence: 'receipt-8241',
    results: [
      { criterion: 'saved', actual: 'Saved', status: 'passed' },
      { criterion: 'queue', actual: 'Message queued', status: 'failed' },
    ],
  };
  await call('/runs', run, owner, 401);
  await call('/runs', run, runner, 401, 'demo/local/other');
  await call('/runs', { ...run, observed_at: '2999-01-01T00:00:00Z' }, runner, 422);
  await call('/runs', { ...run, revision: 'wrong' }, runner, 409);
  await call('/runs', { ...run, results: [{ criterion: 'warning', actual: 'Seen', status: 'passed' }] }, runner, 422);
  const proof = await call('/runs', run, runner);
  assert.deepEqual(await call('/runs', run, runner), proof);
  for (const id of [scenario, rule, feature])
    assert.deepEqual(
      (await get(id)).evidence.map((o) => o.status),
      ['passed', 'failed', 'missing'],
    );
  const list = await call('?kind=test&status=failed');
  assert.deepEqual(list.counts, { passed: 1, failed: 1, missing: 1 });
  assert.deepEqual(list.rules, { total: 1, mapped: 1 });
  assert.equal(list.total, 1);
  await call(
    '/runs',
    {
      ...run,
      id: '8242',
      results: [
        { criterion: 'saved', actual: 'Timeout', status: 'skipped' },
        { criterion: 'queue', actual: 'Empty', status: 'passed' },
      ],
    },
    runner,
  );
  assert.deepEqual(
    (await get(scenario)).evidence.map((o) => o.status),
    ['conflict', 'conflict', 'missing'],
  );
  drift();
  assert.equal((await get(scenario)).evidence[1].status, 'stale');
  await save(scenario, { Description: 'Changed expected result' });
  await save(scenario, {}, 'retire');
  assert.deepEqual((await get(rule)).evidence, []);
  assert.equal((await get(scenario)).runs.length, 2);
  assert.deepEqual((await call('?kind=test')).rules, { total: 1, mapped: 0 });
  await save(scenario, {}, 'restore', { restore: 1 });
  const result = await get(scenario);
  assert.equal(result.runs.length, 2);
  assert.equal(result.evidence[1].status, 'stale');
  assert.equal(result.evidence[1].last_failure, '8241');
  assert.deepEqual((await call('?kind=test')).rules, { total: 1, mapped: 0 });
});

async function report(call, status, id) {
  const { revision, fingerprint } = await call();
  return call(
    '/runs',
    {
      revision,
      fingerprint,
      id,
      test: scenario,
      version: 1,
      suite: 'Visit',
      input: 'fixture-a',
      environment: 'local',
      observed_at: new Date(Date.now() - 60000).toISOString(),
      evidence: 'receipt-' + id,
      results: [{ criterion: 'saved', actual: 'Observed ' + status, status }],
    },
    runner,
  );
}

test('P04 separate draft, unrelated and per-rule assertion mappings in the same case', async (t) => {
  const { call, save, get, change } = await host(t);
  const other = 'business-rule:SV-012',
    warning = 'test:CASE-004';
  await save(rule, policy);
  await save(other, { ...policy, Title: 'Warning' });
  await save('test:draft', { ...fields, Lifecycle: 'Draft' });
  assert.deepEqual((await get(rule)).evidence, []);
  assert.equal((await call('?kind=test')).total, 0);
  const [saved, , unchecked] = JSON.parse(fields.Criteria);
  const mapped = { ...saved, rule };
  await call(
    '',
    await change(scenario, { ...fields, Criteria: JSON.stringify([{ ...saved, rule: other }]) }),
    owner,
    422,
  );
  await save(scenario, { ...fields, 'Related records': rule + '\n' + other, Criteria: JSON.stringify([mapped]) });
  await save(warning, { ...fields, Title: 'Warning', 'Related records': other, Criteria: JSON.stringify([unchecked]) });
  await report(call, 'passed', 'mapped');
  assert.deepEqual(
    (await get(rule)).evidence.map((o) => [o.id, o.status]),
    [[scenario, 'passed']],
  );
  assert.deepEqual(
    (await get(other)).evidence.map((o) => [o.id, o.status]),
    [[warning, 'missing']],
  );
  const coverage = await call('?kind=test');
  assert.deepEqual(coverage.rules, { total: 2, mapped: 1 });
  assert.deepEqual(coverage.counts, { passed: 1, missing: 1 });
  assert.deepEqual((await call('?kind=test&target=' + other)).counts, { missing: 1 });
  await save(scenario, { Criteria: JSON.stringify([saved]) });
  assert.deepEqual((await call('?kind=test')).rules, { total: 2, mapped: 0 });
});

test('P05.1–P05.4 authored blocks, linked warnings, approved customer copy, withdrawals and hostile input', async (t) => {
  const { call, save, get, change, publicRead } = await host(t);
  await save(rule, policy);
  const id = 'document:visit',
    release = {
      key: 'visits',
      title: 'Visits',
      summary: 'Save the visit for follow-up.',
      production_evidence: 'private-release',
    };
  const blocks = [
    { kind: 'heading', text: 'Private title' },
    { kind: 'text', text: 'Internal text' },
    { kind: 'checklist', text: 'One\nTwo' },
    { kind: 'code', text: 'private source' },
    { kind: 'mermaid', text: 'flowchart TD\n A --> B' },
    { kind: 'rule', text: rule },
  ];
  await save(id, {
    Title: 'Visit guide',
    Description: 'Private draft',
    Audience: 'Developers',
    Owner: 'Editor',
    'Related records': rule,
    Blocks: JSON.stringify(blocks),
  });
  assert.deepEqual(JSON.parse((await get(id)).record.fields.Blocks), blocks);
  await call(
    '',
    await change(id, {
      Blocks: JSON.stringify([{ kind: 'mermaid', text: 'flowchart TD\n click A "javascript:alert(1)"' }]),
    }),
    owner,
    422,
  );
  await call(
    '',
    await change(id, {}, 'publish', { release: { ...release, title: '<script>unsafe</script>' } }),
    owner,
    422,
  );
  for (const patch of [{ summary: 'See TODO-003.' }, { title: 'Worker.cs' }, { key: 'case-004' }])
    await call('', await change(id, {}, 'publish', { release: { ...release, ...patch } }), owner, 422);
  await save(id, {}, 'publish', { release });
  const expected = {
    records: [{ key: 'visits', title: 'Visits', summary: release.summary, product: 'studio', related: [] }],
  };
  assert.doesNotMatch(JSON.stringify(await publicRead()), /private|internal|SV-011|flowchart|document:|<script>/i);
  assert.deepEqual(await publicRead(), expected);
  await save(id, { Title: 'Second draft', 'Related records': '', Blocks: JSON.stringify(blocks.slice(0, 2)) });
  const prior = await get(id);
  assert.deepEqual(prior.linked, []);
  assert.equal(prior.publication.record.title, 'Visit guide');
  assert.equal(prior.publication.linked[0].summary, policy['Canonical text']);
  assert.deepEqual(await publicRead({ key: 'visits' }), expected);
  await save(rule, { 'Canonical text': 'Flag for follow-up.' });
  const changed = await get(id);
  assert.equal(changed.publication.outdated, true);
  assert.deepEqual(changed.publication.linked, prior.publication.linked);
  assert.deepEqual(await publicRead(), { records: [] });
  await save(id, { 'Related records': rule, Blocks: JSON.stringify(blocks) });
  assert.equal((await get(id)).stale, false);
  await save(id, {}, 'restore', { restore: 1 });
  assert.equal((await get(id)).stale, true);
  await call('', await change(id, {}, 'publish', { release }), owner, 409);
  await save(id, {}, 'withdraw');
  assert.equal((await get(id)).publication, null);
});

test('P05 removing failed evidence never silently republishes an approved claim', async (t) => {
  const { root, call, save, get, publicRead } = await host(t);
  const id = 'document:visits';
  const release = { key: 'visits', title: 'Visits', summary: 'Save the visit.', production_evidence: 'verified' };
  await save(rule, policy);
  await save(id, {
    Title: 'Visit guide',
    Description: 'Internal draft',
    Audience: 'Stakeholders',
    Owner: 'Editor',
    'Related records': rule,
    Blocks: JSON.stringify([{ kind: 'rule', text: rule }]),
  });
  await save(id, {}, 'publish', { release });
  assert.equal((await publicRead()).records.length, 1);
  await save(scenario, { ...fields, Criteria: JSON.stringify(JSON.parse(fields.Criteria).slice(0, 1)) });
  assert.deepEqual(await publicRead(), { records: [] });
  await report(call, 'passed', 'pass');
  assert.deepEqual(await publicRead(), { records: [] });
  await save(id, {}, 'publish', { release });
  assert.equal((await publicRead()).records.length, 1);
  await report(call, 'failed', 'fail');
  assert.deepEqual(await publicRead(), { records: [] });
  await save(scenario, {}, 'retire');
  const prior = (await get(id)).publication;
  assert.equal(prior.outdated, true);
  assert.equal(prior.customer, false);
  assert.equal(prior.linked[0].evidence[0].status, 'passed');
  assert.deepEqual(await publicRead(), { records: [] });
  await save(id, { 'Related records': '', Blocks: JSON.stringify([{ kind: 'text', text: 'Standalone' }]) });
  await save(id, {}, 'publish', { release });
  assert.equal((await publicRead()).records.length, 1);
  const file = join(statePath(root), 'private.json');
  const state = JSON.parse(readFileSync(file));
  delete state.studio.guides[id].proof;
  writeFileSync(file, JSON.stringify(state));
  assert.deepEqual(await publicRead(), { records: [] });
  assert.equal((await get(id)).publication, null);
});

test('P05 customer direct reads and downloads enforce the same scope and suppression as search', async (t) => {
  const { base, call, save, change, publicRead } = await host(t);
  const guide = 'document:followup';
  const direct = '/api/v1/customer/knowledge/followup';
  const release = {
    key: 'followup',
    title: 'Check the warning',
    summary: 'Your visit was saved.',
    production_evidence: 'internal receipt',
  };
  const approved = { key: release.key, title: release.title, summary: release.summary, product: 'studio', related: [] };
  const blocked = async () => {
    for (const path of [direct, direct + '/export']) await call(path, undefined, customer, 404);
    assert.deepEqual(await publicRead({ query: 'warning' }), { records: [] });
  };
  await save(guide, {
    Title: 'Private instructions',
    Description: 'Internal note',
    Owner: 'Dispatch',
    Scope: feature,
    Audience: 'Stakeholders',
    Blocks: JSON.stringify([{ kind: 'text', text: 'Check TODO-003 before sending.' }]),
  });
  await blocked();
  for (const block of [
    { kind: 'code', text: 'private implementation' },
    { kind: 'mermaid', text: 'flowchart TD\n A --> B\n click\tA "alert"' },
    { kind: 'mermaid', text: 'flowchart LR\n A[Incomplete' },
    { kind: 'mermaid', text: 'sequenceDiagram\n A->>B: <script>' },
    { kind: 'mermaid', text: 'flowchart TD\n A --> B\n style A fill:url (private)' },
  ])
    await call('', await change(guide, { Blocks: JSON.stringify([block]) }), owner, 422);
  for (const unsafe of ['save.mjs', 'script.cjs', 'See internal.invalid', 'TODO-003', 'notes/dispatch']) {
    await call('', await change(guide, {}, 'publish', { release: { ...release, summary: unsafe } }), owner, 422);
  }
  await save(guide, {}, 'publish', { release });
  assert.deepEqual(await publicRead({ query: 'warning' }), { records: [approved] });
  for (const path of [direct, direct + '/export']) {
    for (const credential of [agent, owner]) await call(path, undefined, credential, 401);
    const response = await fetch(base + path, { headers: { Authorization: 'Bearer ' + customer } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(
      response.headers.get('content-disposition'),
      path === direct ? null : 'attachment; filename="customer-knowledge.json"',
    );
    assert.deepEqual(await response.json(), approved);
  }
  await call('/api/v1/customer/knowledge/document%3Afollowup', undefined, customer, 404);
  for (const query of ['internal', 'TODO-003', 'private', 'document:followup'])
    assert.deepEqual(await publicRead({ query }), { records: [] });
  await save(guide, {}, 'withdraw');
  await blocked();
  await save(guide, {}, 'publish', { release });
  // The guide is scoped to the feature without explicitly linking the test.
  await save(rule, policy);
  await save(scenario, fields);
  await blocked();
  await call('', await change(guide, {}, 'publish', { release }), owner, 422);
});

test('P03 restore validates repository rule authority and rationale exactly as a new edit', async (t) => {
  const { root, save, get, call, change } = await host(t);
  const dir = join(root, 'contexture/products/studio/business-rules');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'SV-011.json'),
    JSON.stringify(entry('business-rule', 'SV-011', 'Original', 'Original rule.')),
  );
  await save(rule, policy);
  await call('', await change(rule, {}, 'restore', { restore: 1 }), owner, 422);
  await call('', await change(rule, { Authority: '' }), owner, 422);
  assert.equal((await get(rule)).record.version, 2);
  await save(rule, { Title: 'Edited title' });
  await save(rule, {}, 'restore', { restore: 2 });
  const restored = (await get(rule)).record;
  assert.equal(restored.version, 4);
  assert.equal(restored.summary, policy['Canonical text']);
  assert.equal(restored.fields.Authority, policy.Authority);
  assert.equal(restored.fields.Rationale, policy.Rationale);
});

test('P03 restore rejects an altered capture or a missing dependency snapshot', async (t) => {
  const { root, save, get, call, change } = await host(t);
  await save(rule, policy);
  const path = join(root, 'contexture/products/studio/tests');
  mkdirSync(path, { recursive: true });
  writeFileSync(
    join(path, 'CASE-003.json'),
    JSON.stringify(entry('test', 'CASE-003', fields.Title, fields.Description, [rule], fields)),
  );
  await save(scenario, { Description: 'First Studio review' });
  await call('', await change(scenario, {}, 'restore', { restore: 1 }), owner, 409);
  const original = (await call()).base;
  await save(scenario, { Description: 'Second Studio review' });
  const archive = join(statePath(root), 'captures', original + '.json');
  const book = JSON.parse(readFileSync(archive));
  book.records.find((row) => row.id === scenario).fields.Description = 'Unexpected replacement';
  writeFileSync(archive, JSON.stringify(book));
  await call('', await change(scenario, {}, 'restore', { restore: 2 }), owner, 404);
  assert.equal((await get(scenario)).record.summary, 'Second Studio review');
});

test('P03 a damaged decision history blocks changes and preserves the reviewed record', async (t) => {
  const { root, save, get, call, change, confirm } = await host(t);
  await save(rule, policy);
  const update = await confirm(await change(rule, { Title: 'Proposal' }));
  const file = join(statePath(root), 'private.json');
  const state = JSON.parse(readFileSync(file));
  state.decisions[rule] = { damaged: true };
  writeFileSync(file, JSON.stringify(state));
  await call('', update, owner, 422);
  assert.equal((await get(rule)).record.version, 1);
  assert.deepEqual(JSON.parse(readFileSync(file)), state);
});

test('P03.1–4 complete a split journal once, preserve conflicting disk edits and identify excess notes in a repository scope', async (t) => {
  const { root, call, save, get, change, confirm } = await host(t);
  const productDir = join(root, 'contexture/products/studio');
  const state = statePath(root);
  const journal = join(state, 'pending.json');
  const recordPath = 'business-rules/SV-011.json';
  const record = join(productDir, recordPath);
  const review = join(state, 'private.json');
  const put = (path, value) => writeFileSync(path, JSON.stringify(value));
  const read = (path) => JSON.parse(readFileSync(path, 'utf8'));
  await save(rule, policy);
  const approval = await confirm(await change(rule, { Title: 'After recovery' }));
  const before = read(record),
    oldReview = read(review);
  const result = await call('', approval);
  const after = read(record),
    newReview = read(review);
  // Simulate losing the writer after the tracked write but before its matching private receipt.
  const writes = [
    { path: recordPath, old: before, new: after },
    { path: 'private.json', old: oldReview, new: newReview },
  ];
  put(review, oldReview);
  put(journal, writes);
  assert.equal((await get(rule)).record.version, 2);
  assert.deepEqual(read(review), newReview);
  assert.equal(existsSync(journal), false);
  assert.deepEqual(await call('', approval), result);
  assert.deepEqual(read(record), after);
  // A third, independently edited value blocks recovery. Leave the journal available to the operator.
  put(journal, writes);
  const concurrent = { ...after, title: 'Other editor' };
  put(record, concurrent);
  await call('?id=' + rule, undefined, owner, 409);
  assert.deepEqual(read(record), concurrent);
  assert.deepEqual(read(journal), writes);
  put(record, after);
  assert.equal((await get(rule)).record.title, 'After recovery');
  const notes = join(productDir, 'notes');
  mkdirSync(notes, { recursive: true });
  for (let i = 0; i < 8; i++)
    put(
      join(notes, 'scope' + i + '.json'),
      entry('note', 'scope' + i, 'Scope note', 'Repository content', [feature], { Scope: feature }),
    );
  assert.equal((await call()).overflow[feature], 8);
  assert.equal((await get('note:scope0')).note_count, 8);
  assert.equal((await get('note:scope7')).record.summary, 'Repository content');
  const question = {
    Title: 'Who gets a receipt?',
    Description: 'Check the rule',
    Type: 'Question',
    Status: 'Done',
    Verification: 'Checked receipt test',
    'Completion reason': 'Reviewed',
  };
  await call('', await change('todo:contact', question), owner, 422);
  await save('todo:contact', { ...question, Answer: 'The verified billing contact.' });
  assert.equal((await get('todo:contact')).record.fields.Status, 'Done');
});

test('typed relations and glossary terms are saved through Studio and checked on the service', async (t) => {
  const { call, save, change } = await host(t);
  // A glossary term with an alias, a retired word and the name used in code.
  await save('term:visit', { Title: 'Visit', Definition: 'A scheduled stop at a customer site.', Aliases: 'site visit',
    Avoid: 'appointment', 'Code names': 'visit', Lifecycle: 'Active' });
  // Relations become links, so untyped readers still see the connection.
  await save(rule, { ...policy, 'Canonical text': 'Do not send an appointment reminder without a contact.',
    Relations: 'governs feature:visit\nuses-term term:visit', Lifecycle: 'Active' });
  const rows = (await call('/api/v1/workspaces/' + product + '/context')).records;
  const saved = rows.find((r) => r.id === rule);
  assert.deepEqual([...saved.links].sort(), ['feature:visit', 'term:visit']);
  assert.equal(rows.find((r) => r.id === 'term:visit').summary, 'A scheduled stop at a customer site.');
  const view = await call('/api/v1/workspaces/' + product + '/context/ontology?focus=' + encodeURIComponent(rule));
  assert.ok(view.edges.some((e) => e.from === 'feature:visit' && e.relation === 'governed-by' && e.to === rule && e.origin === 'authored'));
  assert.ok(view.findings.some((f) => f.id === rule && f.code === 'avoided-wording' && f.word === 'appointment'));
  assert.ok(view.findings.some((f) => f.id === rule && f.constraint === 'rule-verified'));
  // A relation the vocabulary does not allow is rejected before anything is written.
  const bad = await change(rule, { ...policy, Relations: 'verifies feature:visit', Lifecycle: 'Active' });
  const refused = await call('', bad, owner, 422);
  assert.match(JSON.stringify(refused), /cannot connect business-rule to feature/);
  await call('/api/v1/workspaces/' + product + '/context/ontology?focus=feature:missing', undefined, owner, 404);
});
