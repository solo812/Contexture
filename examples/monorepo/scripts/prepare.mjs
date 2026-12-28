// Build a disposable, isolated source checkout. Only the sample handbook is persistent.
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  chmodSync,
  chownSync,
  readdirSync,
  rmSync,
} from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { products, shared } from './products.mjs';
import { guideIssue } from './lab.mjs';
const example = fileURLToPath(new URL('../', import.meta.url));
const plugin = resolve(example, '../../plugins/contexture/skills');
const { apply, entry } = await import(pathToFileURL(join(plugin, 'contexture-maintain/scripts/apply.mjs')));
const { trace } = await import(pathToFileURL(join(plugin, 'contexture-maintain/scripts/trace.mjs')));

function seed(root, product, p) {
  const dir = join(root, 'contexture/products', product);
  const source = 'apps/' + product + '/Features/' + p.feature;
  const key = p.feature.toLowerCase();
  const feature = 'feature:' + key;
  const rule = 'business-rule:contact';
  const test = 'test:delivery';
  const api = source + '/api/' + p.handler + '.mjs';
  const file = source + '/tests/' + p.handler + '.test.mjs';
  const paths = [source + '/ui/index.html', api, shared];
  const dispatch = product === 'dispatch';
  const worker = source + '/api/worker.mjs';
  const regression = source + '/tests/worker.test.mjs';
  if (dispatch) paths.push(worker);
  const clip = (path, title) => {
    const code = readFileSync(join(root, path), 'utf8');
    return {
      path,
      title,
      code,
      line: 1,
      start: 1,
      end: code.trimEnd().split('\n').length,
      digest: createHash('sha256').update(code).digest('hex'),
    };
  };
  const clips = paths.map((path, i) =>
    clip(path, [p.action, p.name + ' API', 'Shared delivery policy', 'Visit confirmation worker'][i])
  );
  const evidence = clips.map((c) => ({
    path: c.path,
    sha256: c.digest,
    role: c.title,
    line: c.path === worker ? 5 : c.line,
  }));
  function record(kind, id, title, summary, links, fields, proof = evidence) {
    const row = { ...entry(kind, id, title, summary, links, fields), evidence: proof };
    const dest = join(dir, kind + 's', id + '.json');
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, JSON.stringify(row, null, 2) + '\n');
  }
  const branches = ['missing-contact', 'queued', 'disabled'].map((id, i) => ({
    id,
    title: ['Missing contact', 'Queue notification', 'Notifications disabled'][i],
    route: '/' + product,
    placement: p.action,
    condition: ['No ' + p.contact, 'Available ' + p.contact, 'Opted out'][i],
    result: p.result + ' · ' + ['Warning shown', 'Notification queued', 'No notification'][i],
    steps: clips.map((c, n) => ({
      title: c.title,
      role: ['Frontend', 'API endpoint', 'Business logic', 'Background job'][n],
      path: c.path,
      line: [4, 4, 4, 5][n],
      rules: n ? [rule] : [],
    })),
  }));
  const common = { Owner: p.name, Roles: p.role, 'Business area': p.name, Route: '/' + product };
  const links = [rule, 'component:delivery', test];
  if (dispatch) links.push('decision:recipient', 'todo:recipient', 'test:worker');
  const excerpts = { 'Source excerpts': JSON.stringify(clips), 'Entry paths': JSON.stringify(branches) };
  record('feature', key, p.feature, p.rule, links, {
    ...common,
    ...excerpts,
    'Shared expectations': JSON.stringify({ 'component:delivery': { rule, group: p.contact } }),
  });
  record('business-rule', 'contact', 'Choose the ' + p.contact, p.rule, [feature], {
    Owner: p.name,
    Rationale: 'The two products have different recipients.',
    Authority: 'Sample policy',
    Status: 'Example',
  });
  record('operation', p.operation, p.title, p.rule, [feature, ...links], {
    ...common,
    ...excerpts,
    ...(dispatch
      ? { Counterexample: 'test:billing', 'Coverage gap': 'Worker timeout recovery remains unverified.' }
      : {}),
  });
  record(
    'component',
    'delivery',
    'Shared delivery policy',
    'Only queue a notification when its selected contact is available.',
    [feature],
    { 'Source excerpts': JSON.stringify([clips[2]]) },
    [evidence[2]]
  );
  const tc = clip(file, p.test);
  record(
    'test',
    'delivery',
    p.test,
    p.assertion,
    [feature, rule, 'operation:' + p.operation],
    {
      Given: 'No site contact and a verified billing contact',
      When: p.action,
      Criteria: JSON.stringify([
        {
          key: 'recipient',
          level: 'Unit',
          then: p.expectation,
          setup: 'Synthetic order 042',
          path: file,
          line: 7,
          end: 7,
          assertion: p.assertion,
        },
      ]),
    },
    [{ role: 'Recipient assertion', path: file, line: 7, sha256: tc.digest }]
  );
  const extra = [];
  if (dispatch) {
    const related = [feature, rule, 'operation:' + p.operation];
    record(
      'todo',
      'recipient',
      'Check the confirmation worker',
      'Verify the worker skips missing recipients.',
      [...related, 'test:worker'],
      { Status: 'Open', Type: 'Bug', 'Studio schema': '1', Scope: feature }
    );
    record(
      'decision',
      'recipient',
      'Keep recipients separate',
      'Use the site for visits. Use the verified billing contact for receipts.',
      related,
      { Status: 'Accepted' }
    );
    record(
      'document',
      'dispatch',
      'Visit confirmation guide',
      'A warning means the appointment is saved without confirmation.',
      related,
      { Audience: 'Support' }
    );
    record('note', 'clock', 'Clock review', 'Check the worker clock before comparing timestamps.', related, {});
    record('note', 'separate', 'Payment timing', 'Reconcile payment timing separately.', [], {});
    extra.push({ path: worker, role: 'Confirmation worker', start: 3, end: 7 });
    for (const [id, marker, title, expectation] of [
      ['worker', 'consumeVisit(event, seen)', 'Missing site contact', 'none'],
      ['valid', 'siteContact: true }, new Set()', 'Available site contact', 'site'],
      ['disabled', 'enabled: false }, new Set()', 'Disabled confirmation', 'disabled'],
      ['duplicate', 'consumeVisit(ready, seen),', 'Repeated event', 'duplicate'],
      ['billing', 'sendReceipt(event)', 'Billing still queues the receipt', 'queued'],
      ['warning', 'assert.match(', 'Browser shows the missing contact warning', 'missing site contact'],
    ]) {
      const browser = id === 'warning';
      const path = browser ? source + '/tests/placement.mjs' : regression;
      const span = clip(path, title);
      const lines = span.code.split('\n');
      const line = lines.findIndex((x) => x.includes(marker)) + 1;
      if (!line) throw Error('Missing assertion for ' + id);
      const assertion = lines[line - 1].trim();
      record(
        'test',
        id,
        title,
        expectation,
        related,
        {
          Given: title,
          When: p.action,
          Criteria: JSON.stringify([
            {
              key: 'result',
              level: browser ? 'Browser' : 'Integration',
              then: expectation,
              setup: 'Synthetic order 042',
              path,
              line,
              end: line,
              assertion,
            },
          ]),
        },
        [{ role: title, path, line, sha256: span.digest }]
      );
      if (id === 'worker' || browser) extra.push({ path, role: title, start: line, end: line, assertion });
    }
  }
  const options = { root, product, layer: 'backend', id: undefined };
  const item = trace('list', options).items.find((i) => i.id.startsWith('backend:' + key));
  if (!item) throw Error('Missing handler in backend inventory');
  const claim = trace('claim', { ...options, id: item.id, worker: 'fixture' }).task.claim.token;
  trace(
    'submit',
    { ...options, id: item.id, claim },
    {
      operation: p.operation,
      providers: [],
      external: [],
      context: 'Review the caller and the common delivery policy.',
      finding: p.rule,
      gaps: 'Fixture only. No external delivery is attempted.',
      complete: true,
      evidence: [
        ...extra,
        { path: api, role: 'Caller', start: 3, end: 5 },
        { path: shared, role: 'Delivery policy', start: 2, end: 4 },
        { path: file, role: 'Unit test', start: 7, end: 7, assertion: p.assertion },
      ],
    }
  );
}

