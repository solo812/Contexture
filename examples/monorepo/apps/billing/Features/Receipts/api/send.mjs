import { planDelivery } from '../../../../../packages/notifications/Features/Delivery/policy.mjs';

export function sendReceipt({ enabled, verifiedBillingContact }) {
  const status = planDelivery({ enabled, addressAvailable: verifiedBillingContact });
  return { paid: true, status, warning: status === 'missing-contact' };
}
