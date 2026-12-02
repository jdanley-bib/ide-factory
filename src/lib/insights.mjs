import fs from 'node:fs';
import path from 'node:path';
import { ATTEMPT_STATES, attemptsRoot } from './attempt.mjs';
import { eventLogPath } from './event-log.mjs';
import { readRunSession, runsDir } from './run-session.mjs';
import { toolFor } from './tools.mjs';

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

const TERMINAL_STATES = new Set(['finalized', 'rejected']);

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
  return {
    id: attempt.id,
    change: typeof attempt.change === 'string' ? attempt.change : null,
    taskId: typeof attempt.taskId === 'string' ? attempt.taskId : null,
    tool: toolLabelOf(attempt),
    createdAt: stampOf(attempt.createdAt) ?? history[0]?.at ?? null,
    state,
    status: state === 'finalized' ? 'finalized' : state === 'rejected' ? 'rejected' : 'open',
    history,
    historySkew,
    incomplete,
    points,
    runs,
    verification,
    reds,
    reviewed: reviewVerdict === 'ACCEPT' || reviewVerdict === 'REJECT' || Boolean(securityVerdict) || state === 'rejected',
    rejected: state === 'rejected' || reviewVerdict === 'REJECT' || securityVerdict === 'REJECT',
  };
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
  return {
    attemptsPerTask: { tasks: counts.length, ...summarize(counts) },
    tasksNeedingMoreThanOneAttempt: share(counts.filter((count) => count > 1).length, counts.length),
    reviewRejection: share(reviewed.filter((attempt) => attempt.rejected).length, reviewed.length),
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
  };
}

function frictionMetrics(events, sessions, autonomy) {
  const ofType = (type) => events.filter((event) => event.type === type);
  return {
    eventsRead: events.length,
    stopsByInvariant: tally(ofType('blocked.recorded').map((event) => labelOf(event.invariant))),
    stopsBySessionReason: tally(sessions.filter((session) => session.stopReason).map((session) => labelOf(session.stopReason))),
    redExceptionsByType: tally(ofType('red-exception.recorded').map((event) => labelOf(event.exceptionType))),
    redInvalidations: ofType('red.invalidated').length,
    lockouts: ofType('lockout.created').length,
    repoints: ofType('attempt.repointed').length,
    reopens: ofType('attempt.reopened').length,
    unclassifiedFailuresByCommand: tally(ofType('command.error').map((event) => labelOf(event.command, 'unknown'))),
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

function costMetrics(sessions) {
  return {
    sessions: sessions.length,
    agentSteps: { total: sessions.reduce((sum, session) => sum + session.agentSteps, 0), perSession: summarize(sessions.map((session) => session.agentSteps)) },
    completedTasks: { total: sessions.reduce((sum, session) => sum + session.completedTasks, 0), perSession: summarize(sessions.map((session) => session.completedTasks)) },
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
      open: described.filter((attempt) => attempt.status === 'open').length,
      incomplete: described.filter((attempt) => attempt.incomplete).length,
    },
    flow: flowMetrics(described, limitMs),
    quality: qualityMetrics(described, limitMs),
    verification: verificationMetrics(described),
    friction: frictionMetrics(records.events, records.sessions, autonomy),
    cost: costMetrics(records.sessions),
  };
}

/**
 * The insights report over loaded records.
 *
 * @param {{ attempts: object[], events: object[], sessions: object[], unreadable: object, autonomy?: (range: object) => object|null }} records
 * @param {{ idleGapMinutes?: number, idleGapSource?: string, change?: string, since?: string }} [options]
 */
export function buildInsights(records, options = {}) {
  const idleGapMinutes = options.idleGapMinutes ?? DEFAULT_IDLE_GAP_MINUTES;
  const range = { change: options.change ?? null, since: options.since ?? null };
  const autonomy = typeof records.autonomy === 'function'
    ? records.autonomy({ change: options.change, since: options.since })
    : null;
  const metrics = computeMetrics(records, { idleGapMinutes, autonomy });
  return {
    schemaVersion: INSIGHTS_SCHEMA_VERSION,
    range,
    idleGapMinutes,
    idleGapSource: options.idleGapSource ?? 'default',
    coverage: {
      attempts: { read: records.attempts.length, unreadable: records.unreadable.attempts, incomplete: metrics.attempts.incomplete },
      events: { read: records.events.length, unreadable: records.unreadable.events },
      sessions: { read: records.sessions.length, unreadable: records.unreadable.sessions },
    },
    groups: [{ key: 'all', ...metrics }],
  };
}
