import fs from 'node:fs';
import path from 'node:path';
import { ClassifiedError } from './blocked-error.mjs';
import { appendControlEvent, readControlEvents } from './event-log.mjs';
import { factoryPath, ledger } from './layout.mjs';
import { newestAttemptUpdateMs, readRunSession, runsDir, runSessionPath } from './run-session.mjs';

export const DEFAULT_STALL_THRESHOLD_MINUTES = 30;
const MIN_STALL_THRESHOLD_MINUTES = 5;
const MAX_STALL_THRESHOLD_MINUTES = 1440;

export const WATCHDOG_ACTIONS = ['resume', 'restart-with-fresh-context', 'escalate'];

const RECOVERABLE_CLOSED_STOPS = new Set(['loop-detected', 'unchanged-state']);
const ESCALATE_STOPS = new Set(['human-gate', 'lockout', 'new-run-cap', 'max-tokens', 'max-cost']);

export function resolveStallThresholdMinutes(config = {}) {
  const raw = config?.watchdog?.stallThresholdMinutes;
  if (Number.isInteger(raw) && raw >= MIN_STALL_THRESHOLD_MINUTES && raw <= MAX_STALL_THRESHOLD_MINUTES) {
    return raw;
  }
  return DEFAULT_STALL_THRESHOLD_MINUTES;
}

function readConfigSafe(project) {
  const file = factoryPath(project, 'config.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch {
    return {};
  }
}

function latestSessionsByChange(project) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return [];
  const byChange = new Map();
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    let session;
    try {
      session = readRunSession(path.join(dir, name));
    } catch {
      continue;
    }
    const prev = byChange.get(session.change);
    if (!prev || session.startedAt > prev.startedAt) {
      byChange.set(session.change, session);
    }
  }
  return [...byChange.values()].sort((a, b) => a.change.localeCompare(b.change));
}

function isCandidate(session) {
  if (session.status === 'open' || session.status === 'paused') return true;
  if (session.status === 'closed' && RECOVERABLE_CLOSED_STOPS.has(session.stopReason)) return true;
  return false;
}

function recommendAction(session, priorAcks) {
  if (ESCALATE_STOPS.has(session.stopReason)) return 'escalate';
  if (priorAcks.some((ack) => ack.action === 'restart-with-fresh-context' || ack.action === 'escalate')) {
    return 'escalate';
  }
  if (RECOVERABLE_CLOSED_STOPS.has(session.stopReason)) return 'restart-with-fresh-context';
  if ((session.resumeCount ?? 0) >= 3) return 'restart-with-fresh-context';
  return 'resume';
}

export function scanWatchdog(project, { now = new Date() } = {}) {
  const config = readConfigSafe(project);
  const thresholdMinutes = resolveStallThresholdMinutes(config);
  const thresholdMs = thresholdMinutes * 60_000;
  const nowMs = now.getTime();
  const events = readControlEvents(project);
  const stalled = [];

  for (const session of latestSessionsByChange(project)) {
    if (!isCandidate(session)) continue;

    const sessionEvents = events.filter((e) => e.runId === session.runId || (e.change === session.change && e.type !== 'watchdog.acked'));
    const acks = events.filter((e) => e.type === 'watchdog.acked' && e.runId === session.runId);
    const nonAckEvents = sessionEvents.filter((e) => e.type !== 'watchdog.acked');

    let lastEvent = null;
    let lastEventMs = 0;
    for (const ev of nonAckEvents) {
      const ms = Date.parse(ev.time || '');
      if (Number.isFinite(ms) && ms >= lastEventMs) {
        lastEventMs = ms;
        lastEvent = { type: ev.type, time: ev.time };
      }
    }

    const timestamps = [
      Date.parse(session.startedAt || ''),
      Date.parse(session.segmentStartedAt || ''),
      Date.parse(session.lastObservedAt || ''),
      lastEventMs,
      newestAttemptUpdateMs(project, session.change),
    ].filter((ms) => Number.isFinite(ms) && ms > 0);
    const lastActivityMs = timestamps.length ? Math.max(...timestamps) : 0;

    const alreadyAcked = acks.some((ack) => {
      const ackMs = Date.parse(ack.time || '');
      return Number.isFinite(ackMs) && ackMs >= lastActivityMs;
    });
    if (alreadyAcked) continue;

    const ageMs = Math.max(0, nowMs - lastActivityMs);
    if (ageMs < thresholdMs) continue;

    stalled.push({
      runId: session.runId,
      change: session.change,
      status: session.status,
      ageMinutes: Math.floor(ageMs / 60_000),
      lastActivityAt: lastActivityMs ? new Date(lastActivityMs).toISOString() : null,
      lastEvent,
      checkpoint: session.checkpoint ?? null,
      stopReason: session.stopReason ?? null,
      resumeCount: session.resumeCount ?? 0,
      recommendedAction: recommendAction(session, acks),
    });
  }

  return {
    schemaVersion: 1,
    generatedAt: now.toISOString(),
    thresholdMinutes,
    stalled,
  };
}

export function renderWatchdogText(report) {
  if (!report.stalled.length) {
    return `No stalled sessions (threshold ${report.thresholdMinutes}m).\n`;
  }
  const lines = [`Stalled sessions (${report.stalled.length}, threshold ${report.thresholdMinutes}m):`];
  for (const item of report.stalled) {
    const stop = item.stopReason ? ` stop=${item.stopReason}` : '';
    const cp = item.checkpoint?.task ? ` checkpoint=${item.checkpoint.task}` : '';
    lines.push(`- ${item.change} (${item.runId}): status=${item.status} age=${item.ageMinutes}m${stop}${cp} -> ${item.recommendedAction}`);
  }
  return `${lines.join('\n')}\n`;
}

export function ackWatchdog(project, { runId, action, actor, reason, now = new Date() } = {}) {
  if (!runId) throw new ClassifiedError('invalid-usage', 'watchdog ack requires <runId>');
  if (!WATCHDOG_ACTIONS.includes(action)) {
    throw new ClassifiedError('invalid-usage', `watchdog ack --action must be one of: ${WATCHDOG_ACTIONS.join(', ')}`);
  }
  if (!actor || typeof actor !== 'string' || !actor.trim()) {
    throw new ClassifiedError('invalid-usage', 'watchdog ack requires --actor <id>');
  }
  if (!reason || typeof reason !== 'string' || !reason.trim()) {
    throw new ClassifiedError('invalid-usage', 'watchdog ack requires --reason "<why>"');
  }
  const file = runSessionPath(project, runId);
  if (!fs.existsSync(file)) {
    throw new ClassifiedError('invalid-session', `run session not found: ${runId}`);
  }
  const session = readRunSession(file);
  const time = now.toISOString();
  appendControlEvent(project, {
    type: 'watchdog.acked',
    time,
    runId: session.runId,
    change: session.change,
    action,
    actor: actor.trim(),
  });
  ledger(project, 'watchdog-acked', {
    runId: session.runId,
    change: session.change,
    action,
    actor: actor.trim(),
    reason: reason.trim(),
  });
  return {
    ok: true,
    runId: session.runId,
    change: session.change,
    action,
    actor: actor.trim(),
    time,
  };
}
