// Run with CONTEXTURE_TEST_BIN=target/release/contexture node tests/pilot-scale.mjs.
// The service, pending imports, private history and credentials are disposable.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { explorerFixture } from './explorer-fixture.mjs';

function distribution(rows) {
  const summary = {};
  for (const name of new Set(rows.map(row => row.name))) {
    const subset = rows.filter(row => row.name === name);
    const percentiles = key => {
      const values = subset.map(row => row[key]).sort((a, b) => a - b);
      const rank = p => values[Math.ceil(values.length * p) - 1];
      return { p50: rank(.5), p95: rank(.95) };
    };
    summary[name] = { trials: subset.length, ms: percentiles('ms'), bytes: percentiles('bytes') };
  }
  return summary;
}

function capture(root, uneven) {
  const base = join(root, 'contexture/products/scale');
  function records(folder) {
    const path = join(base, folder);
    const entries = readdirSync(path).sort().map(file => {
      const { version, history, ...entry } = JSON.parse(readFileSync(join(path, file)));
      return entry;
    });
    // Keep all 3,300 business rules on disk. A source import cannot create or
    // approve one. Compare their exact fields while creating the directory.
    if (folder !== 'business-rules') rmSync(path, { recursive: true });
    return entries;
  }
  const features = records('features'), rules = records('business-rules'), parts = records('components');
  assert.deepEqual([features.length, rules.length, parts.length], [300, 3300, 7]);
  const document = {
    ...features[0], id: 'document:visits', kind: 'document', key: 'visits', title: 'Visit notifications',
    summary: 'Check the contact and review the missed confirmation.',
    fields: {
      Title: 'Visit notifications', Description: 'Check the contact and review the missed confirmation.',
      Audience: 'Support', Lifecycle: 'Active', Blocks: JSON.stringify([
        { kind: 'heading', text: 'When a contact is missing' },
        { kind: 'text', text: 'Check for an assigned contact before resending.' },
        { kind: 'rule', text: 'business-rule:SV-011' },
      ]),
    },
    links: ['feature:F001', 'business-rule:SV-011'],
  };
  if (uneven) {
    // A popular shared component, duplicated titles, a long label, restricted
    // identities and a captured excerpt whose source no longer resolves.
    for (const f of features.slice(0, 250))
      if (!f.links.includes('component:part0')) f.links.push('component:part0');
    for (const f of features.slice(245, 250)) f.fields.Access = 'owner';
    for (const f of features.slice(1, 15)) f.title = f.fields.Title = 'Service queue';
    features[16].title = features[16].fields.Title = 'Delivery ' + 'regional review '.repeat(28);
    writeFileSync(join(base, 'backend.json'), JSON.stringify([{ path: 'missing/retired.ts', digest: '1'.repeat(64) }]));
    features[16].fields['Source excerpts'] = JSON.stringify([
      { path: 'missing/retired.ts', digest: '0'.repeat(64), code: 'retired()', line: 1, start: 1, end: 1 },
    ]);
  }
  const callers = features.filter(f => f.fields.Access !== 'owner' && f.links.includes('component:part0')).length;
  return { callers, source: { source: 'Atlas sample', revision: 'fa316de', records: [...features, ...parts, ...rules, document] } };
}

