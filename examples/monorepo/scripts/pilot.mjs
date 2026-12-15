// Run on a local Docker daemon. The normal sample project and host are never mounted writable.
import { usePilotRole } from './pilot-role.mjs';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { revision } from './build.mjs';
import { checkWarning } from '../apps/dispatch/Features/Visits/tests/placement.mjs';
import { pilotInbox } from './pilot-inbox.mjs';
import { pilotWorkflows } from './pilot-workflows.mjs';
import { pilotTrace } from './pilot-trace.mjs';
import { pilotReleaseStatus } from './pilot-release.mjs';
import { pilotGuides } from './pilot-guides.mjs';

const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright');
const sample = dirname(dirname(fileURLToPath(import.meta.url)));
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const project = 'fieldwork-pilot-' + randomUUID().slice(0, 12);
const root = mkdtempSync(join(tmpdir(), project));
const base = join(root, 'base'),
  live = join(root, 'live'),
  healthy = join(root, 'healthy');
const paths = [
  'apps/dispatch/Features/Visits/api/worker.mjs',
  'apps/dispatch/Features/Visits/tests/worker.test.mjs',
];
const roles = ['owner', 'reader', 'reporter', 'agent', 'runner', 'qa', 'engineering', 'release', 'customer'];
const report = {
  schema: 1,
  workload: 'Fieldwork · local Compose · synthetic data and role accounts',
  started: new Date().toISOString(),
  denials: [],
};
const stage = (message) => console.error('Fieldwork · ' + message);
const port = async () => {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return String(p);
};
const env = { ...process.env, FIELDWORK_PORT: await port(), FIELDWORK_APP_PORT: await port() };
const origin = 'http://127.0.0.1:' + env.FIELDWORK_PORT,
  app = 'http://127.0.0.1:' + env.FIELDWORK_APP_PORT;
const overlay = join(root, 'pilot.json');
const docker = (...args) =>
  execFileSync('docker', args, {
    cwd: sample,
    env,
    encoding: 'utf8',
    stdio: 'pipe',
    timeout: 300000,
    maxBuffer: 16000000,
  });
const compose = (...args) =>
  docker('compose', '-p', project, '-f', join(sample, 'compose.yaml'), '-f', overlay, ...args);
