import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, startAttempt } from '../src/lib/attempt.mjs';
import { computeMetrics } from '../src/lib/insights.mjs';
import {
  BUILTIN_RUN_BUDGETS,
  createRunSession,
  maxNewRunsDeprecationNotice,
  newRunRefusal,
  readRunSession,
  resolveMaxNewRunsPerDay,
  resolveNewSessionBudgets,
  runSessionPath,
  validateRunSession,
  writeRunSession,
} from '../src/lib/run-session.mjs';
import { getWorkItem, upsertWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function seedChange(dir, change, taskIds) {
  const tasksDir = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(tasksDir, { recursive: true });
  const lines = ['# Tasks', ''];
  for (const id of taskIds) {
    lines.push(`- [ ] ${id} Task ${id}`);
  }
  fs.writeFileSync(path.join(tasksDir, 'tasks.md'), `${lines.join('\n')}\n`);
}

function appendFailures(dir, attemptId, count) {
  const file = attemptPath(dir, attemptId);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  const verification = [...(attempt.evidence?.verification || [])];
  for (let i = 0; i < count; i += 1) {
    verification.push({
      schemaVersion: 1,
      id: `fail-${attemptId}-${i}`,
      kind: 'unit',
      runner: { name: 'idefactory', version: '0.2.0' },
      argv: [process.execPath, '-e', 'process.exit(1)'],
      commandDigest: `sha256:fail-${i}`,
      exitCode: 1,
      timedOut: false,
      passed: false,
      issuer: 'cli',
      attemptId,
      startedAt: '2026-12-07T10:00:00.000Z',
      finishedAt: '2026-12-07T10:00:01.000Z',
      logDigest: `sha256:log-${i}`,
      artifactDigests: [],
      worktreeClean: true,
    });
  }
  attempt.evidence = { ...(attempt.evidence || {}), verification };
  fs.writeFileSync(file, `${JSON.stringify(attempt, null, 2)}\n`);
}

test('resolveNewSessionBudgets uses per-item defaults, change-level safety ceilings, and supports uncapped maxTasks', () => {
  const defaults = resolveNewSessionBudgets({});
  assert.equal(defaults.maxAgentSteps, BUILTIN_RUN_BUDGETS.maxAgentSteps);
  assert.equal(defaults.maxTasks, 50);
  assert.equal(defaults.maxFailures, 5);
  assert.equal(defaults.changeMaxAgentSteps, 200);
  assert.equal(defaults.changeMaxFailures, 25);

  const uncappedConfig = resolveNewSessionBudgets({ run: { defaultMaxTasks: 'uncapped' } });
  assert.equal(uncappedConfig.maxTasks, null);

  const uncappedNull = resolveNewSessionBudgets({ run: { defaultMaxTasks: null } });
  assert.equal(uncappedNull.maxTasks, null);

  const uncappedFlag = resolveNewSessionBudgets({}, { maxTasks: 'uncapped' });
  assert.equal(uncappedFlag.maxTasks, null);
});

test('validateRunSession accepts legacy sessions without itemBudgets and persists itemBudgets when present', () => {
  const dir = tempProject();
  try {
    const legacy = validateRunSession({
      schemaVersion: 1,
      runId: 'legacy-1',
      change: 'demo',
      status: 'open',
      startedAt: '2026-12-07T00:00:00.000Z',
      budgets: { maxAgentSteps: 20, maxTasks: 50, maxWallClockMs: 14_400_000, maxFailures: 5 },
      agentSteps: 1,
      completedTasks: 0,
      failureCount: 0,
      lastRequestFingerprint: null,
      stopReason: null,
    });
    assert.equal(legacy.itemBudgets, undefined);

    const withItems = writeRunSession(dir, {
      ...legacy,
      runId: 'with-items-1',
      budgets: { ...legacy.budgets, maxTasks: null, changeMaxAgentSteps: 200, changeMaxFailures: 25 },
      itemBudgets: {
        '1.1': { agentSteps: 3, failureCount: 1, countedFailureIds: ['f1'], startedAt: '2026-12-07T00:00:00.000Z', elapsedMs: 5000, stoppedReason: null },
      },
    });
    const reread = readRunSession(runSessionPath(dir, withItems.runId));
    assert.equal(reread.budgets.maxTasks, null);
    assert.equal(reread.itemBudgets['1.1'].agentSteps, 3);
    assert.equal(reread.itemBudgets['1.1'].failureCount, 1);
  } finally {
    cleanup(dir);
  }
});

test('maxNewRunsPerDay resets each UTC day, keeps run.maxNewRuns as an alias with notice and doctor warning', async () => {
  assert.equal(resolveMaxNewRunsPerDay({ run: { maxNewRuns: 5 } }), 5);
  assert.equal(resolveMaxNewRunsPerDay({ run: { maxNewRuns: 5, maxNewRunsPerDay: 8 } }), 8);
  assert.match(maxNewRunsDeprecationNotice({ run: { maxNewRuns: 5 } }), /run\.maxNewRunsPerDay/);
  assert.equal(maxNewRunsDeprecationNotice({ run: { maxNewRunsPerDay: 5 } }), null);

  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    const configPath = path.join(dir, '.factory', 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.run = { ...(config.run || {}), maxNewRuns: 2 };
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const doc = await idefactory(dir, ['doctor']);
    assert.match(`${doc.out}\n${doc.err}`, /run\.maxNewRuns is deprecated; use run\.maxNewRunsPerDay/);

    const base = {
      schemaVersion: 1,
      change: 'demo',
      status: 'closed',
      stopReason: 'max-agent-steps',
      budgets: resolveNewSessionBudgets({}),
      agentSteps: 20,
      completedTasks: 0,
      failureCount: 0,
      lastRequestFingerprint: null,
    };
    for (let i = 0; i < 3; i += 1) {
      writeRunSession(dir, { ...base, runId: `y-${i}`, startedAt: `2026-12-06T1${i}:00:00.000Z` });
    }
    const latestYesterday = readRunSession(runSessionPath(dir, 'y-2'));
    assert.equal(
      newRunRefusal(dir, 'demo', latestYesterday, { run: { maxNewRunsPerDay: 2 } }, { now: new Date('2026-12-07T01:00:00.000Z') }),
      null,
      'yesterday sessions do not count toward today',
    );
    const refusedYesterday = newRunRefusal(dir, 'demo', latestYesterday, { run: { maxNewRuns: 2 } }, { now: new Date('2026-12-06T23:00:00.000Z') });
    assert.equal(refusedYesterday.stopReason, 'new-run-cap');
    assert.match(refusedYesterday.text, /run\.maxNewRunsPerDay/);
  } finally {
    cleanup(dir);
  }
});

test('when one work item fails five times it stops and the run continues to the next ready item', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test']);
    seedChange(dir, 'demo', ['1.1', '1.2']);
    await idefactory(dir, ['sync-tasks', 'demo']);
    upsertWorkItem(dir, { ...getWorkItem(dir, 'demo', '1.2'), dependencies: [] });

    const first = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(first.code, 2, first.out + first.err);
    const item1 = getWorkItem(dir, 'demo', '1.1');
    assert.ok(item1.attemptId);
    appendFailures(dir, item1.attemptId, 5);

    const next = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(next.code, 2, next.out + next.err);
    assert.match(next.out, /"taskId": "1\.2"/, 'run continues to the next ready work item');
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'blocked');
    assert.equal(getWorkItem(dir, 'demo', '1.1').budgetStop.reason, 'max-failures');

    const item2 = getWorkItem(dir, 'demo', '1.2');
    appendFailures(dir, item2.attemptId, 5);
    const doneBlocked = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(doneBlocked.code, 0, doneBlocked.out + doneBlocked.err);
    assert.match(doneBlocked.out, /Remaining items are blocked/);
  } finally {
    cleanup(dir);
  }
});

