import fs from 'node:fs';
import path from 'node:path';
import { attemptsRoot } from './attempt.mjs';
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
