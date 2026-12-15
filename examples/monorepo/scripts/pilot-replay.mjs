// Fixed synthetic inputs and a closed suite. The service never runs submitted code.
import { saveVisit } from '../apps/dispatch/Features/Visits/api/save.mjs';
import { consumeVisit } from '../apps/dispatch/Features/Visits/api/worker.mjs';
import { sendReceipt } from '../apps/billing/Features/Receipts/api/send.mjs';
import { revision } from './build.mjs';
import { spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import assert from 'node:assert/strict';

const event = { id: 'synthetic', enabled: true, siteContact: false, verifiedBillingContact: true };
const present = { ...event, siteContact: true };
const results = [];
function check(id, expected, observe) {
  const start = performance.now();
  const actual = observe();
  const duration_ms = Math.ceil(performance.now() - start);
  results.push({
    id: 'test:' + id + (id === 'delivery' ? '#recipient' : '#result'),
    actual,
    assertion: 'Equal to ' + expected,
    status: actual === expected ? 'passed' : 'failed',
    duration_ms,
  });
}
check('delivery', 'missing-contact', () => saveVisit(event).status);
check('worker', 'none', () => consumeVisit(event, new Set()));
check('valid', 'site', () => consumeVisit(present, new Set()));
check('disabled', 'disabled', () => consumeVisit({ ...present, enabled: false }, new Set()));
check('duplicate', 'duplicate', () => {
  const seen = new Set();
  consumeVisit(present, seen);
  return consumeVisit(present, seen);
});
check('billing', 'queued', () => sendReceipt(event).status);
const tests = spawnSync(
  process.execPath,
  [
    '--test',
    'apps/dispatch/Features/Visits/tests/save.test.mjs',
    'apps/dispatch/Features/Visits/tests/worker.test.mjs',
    'apps/billing/Features/Receipts/tests/send.test.mjs',
  ],
  { timeout: 10000, encoding: 'utf8' }
);
assert.ifError(tests.error);
assert.match(tests.stdout, /# tests 7\b/);
assert.equal(tests.status, results.every((r) => r.status === 'passed') ? 0 : 1);
assert.match(tests.stdout, new RegExp('# fail ' + results.filter((r) => r.status === 'failed').length + '\\b'));
assert.deepEqual(Object.keys(networkInterfaces()), ['lo']);
assert.equal(process.getuid(), 1000);
console.log(JSON.stringify({ revision: revision(process.cwd()), results }));
