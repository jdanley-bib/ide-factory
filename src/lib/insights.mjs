import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { ATTEMPT_STATES, attemptsRoot } from './attempt.mjs';
import { buildAutonomyReport, parseSince } from './autonomy.mjs';
import { eventLogPath } from './event-log.mjs';
import { readRunSession, runsDir } from './run-session.mjs';
import { TOOL_IDS, toolFor } from './tools.mjs';

export const INSIGHTS_SCHEMA_VERSION = 1;
export const DEFAULT_IDLE_GAP_MINUTES = 30;
export const MIN_PERCENTILE_SAMPLES = 5;

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** The label a record carries, or `unknown` for a missing or unrecognized one. */
export function toolLabelOf(record) {
  const value = isRecord(record) ? record.tool : undefined;
  if (typeof value !== 'string') return 'unknown';
  return toolFor(value.trim())?.id || 'unknown';
}

function readAttempts(project) {
  const root = attemptsRoot(project);
  const attempts = [];
  let unreadable = 0;
  if (!fs.existsSync(root)) return { attempts, unreadable };
  for (const name of fs.readdirSync(root).sort()) {
    if (!name.endsWith('.json') || name.startsWith('.')) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
      if (!isRecord(parsed) || typeof parsed.id !== 'string') throw new Error('not an attempt');
      attempts.push(parsed);
    } catch {
      unreadable += 1;
    }
  }
  return { attempts, unreadable };
}

function readEvents(project) {
  const file = eventLogPath(project);
  const events = [];
  let unreadable = 0;
  if (!fs.existsSync(file)) return { events, unreadable };
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line);
      if (!isRecord(parsed)) throw new Error('not an event');
      events.push(parsed);
    } catch {
      unreadable += 1;
    }
  }
  return { events, unreadable };
}

function readSessions(project) {
  const dir = runsDir(project);
  const sessions = [];
  let unreadable = 0;
  if (!fs.existsSync(dir)) return { sessions, unreadable };
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json') || name.startsWith('.')) continue;
    try {
      sessions.push(readRunSession(path.join(dir, name)));
    } catch {
      unreadable += 1;
    }
  }
  return { sessions, unreadable };
}

/**
 * Read the attempt files, the control event log, and the run sessions in sorted order. A file or
 * line that cannot be read is counted and skipped. Nothing is written.
 */
export function loadInsightRecords(project) {
  const attempts = readAttempts(project);
  const events = readEvents(project);
  const sessions = readSessions(project);
  return {
    attempts: attempts.attempts,
    events: events.events,
    sessions: sessions.sessions,
    unreadable: {
      attempts: attempts.unreadable,
      events: events.unreadable,
      sessions: sessions.unreadable,
    },
  };
}

/** The idle-gap limit in minutes from `insights.idleGapMinutes`, with where it came from. */
export function readIdleGap(project) {
  let config = null;
  try {
    config = JSON.parse(fs.readFileSync(path.join(project, '.factory', 'config.json'), 'utf8'));
  } catch {
    return { minutes: DEFAULT_IDLE_GAP_MINUTES, source: 'default' };
  }
  const value = config?.insights?.idleGapMinutes;
  if (value === undefined) return { minutes: DEFAULT_IDLE_GAP_MINUTES, source: 'default' };
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) return { minutes: value, source: 'config' };
  return { minutes: DEFAULT_IDLE_GAP_MINUTES, source: 'invalid-config' };
}

/**
 * Elapsed and active time over a span. Active time is the elapsed time minus every gap between
 * consecutive recorded timestamps that exceeds the idle limit, except that the time a run was
 * running always counts. A span that ends before it starts is skew: it measures zero.
 *
 * @param {{ points: number[], runs?: [number, number][], limitMs: number, from?: number, to?: number }} input
 * @returns {{ elapsedMs: number, activeMs: number, skew: boolean }}
 */
export function measureSpan({ points, runs = [], limitMs, from, to }) {
  const stamps = points.filter((value) => Number.isFinite(value));
  const start = from ?? Math.min(...stamps);
  const end = to ?? Math.max(...stamps);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { elapsedMs: 0, activeMs: 0, skew: false };
  if (end < start) return { elapsedMs: 0, activeMs: 0, skew: true };
  const inside = stamps.filter((value) => value >= start && value <= end);
  const walk = [...new Set([start, ...inside, end])].sort((a, b) => a - b);
  const merged = mergeRuns(runs);
  let activeMs = 0;
  for (let i = 1; i < walk.length; i += 1) {
    const gap = walk[i] - walk[i - 1];
    activeMs += gap <= limitMs ? gap : overlapMs(merged, walk[i - 1], walk[i]);
  }
  return { elapsedMs: end - start, activeMs, skew: false };
}