export function prepare(root, snapshot, generate = false) {
  if (existsSync(join(root, '.git'))) throw Error('Use a fresh, disposable directory.');
  for (const part of ['apps', 'packages']) cpSync(join(example, part), join(root, part), { recursive: true });
  execFileSync('git', ['init', '--quiet', '--template=', root]);
  if (!generate && !existsSync(join(root, 'contexture/manifest.json')))
    cpSync(snapshot, join(root, 'contexture'), { recursive: true, force: false, errorOnExist: true });
  const reports = [];
  for (const [product, p] of Object.entries(products)) {
    const opts = {
      root,
      repo: 'fieldwork',
      product,
      include: ['apps/' + product, 'packages/notifications'],
      workingTree: true,
    };
    const report = apply(opts);
    if (generate) {
      seed(root, product, p);
      apply(opts);
    }
    reports.push({ product, review: report.review, changed: report.changed, counts: report.counts });
  }
  if (generate) {
    const file = join(root, 'contexture/manifest.json');
    const schemaVersion = JSON.parse(readFileSync(join(example, '../../manifest.json'))).version;
    writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file)), schemaVersion }, null, 2) + '\n');
  }
  const inspect = JSON.parse(
    execFileSync(process.execPath, [join(plugin, 'document-product/scripts/document-product.mjs'), '--inspect'], {
      cwd: root,
    })
  );
  console.log(JSON.stringify({ mode: inspect.mode, products: reports }));
  return reports;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = mkdtempSync(join(tmpdir(), 'fieldwork-'));
  try {
    if (process.argv[2] === '--generate') {
      const dest = resolve(process.argv[3]);
      if (existsSync(dest)) throw Error('Choose a new output directory.');
      prepare(root, null, true);
      cpSync(join(root, 'contexture'), dest, { recursive: true });
    } else if (process.argv[2] === '--compose') {
      const data = '/sample/handbook';
      if (!existsSync('/sample/keys') || !existsSync('/sample/state'))
        throw Error('Start with the sample Compose project.');
      const pilot = process.env.FIELDWORK_PILOT === '1';
      const roles = pilot
        ? ['owner', 'reader', 'reporter', 'agent', 'customer', 'runner', 'engineering', 'qa', 'release']
        : ['owner', 'reader', 'reporter', 'agent'];
      for (const role of roles) {
        const key = '/sample/keys/' + role;
        if (!existsSync(key)) writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
      }
      const issue = guideIssue(data, join(example, 'contexture'));
      if (issue) throw Error(issue);
      const folder = join(root, 'contexture');
      if (existsSync(join(data, 'manifest.json'))) cpSync(data, folder, { recursive: true });
      prepare(root, join(example, 'contexture'), pilot && !existsSync(join(data, 'manifest.json')));
      cpSync(folder, data, { recursive: true });
      function protect(path) {
        const dir = readdirSync(path, { withFileTypes: true });
        for (const item of dir) {
          if (item.isDirectory()) protect(join(path, item.name));
          else if (item.isFile()) chownSync(join(path, item.name), 65532, 65532);
          else throw Error('Unexpected file in example.');
        }
        chownSync(path, 65532, 65532);
        chmodSync(path, 0o700);
      }
      protect(data);
      protect('/sample/keys');
      protect('/sample/state');
    } else prepare(root, join(example, 'contexture'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
