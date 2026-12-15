import test from 'node:test';
import assert from 'node:assert/strict';
import { sendReceipt } from '../api/send.mjs';

test('Only the verified billing contact receives a receipt', () => {
  const result = sendReceipt({ enabled: true, siteContact: false, verifiedBillingContact: true });
  assert.deepEqual(result, { paid: true, status: 'queued', warning: false });
  assert.equal(sendReceipt({ enabled: true, siteContact: true }).status, 'missing-contact');
  assert.equal(sendReceipt({ enabled: false, verifiedBillingContact: true }).status, 'disabled');
});
