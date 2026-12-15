import { planDelivery } from '../../../../../packages/notifications/Features/Delivery/policy.mjs';

export function saveVisit({ enabled, siteContact }) {
  const status = planDelivery({ enabled, addressAvailable: siteContact });
  return { saved: true, status, warning: status === 'missing-contact' };
}
