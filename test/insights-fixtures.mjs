import fs from 'node:fs';
import path from 'node:path';

const BASE = Date.parse('2026-11-02T09:00:00.000Z');
export const MINUTE = 60_000;

/** An ISO time `minutes` after the fixture origin. */
export function at(minutes) {
  return new Date(BASE + minutes * MINUTE).toISOString();
}

export function runRecord({ start, end, exitCode = 0, timedOut = false, kind = 'unit', issuer = 'cli' }) {
  return {
    schemaVersion: 1,
    kind,
    argv: ['npm', 'test'],
    commandDigest: 'sha256:aaaa',
    exitCode,
    startedAt: at(start),
    finishedAt: at(end),
    passed: exitCode === 0 && !timedOut,
    issuer,
    timedOut,
  };
}

/**
 * An attempt file body. `steps` is a list of [state, minute] pairs; `verification` and `reds`
 * are lists of { start, end, exitCode } with minutes from the fixture origin.
 */
export function attemptRecord({
  id,
  change = 'demo',
  taskId = '1.1',
  tool,
  steps,
  verification = [],
  reds = [],
  review,
  securityReview,
  createdAt,
}) {
  const history = steps.map(([state, minute]) => ({ at: at(minute), state }));
  return {
    id,
    change,
    taskId,
    state: steps[steps.length - 1][0],
    implementerRole: 'engineer',
    ...(tool !== undefined ? { tool } : {}),
    evidence: {
      red: null,
      verification: verification.map((run) => runRecord(run)),
      security: [],
      ...(reds.length ? { reds: { unit: runRecord(reds[reds.length - 1]) }, redHistory: { unit: reds.map((run) => runRecord(run)) } } : {}),
      ...(review ? { review } : {}),
      ...(securityReview ? { securityReview } : {}),
    },
    history,
    createdAt: createdAt ?? history[0]?.at,
    updatedAt: history[history.length - 1]?.at,
  };
}

export const FINALIZED_STEPS = (implementing, verifying = 5) => [
  ['planned', 0],
  ['assigned', 0],
  ['implementing', 1],
  ['verifying', 1 + implementing],
  ['awaiting-review', 1 + implementing + verifying],
  ['accepted', 2 + implementing + verifying],
  ['finalized', 3 + implementing + verifying],
];

export function writeRecord(dir, rel, content) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
}

export function writeAttempts(dir, attempts) {
  for (const attempt of attempts) writeRecord(dir, `.factory/attempts/${attempt.id}.json`, attempt);
}

export function writeEventLog(dir, events) {
  writeRecord(dir, '.factory/observability/events.jsonl', `${events.map((event) => JSON.stringify(event)).join('\n')}\n`);
}

export function sessionRecord(overrides = {}) {
  return {
    schemaVersion: 1,
    runId: 'run-1',
    change: 'demo',
    status: 'closed',
    startedAt: at(0),
    lastObservedAt: at(30),
    budgets: { maxAgentSteps: 20, maxTasks: 20, maxWallClockMs: 14_400_000, maxFailures: 5 },
    agentSteps: 4,
    completedTasks: 2,
    failureCount: 0,
    lastRequestFingerprint: null,
    stopReason: 'all-done',
    ...overrides,
  };
}

export function writeSessions(dir, sessions) {
  for (const session of sessions) writeRecord(dir, `.factory/orchestration/runs/${session.runId}.json`, session);
}

/** Every file under a directory with its bytes, for read-only checks. */
export function digest(dir) {
  const rows = [];
  const walk = (current) => {
    for (const name of fs.readdirSync(current).sort()) {
      if (name === '.git') continue;
      const full = path.join(current, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else rows.push(`${path.relative(dir, full)}:${fs.readFileSync(full, 'utf8')}`);
    }
  };
  walk(dir);
  return rows.join('\n');
}