function mergeRuns(runs) {
  const sorted = runs
    .filter(([from, to]) => Number.isFinite(from) && Number.isFinite(to) && to > from)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [from, to] of sorted) {
    const last = merged[merged.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else merged.push([from, to]);
  }
  return merged;
}

function overlapMs(merged, from, to) {
  let total = 0;
  for (const [runFrom, runTo] of merged) {
    const overlap = Math.min(to, runTo) - Math.max(from, runFrom);
    if (overlap > 0) total += overlap;
  }
  return total;
}

/** Nearest-rank percentile of a list of numbers, or null for an empty list. */
export function nearestRank(values, percentile) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((percentile / 100) * sorted.length));
  return sorted[rank - 1];
}

/** Sample size, nearest-rank median, and 90th percentile, which is null below five samples. */
export function summarize(values) {
  return {
    n: values.length,
    median: nearestRank(values, 50),
    p90: values.length >= MIN_PERCENTILE_SAMPLES ? nearestRank(values, 90) : null,
  };
}

const TERMINAL_STATES = new Set(['finalized', 'rejected', 'abandoned']);

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function share(count, of) {
  return { count, of, share: of === 0 ? null : round(count / of) };
}

function durationStat(values) {
  const { n, median, p90 } = summarize(values);
  return { n, medianMs: median, p90Ms: p90 };
}

function timeStat(samples) {
  return {
    elapsed: durationStat(samples.map((sample) => sample.elapsedMs)),
    active: durationStat(samples.map((sample) => sample.activeMs)),
  };
}

