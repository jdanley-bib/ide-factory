/**
 * The blocked-state code for a refused handoff to review. A missing red needs the most, then a
 * check with no passing record, then a record that only went stale. Null when nothing is unmet.
 */
export function classifyHandoffRefusal({ unpassed = [], missingReds = [] }) {
  if (missingReds.length) return 'red-missing';
  if (unpassed.some((entry) => entry.state !== 'stale')) return 'checks-unmet';
  if (unpassed.length) return 'evidence-stale';
  return null;
}
