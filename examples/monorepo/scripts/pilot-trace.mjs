// Compare the running sample read-only. Every claim, injected failure and
// workbook below belongs to a disposable copy of Fieldwork.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { apply } from '../../../plugins/contexture/skills/contexture-maintain/scripts/apply.mjs';
import { trace } from '../../../plugins/contexture/skills/contexture-maintain/scripts/trace.mjs';
import { plan } from '../../../tools/pilot.mjs';
import { products, shared } from './products.mjs';

const sample = fileURLToPath(new URL('../', import.meta.url));
const hash = (s) => createHash('sha256').update(s).digest('hex');
const read = (file) => JSON.parse(readFileSync(file));
const folder = (root, product) => join(root, 'contexture/products', product);
const stages = ['backend', 'frontend', 'tests', 'documentation', 'provider'];
const env = tmp => ({ PATH: process.env.PATH, HOME: tmp, TMPDIR: tmp, GIT_CONFIG_NOSYSTEM: '1' });

export function freshHandbook(tmp) {
  const target = join(tmp, 'handbook');
  execFileSync(process.execPath, [join(sample, 'scripts/prepare.mjs'), '--generate', target],
    { env: env(tmp), timeout: 30000, stdio: 'pipe' });
  return target;
}

function checkout(tmp, name) {
  const root = join(tmp, name);
  mkdirSync(root);
  cpSync(join(tmp, 'handbook'), join(root, 'contexture'), { recursive: true });
  for (const dir of ['apps', 'packages']) {
    cpSync(join(sample, dir), join(root, dir), { recursive: true });
  }
  execFileSync('git', ['init', '--quiet', '--template=', root], { env: env(tmp) });
  return root;
}

const script = fileURLToPath(new URL('./pilot-trace-workbook.py', import.meta.url));
function normalized(source) {
  const tabs = Object.fromEntries(source.tabs.map(tab => [tab.role, tab]));
  return { xlsx: tabs.start.versions[0], tabs };
}

export function workbookSource() {
  const snapshot = JSON.parse(execFileSync('python3', ['-I', '-B', script, '--snapshot'], {
    env: { PATH: process.env.PATH }, timeout: 15000,
  }));
  return normalized(snapshot);
}