const image = 'node:22-bookworm';
const access = {};
let browser;
function configure(source, volume) {
  const command = roles
    .map((role) => 'export CONTEXTURE_' + role.toUpperCase() + '_TOKEN="$$(cat /keys/' + role + ')"')
    .join('\n');
  const bind = (source) => source + ':/repo/examples/monorepo:ro';
  const volumes = { good: {}, goodstate: {}, recovered: {}, recoveredstate: {}, restored: {}, restoredstate: {} };
  const restoreVolumes = (fromData, fromState, destination) => ({
    image,
    profiles: ['restore'],
    network_mode: 'none',
    volumes: [
      fromData + ':/data:ro',
      fromState + ':/state:ro',
      destination + ':/clean',
      destination + 'state:/cleanstate',
    ],
    command: [
      'sh',
      '-ec',
      'test -z "$$(ls -A /clean)" && test -z "$$(ls -A /cleanstate)" && tar cf - -C /data . | tar xf - -C /clean && tar cf - -C /state . | tar xf - -C /cleanstate && diff -qr /data /clean && diff -qr /state /cleanstate',
    ],
  });
  const data = volume || 'handbook',
    state = volume ? volume + 'state' : 'state';
  const scope = 'fieldwork/example/dispatch';
  writeFileSync(
    overlay,
    JSON.stringify({
      volumes,
      services: {
        prepare: {
          volumes: [bind(source), data + ':/sample/handbook', state + ':/sample/state'],
          environment: { FIELDWORK_PILOT: '1' },
        },
        contexture: {
          volumes: [data + ':/handbook', state + ':/state'],
          environment: { CONTEXTURE_CUSTOMER_SCOPE: scope, CONTEXTURE_CASE_SCOPE: scope },
          command: [command + '\nexec contexture serve --bind 0.0.0.0:4780'],
        },
        app: { volumes: [bind(live)] },
        restore: restoreVolumes('handbook', 'state', 'restored'),
        recover: restoreVolumes('good', 'goodstate', 'recovered'),
      },
    })
  );
}
function replay(dir, phase, binding = {}) {
  const result = JSON.parse(
    docker(
      'run',
      '--rm',
      '--network=none',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--pids-limit=64',
      '--memory=256m',
      '--user=node',
      '-v',
      dir + ':/work:ro',
      '-w',
      '/work',
      image,
      'node',
      'scripts/pilot-replay.mjs'
    )
  );
  assert.equal(result.revision, revision(dir));
  const id = phase + '-' + randomUUID();
  return {
    id,
    environment: 'docker-isolated',
    input: 'synthetic-visit',
    isolated: true,
    evidence: hash({ id, binding, result }),
    results: result.results,
  };
}
async function call(role, path, body, expected = 200, product = 'dispatch') {
  const response = await fetch(origin + '/api/v1/workspaces/fieldwork/example/' + product + '/context' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Connection: 'close', Authorization: 'Bearer ' + access[role], 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  assert.equal(
    response.status,
    expected,
    role +
      ' ' +
      path +
      ' ' +
      (body?.change?.action || '') +
      ' ' +
      response.status +
      ' ' +
      (response.ok ? 'unexpected success' : text.slice(0, 200))
  );
  if (expected >= 400) {
    report.denials.push({
      role,
      path: path.split('?')[0],
      product,
      action: body?.change?.action,
      status: expected,
    });
    return;
  }
  return JSON.parse(text);
}
async function deployed(source) {
  const result = await (await fetch(app + '/build', { headers: { Connection: 'close' } })).json();
  assert.equal(result.revision, revision(source));
  return result.revision;
}
async function placement(fault) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
  page.setDefaultTimeout(6000);
  const requests = [];
  page.on('request', (r) => requests.push(r));
  await page.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (options) {
      return attach.call(this, { ...options, mode: 'open' });
    };
  });
  try {
    await page.context().addCookies([{ url: app, name: 'session', value: 'SV-10482' }]);
    await page.goto(app + '/dispatch');
    const warning = await checkWarning(page);
    assert.ok(warning.endsWith('Worker · ' + (fault ? 'billing' : 'none')));
    await page.evaluate(() => {
      const i = document.createElement('input');
      i.value = 'SV-10482';
      document.body.append(i);
      localStorage.setItem('visit', 'SV-10482');
    });
    await page.locator('output').focus();
    await page.keyboard.press('Alt+Shift+C');
    await page
      .getByText(/Static analysis only/)
      .first()
      .waitFor();
    await page
      .getByText(/Confirmation worker checks/)
      .first()
      .waitFor();
    const href = await page.getByRole('link', { name: /Report & investigate/ }).getAttribute('href');
    assert.equal(new URL(href).origin, origin);
    assert.match(href, /sent-confirmation/);
    assert.ok(!href.includes('SV-10482'));
    await page.keyboard.press('Escape');
    await page.locator('#site').check();
    await page.getByRole('button', { name: 'Save visit', exact: true }).click();
    const wait = async (value) =>
      page
        .locator('output')
        .filter({ hasText: 'Worker · ' + value })
        .waitFor();
    await wait('site');
    await page.locator('#repeat').click();
    await wait('duplicate');
    await page.locator('#enabled').uncheck();
    await page.getByRole('button', { name: 'Save visit', exact: true }).click();
    await wait('disabled');
    assert.ok(
      requests.every((r) => new URL(r.url()).origin === app && !r.url().includes('SV-10482') && !r.postData())
    );
    const map = requests.filter((r) => r.url().includes('/map/'));
    assert.ok(map.length);
    for (const r of map) {
      assert.equal(r.url(), app + '/map/dispatch');
      assert.ok(!(await r.allHeaders()).cookie);
    }
    return {
      missing: fault ? 'billing' : 'none',
      valid: 'site',
      duplicate: 'duplicate',
      disabled: 'disabled',
      mapRequests: map.length,
      portalRequests: 0,
    };
  } finally {
    await page.close();
  }
}
async function studio(run) {
  const { revision, fingerprint } = await call('owner', '/studio');
  const page = await browser.newPage();
  await page.goto(app + '/dispatch');
  const actual = await checkWarning(page);
  await page.close();
  const results = [...run.results, { id: 'test:warning#result', actual, status: 'passed' }];
  for (const r of results) {
    const [test, criterion] = r.id.split('#');
    const receipt = {
      id: r.status === 'failed' ? '8241' : randomUUID(),
      test,
      version: 1,
      revision,
      fingerprint,
      suite: 'visit',
      input: run.input,
      environment: test === 'test:warning' ? 'chrome' : run.environment,
      observed_at: new Date(Date.now() - 2000).toISOString(),
      evidence: hash({ r, revision, run: run.evidence }),
      results: [{ criterion, actual: r.actual, status: r.status }],
    };
    const route = '/studio/runs';
    if (test === 'test:delivery') {
      await call('owner', route, receipt, 401);
      await call('runner', route, receipt, 401, 'billing');
      await call('runner', route, { ...receipt, revision: 'incompatible' }, 409);
    }
    const proof = await call('runner', route, receipt);
    assert.deepEqual(await call('runner', route, receipt), proof);
    await call('runner', route, { ...receipt, evidence: 'conflict' }, 409);
  }
  return { fingerprint, observations: results.map(({ id, status }) => ({ id, status })) };
}
function seed() {
  for (const part of ['apps', 'packages', 'scripts'])
    cpSync(join(sample, part), join(healthy, part), { recursive: true });
  cpSync(healthy, base, { recursive: true });
  cpSync(healthy, live, { recursive: true });
  const inject = (path, from, to) => {
    const file = join(base, path);
    const input = readFileSync(file, 'utf8');
    assert.equal(input.split(from).length, 2);
    writeFileSync(file, input.replace(from, to));
  };
  inject(paths[0], "? 'site' : 'none';", "? 'site' : event.verifiedBillingContact ? 'billing' : 'none';");
  inject(paths[1], '  assert.equal(seen.size, 0);\n', '');
}
function install(dir) {
  for (const path of paths) cpSync(join(dir, path), join(live, path));
  compose('restart', '-t', '1', 'app');
  compose('up', '--wait', '--no-deps', '-d', 'app');
}
try {
  seed();
  configure(healthy, 'good');
  stage('building the isolated sample ' + project);
  compose('up', '--wait', '--build', '-d');
  for (const role of roles) access[role] = compose('exec', '-T', 'contexture', 'cat', '/keys/' + role).trim();
  assert.equal(new Set(Object.values(access)).size, roles.length);
  browser = await chromium.launch({ channel: 'chrome' });
  compose('exec', '-T', 'contexture', 'node', '/verify.mjs');
  report.healthyBuild = await deployed(healthy);
  stage('source reconciliation');
  report.accounts = await verifyAccounts();
  report.searches = await checkSearches();
  stage('switching accounts and revisiting protected search history');
  report.accountSwitch = await verifySearchHistory();
  report.trace = await pilotTrace({ origin, owner: access.owner, agent: access.agent, reader: access.reader });
  stage('isolated checks and browser evidence');
  const control = replay(healthy, 'control');
  report.control = await studio(control);
  report.placement = await placement(false);
  stage('authoring and access');
  report.guides = await pilotGuides({
    origin,
    browser,
    owner: access.owner,
    agent: access.agent,
    customer: access.customer,
  });
  stage('owner and reader workbook journeys');
  report.workflows = await pilotWorkflows({
    origin,
    owner: access.owner,
    reader: access.reader,
    agent: access.agent,
    customer: access.customer,
    browser,
    workbook: report.trace.workbook,
  });
  delete report.trace.workbook.tabs;
  stage('restoring authored workflows to an empty service');
  report.workflowRestore = await restoreWorkflows();
  stage('starting a second copy with an injected worker fault');
  compose('stop', '-t', '1', 'contexture');
  configure(base, '');
  install(base);
  compose('up', '--wait', '--force-recreate', '-d', 'contexture');
  report.faultyBuild = await deployed(base);
  report.before = await placement(true);
  const failed = replay(base, 'fault');
  assert.deepEqual(
    failed.results.filter((r) => r.status !== 'passed').map((r) => r.id),
    ['test:worker#result']
  );
  report.incident = await studio(failed);
  await incident(failed);
  const logs = compose('logs', '--no-color');
  for (const value of [...Object.values(access), 'SV-10482'])
    assert.ok(!logs.includes(value) && !JSON.stringify(report).includes(value));
  report.logSentinelsAbsent = true;
  report.finished = new Date().toISOString();
} catch (error) {
  if (error.stderr) console.error(String(error.stderr).slice(-1100));
  throw error;
} finally {
  try {
    await browser?.close();
  } finally {
    if (existsSync(overlay)) {
      // Compose removes only volumes referenced by the active services. Include
      // the healthy copy and the restore profile to cover all three snapshots.
      configure(healthy, 'good');
      compose('--profile', 'restore', 'down', '-t', '1', '--volumes', '--rmi', 'local', '--remove-orphans');
      const remaining = docker('volume', 'ls', '-q', '--filter', 'label=com.docker.compose.project=' + project);
      assert.equal(remaining.trim(), '', 'Check temporary volumes for ' + project);
    }
    rmSync(root, { recursive: true, force: true });
  }
}
console.log(JSON.stringify(report, null, 2));

