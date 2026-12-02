import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildAutonomyReport } from '../src/lib/autonomy.mjs';
import { buildInsights, computeMetrics, loadInsightRecords, toolLabelOf } from '../src/lib/insights.mjs';
import { cleanup, tempProject } from './helpers.mjs';
import {
  FINALIZED_STEPS,
  MINUTE,
  at,
  attemptRecord,
  sessionRecord,
  writeEventLog,
  writeSessions,
} from './insights-fixtures.mjs';

function write(dir, rel, content) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`);
}

function session(overrides = {}) {
  return {
    schemaVersion: 1,
    runId: 'run-1',
    change: 'demo',
    status: 'closed',
    startedAt: '2026-11-02T10:00:00.000Z',
    lastObservedAt: '2026-11-02T10:30:00.000Z',
    budgets: { maxAgentSteps: 20, maxTasks: 20, maxWallClockMs: 14_400_000, maxFailures: 5 },
    agentSteps: 4,
    completedTasks: 2,
    failureCount: 0,
    lastRequestFingerprint: null,
    stopReason: 'all-done',
    ...overrides,
  };
}

test('an empty project loads no records', () => {
  const dir = tempProject();
  try {
    assert.deepEqual(loadInsightRecords(dir), {
      attempts: [],
      events: [],
      sessions: [],
      unreadable: { attempts: 0, events: 0, sessions: 0 },
    });
  } finally {
    cleanup(dir);
  }
});

test('the loader reads attempts in sorted file order and counts a corrupt attempt file', () => {
  const dir = tempProject();
  try {
    write(dir, '.factory/attempts/b.json', { id: 'b', history: [] });
    write(dir, '.factory/attempts/a.json', { id: 'a', history: [] });
    write(dir, '.factory/attempts/broken.json', '{ "id": ');
    write(dir, '.factory/attempts/notes.txt', 'ignored');
    const records = loadInsightRecords(dir);
    assert.deepEqual(records.attempts.map((attempt) => attempt.id), ['a', 'b']);
    assert.equal(records.unreadable.attempts, 1);
  } finally {
    cleanup(dir);
  }
});

test('an attempt with no history still loads', () => {
  const dir = tempProject();
  try {
    write(dir, '.factory/attempts/a.json', { id: 'a', change: 'demo', taskId: '1.1', state: 'planned' });
    const records = loadInsightRecords(dir);
    assert.equal(records.attempts.length, 1);
    assert.equal(records.unreadable.attempts, 0);
  } finally {
    cleanup(dir);
  }
});

test('the loader counts a corrupt event line and keeps the rest in order', () => {
  const dir = tempProject();
  try {
    const lines = [
      JSON.stringify({ type: 'work.completed', time: '2026-11-02T10:00:00.000Z' }),
      '{"type": "verification.rec',
      JSON.stringify({ type: 'approval.issued', time: '2026-11-02T11:00:00.000Z' }),
      '',
    ];
    write(dir, '.factory/observability/events.jsonl', lines.join('\n'));
    const records = loadInsightRecords(dir);
    assert.deepEqual(records.events.map((event) => event.type), ['work.completed', 'approval.issued']);
    assert.equal(records.unreadable.events, 1);
  } finally {
    cleanup(dir);
  }
});

test('the loader counts a corrupt or invalid run session and reads the valid ones', () => {
  const dir = tempProject();
  try {
    write(dir, '.factory/orchestration/runs/run-1.json', session());
    write(dir, '.factory/orchestration/runs/run-2.json', '{ broken');
    write(dir, '.factory/orchestration/runs/run-3.json', { ...session({ runId: 'run-3' }), schemaVersion: 9 });
    write(dir, '.factory/orchestration/runs/.run-4.1.tmp', 'partial');
    const records = loadInsightRecords(dir);
    assert.deepEqual(records.sessions.map((entry) => entry.runId), ['run-1']);
    assert.equal(records.unreadable.sessions, 2);
  } finally {
    cleanup(dir);
  }
});

test('loading writes nothing', () => {
  const dir = tempProject();
  try {
    write(dir, '.factory/attempts/a.json', { id: 'a' });
    const before = fs.readdirSync(path.join(dir, '.factory'), { recursive: true }).sort();
    loadInsightRecords(dir);
    assert.deepEqual(fs.readdirSync(path.join(dir, '.factory'), { recursive: true }).sort(), before);
  } finally {
    cleanup(dir);
  }
});

test('a missing, invalid, or alias tool label reads as unknown or the canonical id', () => {
  assert.equal(toolLabelOf({ tool: 'copilot' }), 'copilot');
  assert.equal(toolLabelOf({ tool: 'cursor' }), 'grok-build');
  assert.equal(toolLabelOf({ tool: 'emacs' }), 'unknown');
  assert.equal(toolLabelOf({ tool: 7 }), 'unknown');
  assert.equal(toolLabelOf({}), 'unknown');
  assert.equal(toolLabelOf(null), 'unknown');
});

const FINAL = FINALIZED_STEPS;

function metricsOf(attempts, extra = {}) {
  return computeMetrics({ attempts, events: [], sessions: [], ...extra });
}

test('flow metrics give the count, median, and 90th percentile per state and for the whole span', () => {
  const lengths = [10, 20, 30, 40, 50];
  const finalized = lengths.map((length, index) => attemptRecord({ id: `f${index}`, steps: FINAL(length) }));
  const open = attemptRecord({ id: 'open', taskId: '1.2', steps: [['planned', 0], ['assigned', 1]] });
  const { flow, attempts } = metricsOf([...finalized, open]);
  assert.equal(attempts.finalized, 5);
  assert.equal(attempts.open, 1);
  assert.equal(flow.open, 1);
  const implementing = flow.states.find((row) => row.state === 'implementing');
  assert.equal(implementing.n, 5);
  assert.deepEqual(implementing.elapsed, { n: 5, medianMs: 30 * MINUTE, p90Ms: 50 * MINUTE });
  assert.deepEqual(implementing.active, { n: 5, medianMs: 10 * MINUTE, p90Ms: 30 * MINUTE });
  const verifying = flow.states.find((row) => row.state === 'verifying');
  assert.deepEqual(verifying.elapsed, { n: 5, medianMs: 5 * MINUTE, p90Ms: 5 * MINUTE });
  assert.equal(flow.span.n, 5);
  assert.deepEqual(flow.span.elapsed, { n: 5, medianMs: 38 * MINUTE, p90Ms: 58 * MINUTE });
  assert.deepEqual(flow.span.active, { n: 5, medianMs: 18 * MINUTE, p90Ms: 38 * MINUTE });
  assert.equal(flow.states.find((row) => row.state === 'finalized'), undefined);
});

test('an open attempt is measured to its last record and stays out of the span statistics', () => {
  const open = attemptRecord({
    id: 'open',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1]],
    reds: [{ start: 2, end: 12, exitCode: 1 }],
  });
  const { flow } = metricsOf([open]);
  const implementing = flow.states.find((row) => row.state === 'implementing');
  assert.equal(implementing.elapsed.medianMs, 11 * MINUTE);
  assert.equal(flow.span.n, 0);
  assert.equal(flow.span.elapsed.medianMs, null);
});

test('few samples give a median and withhold the 90th percentile', () => {
  const rows = [10, 20, 30].map((length, index) => attemptRecord({ id: `f${index}`, steps: FINAL(length) }));
  const { flow } = metricsOf(rows);
  const implementing = flow.states.find((row) => row.state === 'implementing');
  assert.equal(implementing.elapsed.n, 3);
  assert.equal(implementing.elapsed.medianMs, 20 * MINUTE);
  assert.equal(implementing.elapsed.p90Ms, null);
});

test('an overnight attempt shows its elapsed time and a small active time', () => {
  const overnight = attemptRecord({
    id: 'night',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['verifying', 11 * 60 + 1], ['awaiting-review', 11 * 60 + 6], ['accepted', 11 * 60 + 7], ['finalized', 11 * 60 + 8]],
  });
  const { flow } = metricsOf([overnight]);
  assert.equal(flow.span.elapsed.medianMs, (11 * 60 + 8) * MINUTE);
  assert.equal(flow.span.active.medianMs, 8 * MINUTE);
});

test('an attempt with no history or with skewed history is incomplete and leaves flow alone', () => {
  const noHistory = { id: 'none', change: 'demo', taskId: '1.9', state: 'planned', evidence: {} };
  const skewed = attemptRecord({ id: 'skew', taskId: '1.8', steps: [['planned', 10], ['assigned', 5], ['implementing', 20]] });
  const good = attemptRecord({ id: 'good', steps: FINAL(10) });
  const { attempts, flow } = metricsOf([noHistory, skewed, good]);
  assert.equal(attempts.total, 3);
  assert.equal(attempts.incomplete, 2);
  assert.equal(flow.span.n, 1);
  assert.equal(flow.states.find((row) => row.state === 'implementing').n, 1);
});

test('quality metrics count rework and the rejection share', () => {
  const rejected = attemptRecord({
    id: 'a1',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['awaiting-review', 10], ['rejected', 11]],
    review: { verdict: 'REJECT', notes: 'private note' },
  });
  const retried = attemptRecord({ id: 'a2', steps: FINAL(10), review: { verdict: 'ACCEPT', notes: 'fine' } });
  const other = attemptRecord({ id: 'b1', taskId: '1.2', steps: FINAL(10), review: { verdict: 'ACCEPT', notes: 'fine' } });
  const { quality } = metricsOf([rejected, retried, other]);
  assert.equal(quality.attemptsPerTask.tasks, 2);
  assert.equal(quality.attemptsPerTask.median, 1);
  assert.deepEqual(quality.tasksNeedingMoreThanOneAttempt, { count: 1, of: 2, share: 0.5 });
  assert.deepEqual(quality.reviewRejection, { count: 1, of: 3, share: 0.3333 });
});

test('first-pass verification is 6 of 10 when four attempts failed first', () => {
  const retried = Array.from({ length: 4 }, (_, index) => attemptRecord({
    id: `r${index}`,
    taskId: `2.${index}`,
    steps: FINAL(10),
    verification: [{ start: 3, end: 4, exitCode: 1 }, { start: 5, end: 6, exitCode: 0 }],
  }));
  const clean = Array.from({ length: 6 }, (_, index) => attemptRecord({
    id: `c${index}`,
    taskId: `3.${index}`,
    steps: FINAL(10),
    verification: [{ start: 3, end: 4, exitCode: 0 }],
  }));
  const { quality } = metricsOf([...retried, ...clean]);
  assert.deepEqual(quality.firstPassVerification, { count: 6, of: 10, share: 0.6 });
});

test('the time from the failing test to the first passing verification excludes a failed run between', () => {
  const attempt = attemptRecord({
    id: 'a',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['red-confirmed', 8], ['verifying', 30], ['awaiting-review', 40], ['accepted', 41], ['finalized', 42]],
    reds: [{ start: 2, end: 5, exitCode: 1 }],
    verification: [{ start: 9, end: 14, exitCode: 1 }, { start: 20, end: 25, exitCode: 0 }],
  });
  const { quality } = metricsOf([attempt]);
  assert.equal(quality.redToFirstPass.elapsed.n, 1);
  assert.equal(quality.redToFirstPass.elapsed.medianMs, 20 * MINUTE);
  assert.equal(quality.redToFirstPass.active.medianMs, 20 * MINUTE);
});

test('verification metrics count the three-run 1, 1, 0 attempt', () => {
  const attempt = attemptRecord({
    id: 'a',
    steps: FINAL(20),
    verification: [
      { start: 3, end: 5, exitCode: 1 },
      { start: 7, end: 9, exitCode: 1 },
      { start: 11, end: 13, exitCode: 0 },
    ],
  });
  const { verification } = metricsOf([attempt]);
  assert.equal(verification.runs, 3);
  assert.equal(verification.attempts, 1);
  assert.equal(verification.failed, 2);
  assert.equal(verification.timedOut, 0);
  assert.deepEqual(verification.perAttempt, { n: 1, median: 3, p90: null });
  assert.equal(verification.wall.totalMs, 6 * MINUTE);
  assert.equal(verification.wall.medianMs, 2 * MINUTE);
});

test('a timed-out run counts as failed and as timed out', () => {
  const attempt = attemptRecord({
    id: 'a',
    steps: FINAL(20),
    verification: [{ start: 3, end: 8, exitCode: 124, timedOut: true }, { start: 9, end: 10, exitCode: 0 }],
  });
  const { verification } = metricsOf([attempt]);
  assert.equal(verification.failed, 1);
  assert.equal(verification.timedOut, 1);
});

function stop(overrides = {}) {
  return {
    type: 'blocked.recorded',
    time: at(10),
    change: 'demo',
    task: '1.1',
    invariant: 'vacuous-red',
    actor: 'tooling',
    retry: 'only-after-change',
    agentActionable: false,
    ...overrides,
  };
}

test('friction metrics tally stops, unclassified failures, and the other events from the log and sessions', () => {
  const dir = tempProject();
  try {
    writeEventLog(dir, [
      stop(),
      stop(),
      stop({ time: at(11) }),
      stop({ invariant: 'approval-missing', actor: 'human' }),
      { type: 'command.error', time: at(12), command: 'attempt transition', code: 'unclassified' },
      { type: 'command.error', time: at(13), command: 'attempt transition', code: 'unclassified' },
      { type: 'command.error', time: at(14), command: 'attempt transition', code: 'unclassified' },
      { type: 'command.error', time: at(15), command: 'complete', code: 'unclassified' },
      { type: 'red-exception.recorded', time: at(16), exceptionType: 'waiver' },
      { type: 'red-exception.recorded', time: at(17), exceptionType: 'reuse' },
      { type: 'red-exception.recorded', time: at(18), exceptionType: 'waiver' },
      { type: 'red.invalidated', time: at(19) },
      { type: 'lockout.created', time: at(20) },
      { type: 'attempt.repointed', time: at(21) },
      { type: 'attempt.reopened', time: at(22) },
      { type: 'attempt.reopened', time: at(23) },
    ]);
    writeSessions(dir, [
      sessionRecord({ runId: 'r1', stopReason: 'max-failures' }),
      sessionRecord({ runId: 'r2', stopReason: 'max-failures' }),
      sessionRecord({ runId: 'r3', stopReason: 'all-done' }),
      sessionRecord({ runId: 'r4', status: 'open', stopReason: null }),
    ]);
    const { friction } = computeMetrics(loadInsightRecords(dir));
    assert.deepEqual(friction.stopsByInvariant, { 'approval-missing': 1, 'vacuous-red': 3 });
    assert.deepEqual(friction.unclassifiedFailuresByCommand, { 'attempt transition': 3, complete: 1 });
    assert.deepEqual(friction.stopsBySessionReason, { 'all-done': 1, 'max-failures': 2 });
    assert.deepEqual(friction.redExceptionsByType, { reuse: 1, waiver: 2 });
    assert.equal(friction.redInvalidations, 1);
    assert.equal(friction.lockouts, 1);
    assert.equal(friction.repoints, 1);
    assert.equal(friction.reopens, 2);
    assert.equal(friction.eventsRead, 16);
  } finally {
    cleanup(dir);
  }
});

test('friction carries the intervention counts of the autonomy report over the same range', () => {
  const dir = tempProject();
  try {
    writeEventLog(dir, [
      stop({ invariant: 'approval-missing', actor: 'human', time: at(10) }),
      stop({ invariant: 'vacuous-red', actor: 'human', time: at(11) }),
      stop({ invariant: 'halted', actor: 'human', change: 'other', time: at(12) }),
      stop({ invariant: 'vacuous-red', actor: 'tooling', time: at(13) }),
      { type: 'approval.issued', time: at(14), change: 'demo', task: '1.1' },
    ]);
    const records = { ...loadInsightRecords(dir), autonomy: (range) => buildAutonomyReport(dir, range) };
    for (const range of [{}, { change: 'demo' }, { since: at(11) }, { change: 'demo', since: at(11) }]) {
      const insights = buildInsights(records, range);
      const autonomy = buildAutonomyReport(dir, range);
      const { interventions } = insights.groups[0].friction;
      assert.deepEqual(interventions.counts, autonomy.counts, JSON.stringify(range));
      assert.equal(interventions.counts.interventions, autonomy.interventions.length);
    }
    assert.ok(buildAutonomyReport(dir, {}).counts.interventions > 0);
  } finally {
    cleanup(dir);
  }
});

test('cost reports tokens as not observable when no session recorded host usage', () => {
  const sessions = [
    sessionRecord({ runId: 'r1', agentSteps: 3, completedTasks: 1 }),
    sessionRecord({ runId: 'r2', agentSteps: 5, completedTasks: 2 }),
  ];
  const { cost } = computeMetrics({ attempts: [], events: [], sessions });
  assert.deepEqual(cost.tokens, { observable: false });
  assert.deepEqual(cost.cost, { observable: false });
  assert.equal(cost.sessions, 2);
  assert.equal(cost.agentSteps.total, 8);
  assert.equal(cost.completedTasks.total, 3);
  assert.deepEqual(cost.agentSteps.perSession, { n: 2, median: 3, p90: null });
});

test('cost sums host token usage and names the source and the session count', () => {
  const sessions = [
    sessionRecord({ runId: 'r1', hostTokens: 100, hostCost: 0.5 }),
    sessionRecord({ runId: 'r2', hostTokens: 250 }),
    sessionRecord({ runId: 'r3' }),
  ];
  const { cost } = computeMetrics({ attempts: [], events: [], sessions });
  assert.deepEqual(cost.tokens, { observable: true, total: 350, source: 'host', sessions: 2 });
  assert.deepEqual(cost.cost, { observable: true, total: 0.5, source: 'host', sessions: 1 });
});
