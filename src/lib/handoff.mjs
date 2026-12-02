/**
 * The blocked-state code for a refused handoff to review. A check with no passing record comes
 * first, then a record that only went stale. Null when nothing is unmet.
 */
export function classifyHandoffRefusal({ unpassed = [] }) {
  if (unpassed.some((entry) => entry.state !== 'stale')) return 'checks-unmet';
  if (unpassed.length) return 'evidence-stale';
  return null;
}
