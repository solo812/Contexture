import test from 'node:test';
import assert from 'node:assert/strict';
import { saveVisit } from '../api/save.mjs';

test('A billing contact alone cannot receive a visit confirmation', () => {
  const result = saveVisit({ enabled: true, siteContact: false, verifiedBillingContact: true });
  assert.deepEqual(result, { saved: true, status: 'missing-contact', warning: true });
  assert.equal(saveVisit({ enabled: true, siteContact: true }).status, 'queued');
  assert.equal(saveVisit({ enabled: false, siteContact: true }).status, 'disabled');
});
