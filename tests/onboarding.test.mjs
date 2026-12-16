import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const binary = resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture');
const hooks = resolve('plugins/contexture/hooks');
const attach = ['attach', '--key', 'bookings', '--product', 'portal', '--include', 'api'];

function checkout(t) {
  const tmp = mkdtempSync(join(tmpdir(), 'contexture-onboarding-'));
  const root = join(tmp, 'booking app');
  const env = { HOME: tmp, PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: '1', CONTEXTURE_BIN: binary };
  const owner = randomBytes(32).toString('hex');
  const agent = randomBytes(32).toString('hex');
  let service;
  t.after(async () => {
    if (service && service.exitCode === null && !service.signalCode) {
      const exit = once(service, 'exit');
      service.kill();
      await exit;
    }
    rmSync(tmp, { recursive: true, force: true });
  });

  function run(cmd, args, { cwd = root, vars, input, error } = {}) {
    const result = spawnSync(cmd, args, { cwd, env: { ...env, ...vars }, input, encoding: 'utf8', timeout: 15000 });
    if (result.error) throw result.error;
    if (error) {
      assert.notEqual(result.status, 0, cmd + ' unexpectedly succeeded');
      assert.match(result.stderr, error);
      return;
    }
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }
  const git = (...args) => run('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    '-c', 'core.hooksPath=/dev/null', ...args]);
  const cli = (args, options) => {
    const output = run(binary, args, options);
    if (output) return JSON.parse(output);
  };
  const hook = (name, vars) => run('sh', [join(hooks, name + '.sh')], {
    vars, input: JSON.stringify({ hook_event_name: 'SessionStart', cwd: join(root, 'api') }),
  });
  const file = (name, body) => {
    const path = join(tmp, name + '.json');
    writeFileSync(path, JSON.stringify(body));
    return path;
  };
  const write = (path, text) => writeFileSync(join(root, path), text);
  const read = (name) => JSON.parse(readFileSync(join(root, 'contexture', name + '.json')));

  mkdirSync(join(root, 'api'), { recursive: true });
  mkdirSync(join(root, 'billing'));
  write('api/bookings.py', 'def book(): return "confirmed"\n');
  write('api/credentials.md', 'excluded\n');
  write('billing/invoices.py', 'def invoice(): return "sent"\n');
  symlinkSync('../billing/invoices.py', join(root, 'api/alias.py'));
  git('init', '-q', '-b', 'main');
  git('add', 'api', 'billing');
  git('commit', '-qm', 'Booking and invoice fixtures');

  async function serve(local = false) {
    const { repo, worktree, product } = cli([...attach, '--apply']);
    const probe = createServer().listen(0, '127.0.0.1');
    await once(probe, 'listening');
    const address = '127.0.0.1:' + probe.address().port;
    await new Promise(done => probe.close(done));
    env.CONTEXTURE_URL = 'http://' + address;
    if (!local) env.CONTEXTURE_TOKEN = agent;
    service = spawn(binary, ['serve', '--bind', address], {
      cwd: tmp, stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...env, CONTEXTURE_DATA_DIR: join(root, 'contexture'), CONTEXTURE_STATE_DIR: join(tmp, 'private'),
        ...(local ? {} : { CONTEXTURE_OWNER_TOKEN: owner, CONTEXTURE_AGENT_TOKEN: agent }),
        CONTEXTURE_LOCAL_HANDBOOK_SCOPE: [repo, worktree, product].join('/'),
      },
    });
    for (let i = 0; i < 100 && service.exitCode === null; i++) {
      if (await fetch(env.CONTEXTURE_URL + '/health/ready').then(r => r.ok, () => false)) return env.CONTEXTURE_URL;
      await delay(30);
    }
    assert.fail('The isolated service did not become ready');
  }
  return { root, git, cli, hook, file, write, read, serve, asOwner: { vars: { CONTEXTURE_TOKEN: owner } } };
}

