import fs from 'node:fs';
import path from 'node:path';
import { at, attemptRecord, sessionRecord, writeAttempts, writeEventLog, writeSessions } from './insights-fixtures.mjs';

export const DAY_MINUTES = 24 * 60;

export function stop({ day = 0, code, task, change = 'demo', actor = 'human', level = 'human', agentActionable }) {
  return {
    type: 'blocked.recorded',
    time: at(day * DAY_MINUTES),
    change,
    ...(task ? { task } : {}),
    invariant: code,
    actor,
    level,
    ...(agentActionable === undefined ? {} : { agentActionable }),
  };
}

export function commandError({ day = 0, command }) {
  return { type: 'command.error', time: at(day * DAY_MINUTES + 5), command, code: 'unclassified' };
}

export function newRun({ day = 0, change = 'demo' }) {
  return { type: 'run.new-run', time: at(day * DAY_MINUTES + 10), runId: `run-${day}`, change };
}

export function recurringStops(code, tasks, { change = 'demo' } = {}) {
  return tasks.map((task, index) => stop({ day: index, code, task, change }));
}

export function heavyAttempt({ id, taskId, change = 'demo', runs = 3, day = 0 }) {
  const base = day * DAY_MINUTES;
  return attemptRecord({
    id,
    change,
    taskId,
    steps: [['planned', base], ['assigned', base], ['implementing', base + 1], ['verifying', base + 5], ['awaiting-review', base + 30]],
    verification: Array.from({ length: runs }, (_, index) => ({ start: base + 6 + index * 5, end: base + 8 + index * 5, exitCode: index === runs - 1 ? 0 : 1 })),
  });
}

export function failedFinalize({ id, taskId, change = 'demo', day = 0 }) {
  const base = day * DAY_MINUTES;
  return attemptRecord({
    id,
    change,
    taskId,
    steps: [['planned', base], ['assigned', base], ['implementing', base + 1], ['accepted', base + 20], ['finalize-failed', base + 25]],
  });
}

export function closedSession({ runId, day, stopReason = 'human-gate', change = 'demo' }) {
  return sessionRecord({
    runId,
    change,
    startedAt: at(day * DAY_MINUTES),
    lastObservedAt: at(day * DAY_MINUTES + 30),
    stopReason,
  });
}

export function seed(dir, { events = [], attempts = [], sessions = [] } = {}) {
  if (attempts.length) writeAttempts(dir, attempts);
  if (sessions.length) writeSessions(dir, sessions);
  if (events.length) writeEventLog(dir, events);
}

export function appendEvents(dir, events) {
  const file = path.join(dir, '.factory/observability/events.jsonl');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, events.map((event) => `${JSON.stringify(event)}\n`).join(''));
}

export function reflectionFiles(dir) {
  const root = path.join(dir, '.factory', 'reflections');
  if (!fs.existsSync(root)) return {};
  return Object.fromEntries(fs.readdirSync(root).sort().map((name) => [name, fs.readFileSync(path.join(root, name), 'utf8')]));
}

export function allReflectionText(dir) {
  return Object.values(reflectionFiles(dir)).join('\n');
}
