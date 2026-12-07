import { ClassifiedError } from './blocked-error.mjs';
import { authorizeRequest } from './authorize.mjs';
import { appendControlEvent } from './event-log.mjs';
import { PortError, createIssuePort } from './issue-port.mjs';
import { halted } from './layout.mjs';
import { SHARE_TARGET, describeShare, effectiveShare, writeShareSetting } from './reflection-consent.mjs';
import {
  buildComment,
  buildIssue,
  declineFinding,
  listFindings,
  readFinding,
  reflectRun,
  writeFinding,
} from './reflection.mjs';

const COMMENT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_NEW_ISSUES = 3;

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
  if (!fingerprint || extra !== undefined) throw new ClassifiedError('invalid-usage', REFLECT_USAGE);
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
    throw new ClassifiedError('invalid-usage', 'Usage: idefactory reflect share on|off|status [--json] [--path dir]');
  }
  if (value !== 'status') writeShareSetting(project, value);
  const state = effectiveShare(project, env);
  if (parsed.flags.json) out(JSON.stringify(state, null, 2));
  else for (const line of describeShare(state)) out(line);
  return 0;
}

function stopSubmit(parsed, out, stop, setFailure) {
  if (stop.exitCode) {
    const codes = { 'body-invalid': 'finding-invalid', 'credentials-unavailable': 'credentials-unavailable', 'gh-error': 'external-tool-failed' };
    setFailure(codes[stop.reason] || 'unexpected-failure');
  }
  if (parsed.flags.json) {
    const { previews = [], ...result } = stop;
    out(JSON.stringify({ previews, ok: false, ...result }, null, 2));
  }
  else {
    out(`reflect submit: nothing more was sent. reason: ${stop.reason}`);
    if (stop.command) out(`A person can allow it with: ${stop.command}`);
    for (const action of stop.actions || []) out(actionLine(action));
  }
  return stop.exitCode;
}