test('attach previews the selected root without writes and refresh covers every product of a monorepo', t => {
  const { root, cli, read, hook, git, write } = checkout(t);
  assert.equal(hook('session-start', { CONTEXTURE_SESSION_HOOK: '1' }), '');
  const plan = cli([...attach, '--plan']);
  assert.equal(plan.eligible_files, 1);
  assert.equal(plan.writes_configuration_on_apply, true);
  assert.equal(existsSync(join(root, 'contexture')), false);
  const registration = cli([...attach, '--apply']);
  for (const [name, value] of Object.entries(plan.scope)) assert.equal(registration[name], value);
  assert.deepEqual(read('products/portal/backend').map(f => f.path), ['api/bookings.py']);
  assert.equal(cli([...attach, '--apply']).changed, 0);
  assert.equal(cli([...attach, '--plan']).writes_configuration_on_apply, false);
  cli(['apply', '--product', 'billing', '--include', 'billing']);
  assert.deepEqual(read('manifest').roots, { portal: ['api'], billing: ['billing'] });
  // With no product named, refresh covers every registered product.
  assert.equal(cli(['refresh', '--quiet']), undefined);
  assert.deepEqual(read('products/billing/backend').map(f => f.path), ['billing/invoices.py']);
  cli(['status'], { vars: { CONTEXTURE_PRODUCT: 'unknown' }, error: /unknown product/ });
  const billing = read('products/billing/index');
  const portal = read('products/portal/index');
  write('api/bookings.py', 'def book(): return "ready"\n');
  write('billing/invoices.py', 'def invoice(): return "paid"\n');
  const selected = { CONTEXTURE_PRODUCT: 'portal' };
  assert.equal(hook('post-commit', selected), '');
  assert.deepEqual(read('products/portal/index'), portal);
  git('commit', '-qam', 'Revise both products');
  assert.equal(hook('post-commit', selected), '');
  assert.equal(read('products/portal/index').revision, git('rev-parse', 'HEAD'));
  assert.deepEqual(read('products/billing/index'), billing);
  assert.equal(cli(['refresh'], { vars: selected }).changed, 0);
});

test('session hook is opt-in and catalog drafts require owner review against the same Git inventory', async t => {
  const { root, serve, cli, git, hook, file, asOwner, write } = checkout(t);
  await serve();
  const status = cli(['status'], { cwd: join(root, 'api') });
  const id = status.inventory_id;
  assert.equal(cli(['plan']).inventory.inventory_id, id);
  assert.equal(hook('session-start', { CONTEXTURE_SESSION_HOOK: '0' }), '');
  const event = JSON.parse(hook('session-start', { CONTEXTURE_SESSION_HOOK: '1' })).hookSpecificOutput;
  assert.equal(event.hookEventName, 'SessionStart');
  assert.ok(event.additionalContext.includes(String(id)));
  const propose = (summary, path = 'api/bookings.py') => ['propose', '--inventory', String(id), '--file',
    file('draft', { kind: 'business-operation', key: 'book', title: 'Book', summary, evidence: [{ path, line: 1 }] })];
  cli(propose('Unrelated invoice', 'billing/invoices.py'), { error: /422/ });
  const draft = propose('A booking produces a confirmation.');
  const proposal = cli(draft);
  assert.equal(proposal.state, 'pending');
  assert.deepEqual(cli(draft), proposal);
  assert.deepEqual(cli(['records']), []);
  const review = p => ['review', String(p.id), 'accept', '--reason', 'Checked the booking source'];
  cli(review(proposal), { error: /403/ });
  assert.equal(cli(review(proposal), asOwner).state, 'accepted');
  assert.equal(cli(['records'])[0].version, 1);
  const pending = cli(propose('A second wording before the change.'));
  write('api/bookings.py', 'def book(): return "waitlisted"\n');
  git('commit', '-qam', 'Change booking behavior');
  cli(['refresh']);
  assert.notEqual(cli(['status']).inventory_id, id);
  cli(review(pending), { ...asOwner, error: /409/ });
  assert.equal(cli(['catalog']).nodes[0].current_inventory, false);
});

