// Native records and synthetic sources for the disposable, authenticated API.
// No credentials, user profiles or provider settings are inherited.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { buildLibrary } from '../design/atlas/model.mjs';

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data));
}
const digest = (content) => createHash('sha256').update(content).digest('hex');
function fixture(root, product) {
  const dir = join(root, 'contexture/products', product);
  for (const layer of ['frontend', 'tests', 'documentation', 'backend']) write(join(dir, layer + '.json'), []);
  write(join(dir, 'index.json'), { revision: '8e41a0f', source: 'Synthetic example' });
  return (id, title, summary, fields = {}, links = []) => {
    const [kind, key] = id.split(':');
    write(join(dir, kind + 's', key + '.json'), {
      kind,
      key,
      id,
      title,
      summary,
      fields: { Title: title, Description: summary, ...fields },
      version: 1,
      links,
      source: 'Repository',
      row: 1,
      history: [],
      editable: ['Title', 'Description'],
      title_field: 'Title',
      summary_field: 'Description',
    });
  };
}
function commerce(root) {
  const record = fixture(root, 'commerce');
  const policy = 'src/RefundPolicy.cs';
  const clips = [
    [policy, 'Approval check', 'if (!manager && cents >= 50000) return Hold();'],
    ['web/Refund.ts', 'Refund panel', 'submit(amount)'],
    ['src/RefundApi.cs', 'Refund API', 'return check(cents);'],
    ['src/Ledger.cs', 'Refund ledger', 'saveAndEnqueue();'],
    ['src/Approval.cs', 'Approval task', 'queueTask();'],
    ['src/Receipt.cs', 'Send receipt', 'sendOnce();'],
  ].map(([path, title, code]) => ({ path, title, code, start: 1, line: 1, end: 1, digest: digest(code) }));
  write(
    join(root, 'contexture/products/commerce/backend.json'),
    clips.map(({ path, digest }) => ({ path, digest }))
  );
  const roles = ['Business logic', 'Frontend', 'API endpoint', 'Database', 'Background job', 'Background job'];
  const step = (i) => ({
    title: clips[i].title,
    path: clips[i].path,
    line: 1,
    role: roles[i],
    async: i >= 4,
    rules: i === 0 ? ['business-rule:threshold'] : [],
  });
  const common = { route: '/orders/refund', placement: 'Amount' };
  const boundary = {
    step: 3,
    digest: clips[0].digest,
    rule: 'business-rule:threshold',
    version: 1,
    operand: 'cents',
    decision: '>',
    observed: '>=',
    limit: 50000,
    unit: '$',
    actor: 'Support agent',
    exempt: 'Manager',
    matched: 'Hold',
    otherwise: 'Settle',
  };
  const branches = [
    {
      ...common,
      id: 'settle',
      boundary,
      title: 'Standard refund',
      condition: 'Support below $500 or manager approval',
      result: 'Settle and send receipt',
      steps: [1, 2, 0, 3, 5].map(step),
    },
    {
      ...common,
      id: 'held',
      boundary,
      title: 'Held for approval',
      condition: 'Support at $500 or above',
      result: 'Approval requested',
      steps: [1, 2, 0, 4].map(step),
    },
    {
      ...common,
      id: 'unknown',
      title: 'Unmapped job',
      steps: [step(1), { title: '<img onerror=alert(1)>', role: 'Unknown worker', async: true }],
    },
  ];
  const fields = {
    'Business area': 'Orders & returns',
    Roles: 'Support agent\nManager',
    Owner: 'Payments',
    'Source excerpts': JSON.stringify(clips),
    'Entry paths': JSON.stringify(branches),
    'Coverage gap':
      'At exactly $500 support can settle under the approved decision. The source holds the request. No boundary assertion.',
    Risk: 'Mismatch',
  };
  record(
    'business-rule:threshold',
    'Allow routine refunds through $500',
    'Only amounts over $500 require manager approval.',
    {
      Status: 'Approved',
      Owner: 'Payments',
      'Source excerpts': JSON.stringify(clips.slice(0, 1)),
    }
  );
  record(
    'feature:payments',
    'Process refunds',
    'Manage a payment reversal.',
    { 'Business area': 'Orders & returns' },
    ['business-rule:threshold']
  );
  record(
    'operation:refund',
    'Issue a refund',
    'Return funds to the original payment method and email the customer a receipt.',
    fields,
    ['business-rule:threshold', 'feature:payments']
  );
  record(
    'operation:return',
    'Return an item',
    'Handle a refund from the returns desk.',
    { 'Source excerpts': JSON.stringify(clips.slice(0, 1)) },
    ['business-rule:threshold']
  );
  record('feature:locked', 'Restricted implementation', 'Source restricted in the explorer.', {
    'Source access': 'owner',
    'Source excerpts': JSON.stringify([{ path: 'src/HiddenSentinel.cs', line: 1, code: 'internal-only-example' }]),
  });
}
function large(root) {
  const record = fixture(root, 'scale');
  const atlas = (file) =>
    JSON.parse(readFileSync(new URL('../design/atlas/' + file + '.json', import.meta.url), 'utf8'));
  const { features, parts, byId } = buildLibrary({
    ...atlas('workspace'),
    scale: atlas('scale'),
    library: atlas('library'),
  });
  for (const part of parts)
    record('component:' + part.id, part.title, part.summary, {
      Analysis: 'Dynamic callers remain unknown.',
      'Source excerpts': JSON.stringify([{ path: part.path, line: 38, code: part.source }]),
    });
  for (const f of features) {
    const links = f.parts.map((i) => 'component:part' + i);
    const expected = {};
    if (f.parts.includes(0)) {
      const group =
        { F001: 'Site contact', F002: 'Site contact', F003: 'Suppress delivery', F144: 'Billing contact' }[f.id] ||
        'Inherited preferences';
      expected['component:part0'] = { rule: 'business-rule:' + f.rules[6], group };
    }
    for (const key of f.rules) {
      const rule = byId.get(key);
      links.push('business-rule:' + key);
      record('business-rule:' + key, rule.title, rule.body, { Why: rule.why, Owner: rule.owner });
    }
    record(
      'feature:' + f.id,
      f.title,
      f.summary,
      {
        'Business area': f.area,
        Aliases: { F001: 'Book an appointment', F144: 'Email billing confirmation' }[f.id] || '',
        Roles: f.role,
        Owner: f.team,
        Route: f.endpoint,
        Risk: f.id === 'F001' ? 'Failing check' : f.id === 'F144' ? 'Recheck' : '',
        'Shared expectations': JSON.stringify(expected),
      },
      links
    );
  }
}

