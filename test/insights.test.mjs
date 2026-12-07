import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildAutonomyReport } from '../src/lib/autonomy.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { buildInsights, computeMetrics, isoWeekOf, loadInsightRecords, toolLabelOf } from '../src/lib/insights.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import {
  FINALIZED_STEPS,
  MINUTE,
  at,
  attemptRecord,
  digest,
  sessionRecord,
  writeAttempts,
  writeEventLog,
  writeRecord,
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

test('an abandoned attempt is terminal, counted apart from open, and not a rejection without a stored REJECT', () => {
  const finalized = attemptRecord({ id: 'f', steps: FINAL(10), review: { verdict: 'ACCEPT', reviewerId: 'reviewer-2' } });
  const rejected = attemptRecord({
    id: 'r',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['awaiting-review', 3], ['rejected', 4]],
    review: { verdict: 'REJECT', reviewerId: 'reviewer-2' },
  });
  const abandoned = attemptRecord({
    id: 'a',
    taskId: '1.2',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['security-checking', 3], ['abandoned', 5]],
  });
  const open = attemptRecord({ id: 'o', taskId: '1.3', steps: [['planned', 0], ['assigned', 1]] });
  const { attempts, quality, flow } = metricsOf([finalized, rejected, abandoned, open]);
  assert.equal(attempts.total, 4);
  assert.equal(attempts.abandoned, 1);
  assert.equal(attempts.open, 1);
  assert.equal(attempts.rejected, 1);
  assert.equal(flow.states.find((row) => row.state === 'abandoned'), undefined);
  assert.equal(quality.reviewRejection.count, 1);
  assert.equal(quality.reviewRejection.of, 2);
});

test('an abandoned attempt that stored a security REJECT still counts as a rejection', () => {
  const abandoned = attemptRecord({
    id: 'a',
    steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['security-checking', 3], ['abandoned', 5]],
    securityReview: { verdict: 'REJECT', reviewerId: 'security-reviewer-1' },
  });
  const { attempts, quality } = metricsOf([abandoned]);
  assert.equal(attempts.abandoned, 1);
  assert.equal(quality.reviewRejection.count, 1);
  assert.equal(quality.reviewRejection.of, 1);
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
      { type: 'command.error', time: at(15), command: 'complete' },
      { type: 'command.error', time: at(15), command: 'attempt transition', code: 'illegal-transition' },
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
    assert.deepEqual(friction.unclassifiedFailuresByCommand, { 'attempt transition': 3, complete: 2 });
    assert.deepEqual(friction.stopsBySessionReason, { 'all-done': 1, 'max-failures': 2 });
    assert.deepEqual(friction.redExceptionsByType, { reuse: 1, waiver: 2 });
    assert.equal(friction.redInvalidations, 1);
    assert.equal(friction.lockouts, 1);
    assert.equal(friction.repoints, 1);
    assert.equal(friction.reopens, 2);
    assert.equal(friction.eventsRead, 18);
  } finally {
    cleanup(dir);
  }
});

