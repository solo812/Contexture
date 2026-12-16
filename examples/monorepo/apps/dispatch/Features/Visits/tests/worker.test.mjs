import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeVisit } from '../api/worker.mjs';
import { sendReceipt } from '../../../../billing/Features/Receipts/api/send.mjs';

const event = { id: 'synthetic', enabled: true, siteContact: false, verifiedBillingContact: true };
test('A missing recipient leaves the event available for correction', () => {
  const seen = new Set();
  assert.equal(consumeVisit(event, seen), 'none');
  assert.equal(seen.size, 0);
});
test('The worker uses only the site contact', () => {
  assert.equal(consumeVisit({ ...event, siteContact: true }, new Set()), 'site');
});
test('Opting out stops delivery', () => {
  assert.equal(consumeVisit({ ...event, enabled: false }, new Set()), 'disabled');
});
test('A duplicate event cannot send twice', () => {
  const seen = new Set();
  const ready = { ...event, siteContact: true };
  consumeVisit(ready, seen);
  assert.equal(consumeVisit(ready, seen), 'duplicate');
});
test('Billing uses its own contact with the shared policy', () => {
  assert.equal(sendReceipt(event).status, 'queued');
});