// Generate only the two local, reviewable hunks. Never run text returned by a client or provider.
function patch(path) {
  const result = spawnSync(
    'diff',
    ['-u', '-L', 'a/' + path, '-L', 'b/' + path, join(base, path), join(healthy, path)],
    { encoding: 'utf8' }
  );
  assert.equal(result.status, 1);
  return result.stdout;
}
function applyPatch(name, diff) {
  const dir = join(root, name);
  cpSync(base, dir, { recursive: true });
  execFileSync('git', ['apply', '--no-index', '--whitespace=error', '-'], { cwd: dir, input: diff });
  assert.equal(revision(dir), revision(healthy));
  return dir;
}
async function incident(failed) {
  const record = 'operation:save-visit',
    placementKey = 'delivery',
    rule = 'business-rule:contact',
    work = 'todo:recipient';
  const projections = (rolledBack) =>
    pilotReleaseStatus({ origin, owner: access.owner, agent: access.agent, browser, caseId: v.id, rolledBack });
  const reason = 'Keep the visit confirmation separate from billing receipts.';
  const checks = failed.results.map((r) => r.id.split('#')[0]);
  const affected = ['document:dispatch', 'feature:visits', 'note:clock'];
  const unchanged = ['note:separate', 'test:warning', 'component:delivery', 'decision:recipient'];
  const row = (id) => call('owner', '/studio?id=' + encodeURIComponent(id)).then((r) => r.detail.record);
  const witnesses = async () => Promise.all(unchanged.map(row));
  const before = await witnesses();
  assert.ok(before.every((r) => r?.id));
  const read = (id) => call('owner', '/cases' + (id ? '?id=' + id : '?record=' + record));
  let v;
  const change = async (role, change, status = 200, request = randomUUID()) => {
    const data = await call(
      role,
      ['agent', 'owner', 'reader', 'reporter'].includes(role) ? '/cases' : '/cases/receipts',
      { request, id: v?.id || '', version: v?.version || 0, change },
      status
    );
    if (status === 200) v = data;
  };
  const snapshot = async () => (await read(v.id)).case;
  const initial = {
    action: 'report',
    record,
    placement: placementKey,
    rule,
    work,
    observation: 'wrong-recipient',
    capture: (await read()).capture,
  };
  await change('reporter', { ...initial, note: 'SV-10482' }, 422);
  await change('reader', initial, 403);
  await change('reporter', initial);
  assert.equal((await snapshot()).reporter, 'reporter');
  await call('customer', '/cases?id=' + v.id, undefined, 401);
  await call('agent', '/cases?id=' + v.id, undefined, 404, 'billing');
  stage('backing up the incident and restoring to empty volumes');
  const previous = await snapshot();
  compose('stop', '-t', '1', 'contexture');
  compose('run', '--rm', '--no-deps', 'restore');
  configure(base, 'restored');
  compose('up', '--wait', '-d', '--no-deps', '--force-recreate', 'contexture');
  assert.deepEqual(await snapshot(), previous);
  await call('customer', '/cases?id=' + v.id, undefined, 401);
  report.inbox = await pilotInbox({
    origin,
    browser,
    owner: access.owner,
    reporter: access.reporter,
    app,
    caseId: v.id,
  });
  const readerView = await call('reader', '/cases?id=' + v.id);
  assert.equal(readerView.case.id, v.id);
  assert.equal(readerView.can_verify, false);
  report.restore = { exactJournal: true, emptyDestination: true, reporterReentry: true, readerReentry: true };
  const confirm = async () => {
    const body = { action: 'confirm', reason, paths, checks, affected, capture: (await read(v.id)).capture };
    await change('agent', body, 409);
    await change('owner', body);
    const intent = (await snapshot()).intent;
    const brief = await call('agent', '/lookup', { id: record, case_id: v.id, objective: 'plan' });
    assert.equal(brief.case.intent, intent.digest);
    assert.deepEqual(brief.case.paths, paths);
    assert.ok(brief.locations.some((a) => a.path === paths[0] && a.line === 5 && a.current));
    assert.equal(brief.case.counterexample, 'test:billing');
    assert.ok(!brief.target.outcome);
    assert.ok(brief.related.some((r) => r.id === 'decision:recipient'));
    assert.equal(brief.checks.length, checks.length);
    report.incidentBrief = {
      paths: brief.case.paths,
      counterexample: brief.case.counterexample,
      checks: brief.case.checks.length,
      bytes: brief.bytes,
    };
    assert.ok(!JSON.stringify(brief).includes('SV-10482'));
    return intent;
  };
  stage('binding the fix to approved scope and running isolated replay');
  const diff = paths.map(patch).join('');
  const proposed = applyPatch('candidate', diff);
  const attempt = async (label, failMerge) => {
    const intent = await confirm();
    const outOfScope = diff.replaceAll(paths[0], 'packages/notifications/Features/Delivery/policy.mjs');
    const submit = { action: 'candidate', reason, intent: intent.digest, diff };
    await change('agent', { ...submit, diff: outOfScope }, 422);
    await change('reporter', submit, 403);
    await change('reader', submit, 403);
    await change('agent', submit);
    for (const role of ['reader', 'reporter']) {
      const summary = await call(role, '/cases?id=' + v.id);
      assert.deepEqual(summary.case.attempts, []);
      assert.equal(summary.case.intent, null);
      assert.equal(summary.drafts, undefined);
      assert.ok(!JSON.stringify(summary).includes('--- a/'));
    }
    const current = async () => (await snapshot()).attempts.at(-1);
    const candidate = (await current()).digest;
    assert.equal((await current()).patch, createHash('sha256').update(diff).digest('hex'));
    const run = replay(proposed, label, { candidate, intent: intent.digest });
    const body = { action: 'replay', candidate, run };
    await change('runner', { ...body, run: { ...run, isolated: false } }, 422);
    await change('runner', { ...body, run: { ...run, results: run.results.slice(1) } }, 422);
    await change('agent', body, 409);
    await change('runner', body);
    const binding = { candidate, reason, replay: (await current()).replay_digest };
    const approval = { action: 'approve', ...binding };
    await change('owner', approval, 409);
    await change('agent', approval, 409);
    await change('reporter', approval, 403);
    await change('qa', { ...approval, replay: 'different' }, 409);
    await change('engineering', approval);
    await change('owner', { action: 'handoff', ...binding }, 409);
    await change('qa', approval);
    await change('owner', { action: 'handoff', ...binding });
    const merged = applyPatch('merged-' + label, diff);
    // Simulate a bad conflict resolution in a separate merge. Never deploy it.
    if (failMerge) cpSync(join(base, paths[0]), join(merged, paths[0]));
    const revisionId = revision(merged);
    const binding2 = { candidate, revision: revisionId };
    const merge = {
      action: 'merge',
      ...binding2,
      base: intent.base,
      evidence: hash([intent.base, diff, revisionId]),
    };
    await change('release', { ...merge, base: 'mismatched' }, 409);
    await change('release', merge);
    const deploy = { action: 'deploy', ...binding2, environment: 'fieldwork', evidence: hash(binding2) };
    await change('release', deploy, 409);
    await change('runner', { action: 'post-merge', ...binding2, run }, 409);
    const post = replay(merged, 'post-' + label, binding2);
    await change('runner', { action: 'post-merge', ...binding2, run: post });
    const outcome = {
      revision: revisionId,
      patch: (await current()).patch,
      base: intent.base,
      brief: intent.brief,
      suite: hash(intent.suite),
      candidate,
      replayProof: binding.replay,
      mergedProof: post.evidence,
      replay: run.results,
      postMerge: post.results,
    };
    if (failMerge) {
      assert.equal(v.state, 'reopened');
      await change('release', deploy, 409);
      assert.equal((await row(work)).fields.Status, 'Open');
      return outcome;
    }
    stage('deploying the tested build to Fieldwork');
    install(merged);
    const build = await deployed(merged);
    await change('release', { ...deploy, evidence: hash([build, post.evidence]) });
    report.deployed = await placement(false);
    const verify = { action: 'verify', ...binding2, placement: placementKey, passed: true, reason };
    await change('owner', verify, 409);
    await change('agent', verify, 409);
    await change('reader', verify, 403);
    const reportView = await call('reporter', '/cases?id=' + v.id);
    assert.deepEqual(reportView.verification, { ...binding2, placement: placementKey });
    assert.equal(reportView.can_verify, true);
    const reader = await call('reader', '/cases?id=' + v.id);
    assert.equal(reader.verification, undefined);
    v = await verifyInBrowser(v.id, build);
    report.reporterVerifiedInBrowser = true;
    assert.equal((await row(work)).fields.Status, 'Open');
    await change('owner', { action: 'accept', candidate, capture: (await read(v.id)).capture, reason });
    const effects = (await snapshot()).events.at(-1).detail.reconciled;
    assert.deepEqual(Object.keys(effects).sort(), [...checks, work, ...affected].sort());
    assert.equal(effects['document:dispatch'].effect, 'Guide review needed');
    assert.equal((await row(work)).fields.Status, 'Done');
    assert.deepEqual(await witnesses(), before);
    const lookup = () => call('agent', '/lookup', { id: rule, objective: 'understand' });
    const accepted = await lookup();
    assert.equal(accepted.release_observations[0].status, 'Release accepted');
    stage('checking the accepted release across the portal');
    report.acceptedViews = await projections(false);
    stage('rolling back and rechecking the original placement');
    install(base);
    const restored = await deployed(base);
    report.rollback = await placement(true);
    await change('release', { action: 'rollback', ...binding2, evidence: hash([restored, build]) });
    assert.equal(v.state, 'reopened');
    assert.equal((await row(work)).fields.Status, 'Open');
    const rollback = await lookup();
    assert.notEqual(rollback.digest, accepted.digest);
    assert.match(rollback.release_observations[0].status, /Rolled back/);
    report.reopenedViews = await projections(true);
    const final = await snapshot();
    assert.equal(final.attempts.length, 2);
    assert.equal(final.attempts[1].rolled_back, true);
    assert.equal(final.attempts[0].post_merge.results.find((r) => r.id === 'test:worker#result').status, 'failed');
    return { ...outcome, effects: Object.keys(effects), unchanged, work: 'Open', attempts: final.attempts.length };
  };
  report.failedMerge = await attempt('rejected', true);
  report.release = await attempt('reviewed', false);
}