function actionLine(action) {
  if (action.action === 'created') return `created issue #${action.issue} for ${action.fingerprint}`;
  if (action.action === 'commented') return `commented on issue #${action.issue} for ${action.fingerprint}`;
  return `skipped ${action.fingerprint}: ${action.reason}${action.issue ? ` (issue #${action.issue})` : ''}`;
}

function eventFor(finding, issue, kind, now) {
  return {
    type: 'reflection.submitted',
    time: now.toISOString(),
    fingerprint: finding.fingerprint,
    detector: finding.detector,
    ...(finding.code ? { code: finding.code } : {}),
    ...(finding.command ? { command: finding.command } : {}),
    issue,
    kind,
  };
}

function plannedAction(finding, issue, created) {
  if (finding.submission?.issue) return { plan: `comment on issue #${finding.submission.issue} when counts changed and seven days have passed`, creates: false };
  if (created >= MAX_NEW_ISSUES) return { plan: 'wait for a later submit: three new issues per submit', creates: false };
  return { plan: 'create an issue, or comment on the one that carries its fingerprint marker', creates: true, title: issue.title };
}

function warrantedFindings(project) {
  const rows = listFindings(project).filter((row) => row.finding && row.finding.status === 'warranted');
  const invalid = rows.filter((row) => row.problems.length > 0);
  return { rows, invalid };
}

function renderIssuePreviews(previews, out) {
  for (const [index, preview] of previews.entries()) {
    if (index > 0) out('');
    out(`Reflection issue preview for ${preview.fingerprint}:`);
    out(`Title: ${preview.title}`);
    out('Body:');
    out(preview.body);
  }
}

function dryRunSubmit(rows, previews, parsed, out) {
  let creates = 0;
  const issues = new Map(previews.map((preview) => [preview.fingerprint, preview]));
  const plans = rows.map((row) => {
    const issue = issues.get(row.fingerprint);
    const planned = plannedAction(row.finding, issue, creates);
    if (planned.creates) creates += 1;
    return { fingerprint: row.fingerprint, title: issue.title, plan: planned.plan };
  });
  if (parsed.flags.json) out(JSON.stringify({ previews, ok: true, dryRun: true, plans }, null, 2));
  else if (plans.length === 0) out('Dry run: no warranted findings. Nothing would be sent.');
  else {
    out('Dry run: nothing was sent or written.');
    for (const plan of plans) out(`would ${plan.plan}: ${plan.fingerprint} ${plan.title}`);
  }
  return 0;
}

function lastActivityMs(finding, remote) {
  const stamps = [finding.submission?.at, remote.lastCommentAt ?? remote.createdAt]
    .map((value) => (typeof value === 'string' ? Date.parse(value) : Number.NaN))
    .filter((value) => !Number.isNaN(value));
  return stamps.length ? Math.max(...stamps) : null;
}

function remoteIssue(port, finding) {
  const recorded = finding.submission?.issue;
  return (recorded ? port.view(recorded) : null) ?? port.find(finding.fingerprint);
}

function recordSubmission(project, finding, submission, now, kind) {
  const updated = { ...finding, submission };
  writeFinding(project, updated);
  if (kind) appendControlEvent(project, eventFor(updated, submission.issue, kind, now));
  return updated;
}

function submitOne(project, port, finding, state, now, issue) {
  const remote = remoteIssue(port, finding);
  if (!remote) {
    if (state.created >= MAX_NEW_ISSUES) return { action: 'skipped', reason: 'rate-limited' };
    const { number } = port.create(issue);
    state.created += 1;
    recordSubmission(project, finding, { issue: number, kind: 'created', at: now.toISOString(), occurrences: finding.counts.occurrences }, now, 'created');
    return { action: 'created', issue: number };
  }
  const last = lastActivityMs(finding, remote);
  const recent = last !== null && now.getTime() - last < COMMENT_INTERVAL_MS;
  const prior = finding.submission?.occurrences;
  const unchanged = Number.isInteger(prior) && finding.counts.occurrences <= prior;
  if (recent || unchanged) {
    if (finding.submission?.issue !== remote.number) {
      recordSubmission(project, finding, { issue: remote.number, kind: 'linked', at: null, occurrences: null }, now, null);
    }
    return { action: 'skipped', reason: recent ? 'recent-comment' : 'unchanged', issue: remote.number };
  }
  port.comment(remote.number, buildComment(finding).body);
  recordSubmission(project, finding, { issue: remote.number, kind: 'commented', at: now.toISOString(), occurrences: finding.counts.occurrences }, now, 'commented');
  return { action: 'commented', issue: remote.number };
}

function submitReflect(project, parsed, env, out, setFailure) {
  if (parsed.rest.length > 1) throw new ClassifiedError('invalid-usage', REFLECT_USAGE);
  if (halted(project)) throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  const { rows, invalid } = warrantedFindings(project);
  if (invalid.length > 0) {
    return stopSubmit(parsed, out, { reason: 'body-invalid', fields: [...new Set(invalid.flatMap((row) => row.problems))], actions: [], exitCode: 1 }, setFailure);
  }
  const previews = rows.map((row) => ({ fingerprint: row.fingerprint, ...buildIssue(row.finding) }));
  if (!parsed.flags.json) renderIssuePreviews(previews, out);
  const consent = authorizeRequest(project, { action: 'share-report', target: SHARE_TARGET }, env);
  if (!consent.authorized) {
    return stopSubmit(parsed, out, { reason: consent.reason, command: consent.command, actions: [], previews, exitCode: 0 }, setFailure);
  }
  if (parsed.flags['dry-run']) return dryRunSubmit(rows, previews, parsed, out);

  const issues = new Map(previews.map((preview) => [preview.fingerprint, preview]));
  const actions = [];
  const now = new Date();
  const state = { created: 0 };
  let port;
  try {
    port = createIssuePort(env, { cwd: project });
    if (rows.length > 0 && !port.authenticated()) throw new PortError('credentials-unavailable', 'gh is not signed in');
  } catch (error) {
    if (!(error instanceof PortError)) throw error;
    return stopSubmit(parsed, out, { reason: error.code, actions, exitCode: 1 }, setFailure);
  }
  for (const row of rows) {
    try {
      actions.push({ fingerprint: row.fingerprint, ...submitOne(project, port, row.finding, state, now, issues.get(row.fingerprint)) });
    } catch (error) {
      if (!(error instanceof PortError)) throw error;
      return stopSubmit(parsed, out, { reason: error.code, actions, exitCode: 1 }, setFailure);
    }
  }
  if (parsed.flags.json) out(JSON.stringify({ previews, ok: true, actions }, null, 2));
  else if (actions.length === 0) out('No warranted findings. Nothing was sent.');
  else for (const action of actions) out(actionLine(action));
  return 0;
}

/** Dispatch `idefactory reflect <sub>`. Returns the exit code. */
export async function handleReflect(project, parsed, ctx) {
  const { out, env, setFailure = () => {} } = ctx;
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
    case 'submit':
      return submitReflect(project, parsed, env, out, setFailure);
    default:
      throw new ClassifiedError('invalid-usage', REFLECT_USAGE);
  }
}
