import { halted } from './layout.mjs';
import { describeShare, effectiveShare, writeShareSetting } from './reflection-consent.mjs';
import { buildIssue, declineFinding, listFindings, readFinding, reflectRun } from './reflection.mjs';

export const REFLECT_USAGE = 'Usage: idefactory reflect run | list | preview <fingerprint> | decline <fingerprint> | share on|off|status | submit [--dry-run] [--json] [--path dir]';

function findingLine(finding) {
  const target = finding.code ?? finding.command;
  const unit = Object.keys(finding.counts).find((key) => key !== 'occurrences');
  return [
    finding.fingerprint,
    finding.status,
    finding.detector,
    target ? `(${target})` : null,
    `occurrences=${finding.counts.occurrences}`,
    `${unit}=${finding.counts[unit]}`,
  ].filter(Boolean).join(' ');
}

function requireFingerprint(parsed) {
  const [, fingerprint, extra] = parsed.rest;
  if (!fingerprint || extra !== undefined) throw new Error(REFLECT_USAGE);
  return fingerprint;
}

function runReflect(project, parsed, out) {
  if (halted(project)) throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  const result = reflectRun(project);
  if (parsed.flags.json) {
    out(JSON.stringify({ findings: result.findings, written: result.written, warranted: result.warranted }, null, 2));
    return 0;
  }
  if (result.findings.length === 0) {
    out('No findings: no detector pattern is present in the recorded records.');
    return 0;
  }
  out(`Findings: ${result.findings.length} (${result.written.length} written, ${result.warranted.length} newly warranted)`);
  for (const finding of result.findings) out(findingLine(finding));
  return 0;
}

function listReflect(project, parsed, out) {
  const rows = listFindings(project);
  if (parsed.flags.json) {
    out(JSON.stringify({
      findings: rows.map((row) => ({ fingerprint: row.fingerprint, finding: row.finding, problems: row.problems })),
    }, null, 2));
    return 0;
  }
  if (rows.length === 0) {
    out('No findings. Run: idefactory reflect run');
    return 0;
  }
  for (const row of rows) {
    out(row.problems.length === 0 ? findingLine(row.finding) : `${row.fingerprint} invalid (${row.problems.join(', ')})`);
  }
  return 0;
}

function previewReflect(project, parsed, out) {
  const fingerprint = requireFingerprint(parsed);
  const finding = readFinding(project, fingerprint);
  const issue = buildIssue(finding);
  out(parsed.flags.json ? JSON.stringify({ fingerprint, status: finding.status, title: issue.title, body: issue.body }, null, 2) : issue.body);
  return 0;
}

function declineReflect(project, parsed, out) {
  const fingerprint = requireFingerprint(parsed);
  const changed = declineFinding(project, fingerprint);
  if (parsed.flags.json) out(JSON.stringify({ fingerprint, status: 'declined', changed }, null, 2));
  else out(changed ? `Declined ${fingerprint}. It will not be submitted.` : `${fingerprint} was already declined.`);
  return 0;
}

function shareReflect(project, parsed, env, out) {
  const [, value, extra] = parsed.rest;
  if (!['on', 'off', 'status'].includes(value) || extra !== undefined) {
    throw new Error('Usage: idefactory reflect share on|off|status [--json] [--path dir]');
  }
  if (value !== 'status') writeShareSetting(project, value);
  const state = effectiveShare(project, env);
  if (parsed.flags.json) out(JSON.stringify(state, null, 2));
  else for (const line of describeShare(state)) out(line);
  return 0;
}

/** Dispatch `idefactory reflect <sub>`. Returns the exit code. */
export async function handleReflect(project, parsed, ctx) {
  const { out, env } = ctx;
  switch (parsed.rest[0]) {
    case 'run':
      return runReflect(project, parsed, out);
    case 'list':
      return listReflect(project, parsed, out);
    case 'preview':
      return previewReflect(project, parsed, out);
    case 'decline':
      return declineReflect(project, parsed, out);
    case 'share':
      return shareReflect(project, parsed, env, out);
    default:
      throw new Error(REFLECT_USAGE);
  }
}