// The desktop, receipt, customer and portal authorities use distinct secrets.
// Confirm access at the server even when the browser hides the corresponding controls.
async function verifyAccounts() {
  const directory = {};
  for (const role of roles) {
    const response = await fetch(origin + '/api/v1/workspaces', {
      headers: { Authorization: 'Bearer ' + access[role] },
      redirect: 'error',
    });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    if (!['agent', 'owner', 'reporter', 'reader'].includes(role)) {
      assert.equal(response.status, 401);
      directory[role] = 'denied';
      continue;
    }
    assert.equal(response.status, 200);
    const { role: identity, workspaces } = await response.json();
    assert.equal(identity, role);
    directory[role] = workspaces.map((w) => w.scope.product).sort();
    if (['reader', 'reporter'].includes(role)) {
      assert.deepEqual(directory[role], ['dispatch']);
      await call(role, '/studio', undefined, 404, 'billing');
      await call(role, '/cases', undefined, 404, 'billing');
      await call(role, '/lookup', { id: 'operation:save-visit', objective: 'plan' }, 403);
      await call(role, '/studio', {}, 403);
      await call(role, '/tasks', undefined, 403);
      await call(role, '/proposals', undefined, 403);
    }
  }
  return { distinct: new Set(Object.values(access)).size, directory };
}