// Add the case to the full, edited product only after the directory and guide
// trials. The baseline, patch and test are fixed sample code. We never evaluate
// source from a service. The measured request starts after the worker finishes.
async function caseReplay({ root, owner, agent }, runner, call, repeated) {
  const hash = value => createHash('sha256').update(value).digest('hex');
  const dir = join(root, 'contexture/products/scale');
  const record = 'feature:F001', rule = 'business-rule:SV-011', check = 'test:visit-contact';
  const path = 'jobs/contact.mjs';
  const original = "export const recipient = event => event.site ? 'site' : 'billing';";
  const correct = "export const recipient = event => event.site ? 'site' : 'none';";
  const summary = 'Without a site contact the visit queues no notification.';
  const assertion = "assert.equal(recipient({ site: false, billing: true }), 'none');";
  mkdirSync(join(root, 'jobs'));
  writeFileSync(join(root, path), original + '\n');
  const backend = join(dir, 'backend.json');
  const rows = JSON.parse(readFileSync(backend));
  rows.push({ path, digest: hash(original + '\n') });
  writeFileSync(backend, JSON.stringify(rows));
  mkdirSync(join(dir, 'tests'));
  writeFileSync(join(dir, 'tests/visit-contact.json'), JSON.stringify({
    id: check, key: 'visit-contact', kind: 'test', title: 'Only use the site contact',
    summary, source: 'Atlas sample', row: 1, links: [record, rule], version: 1, history: [], editable: [],
    fields: { Given: 'No site contact', When: 'Saving a visit',
      Criteria: JSON.stringify([{ key: 'skip', then: summary, level: 'Unit', assertion }]) },
  }));
  const read = id => call(null, '/cases?' + (id ? 'id=' + id : 'record=' + record), undefined, owner);
  function send(item, change, token) {
    const body = { request: randomUUID(), version: item?.version ?? 0, id: item?.id ?? '', change };
    return token === runner
      ? call('replay', '/cases/receipts', body, runner)
      : call(null, '/cases', body, token);
  }
  const opened = await send(null, { action: 'report', record, rule, placement: 'visit',
    observation: 'wrong-recipient', capture: (await read()).capture }, agent);
  const reason = 'Only the site may receive a visit confirmation.';
  await send(opened, { action: 'confirm', capture: (await read(opened.id)).capture, reason,
    paths: [path], checks: [check] }, owner);
  const item = (await read(opened.id)).case;
  assert.deepEqual(item.intent.suite, { [check + '#skip']: summary });
  const candidates = new Set();
  let state = item;
  for (let i = 0; i < repeated; i++) {
    const proposed = correct + ' // Trial ' + (i + 1);
    const diff = '--- a/' + path + '\n+++ b/' + path + '\n@@ -1 +1 @@\n-' + original + '\n+' + proposed + '\n';
    await send(state, { action: 'candidate', intent: item.intent.digest, diff, reason }, agent);
    const pending = (await read(opened.id)).case;
    const attempt = pending.attempts.at(-1);
    assert.equal(attempt.patch, hash(diff));
    assert.ok(!candidates.has(attempt.digest));
    candidates.add(attempt.digest);

    const tmp = join(root, 'trial-' + i);
    mkdirSync(tmp);
    writeFileSync(join(tmp, 'contact.mjs'), proposed + '\n');
    writeFileSync(join(tmp, 'check.mjs'), "import assert from 'node:assert/strict';\n" +
      "import { recipient } from './contact.mjs';\n" + assertion + '\n');
    const started = performance.now();
    execFileSync(process.execPath, ['check.mjs'], { cwd: tmp, env: {}, timeout: 5000 });
    const run = {
      id: randomUUID(), environment: 'local-sample', input: 'missing-site', isolated: true,
      evidence: hash(proposed + '\n' + assertion),
      results: [{ id: check + '#skip', status: 'passed', assertion, actual: 'No recipient selected.',
        duration_ms: Math.round(performance.now() - started) }],
    };
    state = await send(pending, { action: 'replay', candidate: attempt.digest, run }, runner);
    assert.equal(state.state, 'review');
    assert.equal(state.version, pending.version + 1);
  }
  const saved = (await read(opened.id)).case;
  assert.equal(saved.attempts.length, repeated);
  assert.equal(new Set(saved.attempts.map(a => a.replay_digest)).size, repeated);
  assert.ok(saved.attempts.every(a => a.replay_digest && a.replay.results[0].status === 'passed'));
  assert.equal(readFileSync(join(root, path), 'utf8'), original + '\n');
  return { distinctCandidates: candidates.size, receipts: saved.attempts.length, state: saved.state };
}