test('classified-only failures have no unclassified count and event history is unchanged', () => {
  const dir = tempProject();
  try {
    writeEventLog(dir, [
      { type: 'command.error', time: at(1), command: 'attempt transition', code: 'illegal-transition' },
      { type: 'command.error', time: at(2), command: 'complete', code: 'completion-unmet' },
    ]);
    const file = path.join(dir, '.factory', 'observability', 'events.jsonl');
    const before = fs.readFileSync(file, 'utf8');
    assert.deepEqual(computeMetrics(loadInsightRecords(dir)).friction.unclassifiedFailuresByCommand, {});
    assert.equal(fs.readFileSync(file, 'utf8'), before);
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

const SECRET = 'sk-live-0123456789abcdef';
const DAY = 24 * 60;

function shifted(steps, minutes) {
  return steps.map(([state, at]) => [state, at + minutes]);
}

function cli(dir, args) {
  return idefactory(dir, ['insights', ...args]);
}

function fixtureProject() {
  const dir = tempProject();
  writeAttempts(dir, [
    attemptRecord({ id: 'a1', change: 'demo', taskId: '1.1', tool: 'copilot', steps: FINAL(10), verification: [{ start: 3, end: 5, exitCode: 0 }] }),
    attemptRecord({ id: 'a2', change: 'demo', taskId: '1.2', tool: 'grok-build', steps: FINAL(12) }),
    attemptRecord({ id: 'a3', change: 'other', taskId: '2.1', tool: 'copilot', steps: shifted(FINAL(14), 7 * DAY) }),
    attemptRecord({ id: 'a4', change: 'other', taskId: '2.2', steps: shifted(FINAL(16), 7 * DAY) }),
  ]);
  writeEventLog(dir, [
    stop({ invariant: 'approval-missing', actor: 'human', time: at(10), attemptId: 'a1' }),
    stop({ invariant: 'vacuous-red', actor: 'tooling', time: at(20), attemptId: 'a2' }),
    stop({ invariant: 'vacuous-red', actor: 'tooling', change: 'other', time: at(7 * DAY + 20), attemptId: 'a3' }),
  ]);
  writeSessions(dir, [
    sessionRecord({ runId: 'r1', tool: 'copilot' }),
    sessionRecord({ runId: 'r2', change: 'other', startedAt: at(7 * DAY), tool: 'grok-build' }),
  ]);
  return dir;
}

test('the text report prints each metric group with its sample size, the scope, and the read counts', async () => {
  const dir = fixtureProject();
  try {
    const { code, out } = await cli(dir, []);
    assert.equal(code, 0);
    for (const part of [
      'Insights report',
      'It does not cover time spent in an IDE chat.',
      'Read: 4 attempts (0 unreadable, 0 incomplete), 3 events (0 unreadable), 2 sessions (0 unreadable)',
      'Idle-gap limit: 30 minutes (default)',
      'Flow (elapsed and active time)',
      'planned to finalized: elapsed n=4',
      'Quality',
      'Verification',
      'Friction (recorded events)',
      'Cost',
      'tokens: not observable',
    ]) assert.ok(out.includes(part), part);
    assert.ok(out.includes('p90 withheld (fewer than 5)'));
  } finally {
    cleanup(dir);
  }
});

test('--json prints one object with a schema version and every metric group', async () => {
  const dir = fixtureProject();
  try {
    const { code, out } = await cli(dir, ['--json']);
    assert.equal(code, 0);
    const report = JSON.parse(out);
    assert.equal(report.schemaVersion, 1);
    assert.equal(report.idleGapMinutes, 30);
    assert.deepEqual(report.coverage.attempts, { read: 4, unreadable: 0, incomplete: 0 });
    assert.equal(report.groups.length, 1);
    assert.equal(report.groups[0].key, 'all');
    for (const key of ['attempts', 'flow', 'quality', 'verification', 'friction', 'cost']) {
      assert.ok(report.groups[0][key], key);
    }
    assert.ok(report.scope.includes('IDE chat'));
  } finally {
    cleanup(dir);
  }
});

test('an empty project prints zero counts and says no records were found', async () => {
  const dir = tempProject();
  try {
    const text = await cli(dir, []);
    assert.equal(text.code, 0);
    assert.ok(text.out.includes('Read: 0 attempts (0 unreadable, 0 incomplete), 0 events (0 unreadable), 0 sessions (0 unreadable)'));
    assert.ok(text.out.includes('No records were found.'));
    const report = JSON.parse((await cli(dir, ['--json'])).out);
    assert.equal(report.noRecords, true);
    assert.equal(report.reason, 'no records were found');
    assert.equal(report.groups[0].attempts.total, 0);
    assert.equal(report.groups[0].cost.tokens.observable, false);
    assert.equal(fs.existsSync(path.join(dir, '.factory')), false);
  } finally {
    cleanup(dir);
  }
});

test('filters that match nothing say so with zero counts', async () => {
  const dir = fixtureProject();
  try {
    const report = JSON.parse((await cli(dir, ['--change', 'missing', '--json'])).out);
    assert.equal(report.noRecords, true);
    assert.equal(report.reason, 'no records matched the filters');
    assert.equal(report.coverage.attempts.read, 0);
    assert.ok((await cli(dir, ['--change', 'missing'])).out.includes('No records matched the filters.'));
  } finally {
    cleanup(dir);
  }
});

test('the report changes no file and appends no event', async () => {
  const dir = fixtureProject();
  try {
    const before = digest(dir);
    for (const args of [[], ['--json'], ['--by', 'week'], ['--change', 'demo'], ['--since', '2026-11-03T00:00:00Z'], ['--tool', 'copilot']]) {
      assert.equal((await cli(dir, args)).code, 0, args.join(' '));
    }
    assert.equal(digest(dir), before);
    assert.equal(readControlEvents(dir).length, 3);
  } finally {
    cleanup(dir);
  }
});

test('a bad --since, --tool, --by, or --change exits non-zero without writing', async () => {
  const dir = fixtureProject();
  try {
    const before = digest(dir);
    for (const args of [
      ['--since', 'yesterday'],
      ['--since'],
      ['--tool', 'emacs'],
      ['--tool'],
      ['--by', 'month'],
      ['--by'],
      ['--change', 'Not A Change'],
      ['extra'],
    ]) {
      const result = await cli(dir, args);
      assert.notEqual(result.code, 0, args.join(' '));
      assert.equal(result.out, '', args.join(' '));
      assert.notEqual(result.err, '', args.join(' '));
    }
    assert.equal(digest(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('the filters count only the records of that change, time, or tool label', async () => {
  const dir = fixtureProject();
  try {
    const run = async (args) => JSON.parse((await cli(dir, [...args, '--json'])).out);
    const byChange = await run(['--change', 'other']);
    assert.deepEqual(byChange.coverage.attempts, { read: 2, unreadable: 0, incomplete: 0 });
    assert.equal(byChange.coverage.sessions.read, 1);
    assert.equal(byChange.coverage.events.read, 1);
    const bySince = await run(['--since', at(3 * DAY)]);
    assert.equal(bySince.coverage.attempts.read, 2);
    assert.equal(bySince.coverage.events.read, 1);
    const byTool = await run(['--tool', 'cursor']);
    assert.equal(byTool.range.tool, 'grok-build');
    assert.equal(byTool.coverage.attempts.read, 1);
    assert.equal(byTool.coverage.sessions.read, 1);
    assert.equal(byTool.coverage.events.read, 1);
    const unknown = await run(['--tool', 'unknown']);
    assert.equal(unknown.coverage.attempts.read, 1);
    assert.equal(unknown.groups[0].friction.interventions.toolFilterApplied, false);
  } finally {
    cleanup(dir);
  }
});

test('--by week lists the groups in week order', async () => {
  const dir = fixtureProject();
  try {
    const report = JSON.parse((await cli(dir, ['--by', 'week', '--json'])).out);
    assert.deepEqual(report.groups.map((group) => group.key), ['2026-W45', '2026-W46']);
    assert.deepEqual(report.groups.map((group) => group.attempts.total), [2, 2]);
    assert.deepEqual(report.groups.map((group) => group.cost.sessions), [1, 1]);
    assert.deepEqual(report.groups.map((group) => group.friction.eventsRead), [2, 1]);
    assert.equal(report.groups[0].friction.interventions, null);
    assert.ok((await cli(dir, ['--by', 'week'])).out.includes('== week 2026-W46 =='));
  } finally {
    cleanup(dir);
  }
});

test('--by change lists the groups sorted and carries each change\'s intervention counts', async () => {
  const dir = fixtureProject();
  try {
    const report = JSON.parse((await cli(dir, ['--by', 'change', '--json'])).out);
    assert.deepEqual(report.groups.map((group) => group.key), ['demo', 'other']);
    assert.deepEqual(report.groups.map((group) => group.attempts.total), [2, 2]);
    const demo = buildAutonomyReport(dir, { change: 'demo' });
    assert.deepEqual(report.groups[0].friction.interventions.counts, demo.counts);
    assert.equal(report.groups[0].friction.interventions.counts.interventions, 1);
    assert.equal(report.groups[1].friction.interventions.counts.interventions, 0);
  } finally {
    cleanup(dir);
  }
});

test('--by tool groups every metric by label and counts an unlabeled record as unknown', async () => {
  const dir = fixtureProject();
  try {
    const report = JSON.parse((await cli(dir, ['--by', 'tool', '--json'])).out);
    assert.deepEqual(report.groups.map((group) => group.key), ['copilot', 'grok-build', 'unknown']);
    assert.deepEqual(report.groups.map((group) => group.attempts.total), [2, 1, 1]);
    assert.deepEqual(report.groups.map((group) => group.cost.sessions), [1, 1, 0]);
    assert.deepEqual(report.groups.map((group) => group.friction.eventsRead), [2, 1, 0]);
    const text = (await cli(dir, ['--by', 'tool'])).out;
    for (const key of ['copilot', 'grok-build', 'unknown']) assert.ok(text.includes(`== tool ${key} ==`), key);
  } finally {
    cleanup(dir);
  }
});

test('a review note, an approval note, and a check log never appear in the report', async () => {
  const dir = fixtureProject();
  try {
    writeAttempts(dir, [
      attemptRecord({
        id: 'secret',
        taskId: '9.9',
        steps: FINAL(10),
        verification: [{ start: 3, end: 5, exitCode: 1 }],
        review: { verdict: 'REJECT', notes: `rotate ${SECRET}` },
        securityReview: { verdict: 'ACCEPT', notes: `also ${SECRET}` },
      }),
    ]);
    writeRecord(dir, '.factory/approvals/one.json', { note: `approved with ${SECRET}`, approver: 'person' });
    writeRecord(dir, '.factory/evidence/logs/check.log', `token=${SECRET}\n`);
    writeEventLog(dir, [
      stop({ attemptId: 'secret', invariant: 'approval-missing', actor: 'human', reason: SECRET, note: SECRET }),
      { type: 'command.error', time: at(5), command: 'complete', code: 'unclassified', argv: [SECRET], env: { TOKEN: SECRET } },
      { type: 'red-exception.recorded', time: at(6), exceptionType: 'waiver', reason: SECRET },
    ]);
    for (const args of [[], ['--json'], ['--by', 'tool'], ['--by', 'change', '--json']]) {
      const { out } = await cli(dir, args);
      assert.equal(out.includes(SECRET), false, args.join(' '));
      assert.equal(out.includes('rotate'), false, args.join(' '));
    }
  } finally {
    cleanup(dir);
  }
});

test('two runs over the same records print the same bytes', async () => {
  const dir = fixtureProject();
  try {
    for (const args of [[], ['--json'], ['--by', 'week'], ['--by', 'tool', '--json']]) {
      const first = await cli(dir, args);
      const second = await cli(dir, args);
      assert.equal(first.out, second.out, args.join(' '));
    }
  } finally {
    cleanup(dir);
  }
});

test('the idle-gap limit comes from config and the report states it', async () => {
  const dir = fixtureProject();
  try {
    writeRecord(dir, '.factory/config.json', { insights: { idleGapMinutes: 5 } });
    const report = JSON.parse((await cli(dir, ['--json'])).out);
    assert.equal(report.idleGapMinutes, 5);
    assert.equal(report.idleGapSource, 'config');
    assert.ok((await cli(dir, [])).out.includes('Idle-gap limit: 5 minutes (config)'));
  } finally {
    cleanup(dir);
  }
});

test('the ISO week of a time follows the ISO 8601 year boundaries', () => {
  const week = (iso) => isoWeekOf(Date.parse(iso));
  assert.equal(week('2026-01-01T00:00:00Z'), '2026-W01');
  assert.equal(week('2024-12-30T12:00:00Z'), '2025-W01');
  assert.equal(week('2027-01-01T00:00:00Z'), '2026-W53');
  assert.equal(week('2026-11-02T00:00:00Z'), '2026-W45');
  assert.equal(week('2026-11-08T23:59:59Z'), '2026-W45');
});

test('the text report prints lockouts per completed item and corrective attempts and writes nothing', async () => {
  const dir = tempProject();
  try {
    writeAttempts(dir, [1, 2].map((n) => attemptRecord({ id: `done-${n}`, taskId: `1.${n}`, steps: FINALIZED_STEPS(5) })));
    writeEventLog(dir, [
      { type: 'lockout.created', time: at(20) },
      { type: 'attempt.corrective-opened', time: at(21) },
      { type: 'attempt.corrective-opened', time: at(22) },
    ]);
    const files = () => fs.readdirSync(path.join(dir, '.factory'), { recursive: true }).sort().join('\n');
    const before = files();
    const text = await idefactory(dir, ['insights']);
    assert.equal(text.code, 0, text.err);
    assert.match(text.out, /lockouts per completed item: 0\.5 \(1 lockouts, 2 completed items\); corrective attempts: 2/);
    const json = JSON.parse((await idefactory(dir, ['insights', '--json'])).out);
    assert.deepEqual(json.groups[0].friction.lockoutsPerCompletedItem, { lockouts: 1, completedItems: 2, perItem: 0.5 });
    assert.equal(json.groups[0].friction.correctiveAttempts, 2);
    assert.equal(files(), before);
  } finally {
    cleanup(dir);
  }
});
