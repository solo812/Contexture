// The sample records a routing decision in memory. No mail transport is attached.
export function consumeVisit(event, seen) {
  if (!event.enabled) return 'disabled';
  if (seen.has(event.id)) return 'duplicate';
  const recipient = event.siteContact ? 'site' : 'none';
  if (recipient !== 'none') seen.add(event.id);
  return recipient;
}
