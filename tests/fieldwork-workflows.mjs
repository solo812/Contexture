// Focused native check for the same journeys called in the Compose pilot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { freshHandbook, workbookSource } from '../examples/monorepo/scripts/pilot-trace.mjs';
import { pilotWorkflows } from '../examples/monorepo/scripts/pilot-workflows.mjs';

function ephemeralAccounts() {
  return Object.fromEntries(
    ['reader', 'owner', 'agent', 'customer'].map((name) => [name, randomBytes(32).toString('hex')]),
  );
}

test('P12.2 fail before opening the workspace on mismatched source rows or reused identities', async () => {
  const accounts = ephemeralAccounts();
  const workbook = workbookSource();
  const attempt = (overrides) => pilotWorkflows({ origin: 'http://127.0.0.1:0', ...accounts, workbook, ...overrides });
  await assert.rejects(attempt({ reader: accounts.owner }), assert.AssertionError);
  const wrong = structuredClone(workbook);
  wrong.tabs.lists.rows[1][0] = 'wrong-rule';
  await assert.rejects(attempt({ workbook: wrong }), /wrong-rule/);
  const altered = structuredClone(workbook);
  altered.tabs['business-rule'].rows[3][3] = 'Different text, same source row count.';
  await assert.rejects(attempt({ workbook: altered }), /Unexpected canonical text hash/);
});

test('P12.2 verify fourteen workbook journeys in the live service, retaining source-only Billing', async (t) => {
  const { chromium } = await import(process.env.CONTEXTURE_PLAYWRIGHT_MODULE || 'playwright');
  const workbook = workbookSource();
  const accounts = ephemeralAccounts();
  const roleEnv = Object.fromEntries(
    Object.entries(accounts).map(([key, value]) => ['CONTEXTURE_' + key.toUpperCase() + '_TOKEN', value]),
  );
  const tmp = mkdtempSync(join(tmpdir(), 'fieldwork-workflows-'));
  let browser, child;
  t.after(async () => {
    await browser?.close();
    if (child?.pid && child.exitCode === null && !child.signalCode) {
      const done = once(child, 'exit');
      child.kill();
      await done;
    }
    rmSync(tmp, { recursive: true, force: true });
  });
  const root = freshHandbook(tmp);
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const address = '127.0.0.1:' + socket.address().port;
  await new Promise((done) => socket.close(done));
  const scope = 'fieldwork/example/dispatch';
  child = spawn(resolve(process.env.CONTEXTURE_TEST_BIN || 'target/debug/contexture'), ['serve', '--bind', address], {
    cwd: tmp,
    env: {
      CONTEXTURE_DATA_DIR: root,
      CONTEXTURE_STATE_DIR: join(tmp, 'state'),
      CONTEXTURE_WORKTREE: 'example',
      CONTEXTURE_UI_DIR: resolve('web/dist'),
      CONTEXTURE_CASE_SCOPE: scope,
      CONTEXTURE_CUSTOMER_SCOPE: scope,
      ...roleEnv,
    },
  });
  await once(child, 'spawn');
  const origin = 'http://' + address;
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(origin + '/health/ready')
        .then((r) => r.ok)
        .catch(() => false)
    )
      break;
    await delay(40);
  }
  browser = await chromium.launch({ channel: 'chrome' });
  const result = await pilotWorkflows({ origin, browser, workbook, ...accounts });
  assert.equal(result.ids.length, 14);
  assert.equal(Object.values(result.workflow).flatMap((r) => r.source).length, 16);
  assert.equal(result.sourceOnly.unchanged, true);
  for (const token of Object.values(accounts)) assert.ok(!JSON.stringify(result).includes(token));
  t.diagnostic(
    JSON.stringify({
      created: result.created,
      reviews: result.reviews,
      requests: result.requests,
      links: result.readerLinks,
    }),
  );
});