// Keep the same ID in both products. Rank the intended record in its own scope.
async function checkSearches() {
  const queries = {
    dispatch: [
      ['business-rule:contact', 'business-rule:contact'],
      ['operation:save-visit', 'operation:save-visit'],
      ['test:worker', 'test:worker'],
      ['decision:recipient', 'decision:recipient'],
      ['visist', 'feature:visits'],
      ['scheudle', 'operation:save-visit'],
      ['repeateed', 'test:duplicate'],
      ['worker.mjs', 'operation:save-visit'],
      ['Visits/api/save.mjs', 'operation:save-visit'],
      ['/dispatch', 'operation:save-visit'],
      ['skip confirmation', 'business-rule:contact'],
      ['missing warning', 'test:warning'],
      ['recipients separate', 'decision:recipient'],
      ['payment timing', 'note:separate'],
    ],
    billing: [
      ['business-rule:contact', 'business-rule:contact'],
      ['operation:send-receipt', 'operation:send-receipt'],
      ['receitps', 'feature:receipts'],
      ['paymnet', 'operation:send-receipt'],
      ['send.mjs', 'operation:send-receipt'],
      ['verified contact', 'business-rule:contact'],
    ],
  };
  const searches = [];
  for (const [product, rows] of Object.entries(queries)) {
    const role = product === 'dispatch' ? 'reader' : 'agent';
    for (const [q, target] of rows) {
      const result = await call(role, '/explore', { section: 'search', q }, 200, product);
      assert.equal(result.scope.product, product);
      const cards = result.list.cards;
      const rank = cards.findIndex((card) => card.id === target) + 1 || null;
      if (q === target) assert.equal(rank, 1, q);
      if (q === 'business-rule:contact')
        assert.equal(
          cards[0].title,
          product === 'billing' ? 'Choose the verified billing contact' : 'Choose the site contact'
        );
      searches.push({
        id: 'fieldwork-' + (searches.length + 1),
        product,
        role,
        q,
        target,
        exact: q === target,
        rank,
        reason: rank ? cards[rank - 1].reason : null,
      });
    }
  }
  await call('reader', '/explore', { section: 'search', q: 'business-rule:contact' }, 404, 'billing');
  assert.equal(searches.length, 20);
  assert.ok(searches.filter((s) => s.rank && s.rank <= 5).length >= 18);
  return searches;
}