function sortedCounts(counts) {
  return Object.fromEntries(Object.entries(counts).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function tally(values) {
  const counts = {};
  for (const value of values) counts[value] = (counts[value] || 0) + 1;
  return sortedCounts(counts);
}

const LABEL = /^[A-Za-z0-9][A-Za-z0-9._: -]{0,63}$/;

/** Codes, command names, and ids only: anything else is reported as `other`. */
function labelOf(value, fallback = 'unclassified') {
  if (value === undefined || value === null || value === '') return fallback;
  return typeof value === 'string' && LABEL.test(value) ? value : 'other';
}

export function isUnclassifiedFailure(event) {
  return event.type === 'command.error' && (event.code == null || event.code === 'unclassified');
}

function stampOf(value) {
  const at = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? null : at;
}

function runOf(record) {
  if (!isRecord(record)) return null;
  const start = stampOf(record.startedAt);
  const end = stampOf(record.finishedAt);
  const exitCode = Number.isInteger(record.exitCode) ? record.exitCode : null;
  const timedOut = record.timedOut === true;
  return {
    start,
    end,
    exitCode,
    timedOut,
    passed: exitCode === 0 && !timedOut && record.passed !== false,
  };
}

function failingRedRuns(attempt) {
  const evidence = isRecord(attempt.evidence) ? attempt.evidence : {};
  const candidates = [evidence.red, ...Object.values(isRecord(evidence.reds) ? evidence.reds : {})];
  for (const list of Object.values(isRecord(evidence.redHistory) ? evidence.redHistory : {})) {
    if (Array.isArray(list)) candidates.push(...list);
  }
  const seen = new Set();
  const runs = [];
  for (const record of candidates) {
    if (!isRecord(record)) continue;
    const key = `${record.kind}|${record.startedAt}|${record.finishedAt}|${record.commandDigest}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const run = runOf(record);
    if (run) runs.push({ ...run, failing: record.issuer === 'cli' && run.exitCode !== null && run.exitCode !== 0 });
  }
  return runs;
}

/** One attempt reduced to the numbers the metrics read, with the reason it is incomplete if so. */
export function describeAttempt(attempt) {
  const evidence = isRecord(attempt.evidence) ? attempt.evidence : {};
  const history = (Array.isArray(attempt.history) ? attempt.history : [])
    .map((entry) => ({ state: isRecord(entry) ? entry.state : undefined, at: stampOf(isRecord(entry) ? entry.at : undefined) }))
    .filter((entry) => typeof entry.state === 'string' && entry.at !== null);
  const verification = (Array.isArray(evidence.verification) ? evidence.verification : [])
    .map(runOf)
    .filter(Boolean)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  const security = (Array.isArray(evidence.security) ? evidence.security : []).map(runOf).filter(Boolean);
  const reds = failingRedRuns(attempt);
  const allRuns = [...verification, ...security, ...reds];
  const runs = allRuns.filter((run) => run.start !== null && run.end !== null).map((run) => [run.start, run.end]);
  const points = [
    ...history.map((entry) => entry.at),
    ...allRuns.flatMap((run) => [run.start, run.end]).filter((value) => value !== null),
  ];
  const historySkew = history.some((entry, index) => index > 0 && entry.at < history[index - 1].at);
  const runSkew = allRuns.some((run) => run.start !== null && run.end !== null && run.end < run.start);
  let incomplete = null;
  if (history.length === 0) incomplete = 'no-history';
  else if (historySkew || runSkew) incomplete = 'skew';
  const state = typeof attempt.state === 'string' ? attempt.state : history[history.length - 1]?.state || 'unknown';
  const reviewVerdict = isRecord(evidence.review) ? evidence.review.verdict : undefined;
  const securityVerdict = isRecord(evidence.securityReview) ? evidence.securityReview.verdict : undefined;
  const accepted = state === 'accepted' || state === 'finalized' || reviewVerdict === 'ACCEPT';
  const rawIndependence = isRecord(evidence.review) ? evidence.review.independenceLevel : undefined;
  const independenceLevel = accepted
    ? (INDEPENDENCE_LEVELS.includes(rawIndependence) ? rawIndependence : 'unknown')
    : null;
  const rawOutcome = (isRecord(evidence.review) ? evidence.review.outcome : undefined)
    ?? (isRecord(evidence.securityReview) ? evidence.securityReview.outcome : undefined);
  const outcome = OUTCOME_VALUES.includes(rawOutcome) ? rawOutcome : null;
  const rawProportionality = (isRecord(evidence.review) ? evidence.review.proportionality : undefined)
    ?? (isRecord(evidence.securityReview) ? evidence.securityReview.proportionality : undefined);
  const proportionality = PROPORTIONALITY_VALUES.includes(rawProportionality) ? rawProportionality : null;
  return {
    id: attempt.id,
    change: typeof attempt.change === 'string' ? attempt.change : null,
    taskId: typeof attempt.taskId === 'string' ? attempt.taskId : null,
    tool: toolLabelOf(attempt),
    createdAt: stampOf(attempt.createdAt) ?? history[0]?.at ?? null,
    state,
    status: state === 'finalized' ? 'finalized' : state === 'rejected' || state === 'abandoned' ? state : 'open',
    history,
    historySkew,
    incomplete,
    points,
    runs,
    verification,
    reds,
    reviewed: reviewVerdict === 'ACCEPT' || reviewVerdict === 'REJECT' || Boolean(securityVerdict) || state === 'rejected',
    rejected: state === 'rejected' || reviewVerdict === 'REJECT' || securityVerdict === 'REJECT',
    accepted,
    independenceLevel,
    outcome,
    proportionality,
  };
}

const INDEPENDENCE_LEVELS = ['principal-independent', 'session-independent', 'identity-only'];
const OUTCOME_VALUES = ['met', 'partly', 'not met'];
const PROPORTIONALITY_VALUES = ['fine', 'excessive', 'insufficient'];

function independenceMetrics(described) {
  const counts = {
    'principal-independent': 0,
    'session-independent': 0,
    'identity-only': 0,
    unknown: 0,
  };
  const attempts = [];
  for (const attempt of described) {
    if (!attempt.accepted) continue;
    const level = attempt.independenceLevel || 'unknown';
    counts[level] = (counts[level] || 0) + 1;
    attempts.push({
      id: attempt.id,
      change: attempt.change,
      taskId: attempt.taskId,
      independenceLevel: level,
    });
  }
  return { counts, attempts };
}

function flowSamples(described, limitMs) {
  const byState = new Map();
  const spans = [];
  let open = 0;
  for (const attempt of described) {
    if (attempt.status === 'open') open += 1;
    if (attempt.history.length === 0 || attempt.historySkew) continue;
    const lastRecord = Math.max(...attempt.points);
    const perState = new Map();
    attempt.history.forEach((entry, index) => {
      const next = attempt.history[index + 1];
      if (!next && TERMINAL_STATES.has(entry.state)) return;
      const measured = measureSpan({
        points: attempt.points,
        runs: attempt.runs,
        limitMs,
        from: entry.at,
        to: next ? next.at : lastRecord,
      });
      const sum = perState.get(entry.state) || { elapsedMs: 0, activeMs: 0 };
      sum.elapsedMs += measured.elapsedMs;
      sum.activeMs += measured.activeMs;
      perState.set(entry.state, sum);
    });
    for (const [state, sum] of perState) {
      if (!byState.has(state)) byState.set(state, []);
      byState.get(state).push(sum);
    }
    if (attempt.status === 'finalized') {
      const finalized = [...attempt.history].reverse().find((entry) => entry.state === 'finalized');
      if (finalized) {
        spans.push(measureSpan({
          points: attempt.points,
          runs: attempt.runs,
          limitMs,
          from: attempt.history[0].at,
          to: finalized.at,
        }));
      }
    }
  }
  return { byState, spans, open };
}

function flowMetrics(described, limitMs) {
  const { byState, spans, open } = flowSamples(described, limitMs);
  const order = [...ATTEMPT_STATES, ...[...byState.keys()].filter((state) => !ATTEMPT_STATES.includes(state)).sort()];
  return {
    states: order.filter((state) => byState.has(state)).map((state) => ({
      state,
      n: byState.get(state).length,
      ...timeStat(byState.get(state)),
    })),
    span: { from: 'planned', to: 'finalized', n: spans.length, ...timeStat(spans) },
    open,
  };
}

function qualityMetrics(described, limitMs) {
  const perTask = new Map();
  for (const attempt of described) {
    const key = `${attempt.change ?? '-'}/${attempt.taskId ?? '-'}`;
    perTask.set(key, (perTask.get(key) || 0) + 1);
  }
  const counts = [...perTask.values()];
  const reviewed = described.filter((attempt) => attempt.reviewed);
  const withVerification = described.filter((attempt) => attempt.verification.length > 0);
  const toPass = [];
  for (const attempt of described) {
    const failing = attempt.reds.filter((red) => red.failing).map((red) => red.end ?? red.start).filter((at) => at !== null);
    if (failing.length === 0) continue;
    const from = Math.min(...failing);
    const passes = attempt.verification.filter((run) => run.passed && run.end !== null && run.end >= from).map((run) => run.end);
    if (passes.length === 0) continue;
    const measured = measureSpan({ points: attempt.points, runs: attempt.runs, limitMs, from, to: Math.min(...passes) });
    if (!measured.skew) toPass.push(measured);
  }
  const proportionalityCounts = { fine: 0, excessive: 0, insufficient: 0 };
  const outcomeCounts = { met: 0, partly: 0, 'not met': 0 };
  let proportionalityTotal = 0;
  for (const attempt of described) {
    if (attempt.proportionality) {
      proportionalityCounts[attempt.proportionality] += 1;
      proportionalityTotal += 1;
    }
    if (attempt.outcome) {
      outcomeCounts[attempt.outcome] += 1;
    }
  }
  return {
    attemptsPerTask: { tasks: counts.length, ...summarize(counts) },
    tasksNeedingMoreThanOneAttempt: share(counts.filter((count) => count > 1).length, counts.length),
    reviewRejection: share(reviewed.filter((attempt) => attempt.rejected).length, reviewed.length),
    excessiveProportionality: share(proportionalityCounts.excessive, proportionalityTotal),
    proportionalityCounts,
    outcomeCounts,
    firstPassVerification: share(withVerification.filter((attempt) => attempt.verification[0].passed).length, withVerification.length),
    redToFirstPass: timeStat(toPass),
  };
}

function verificationMetrics(described) {
  const withRuns = described.filter((attempt) => attempt.verification.length > 0);
  const runs = withRuns.flatMap((attempt) => attempt.verification);
  const walls = runs
    .filter((run) => run.start !== null && run.end !== null && run.end >= run.start)
    .map((run) => run.end - run.start);
  return {
    runs: runs.length,
    attempts: withRuns.length,
    perAttempt: summarize(withRuns.map((attempt) => attempt.verification.length)),
    failed: runs.filter((run) => !run.passed).length,
    timedOut: runs.filter((run) => run.timedOut).length,
    wall: { totalMs: walls.reduce((sum, value) => sum + value, 0), ...durationStat(walls) },
  };
}

function interventionCounts(autonomy) {
  if (!autonomy) return null;
  return {
    range: autonomy.range,
    counts: autonomy.counts,
    eventsRead: autonomy.eventsRead,
    measurementComplete: autonomy.measurementComplete,
    routineClean: autonomy.routineClean,
    ...(autonomy.toolFilterApplied === false ? { toolFilterApplied: false } : {}),
  };
}

function lockoutsPerCompletedItem(lockouts, described) {
  const completed = new Set(
    described.filter((attempt) => attempt.status === 'finalized').map((attempt) => `${attempt.change ?? '-'}/${attempt.taskId ?? '-'}`),
  );
  return {
    lockouts,
    completedItems: completed.size,
    perItem: completed.size === 0 ? null : round(lockouts / completed.size),
  };
}

function frictionMetrics(events, sessions, autonomy, described = []) {
  const ofType = (type) => events.filter((event) => event.type === type);
  return {
    eventsRead: events.length,
    stopsByInvariant: tally(ofType('blocked.recorded').map((event) => labelOf(event.invariant))),
    stopsBySessionReason: tally(sessions.filter((session) => session.stopReason).map((session) => labelOf(session.stopReason))),
    redExceptionsByType: tally(ofType('red-exception.recorded').map((event) => labelOf(event.exceptionType))),
    redInvalidations: ofType('red.invalidated').length,
    lockouts: ofType('lockout.created').length,
    lockoutsPerCompletedItem: lockoutsPerCompletedItem(ofType('lockout.created').length, described),
    correctiveAttempts: ofType('attempt.corrective-opened').length,
    repoints: ofType('attempt.repointed').length,
    reopens: ofType('attempt.reopened').length,
    unclassifiedFailuresByCommand: tally(ofType('command.error').filter(isUnclassifiedFailure).map((event) => labelOf(event.command, 'unknown'))),
    interventions: interventionCounts(autonomy),
  };
}

function usageOf(sessions, key) {
  const reported = sessions.filter((session) => Number.isFinite(session[key]));
  if (reported.length === 0) return { observable: false };
  return {
    observable: true,
    total: reported.reduce((sum, session) => sum + session[key], 0),
    source: 'host',
    sessions: reported.length,
  };
}

function perItemBudgetMetrics(sessions) {
  const byKey = new Map();
  for (const session of sessions) {
    const items = session.itemBudgets;
    if (!items || typeof items !== 'object') continue;
    for (const [taskId, entry] of Object.entries(items)) {
      if (!entry || typeof entry !== 'object') continue;
      const key = `${session.change || ''}:${taskId}`;
      const prev = byKey.get(key) || { agentSteps: 0, failures: 0, elapsedMs: 0, stopped: false };
      prev.agentSteps += Number.isFinite(entry.agentSteps) ? entry.agentSteps : 0;
      prev.failures += Number.isFinite(entry.failureCount) ? entry.failureCount : 0;
      prev.elapsedMs += Number.isFinite(entry.elapsedMs) ? entry.elapsedMs : 0;
      if (entry.stoppedReason) prev.stopped = true;
      byKey.set(key, prev);
    }
  }
  const rows = [...byKey.values()];
  return {
    items: rows.length,
    agentSteps: summarize(rows.map((row) => row.agentSteps)),
    failures: summarize(rows.map((row) => row.failures)),
    elapsedMs: summarize(rows.map((row) => row.elapsedMs)),
    stoppedByBudget: rows.filter((row) => row.stopped).length,
  };
}

function costMetrics(sessions) {
  return {
    sessions: sessions.length,
    agentSteps: { total: sessions.reduce((sum, session) => sum + session.agentSteps, 0), perSession: summarize(sessions.map((session) => session.agentSteps)) },
    completedTasks: { total: sessions.reduce((sum, session) => sum + session.completedTasks, 0), perSession: summarize(sessions.map((session) => session.completedTasks)) },
    perItem: perItemBudgetMetrics(sessions),
    tokens: usageOf(sessions, 'hostTokens'),
    cost: usageOf(sessions, 'hostCost'),
  };
}

/**
 * Every metric over one set of records. Pure: it reads nothing and writes nothing.
 *
 * @param {{ attempts: object[], events: object[], sessions: object[] }} records
 * @param {{ idleGapMinutes?: number, autonomy?: object|null }} [options]
 */
export function computeMetrics(records, { idleGapMinutes = DEFAULT_IDLE_GAP_MINUTES, autonomy = null } = {}) {
  const limitMs = idleGapMinutes * 60_000;
  const described = records.attempts.map(describeAttempt);
  return {
    attempts: {
      total: described.length,
      finalized: described.filter((attempt) => attempt.status === 'finalized').length,
      rejected: described.filter((attempt) => attempt.status === 'rejected').length,
      abandoned: described.filter((attempt) => attempt.status === 'abandoned').length,
      open: described.filter((attempt) => attempt.status === 'open').length,
      incomplete: described.filter((attempt) => attempt.incomplete).length,
    },
    flow: flowMetrics(described, limitMs),
    quality: qualityMetrics(described, limitMs),
    independence: independenceMetrics(described),
    verification: verificationMetrics(described),
    friction: frictionMetrics(records.events, records.sessions, autonomy, described),
    cost: costMetrics(records.sessions),
  };
}

export const SCOPE_STATEMENT = 'This report covers what the factory recorded. It does not cover time spent in an IDE chat.';
export const GROUP_KINDS = ['week', 'change', 'tool'];

const CHANGE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Validate the command's flags before anything is read. A bad value throws, so the command
 * exits non-zero without writing.
 *
 * @param {Record<string, string|boolean>} flags
 */
export function resolveInsightsOptions(flags = {}) {
  const options = {};
  if (flags.change !== undefined) {
    if (typeof flags.change !== 'string' || !CHANGE_NAME.test(flags.change)) {
      throw new ClassifiedError('invalid-usage', '--change must be an OpenSpec change name');
    }
    options.change = flags.change;
  }
  if (flags.since !== undefined) {
    parseSince(typeof flags.since === 'string' ? flags.since : '');
    options.since = flags.since;
  }
  if (flags.tool !== undefined) {
    const value = typeof flags.tool === 'string' ? flags.tool.trim() : '';
    const tool = value === 'unknown' ? { id: 'unknown' } : toolFor(value);
    if (!tool) {
      throw new ClassifiedError('invalid-usage', `--tool must be a tool id. Valid ids: ${[...TOOL_IDS, 'unknown'].join(', ')} (cursor is an alias of grok-build).`);
    }
    options.tool = tool.id;
  }
  if (flags.by !== undefined) {
    if (typeof flags.by !== 'string' || !GROUP_KINDS.includes(flags.by)) {
      throw new ClassifiedError('invalid-usage', `--by must be one of: ${GROUP_KINDS.join(', ')}`);
    }
    options.by = flags.by;
  }
  return options;
}

/** The ISO 8601 week of a time in UTC, such as `2026-W45`. */
export function isoWeekOf(ms) {
  const date = new Date(ms);
  const day = (date.getUTCDay() + 6) % 7;
  const thursday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day + 3);
  const year = new Date(thursday).getUTCFullYear();
  const dayOfYear = Math.floor((thursday - Date.UTC(year, 0, 1)) / 86_400_000) + 1;
  return `${year}-W${String(Math.ceil(dayOfYear / 7)).padStart(2, '0')}`;
}

function inWindow(at, since) {
  if (since === null) return true;
  return at !== null && at >= since;
}

function selectRecords(records, options) {
  const since = options.since === undefined ? null : parseSince(options.since);
  const attemptTool = new Map(records.attempts.map((attempt) => [attempt.id, toolLabelOf(attempt)]));
  const sessionTool = new Map(records.sessions.map((session) => [session.runId, toolLabelOf(session)]));
  const eventTool = (event) => attemptTool.get(event.attemptId) ?? sessionTool.get(event.runId) ?? null;
  const sameChange = (record) => options.change === undefined || record.change === options.change;
  return {
    attempts: records.attempts.filter((attempt) => sameChange(attempt)
      && (options.tool === undefined || toolLabelOf(attempt) === options.tool)
      && inWindow(stampOf(attempt.createdAt) ?? stampOf(attempt.history?.[0]?.at), since)),
    sessions: records.sessions.filter((session) => sameChange(session)
      && (options.tool === undefined || toolLabelOf(session) === options.tool)
      && inWindow(stampOf(session.startedAt), since)),
    events: records.events.filter((event) => sameChange(event)
      && (options.tool === undefined || eventTool(event) === options.tool)
      && inWindow(stampOf(event.time), since)),
    eventTool,
  };
}

function groupKeys(kind, selected) {
  const week = (value) => {
    const at = stampOf(value);
    return at === null ? 'unknown' : isoWeekOf(at);
  };
  if (kind === 'week') {
    return {
      attempt: (attempt) => week(attempt.createdAt ?? attempt.history?.[0]?.at),
      session: (session) => week(session.startedAt),
      event: (event) => week(event.time),
    };
  }
  if (kind === 'change') {
    const change = (record) => (typeof record.change === 'string' ? record.change : 'unknown');
    return { attempt: change, session: change, event: change };
  }
  return {
    attempt: toolLabelOf,
    session: toolLabelOf,
    event: (event) => selected.eventTool(event),
  };
}

function partition(kind, selected) {
  const keys = groupKeys(kind, selected);
  const groups = new Map();
  const slot = (key) => {
    if (!groups.has(key)) groups.set(key, { attempts: [], events: [], sessions: [] });
    return groups.get(key);
  };
  for (const attempt of selected.attempts) slot(keys.attempt(attempt)).attempts.push(attempt);
  for (const session of selected.sessions) slot(keys.session(session)).sessions.push(session);
  for (const event of selected.events) {
    const key = keys.event(event);
    if (key !== null) slot(key).events.push(event);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, group]) => ({ key, ...group }));
}

/**
 * The insights report over loaded records.
 *
 * @param {{ attempts: object[], events: object[], sessions: object[], unreadable: object, autonomy?: (range: object) => object|null }} records
 * @param {{ idleGapMinutes?: number, idleGapSource?: string, change?: string, since?: string, tool?: string, by?: string }} [options]
 */
export function buildInsights(records, options = {}) {
  const idleGapMinutes = options.idleGapMinutes ?? DEFAULT_IDLE_GAP_MINUTES;
  const selected = selectRecords(records, options);
  const autonomyFor = (change) => (typeof records.autonomy === 'function'
    ? records.autonomy({ change, since: options.since })
    : null);
  const intervention = (autonomy) => (autonomy && options.tool !== undefined ? { ...autonomy, toolFilterApplied: false } : autonomy);
  let groups;
  if (options.by === undefined) {
    groups = [{ key: 'all', attempts: selected.attempts, events: selected.events, sessions: selected.sessions, autonomy: autonomyFor(options.change) }];
  } else {
    groups = partition(options.by, selected).map((group) => ({
      ...group,
      autonomy: options.by === 'change' && group.key !== 'unknown' ? autonomyFor(group.key) : null,
    }));
  }
  const computed = groups.map((group) => ({
    key: group.key,
    ...computeMetrics(group, { idleGapMinutes, autonomy: intervention(group.autonomy) }),
  }));
  const found = selected.attempts.length + selected.events.length + selected.sessions.length;
  const loaded = records.attempts.length + records.events.length + records.sessions.length;
  const total = (field) => computed.reduce((sum, group) => sum + group.attempts[field], 0);
  return {
    schemaVersion: INSIGHTS_SCHEMA_VERSION,
    scope: SCOPE_STATEMENT,
    range: {
      change: options.change ?? null,
      since: options.since ?? null,
      tool: options.tool ?? null,
      by: options.by ?? null,
    },
    idleGapMinutes,
    idleGapSource: options.idleGapSource ?? 'default',
    coverage: {
      attempts: { read: selected.attempts.length, unreadable: records.unreadable.attempts, incomplete: total('incomplete') },
      events: { read: selected.events.length, unreadable: records.unreadable.events },
      sessions: { read: selected.sessions.length, unreadable: records.unreadable.sessions },
    },
    noRecords: found === 0,
    ...(found === 0 ? { reason: loaded === 0 ? 'no records were found' : 'no records matched the filters' } : {}),
    groups: computed,
  };
}

/** Read the records and build the report. Pure read: it writes nothing and appends no event. */
export function insightsReport(project, flags = {}) {
  const options = resolveInsightsOptions(flags);
  const idle = readIdleGap(project);
  const records = {
    ...loadInsightRecords(project),
    autonomy: (range) => buildAutonomyReport(project, range),
  };
  return buildInsights(records, { ...options, idleGapMinutes: idle.minutes, idleGapSource: idle.source });
}

/** A duration as `1h 05m`, `3m 05s`, or `12s`; `-` when there is none. */
export function formatDuration(ms) {
  if (ms === null || ms === undefined) return '-';
  const seconds = Math.round(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m ${String(rest).padStart(2, '0')}s`;
  return `${rest}s`;
}

function describeStat(stat, format) {
  const median = stat.medianMs !== undefined ? stat.medianMs : stat.median;
  const p90 = stat.p90Ms !== undefined ? stat.p90Ms : stat.p90;
  if (stat.n === 0) return 'n=0';
  const shown = (value) => format(value);
  return `n=${stat.n} median ${shown(median)} p90 ${p90 === null ? 'withheld (fewer than 5)' : shown(p90)}`;
}

const asDuration = (stat) => describeStat(stat, formatDuration);
const asNumber = (stat) => describeStat(stat, (value) => String(value));

function describeShare({ count, of, share: value }) {
  return of === 0 ? 'n=0' : `${count} of ${of} (${Math.round(value * 1000) / 10}%)`;
}

function describeTally(counts) {
  const rows = Object.entries(counts);
  return rows.length === 0 ? 'none' : rows.map(([key, n]) => `${key}=${n}`).join(', ');
}

function describeUsage(usage) {
  return usage.observable
    ? `${usage.total} (source ${usage.source}, ${usage.sessions} sessions)`
    : 'not observable';
}

function renderGroup(group, range) {
  const lines = [];
  const { attempts, flow, quality, independence, verification, friction, cost } = group;
  lines.push(`Attempts: ${attempts.total} (finalized ${attempts.finalized}, rejected ${attempts.rejected}, abandoned ${attempts.abandoned}, open ${attempts.open}, incomplete ${attempts.incomplete})`);
  lines.push('Flow (elapsed and active time)');
  for (const row of flow.states) {
    lines.push(`  ${row.state}: elapsed ${asDuration(row.elapsed)}; active ${asDuration(row.active)}`);
  }
  lines.push(`  planned to finalized: elapsed ${asDuration(flow.span.elapsed)}; active ${asDuration(flow.span.active)}`);
  lines.push(`  open attempts: ${flow.open}`);
  lines.push('Quality');
  lines.push(`  attempts per task: tasks=${quality.attemptsPerTask.tasks}, ${asNumber(quality.attemptsPerTask)}`);
  lines.push(`  tasks needing more than one attempt: ${describeShare(quality.tasksNeedingMoreThanOneAttempt)}`);
  lines.push(`  reviewed attempts rejected: ${describeShare(quality.reviewRejection)}`);
  lines.push(`  excessive proportionality verdicts: ${describeShare(quality.excessiveProportionality)} (${describeTally(quality.proportionalityCounts)})`);
  lines.push(`  outcome verdicts: ${describeTally(quality.outcomeCounts)}`);
  lines.push(`  attempts whose first verification passed: ${describeShare(quality.firstPassVerification)}`);
  lines.push(`  failing test to first passing verification: elapsed ${asDuration(quality.redToFirstPass.elapsed)}; active ${asDuration(quality.redToFirstPass.active)}`);
  lines.push('Independence');
  lines.push(`  accepted attempts: ${independence.attempts.length} (${describeTally(independence.counts)})`);
  for (const entry of independence.attempts) {
    lines.push(`  ${entry.id}: ${entry.independenceLevel}`);
  }
  lines.push('Verification');
  lines.push(`  runs: ${verification.runs} over ${verification.attempts} attempts (failed ${verification.failed}, timed out ${verification.timedOut})`);
  lines.push(`  runs per attempt: ${asNumber(verification.perAttempt)}`);
  lines.push(`  wall time: total ${formatDuration(verification.wall.totalMs)}; per run ${asDuration(verification.wall)}`);
  lines.push('Friction (recorded events)');
  lines.push(`  events read: ${friction.eventsRead}`);
  lines.push(`  stops by invariant: ${describeTally(friction.stopsByInvariant)}`);
  lines.push(`  stops by session reason: ${describeTally(friction.stopsBySessionReason)}`);
  lines.push(`  red exceptions by type: ${describeTally(friction.redExceptionsByType)}`);
  lines.push(`  red invalidations: ${friction.redInvalidations}; lockouts: ${friction.lockouts}; repoints: ${friction.repoints}; reopens: ${friction.reopens}`);
  const perItem = friction.lockoutsPerCompletedItem;
  lines.push(`  lockouts per completed item: ${perItem.perItem === null ? 'n/a' : perItem.perItem} (${perItem.lockouts} lockouts, ${perItem.completedItems} completed items); corrective attempts: ${friction.correctiveAttempts}`);
  lines.push(`  unclassified failures by command: ${describeTally(friction.unclassifiedFailuresByCommand)}`);
  if (friction.interventions) {
    const { counts } = friction.interventions;
    const suffix = friction.interventions.toolFilterApplied === false ? ' (change and since only; not filtered by tool)' : '';
    lines.push(`  human interventions: ${counts.interventions} (${describeTally(counts.byCategory)})${suffix}`);
    lines.push(`  handled without a human: ${counts.handled}; autonomous recoveries: ${counts.autonomousRecoveries}`);
  } else {
    lines.push(`  human interventions: not attributed${range.by ? ` by ${range.by}` : ''}`);
  }
  lines.push('Cost');
  lines.push(`  run sessions: ${cost.sessions}`);
  lines.push(`  agent steps: total ${cost.agentSteps.total}; per session ${asNumber(cost.agentSteps.perSession)}`);
  lines.push(`  completed tasks: total ${cost.completedTasks.total}; per session ${asNumber(cost.completedTasks.perSession)}`);
  if (cost.perItem && cost.perItem.items > 0) {
    lines.push(`  per-item budgets: ${cost.perItem.items} items (${cost.perItem.stoppedByBudget} stopped by budget); steps ${asNumber(cost.perItem.agentSteps)}; failures ${asNumber(cost.perItem.failures)}`);
  }
  lines.push(`  tokens: ${describeUsage(cost.tokens)}`);
  lines.push(`  cost: ${describeUsage(cost.cost)}`);
  return lines;
}

export function renderInsightsText(report) {
  const lines = ['Insights report', report.scope, ''];
  const range = Object.entries(report.range)
    .filter(([, value]) => value !== null)
    .map(([key, value]) => `${key} ${value}`);
  if (range.length) lines.push(`Range: ${range.join(', ')}`);
  const { coverage } = report;
  lines.push(`Read: ${coverage.attempts.read} attempts (${coverage.attempts.unreadable} unreadable, ${coverage.attempts.incomplete} incomplete), ${coverage.events.read} events (${coverage.events.unreadable} unreadable), ${coverage.sessions.read} sessions (${coverage.sessions.unreadable} unreadable)`);
  const source = report.idleGapSource === 'config' ? 'config' : report.idleGapSource === 'invalid-config' ? 'default; insights.idleGapMinutes is invalid' : 'default';
  lines.push(`Idle-gap limit: ${report.idleGapMinutes} minutes (${source}). Active time leaves out gaps longer than this; elapsed time keeps them.`);
  if (report.noRecords) lines.push(`${report.reason[0].toUpperCase()}${report.reason.slice(1)}.`);
  for (const group of report.groups) {
    lines.push('', report.range.by ? `== ${report.range.by} ${group.key} ==` : '== all ==');
    lines.push(...renderGroup(group, report.range));
  }
  return lines.join('\n');
}