test('30 healthy work items complete without hitting new-run-cap', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test']);
    const ids = Array.from({ length: 30 }, (_, i) => `1.${i + 1}`);
    seedChange(dir, 'big-change', ids);
    await idefactory(dir, ['sync-tasks', 'big-change']);

    for (const id of ids) {
      const item = getWorkItem(dir, 'big-change', id);
      upsertWorkItem(dir, { ...item, status: 'done' });
    }
    const res = await idefactory(dir, ['run', '--change', 'big-change']);
    assert.equal(res.code, 0, res.out + res.err);
    assert.match(res.out, /all work items done/);
    assert.doesNotMatch(res.out + res.err, /new-run-cap/);
  } finally {
    cleanup(dir);
  }
});

test('insights reports per-work-item budget metrics and ignores legacy sessions without itemBudgets', () => {
  const metrics = computeMetrics({
    attempts: [],
    events: [],
    sessions: [
      {
        runId: 'legacy',
        change: 'demo',
        agentSteps: 5,
        completedTasks: 1,
      },
      {
        runId: 'modern',
        change: 'demo',
        agentSteps: 9,
        completedTasks: 2,
        itemBudgets: {
          '1.1': { agentSteps: 4, failureCount: 0, elapsedMs: 1000, stoppedReason: null },
          '1.2': { agentSteps: 5, failureCount: 5, elapsedMs: 3000, stoppedReason: 'max-failures' },
        },
      },
    ],
  });
  assert.equal(metrics.cost.perItem.items, 2);
  assert.equal(metrics.cost.perItem.stoppedByBudget, 1);
  assert.equal(metrics.cost.perItem.agentSteps.n, 2);
  assert.equal(metrics.cost.perItem.failures.n, 2);
});
