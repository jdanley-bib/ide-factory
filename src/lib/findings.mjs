export const FINDING_SEVERITIES = ['blocker', 'major', 'minor'];
export const FINDING_FIELDS = ['id', 'location', 'severity', 'evidence', 'requiredChange'];
export const MAX_FINDINGS = 50;
export const FINDING_FIELD_LIMITS = { id: 32, location: 200, evidence: 500, requiredChange: 1000 };
export const FINDING_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

const SEVERITY_ORDER = new Map(FINDING_SEVERITIES.map((severity, index) => [severity, index]));

/** Blockers first, then major, then minor, keeping the order given within a severity. */
export function orderFindings(findings) {
  return findings
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => (SEVERITY_ORDER.get(a.finding?.severity) ?? 99) - (SEVERITY_ORDER.get(b.finding?.severity) ?? 99) || a.index - b.index)
    .map((entry) => entry.finding);
}