export async function pilotScale({ cold = 3, repeated = 5 } = {}) {
  const binary = resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture');
  const report = {
    hardware: [platform(), release(), arch(), cpus()[0].model].join(' '),
    build: execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim(),
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    binarySha256: createHash('sha256').update(readFileSync(binary)).digest('hex'),
    workload: 'Atlas fa316de with a linked guide. Fresh service imports 308 records and reconciles 3,300 existing rules.',
    transport: 'Milliseconds through response JSON parsing. Bytes count decoded HTTP response bodies. Payload sizes are separate.',
    trials: [],
  };
  for (let n = 0; n < cold * 2; n++) {
    const uneven = n < cold;
    const dataset = uneven ? 'uneven' : 'atlas';
    let cleanup;
    try {
      const runner = randomBytes(32).toString('hex');
      const fixture = await explorerFixture({ after(fn) { cleanup = fn; } }, { scale: true,
        env: { CONTEXTURE_RUNNER_TOKEN: runner, CONTEXTURE_CASE_SCOPE: 'sample/local/scale' },
      });
      const { root, base, owner, agent } = fixture;
      const { callers, source } = capture(root, uneven);
      const call = async (name, suffix, body, token = agent, status = 200) => {
        const url = base + '/api/v1/workspaces/sample/local/scale/context' + suffix;
        const payload = body === undefined ? undefined : JSON.stringify(body);
        const start = performance.now();
        const response = await fetch(url, {
          method: payload ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: payload, signal: AbortSignal.timeout(60000),
        });
        const bytes = Buffer.from(await response.arrayBuffer());
        const result = JSON.parse(bytes.toString());
        const ms = Math.round((performance.now() - start) * 10) / 10;
        assert.equal(response.status, status, suffix + ' ' + bytes.toString().slice(0, 240));
        if (name && process.env.CONTEXTURE_BENCH_PROGRESS) console.error(dataset, name, ms, bytes.length);
        if (name) report.trials.push({ dataset, name, ms, bytes: bytes.length, requestBytes: Buffer.byteLength(payload || '') });
        return result;
      };
      const imported = await call('cold-import', '/import', source, owner);
      assert.equal(imported.records, 3608);
      assert.ok(imported.digest);
      if ((n + 1) % cold !== 0) continue;
      const search = { section: 'search', q: 'SV-011' };
      const describe = (name, params) => call(name, '/explore', params);
      assert.equal((await describe(null, search)).list.cards[0].id, 'business-rule:SV-011');
      if (uneven) {
        assert.ok(callers >= 245);
        const denied = { id: 'feature:F246' };
        await call(null, '/explore', denied, agent, 404);
        assert.equal((await call(null, '/explore', denied, owner)).detail.card.id, denied.id);
        const long = (await describe(null, { id: 'feature:F017' })).detail;
        assert.ok(long.card.title.length >= 180 && long.card.title.length <= 181);
        assert.equal(long.spans[0].status, 'Stale');
        const duplicate = await describe(null, { section: 'features', q: 'Service queue' });
        const sameTitle = duplicate.list.cards.filter(c => c.title === 'Service queue');
        assert.ok(sameTitle.length >= 2);
        assert.equal(new Set(sameTitle.map(r => r.id)).size, sameTitle.length);
        report.uneven = { callers, denied: 5, longLabel: long.card.title.length, source: long.spans[0].status };
      } else assert.equal(callers, 52);
      for (let i = 0; i < repeated; i++) {
        const edit = { id: 'feature:F001', field: 'Description', version: i + 1,
          value: 'Confirm the site contact before a visit. Revision ' + (i + 2), reason: 'Pilot description edit' };
        const changed = await call('incremental-edit', '/edit', edit, owner);
        assert.equal(changed.version, edit.version + 1);
        const found = await describe('warm-search', search);
        assert.equal(found.list.cards[0].id, 'business-rule:SV-011');
        const page = await describe('callers', { section: 'features', filters: { component: 'component:part0' } });
        assert.equal(page.list.total, callers);
        const guide = await call('document-open', '/studio?id=document%3Avisits');
        assert.equal(JSON.parse(guide.detail.record.fields.Blocks).length, 3);
        const detail = await describe('detail', { id: edit.id });
        assert.equal(detail.detail.summary, edit.value);
      }
      const replay = await caseReplay(fixture, runner, call, repeated);
      report[dataset] = { ...report[dataset], replay };
    } finally {
      await cleanup?.();
    }
  }
  for (const dataset of ['atlas', 'uneven']) {
    const measurements = distribution(report.trials.filter(t => t.dataset === dataset));
    report[dataset] = { ...report[dataset], measurements, meetsTargets: {
      search: measurements['warm-search'].ms.p95 < 300,
      detail: measurements.detail.ms.p95 < 1000,
      document: measurements['document-open'].ms.p95 < 1000,
    } };
  }
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  console.log(JSON.stringify(await pilotScale(), null, 2));
}