async function openSession(role, query) {
  const page = await browser.newPage({ viewport: { width: 1320, height: 900 } });
  page.setDefaultTimeout(10000);
  await usePilotRole(page, origin, access[role]);
  await page.goto(
    origin +
      '/#atlas?' +
      new URLSearchParams({ repo: 'fieldwork', worktree: 'example', product: 'dispatch', ...query })
  );
  return page;
}

async function verifySearchHistory() {
  const query = { section: 'search', q: 'business-rule:contact' };
  const page = await openSession('owner', { product: 'billing', ...query });
  const billing = 'Choose the verified billing contact',
    dispatch = 'Choose the site contact';
  const dispatchURL =
    origin +
    '/#atlas?' +
    new URLSearchParams({ repo: 'fieldwork', worktree: 'example', product: 'dispatch', ...query });
  try {
    await page.getByText(billing, { exact: true }).first().waitFor();
    const billingURL = page.url();
    await page.goto(dispatchURL);
    await page.getByText(dispatch, { exact: true }).first().waitFor();
    await page.unroute(origin + '/api/**');
    await usePilotRole(page, origin, access.reader);
    await page.goBack();
    await page.waitForURL(billingURL);
    const restrictedResponses = [];
    page.on('response', (response) => {
      if (response.url().includes('/api/v1/') && response.url().includes('/billing/') && response.ok())
        restrictedResponses.push(response.status());
    });
    await page.reload();
    await page.getByText('This workspace or snapshot is unavailable', { exact: true }).waitFor();
    assert.equal(await page.getByText(billing, { exact: true }).count(), 0);
    await page.goto(dispatchURL);
    await page.getByText(dispatch, { exact: true }).first().waitFor();
    assert.equal(await page.getByText(billing, { exact: true }).count(), 0);
    assert.deepEqual(restrictedResponses, []);
    const stored = await page.evaluate(async () => ({
      state: history.state,
      local: Object.entries(localStorage),
      session: Object.entries(sessionStorage),
      caches: await caches.keys(),
      databases: await indexedDB.databases(),
    }));
    assert.deepEqual(stored.caches, []);
    assert.deepEqual(stored.databases, []);
    for (const value of [...Object.values(access), billing]) {
      assert.ok(
        !JSON.stringify(stored).includes(value),
        'Private billing result or credential persisted after disconnect'
      );
    }
    return { ownerSearch: true, backDenied: true, readerSearch: true, restrictedResponses: 0, storageClean: true };
  } finally {
    await page.close();
  }
}