export async function explorerFixture(t, { scale = false, env = {}, sample } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), 'contexture-explorer-'));
  let proc;
  t.after(async () => {
    if (proc?.pid && proc.exitCode === null && !proc.signalCode) {
      const done = once(proc, 'exit');
      proc.kill();
      await done;
    }
    rmSync(tmp, { recursive: true, force: true });
  });
  const root = join(tmp, 'app');
  const scope = { repo: 'sample', worktree: 'local', product: sample?.product ?? 'commerce' };
  const owner = randomBytes(32).toString('hex'),
    agent = randomBytes(32).toString('hex');
  write(join(root, 'contexture/manifest.json'), {
    format: 'contexture/1',
    repo: scope.repo,
    products: sample ? [scope.product] : ['commerce', 'other', ...(scale ? ['scale'] : [])],
  });
  if (sample) sample.seed(fixture(root, scope.product));
  else {
    commerce(root);
    fixture(root, 'other')('operation:refund', 'Other product sentinel', 'Same ID, different scope.');
    if (scale) large(root);
  }
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  proc = spawn(
    resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture'),
    ['serve', '--bind', '127.0.0.1:' + port],
    {
      cwd: tmp,
      env: {
        CONTEXTURE_DATA_DIR: join(root, 'contexture'),
        CONTEXTURE_STATE_DIR: join(tmp, 'private'),
        CONTEXTURE_WORKTREE: scope.worktree,
        CONTEXTURE_UI_DIR: resolve('web/dist'),
        CONTEXTURE_OWNER_TOKEN: owner,
        CONTEXTURE_AGENT_TOKEN: agent,
        ...env,
      },
    }
  );
  await once(proc, 'spawn');
  const base = 'http://127.0.0.1:' + port,
    path = '/api/v1/workspaces/sample/local/' + scope.product;
  for (let i = 0; i < 120; i++) {
    if (
      await fetch(base + '/health/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(40);
  }
  async function request(body, token = owner, status = 200, product = scope.product) {
    const response = await fetch(base + '/api/v1/workspaces/sample/local/' + product + '/context/explore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, JSON.stringify(body));
    return response.json();
  }
  return { base, path, owner, agent, scope, tmp, root, request };
}
