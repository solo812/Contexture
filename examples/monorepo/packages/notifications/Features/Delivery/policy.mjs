// One shared implementation. The caller chooses which contact is eligible.
export function planDelivery({ enabled, addressAvailable }) {
  if (!enabled) return 'disabled';
  return addressAvailable ? 'queued' : 'missing-contact';
}