async function restoreWorkflows() {
  const ids = report.workflows.ids;
  assert.equal(new Set(ids).size, 14);
  async function capture() {
    const book = await call('reader', '');
    const scope = { repo: 'fieldwork', worktree: 'example', product: 'dispatch' };
    const rows = [];
    for (const id of ids) {
      const result = await call('reader', '/studio?id=' + encodeURIComponent(id));
      assert.deepEqual(result.scope, scope);
      const detail = result.detail;
      assert.equal(detail.record.version, report.workflows.idVersions[id]);
      assert.equal(detail.editable, false);
      assert.equal(detail.record.id, id);
      rows.push({ id, title: detail.record.title, hash: hash(detail.record) });
    }
    return { scope, capture: book.capture, digest: hash(book.records), rows };
  }
  const saved = await capture();
  compose('stop', '-t', '1', 'contexture');
  compose('run', '--rm', '--no-deps', 'recover');
  configure(healthy, 'recovered');
  compose('up', '--wait', '-d', '--no-deps', '--force-recreate', 'contexture');
  assert.deepEqual(await capture(), saved);
  const page = await openSession('reader', { section: 'studio', id: ids[0] });
  try {
    const dialog = page.getByRole('dialog');
    for (const { id, title } of saved.rows) {
      if (id !== ids[0])
        await page.goto(
          origin +
            '/#atlas?' +
            new URLSearchParams({
              repo: 'fieldwork',
              worktree: 'example',
              product: 'dispatch',
              section: 'studio',
              id,
            })
        );
      await dialog.getByRole('heading', { name: title, exact: true }).waitFor();
      assert.equal(await dialog.getByRole('button', { name: 'Edit', exact: true }).count(), 0);
    }
    const stored = await page.evaluate(() =>
      JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)])
    );
    assert.ok(!stored.includes(access.reader));
  } finally {
    await page.close();
  }
  return {
    scope: saved.scope,
    savedCapture: saved.capture,
    handbookDigest: saved.digest,
    restoredReaderLinks: ids.length,
    recordDigests: hash(saved.rows),
    emptyDestination: true,
  };
}