test('CLI imports replay safely, preserve edited records and reject a conflicting batch atomically', async t => {
  const { serve, cli, file, asOwner } = checkout(t);
  await serve();
  function entry(kind, key, links = []) {
    return { id: kind + ':' + key, kind, key, title: key, summary: 'Pending', fields: { Text: 'Pending' },
      source: 'Booking notes', row: 2, editable: ['Text'], summary_field: 'Text', links };
  }
  const work = entry('todo', 'confirm');
  const feature = entry('feature', 'reserve', [work.id]);
  const ingest = (records, revision = 'A') => ['import-context', '--file', file('import', { source: 'notes', revision, records })];
  const read = (record, ...args) => cli(['context', '--id', record.id, ...args]);
  const batch = ingest([work, feature]);
  cli(batch, { error: /403/ });
  assert.equal(cli(batch, asOwner).records, 2);
  assert.deepEqual(cli(batch, asOwner), { records: 2, unchanged: true });
  assert.deepEqual(read(feature).related, []);
  assert.equal(read(feature, '--include-work').related[0].id, work.id);
  const baseline = read(work, '--brief').capture;
  const edit = ['edit-context', '--file', file('edit', {
    id: work.id, field: 'Text', value: 'Confirmed', version: 1, reason: 'Verified the booking',
  })];
  cli(edit, { error: /403/ });
  cli(edit, asOwner);
  assert.equal(read(work).record.summary, 'Confirmed');
  assert.equal(read(work, '--capture', baseline).record.summary, 'Pending');
  const changed = { ...feature, summary: 'Updated', fields: { Text: 'Updated' } };
  cli(ingest([changed, work], 'B'), { ...asOwner, error: /409/ });
  assert.equal(read(feature).record.summary, 'Pending');
  assert.equal(read(work).record.summary, 'Confirmed');
  cli(ingest([changed], 'C'), { ...asOwner, error: /422/ });
  cli(ingest([entry('business-rule', 'approval')], 'D'), { ...asOwner, error: /409/ });
  assert.equal(read(feature).record.version, 1);
});

test('local workspace opens directly and rejects foreign API origins and bad credentials', async t => {
  const { serve, cli } = checkout(t);
  const base = await serve(true);
  const url = base + '/api/v1/workspaces';
  const directory = await (await fetch(url)).json();
  assert.equal(directory.role, 'owner');
  assert.equal(cli(['status']).inventory_id, directory.workspaces[0].inventory_id);
  const { repo, worktree, product } = directory.workspaces[0].scope;
  const tasks = await fetch(url + '/' + [repo, worktree, product].join('/') + '/context/tasks');
  assert.equal(tasks.status, 200);
  assert.deepEqual(cli(['agent-tasks']), await tasks.json());
  for (const origin of ['null', 'https://example.org', 'http://localhost:9999']) {
    assert.equal((await fetch(url, {headers:{origin}})).status, 403);
  }
  assert.equal((await fetch(url, {headers:{origin:base}})).status, 200);
  assert.equal((await fetch(url, {headers:{Authorization:'Bearer invalid'}})).status, 401);
  for (const path of ['ticket','open']) {
    assert.equal((await fetch(base + '/api/v1/desktop/' + path, {method:'POST'})).status,404);
  }

});

test('old agent credentials fail closed with recovery instructions for an open MCP session', async t => {
  const {serve,cli}=checkout(t);
  const base=await serve(true);
  const directory=base+'/api/v1/workspaces';
  const {repo,worktree,product}=cli(['status']).scope;
  const lookup=directory+'/'+[repo,worktree,product].join('/')+'/context/lookup';
  const stale=randomBytes(32).toString('hex');
  const headers={Authorization:'Bearer '+stale,'x-contexture-client':'agent'};
  for(const [url,method] of [[directory,'GET'],[lookup,'POST']]){
    const res=await fetch(url,{method,headers});
    assert.equal(res.status,401);
    const {code,message}=await res.json();
    assert.equal(code,'unauthorized');
    assert.match(message,/reconnect Contexture MCP/i);
    assert.match(message,/context --id ID --brief/);
    assert.equal(message.includes(stale),false);
  }
  cli(['context','--id','operation:answer','--brief'],{vars:{CONTEXTURE_TOKEN:stale},error:/401.*reconnect Contexture MCP/i});
  const fresh=await fetch(directory,{headers:{'x-contexture-client':'agent'}});
  assert.equal((await fresh.json()).role,'agent');
});