function reconcile(root, tmp) {
  // The two pages are separate source documents belonging only to this
  // comparison. The pristine application inventory and trace queue stay intact.
  const docs = join(root, 'apps/dispatch/docs');
  mkdirSync(docs, { recursive: true });
  for (const key of ['contact', 'delivery']) {
    cpSync(join(sample, 'scripts', 'pilot-trace-' + key + '.html'), join(docs, key + '.html'));
  }
  apply({ root, product: 'dispatch', workingTree: true });
  execFileSync('python3', ['-I', '-B', script, root, tmp], { env: env(tmp), timeout: 30000 });
  const snapshot = read(join(tmp, 'source.json'));
  const check = plan(join(tmp, 'source.json'));
  const report = read(join(tmp, 'comparison.json'));
  const digest = hash(readFileSync(join(tmp, snapshot.source)));
  const { xlsx, tabs } = normalized(snapshot);
  assert.equal(digest, xlsx);
  assert.equal(snapshot.readers.plugin, snapshot.readers.independent);
  assert.equal(report.revision, digest);
  assert.equal(check.snapshot.revision, digest);
  assert.deepEqual(check.issues, []);
  assert.deepEqual(report.unresolved, []);
  assert.deepEqual(report.inventory_drift, []);
  assert.deepEqual(check.counts['WB-10'], { rows: 2, identityRows: 2, distinct: 1, outside: 1 });
  assert.deepEqual(check.rows.filter(r => r.outside).map(r => r.locator), ['WB-03/4', 'WB-10/4']);
  for (const [key, rows] of Object.entries({ rules: 2, todo: 1, work: 1 })) {
    assert.deepEqual(report.lists[key], { missing: [], extra: [], duplicates: 0, rows });
  }
  const ledger = [], cells = [], gaps = [];
  for (const { role, id } of check.workflows) {
    const tab = snapshot.tabs.find(t => t.role === role);
    const comparison = report.tabs.find(t => t.role === role);
    assert.equal(tab.hidden, role === 'lists');
    assert.equal(tab.gid, comparison.gid);
    const headers = tab.rows[tab.header - 1];
    for (const [offset, row] of tab.rows.entries()) {
      const position = offset + 1;
      if (row === null) {
        gaps.push({ sheet: tab.name, row: position });
        continue;
      }
      for (const [i, value] of row.entries()) {
        const coordinate = String.fromCharCode(65 + i) + position;
        const formula = snapshot.formulas.find(f => f.sheet === tab.name && f.cell === coordinate)?.formula;
        cells.push({
          source: tab.name + '!' + coordinate, column: headers[i], locator: id + '/' + position,
          type: typeof value, hidden: tab.hidden, header: position === tab.header,
          outside: position > tab.table_end,
          digest: hash(JSON.stringify([digest, tab.gid, coordinate, value, formula ?? null])),
        });
      }
    }
    for (const row of comparison.rows.filter(r => r.state !== 'header')) {
      const locator = id + '/' + row.row;
      const original = tab.rows[row.row - 1];
      const item = check.rows.find(r => r.locator === locator);
      assert.equal(item.digest, hash(JSON.stringify([tab.gid, row.row, original])));
      assert.deepEqual(item.findings, []);
      const disposition = {
        start: 'guidance only', feature: 'same wording', 'business-rule': 'same wording',
        'architecture-rule': 'draft only', 'agent-rule': 'inactive draft', lists: 'hidden metadata',
        design: 'cached calculation', job: 'inactive proposal',
      }[role] ?? 'source only';
      if (disposition === 'same wording') assert.equal(row.state, disposition);
      if (role === 'job') assert.equal(row.Enabled, 'False');
      ledger.push({ locator, digest: item.digest, outside: item.outside, disposition,
        target: row.id ?? (row.key ? role + ':' + row.key + '/' + row.row : tab.name) });
    }
  }
  assert.deepEqual(ledger.map(x => x.locator), check.rows.map(x => x.locator));
  const rule = report.tabs.find(t => t.role === 'business-rule').rows.find(r => r.key === 'contact');
  assert.equal(rule.row, 4);
  assert.deepEqual(rule.count_changes, ['unit']);
  assert.equal(rule.counts.unit, 0);
  assert.equal(new Set(cells.map(c => c.source)).size, cells.length);
  assert.deepEqual(tabs.work.rows.slice(1).map(row => row?.slice(0, 2) ?? null), [['review', 1], null, ['review', 2]]);
  assert.deepEqual(tabs.lists.rows.slice(1), [['contact', 'verify', 'review'], ['delivery']]);
  assert.equal(tabs.job.rows[1][1], false);
  assert.equal(tabs['business-rule'].rows[3][5], 0);
  const steps = tabs.work.rows.slice(1).filter(row => Number.isInteger(row?.[1])).length;
  assert.equal(snapshot.formulas[0].cached, String(steps));
  assert.equal(steps, check.counts['WB-10'].identityRows);
  const productDir = folder(root, 'dispatch');
  const pages = ['business-rule:contact', 'architecture-rule:delivery'].map((id, i) => {
    const row = report.tabs.flatMap(t => t.rows).find(r => r.id === id);
    const draft = report.drafts.find(d => d.id === id);
    const target = read(join(productDir, i === 0 ? 'business-rules/contact.json' : 'components/delivery.json'));
    assert.equal(row.page, 'match', id);
    assert.equal(draft.fields['Workbook wording'], draft.fields['Canonical text']);
    assert.equal(draft.fields['Canonical text'], target.summary);
    assert.equal(row.checkout.sha256, hash(readFileSync(join(root, row.checkout.path))));
    return { id, target: target.id, source: draft.fields['Canonical source'],
      digest: row.checkout.sha256, status: row.page };
  });
  const test = read(join(productDir, 'tests/delivery.json'));
  const criterion = JSON.parse(test.fields.Criteria)[0];
  assert.equal(criterion.level, 'Unit');
  assert.equal(criterion.assertion, tabs.note.rows[1][1]);
  assert.equal(test.title, tabs.todo.rows[1][1]);
  const source = readFileSync(join(root, criterion.path), 'utf8');
  assert.equal(source.split('\n')[criterion.line - 1].trim(), criterion.assertion);
  assert.equal(hash(source), test.evidence[0].sha256);
  const run = execFileSync(process.execPath, ['--test', '--test-reporter=tap', criterion.path], {
    cwd: root, env: env(tmp), timeout: 15000, encoding: 'utf8',
  });
  assert.match(run, /# fail 0\b/);
  assert.match(run, /# skipped 0\b/);
  assert.ok(run.includes(test.title));
  const passed = Number(run.match(/# pass (\d+)/)[1]);
  assert.equal(passed, tabs['business-rule'].rows[3][4]);
  const conflict = {
    authored: tabs['business-rule'].rows[3][4], annotations: rule.counts.unit, passed,
    test: test.id, path: criterion.path, line: criterion.line, sha256: hash(source),
    resolution: 'One unit test passed. The scanner counts zero annotations independently.',
  };
  // Negative control: the counts stay identical while the hidden identities disagree.
  const wrong = structuredClone(snapshot);
  wrong.tabs.find(t => t.role === 'lists').rows[1][0] = 'missing';
  writeFileSync(join(tmp, 'mismatch.json'), JSON.stringify(wrong));
  const mismatch = plan(join(tmp, 'mismatch.json'));
  assert.deepEqual(mismatch.counts, check.counts);
  assert.ok(mismatch.issues.some(message => message.includes('rules')));
  return {
    scope: 'fieldwork/example/dispatch', access: 'Private comparison, no publication or import',
    xlsx, file: snapshot.source, tabs, snapshot: check.snapshot.sha256, counts: check.counts, ledger,
    cells, gaps, readers: snapshot.readers, rejected: snapshot.rejected, pages, conflict,
    unsupported: [{ type: 'Excel formula execution', cell: '10_DESIGN!C2', retained: true,
      resolution: 'COUNT result verified against numeric steps in 09_IN_FLIGHT!B2:B4.', verified: steps }],
    review: report.drafts.map(d => ({ id: d.id, status: d.fields['Review status'], source: d.fields['Workbook source'] })),
    hidden: report.lists, derived: snapshot.formulas, drafts: report.drafts.map(d => d.id),
    exceptions: [],
    ownerExceptionsApproved: 0, hiddenSubstitutionRejected: true, handbookOnly: report.handbook_only,
  };
}

async function inspect(origin, owner, agent, reader, root, product) {
  const p = products[product];
  const dir = folder(root, product);
  const operation = read(join(dir, 'operations', p.operation + '.json'));
  const rule = read(join(dir, 'business-rules/contact.json'));
  const tests = read(join(dir, 'tests/delivery.json'));
  const feature = read(join(dir, 'features', p.feature.toLowerCase() + '.json'));
  assert.equal(operation.summary, p.rule);
  assert.equal(rule.summary, p.rule);
  assert.equal(JSON.parse(feature.fields['Shared expectations'])['component:delivery'].group, p.contact);
  const criterion = JSON.parse(tests.fields.Criteria)[0];
  assert.equal(criterion.assertion, p.assertion);
  assert.equal(criterion.then, p.expectation);
  assert.equal(readFileSync(join(root, criterion.path), 'utf8').split('\n')[criterion.line - 1].trim(), p.assertion);
  const sources = stages.slice(0, 4).flatMap(name => read(join(dir, name + '.json')));
  for (const source of sources) assert.equal(hash(readFileSync(join(root, source.path))), source.digest, source.path);
  for (const ref of [...operation.evidence, ...tests.evidence]) {
    assert.equal(sources.find(s => s.path === ref.path)?.digest, ref.sha256, ref.path);
  }
  const inventory = trace('list', { root, product });
  const result = {
    product, contact: p.contact, operation: operation.id, expectation: criterion.then,
    policy: sources.find(s => s.path === shared).digest,
    fingerprint: hash(JSON.stringify({ files: sources.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0) })),
    total: inventory.items.length, states: inventory.counts,
  };
  if (!origin) return result;
  async function get(token, path, expected = 200) {
    const route = path ? '/fieldwork/example/' + product + path : '';
    const response = await fetch(origin + '/api/v1/workspaces' + route, {
      headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15000),
    });
    assert.equal(response.status, expected, product + path);
    return response.json();
  }
  if (product === 'billing') {
    const denied = await get(reader, '/context', 404);
    assert.ok(!Object.hasOwn(denied, 'records'));
    result.readerDenied = true;
  }
  const roles = product === 'dispatch' ? { owner, reader } : { owner, agent };
  result.accounts = {};
  for (const [role, token] of Object.entries(roles)) {
    const directory = await get(token, '');
    assert.equal(directory.role, role);
    if (role === 'reader') {
      assert.deepEqual(directory.workspaces.map(w => w.scope), [{ repo: 'fieldwork', worktree: 'example', product }]);
      await get(token, '/plan', 403);
    }
    const book = await get(token, '/context');
    for (const row of [feature, operation, rule, tests]) {
      const found = book.records.find(r => r.id === row.id);
      assert.equal(found?.summary, row.summary, row.id);
      if (row === tests) assert.equal(found.fields.Criteria, tests.fields.Criteria);
    }
    const { detail } = await get(token, '/context/studio?id=business-rule%3Acontact');
    assert.equal(detail.record.fields['Canonical text'], p.rule);
    assert.equal(detail.record.fields.Status, rule.fields.Status);
    assert.equal(detail.record.version, rule.version);
    if (role !== 'owner') {
      assert.equal(detail.editable, false);
      assert.deepEqual(detail.reviews, []);
    }
    result.accounts[role] = {
      capture: book.capture, rule: rule.id, status: detail.record.fields.Status,
      version: detail.record.version, wording: hash(detail.record.summary),
      review: hash(JSON.stringify(detail.reviews)), reviewCount: detail.reviews.length,
    };
    const progress = await get(token, '/context/indexing');
    assert.deepEqual(progress.scope, { repo: 'fieldwork', worktree: 'example', product });
    assert.equal(progress.base, result.fingerprint, 'Refresh the clean sample before the incident drill.');
    assert.equal(progress.layers.length, stages.length);
    for (const layer of progress.layers) {
      const local = trace('list', { root, product, layer: layer.name });
      assert.equal(layer.total, local.items.length);
      assert.deepEqual(layer.states, local.counts);
      if (role !== 'owner') assert.deepEqual(layer.pending, []);
    }
    if (role !== 'owner') result.readerCapture = book.capture;
  }
  const checklist = await get(agent, '/plan');
  assert.deepEqual(checklist.tracing.counts, result.states);
  return result;
}

function exercise(root, workbook, overlap) {
  const names = Object.keys(products);
  const itemPath = (product) => join(folder(root, product), 'trace-work.json');
  const run = (product, action, opts, data) => trace(action, { root, product, ...opts }, data);
  const counts = [];
  const progress = (step) => {
    const byProduct = {};
    for (const product of names) {
      const { items, counts } = run(product, 'list');
      assert.equal(Object.values(counts).reduce((n, count) => n + count, 0), items.length);
      const byState = { pending: 0, claimed: 0, reviewed: 0, stale: 0, conflict: 0, unmapped: 0 };
      for (const item of items) {
        const state = item.state === 'blocked'
          ? (item.reason.startsWith('Unmapped') ? 'unmapped' : 'conflict')
          : { active: 'claimed', traced: 'reviewed', review: 'stale', pending: 'pending' }[item.state];
        assert.ok(Object.hasOwn(byState, state));
        byState[state]++;
      }
      assert.equal(Object.values(byState).reduce((n, count) => n + count), items.length);
      byProduct[product] = { total: items.length, ...counts, byState };
    }
    counts.push({ step, byProduct });
  };
  writeFileSync(join(root, 'AGENTS.md'), 'Compare the Dispatch workbook. Billing has a separate source-only policy.\n');
  for (const [product, p] of Object.entries(products)) {
    const guide = join(root, 'apps', product, 'Features', p.feature, 'docs/policy.md');
    mkdirSync(dirname(guide), { recursive: true });
    writeFileSync(guide, '# ' + p.title + '\n' + p.rule + '\n');
    apply({ root, product, workingTree: true });
    const providers = run(product, 'providers');
    assert.deepEqual(providers.find(r => r.path === 'AGENTS.md').hints, ['spreadsheet']);
    const files = read(join(folder(root, product), 'tests.json')).map(r => r.path);
    const log = execFileSync(process.execPath, ['--test', '--test-reporter=tap', ...files.filter(file => file.endsWith('.test.mjs'))], {
      cwd: root, env: env(root), timeout: 15000, encoding: 'utf8',
    });
    assert.match(log, /# fail 0/);
    assert.match(log, /# skipped 0/);
    assert.ok(log.includes(p.test));
  }
  progress('Guidance changed');
  // Keep the trace coordinator on one thread. Allow disjoint workers to hold
  // leases at the same time and return in the opposite order.
  const tasks = (stage) => names.flatMap(product => run(product, 'list', { layer: stage }).items.map(({ id }) => ({ product, id })));
  const claim = ({ product, id }) => ({
    product, id, claim: run(product, 'claim', { id, worker: product + '-reviewer' }).task.claim.token,
  });
  const submit = ({ product, id, claim }, data) => run(product, 'submit', { id, claim }, data);
  const first = tasks('backend')[0];
  const expired = claim(first);
  const index = read(itemPath(first.product));
  index.items.find(r => r.id === first.id).claim.expires = '2000-01-01T00:00:00Z';
  writeFileSync(itemPath(first.product), JSON.stringify(index));
  const replacement = claim(first);
  assert.notEqual(replacement.claim, expired.claim);
  assert.throws(() => submit(expired, {}), /Stale/);
  // A genuine difference between the workbook test count and checked-in
  // annotations needs a separate assertion check before tracing can resume.
  assert.notEqual(workbook.conflict.authorored, workbook.conflict.annotations);
  run(first.product, 'block', { ...replacement, reason: workbook.conflict.resolution });
  progress('Workbook count conflicts with annotations');
  const assertion = read(join(folder(root, first.product), 'tests/delivery.json'));
  const criterion = JSON.parse(assertion.fields.Criteria)[0];
  assert.equal(readFileSync(join(root, criterion.path), 'utf8').split('\n')[criterion.line - 1].trim(), criterion.assertion);
  run(first.product, 'retry', first);
  function finish(lease) {
    const { product, id } = lease;
    const p = products[product];
    const { task } = run(product, 'show', { id });
    const paths = [...task.paths];
    if (task.layer === 'backend') paths.push(shared);
    const evidence = paths.map(path => {
      const lines = readFileSync(join(root, path), 'utf8').trimEnd().split('\n');
      const assertion = lines.find(line => line.includes('assert.'))?.trim();
      if (task.layer === 'tests') assert.ok(assertion, path);
      return { path, role: path === shared ? 'Delivery policy' : task.layer, start: 1, end: lines.length, assertion };
    });
    const result = {
      providers: run(product, 'providers').map(r => r.path),
      external: [{ kind: 'spreadsheet', reference: 'pilot-trace-dispatch.xlsx#02_RULES!A4:H4 ' + workbook.xlsx,
        status: product === 'dispatch' ? 'checked' : 'unrelated' }],
      context: p.title + ' uses the ' + p.contact + '.',
      gaps: 'Sample test assertions only. No external delivery or owner decision.',
      finding: p.rule, evidence, complete: true,
      operation: ['backend', 'frontend'].includes(task.layer) ? p.operation : undefined,
    };
    if (task.layer === 'backend') {
      const source = join(root, task.paths[0]);
      const body = readFileSync(source);
      writeFileSync(source, Buffer.concat([body, Buffer.from('\n// source drift')]));
      assert.throws(() => submit(lease, result), /Source changed/);
      assert.equal(run(product, 'show', { id }).task.state, 'active');
      writeFileSync(source, body);
      assert.throws(() => submit(lease, { ...result, external: [] }), /external/);
      assert.throws(() => submit(lease, { ...result, external: [{ ...result.external[0], status: 'unavailable' }] }), /partial/);
    }
    if (task.paths.includes(shared)) {
      // No source group becomes an operation just because the file exists.
      // First reject an unmapped operation, then add only this product's link.
      assert.throws(() => submit(lease, result), /unrelated/);
      run(product, 'block', { ...lease, reason: 'Unmapped shared delivery caller for ' + product });
      progress('Unmapped ' + product);
      const file = join(folder(root, product), 'operations', p.operation + '.json');
      const operation = read(file);
      assert.equal(operation.evidence.find(ref => ref.path === shared).sha256, hash(readFileSync(join(root, shared))));
      operation.links.push('feature:delivery');
      operation.fields['Related records'] = operation.links.join('\n');
      writeFileSync(file, JSON.stringify(operation));
      run(product, 'retry', { id });
      lease = claim(lease);
    }
    const submitted = submit(lease, result).task;
    assert.equal(submitted.state, 'traced');
    assert.equal(submitted.results.at(-1).finding, p.rule);
  }
  for (const stage of stages) {
    const queue = tasks(stage);
    assert.ok(queue.length, stage);
    if (overlap) {
      const leases = queue.map(claim);
      progress('Claimed ' + stage);
      leases.reverse().forEach(finish);
    } else queue.forEach(item => finish(claim(item)));
    progress('Submitted ' + stage);
  }
  // Each product's added shared link invalidates its previous operation digest.
  // Resume only the reopened items. Do not count stale prior submissions.
  for (const product of names) apply({ root, product, workingTree: true });
  progress('Recheck operation digests');
  for (const stage of stages) {
    for (const item of tasks(stage)) {
      if (run(item.product, 'show', { id: item.id }).task.state === 'review') finish(claim(item));
    }
  }
  const verified = {};
  for (const product of names) {
    assert.equal(apply({ root, product, workingTree: true }).changed, 0);
    const targets = read(itemPath(product)).items;
    verified[product] = targets.map(item => {
      assert.equal(item.state, 'traced', item.id);
      assert.equal(item.results.length, 1);
      assert.equal(item.results[0].worker, product + '-reviewer');
      return { id: item.id, results: item.results };
    });
  }
  progress('Current after refresh');
  return { verified, counts };
}

export async function pilotTrace({ origin, owner, agent, reader } = {}) {
  if (origin || owner || agent || reader) {
    assert.match(origin, /^http:\/\/(127\.0\.0\.1|localhost|\[::1\]):\d+$/);
    assert.ok(owner && agent && reader && new Set([owner, agent, reader]).size === 3,
      'Use distinct sample owner, agent and Dispatch reader credentials.');
  }
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'fieldwork-trace-')));
  try {
    freshHandbook(tmp);
    const root = checkout(tmp, 'disjoint');
    const inspectBoth = async () => {
      const rows = [];
      for (const product of Object.keys(products)) rows.push(await inspect(origin, owner, agent, reader, root, product));
      return rows;
    };
    const status = await inspectBoth();
    assert.equal(status[0].policy, status[1].policy);
    assert.notEqual(status[0].expectation, status[1].expectation);
    const workbook = reconcile(checkout(tmp, 'comparison'), tmp);
    if (origin) {
      const after = await inspectBoth();
      assert.deepEqual(after, status, 'Source comparison changed the live handbook or its private reviews.');
      const { owner: ownerRead, reader: readerRead } = after.find(r => r.product === 'dispatch').accounts;
      assert.equal(ownerRead.wording, hash(workbook.tabs['business-rule'].rows[3][3]));
      assert.equal(readerRead.wording, ownerRead.wording);
      workbook.accountCheck = { before: status[0].accounts, after: after[0].accounts, unchanged: true,
        readerBillingStatus: 404, readerPlanStatus: 403 };
    }
    const disjoint = exercise(root, workbook, true);
    const sequential = exercise(checkout(tmp, 'sequential'), workbook, false);
    assert.deepEqual(disjoint.verified, sequential.verified);
    return {
      mode: origin ? 'Fieldwork read-only service comparison' : 'Fieldwork local files only',
      products: status, workbook,
      traces: { counts: disjoint.counts, sequentialMatch: true, evidence: hash(JSON.stringify(disjoint.verified)),
        verified: Object.fromEntries(status.map(({ product }) => [product, disjoint.verified[product].length])) },
    };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { FIELDWORK_URL: origin, FIELDWORK_OWNER: owner, FIELDWORK_AGENT: agent, FIELDWORK_READER: reader } = process.env;
  console.log(JSON.stringify(await pilotTrace({ origin, owner, agent, reader }), null, 2));
}