async function verifyInBrowser(caseId, revision) {
  const query = { section: 'cases', id: 'operation:save-visit', edge: caseId };
  const confirm = 'Confirm at original placement';
  const page = await openSession('reader', query);
  try {
    await page.locator('.cs-reply').waitFor();
    assert.equal(await page.getByRole('button', { name: confirm }).count(), 0);
    assert.equal(await page.getByLabel('Reason or question').count(), 0);
    assert.equal(await page.locator('.cs-approach').count(), 0);
  } finally {
    await page.close();
  }
  const reporter = await openSession('reporter', query);
  try {
    const panel = reporter.locator('.cs-shell');
    await panel.getByText(revision.slice(0, 12), { exact: true }).first().waitFor();
    assert.equal(await panel.locator('.cs-approach').count(), 0);
    await panel
      .getByLabel('Reason or question')
      .fill('Verified the corrected recipient and duplicate handling at the delivery placement.');
    const receipt = reporter.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith('/context/cases')
    );
    await panel.getByRole('button', { name: confirm, exact: true }).click();
    const response = await receipt;
    assert.equal(response.status(), 200);
    const result = await response.json();
    assert.equal(result.id, caseId);
    assert.equal(result.state, 'verified');
    return result;
  } finally {
    await reporter.close();
  }
}
