import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { EVENT_GATES } from '../src/lib/authority.mjs';
import { loadInsightRecords } from '../src/lib/insights.mjs';
import { readRunSession, writeRunSession } from '../src/lib/run-session.mjs';
import { acquireWriterLease, releaseWriterLease } from '../src/lib/writer-lease.mjs';
import { buildStatusDocument } from '../src/lib/read-model.mjs';
import { buildAutonomyReport } from '../src/lib/autonomy.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const HOUR = 3_600_000;

function runsDirOf(dir) {
  return path.join(dir, '.factory', 'orchestration', 'runs');
}

function sessionFiles(dir, runsDir = runsDirOf(dir)) {
  if (!fs.existsSync(runsDir)) return [];
  return fs.readdirSync(runsDir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => path.join(runsDir, name));
}

function latestSession(dir, runsDir) {
  const sessions = sessionFiles(dir, runsDir).map((file) => readRunSession(file));
  return sessions.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
}

function sessionFor(dir, runId) {
  return readRunSession(path.join(runsDirOf(dir), `${runId}.json`));
}

async function seed(dir, env = {}) {
  assert.equal((await idefactory(dir, ['init'], env)).code, 0);
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'openspec/changes/demo/tasks.md'),
    [
      '- [ ] 1.1 Add parser',
      '  factory:',
      '    kind: general',
      '    checks: [unit]',
      '    verificationProfile: cli',
      '    roles: [engineer, reviewer, scribe]',
      '',
    ].join('\n'),
  );
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'], env)).code, 0);
}

function spawnRun(dir, extraArgs = [], env = {}) {
  return spawnSync(
    process.execPath,
    [path.join(repoRoot, 'src/cli.mjs'), 'run', '--change', 'demo', '--path', dir, ...extraArgs],
    { cwd: dir, encoding: 'utf8', shell: false, env: { ...process.env, ...env } },
  );
}

function output(result) {
  return `${result.stderr}\n${result.stdout}`;
}

function rewrite(file, patch) {
  const session = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, `${JSON.stringify({ ...session, ...patch(session) }, null, 2)}\n`);
}

function ago(ms) {
  return new Date(Date.now() - ms).toISOString();
}

function expireClock(file) {
  rewrite(file, (session) => ({
    startedAt: ago(5 * HOUR),
    segmentStartedAt: ago(5 * HOUR),
    lastObservedAt: ago(5 * HOUR),
    budgets: { ...session.budgets, maxWallClockMs: HOUR },
  }));
}

function setAttemptUpdatedAt(dir, attemptId, at) {
  const file = path.join(dir, '.factory', 'attempts', `${attemptId}.json`);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  attempt.updatedAt = at;
  fs.writeFileSync(file, `${JSON.stringify(attempt, null, 2)}\n`);
}

function advanceAttempt(dir, attemptId, state) {
  const file = path.join(dir, '.factory', 'attempts', `${attemptId}.json`);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  attempt.state = state;
  attempt.history = [...(attempt.history || []), { at: new Date().toISOString(), state }];
  attempt.updatedAt = new Date().toISOString();
  fs.writeFileSync(file, `${JSON.stringify(attempt, null, 2)}\n`);
}

function events(dir) {
  const file = path.join(dir, '.factory', 'observability', 'events.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function setConfig(dir, patch) {
  const file = path.join(dir, '.factory', 'config.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, `${JSON.stringify(patch(config), null, 2)}\n`);
}

/** Start a run, then age its clock so the next run pauses. Returns the session file and attempt id. */
function startThenPause(dir) {
  const first = spawnRun(dir);
  assert.equal(first.status, 2, output(first));
  const [file] = sessionFiles(dir);
  const created = readRunSession(file);
  expireClock(file);
  const paused = spawnRun(dir);
  assert.equal(paused.status, 0, output(paused));
  return { file, runId: created.runId, attemptId: created.checkpoint.attemptId };
}

test('a request writes a checkpoint in the same write as the counters', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const first = spawnRun(dir);
    assert.equal(first.status, 2, output(first));
    const session = latestSession(dir);
    assert.equal(session.agentSteps, 1);
    const { checkpoint } = session;
    assert.equal(checkpoint.trigger, 'request');
    assert.equal(checkpoint.change, 'demo');
    assert.equal(checkpoint.taskId, '1.1');
    assert.equal(checkpoint.role, 'engineer');
    assert.equal(checkpoint.agentSteps, session.agentSteps);
    assert.deepEqual(checkpoint.fingerprint, session.lastRequestFingerprint);
    assert.ok(checkpoint.attemptId);

    advanceAttempt(dir, checkpoint.attemptId, 'awaiting-review');
    const second = spawnRun(dir);
    assert.equal(second.status, 2, output(second));
    const handoff = latestSession(dir);
    assert.equal(handoff.checkpoint.role, 'reviewer');
    assert.equal(handoff.checkpoint.agentSteps, 2);
    assert.equal(handoff.agentSteps, 2);
  } finally {
    cleanup(dir);
  }
});

test('a checkpoint holds ids and counts only, and the event log stays code-only', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const { file } = startThenPause(dir);
    const session = readRunSession(file);
    const keys = Object.keys(session.checkpoint).sort();
    assert.deepEqual(keys, [
      'agentSteps', 'attemptId', 'attemptState', 'change', 'completedTasks', 'failureCount',
      'fingerprint', 'role', 'taskId', 'trigger', 'writtenAt',
    ]);
    const paused = events(dir).filter((event) => event.type === 'run.paused');
    assert.equal(paused.length, 1);
    assert.deepEqual(Object.keys(paused[0]).sort(), ['cause', 'change', 'runId', 'time', 'type']);
    assert.equal(paused[0].cause, 'wall-clock');
  } finally {
    cleanup(dir);
  }
});

test('the checkpoint records the branch and commit when git is available', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    spawnSync('git', ['init', '-q'], { cwd: dir });
    spawnSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: dir });
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: dir, encoding: 'utf8' }).stdout.trim();
    assert.equal(spawnRun(dir).status, 2);
    const { checkpoint } = latestSession(dir);
    assert.equal(checkpoint.commit, head);
    assert.ok(checkpoint.branch);
  } finally {
    cleanup(dir);
  }
});

test('a wall-clock stop pauses, and a pause is not a blocked stop or an intervention', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const blockedBefore = events(dir).filter((event) => event.type === 'blocked.recorded').length;
    const records = () => {
      const blockedDir = path.join(dir, '.factory', 'blocked');
      return fs.existsSync(blockedDir) ? fs.readdirSync(blockedDir).length : 0;
    };
    const recordsBefore = records();
    expireClock(file);
    const pausedRun = spawnRun(dir);
    assert.equal(pausedRun.status, 0, output(pausedRun));

    const session = readRunSession(file);
    assert.equal(session.status, 'paused');
    assert.equal(session.stopReason, 'paused');
    assert.equal(session.pauseCause, 'wall-clock');
    assert.equal(session.checkpoint.trigger, 'pause');
    assert.equal(sessionFiles(dir).length, 1);
    assert.equal(events(dir).filter((event) => event.type === 'blocked.recorded').length, blockedBefore);
    assert.equal(events(dir).some((event) => event.type === 'run.stopped'), false);
    assert.equal(records(), recordsBefore);

    const report = buildAutonomyReport(dir);
    assert.deepEqual(report.interventions, []);
    assert.deepEqual(report.unrecordedStops, []);
    assert.equal(report.measurementComplete, true);
  } finally {
    cleanup(dir);
  }
});

test('a fresh process continues a paused session with a fresh clock and re-emits the pending request', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const { file, runId } = startThenPause(dir);
    const before = readRunSession(file);

    const resumed = spawnRun(dir);
    assert.equal(resumed.status, 2, output(resumed));
    assert.match(output(resumed), /Resumed demo in run .* \(resume 1\)/);
    assert.match(output(resumed), /# Orchestration request/);
    const after = latestSession(dir);
    assert.equal(sessionFiles(dir).length, 1);
    assert.equal(after.runId, runId);
    assert.equal(after.status, 'open');
    assert.equal(after.stopReason, null);
    assert.equal(after.resumeCount, 1);
    assert.equal(after.agentSteps, before.agentSteps + 1);
    assert.deepEqual(after.budgets, before.budgets);
    assert.ok(Date.parse(after.segmentStartedAt) > Date.parse(before.segmentStartedAt));
    assert.equal(after.pauseCause, undefined);

    const resumeEvents = events(dir).filter((event) => event.type === 'run.resumed');
    assert.equal(resumeEvents.length, 1);
    assert.equal(resumeEvents[0].resumeCount, 1);
    assert.equal(resumeEvents[0].previousStatus, 'paused');
    assert.deepEqual(Object.keys(resumeEvents[0]).sort(), ['change', 'previousStatus', 'resumeCount', 'runId', 'time', 'type']);

    const again = spawnRun(dir);
    assert.equal(again.status, 0, output(again));
    assert.match(output(again), /unchanged-state/);
    assert.equal(sessionFiles(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('a closed wall-clock session from before the pause state resumes in place', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const created = readRunSession(file);
    rewrite(file, () => ({
      status: 'closed',
      stopReason: 'wall-clock',
      checkpoint: undefined,
      startedAt: ago(5 * HOUR),
      lastObservedAt: ago(5 * HOUR),
      budgets: { ...created.budgets, maxWallClockMs: HOUR },
    }));
    const resumed = spawnRun(dir);
    assert.equal(resumed.status, 2, output(resumed));
    assert.equal(sessionFiles(dir).length, 1);
    const session = latestSession(dir);
    assert.equal(session.runId, created.runId);
    assert.equal(session.status, 'open');
    assert.equal(session.resumeCount, 1);
  } finally {
    cleanup(dir);
  }
});

test('the other budgets stay lifetime totals across resumes', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir, ['--max-agent-steps', '2']).status, 2);
    const [file] = sessionFiles(dir);
    expireClock(file);
    assert.equal(spawnRun(dir, ['--max-agent-steps', '2']).status, 0);
    const second = spawnRun(dir, ['--max-agent-steps', '2']);
    assert.equal(second.status, 2, output(second));
    expireClock(file);
    assert.equal(spawnRun(dir, ['--max-agent-steps', '2']).status, 0);
    const stopped = spawnRun(dir, ['--max-agent-steps', '2']);
    assert.equal(stopped.status, 0, output(stopped));
    assert.match(output(stopped), /max-agent-steps/);
    assert.equal(readRunSession(file).stopReason, 'max-agent-steps');
  } finally {
    cleanup(dir);
  }
});

test('resume reports drift when the state moved while paused, and works without a checkpoint', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const { file, attemptId } = startThenPause(dir);
    advanceAttempt(dir, attemptId, 'awaiting-review');
    const drifted = spawnRun(dir);
    assert.equal(drifted.status, 2, output(drifted));
    assert.match(output(drifted), /State changed since the checkpoint/);
    assert.equal(readRunSession(file).checkpoint.role, 'reviewer');
  } finally {
    cleanup(dir);
  }

  const bare = tempProject();
  try {
    await seed(bare);
    const { file } = startThenPause(bare);
    rewrite(file, () => ({ checkpoint: undefined }));
    const resumed = spawnRun(bare);
    assert.equal(resumed.status, 2, output(resumed));
    assert.doesNotMatch(output(resumed), /State changed since the checkpoint/);
    assert.equal(readRunSession(file).checkpoint.trigger, 'request');
  } finally {
    cleanup(bare);
  }
});

test('five pauses and resumes are counted and never reach the new-run cap', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    setConfig(dir, (config) => ({ ...config, run: { ...config.run, maxNewRuns: 3 } }));
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    for (let index = 1; index <= 5; index += 1) {
      expireClock(file);
      assert.equal(spawnRun(dir).status, 0);
      const resumed = spawnRun(dir);
      assert.equal(resumed.status, 2, output(resumed));
      assert.match(output(resumed), new RegExp(`\\(resume ${index}\\)`));
      assert.doesNotMatch(output(resumed), /new-run-cap/);
    }
    assert.equal(readRunSession(file).resumeCount, 5);
    assert.equal(sessionFiles(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('run --resume continues a paused session and refuses when nothing can resume', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const nothing = spawnRun(dir, ['--resume']);
    assert.equal(nothing.status, 1, output(nothing));
    assert.match(output(nothing), /no run session/);
    assert.equal(sessionFiles(dir).length, 0);

    const { file } = startThenPause(dir);
    const resumed = spawnRun(dir, ['--resume']);
    assert.equal(resumed.status, 2, output(resumed));
    assert.equal(readRunSession(file).resumeCount, 1);
  } finally {
    cleanup(dir);
  }
});

test('run --resume after a budget stop refuses, names the stop, and points to --new-run', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir, ['--max-agent-steps', '1']).status, 2);
    const stopped = spawnRun(dir, ['--max-agent-steps', '1']);
    assert.equal(stopped.status, 0);
    const [file] = sessionFiles(dir);
    const before = fs.readFileSync(file, 'utf8');
    const refused = spawnRun(dir, ['--resume']);
    assert.equal(refused.status, 1, output(refused));
    assert.match(output(refused), /max-agent-steps/);
    assert.match(output(refused), /--new-run/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(sessionFiles(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('--resume and --new-run together are refused and change nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const { file } = startThenPause(dir);
    const before = fs.readFileSync(file, 'utf8');
    const both = spawnRun(dir, ['--resume', '--new-run']);
    assert.equal(both.status, 1, output(both));
    assert.match(output(both), /cannot be combined/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    assert.equal(sessionFiles(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('an idle open session is abandoned and a successor continues without --new-run', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    setConfig(dir, (config) => ({ ...config, run: { ...config.run, maxNewRuns: 1 } }));
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const created = readRunSession(file);
    rewrite(file, () => ({
      startedAt: ago(5 * HOUR),
      segmentStartedAt: ago(5 * HOUR),
      lastObservedAt: new Date().toISOString(),
      agentSteps: 5,
    }));
    setAttemptUpdatedAt(dir, created.checkpoint.attemptId, ago(3 * HOUR));

    const resumed = spawnRun(dir);
    assert.equal(resumed.status, 2, output(resumed));
    assert.doesNotMatch(output(resumed), /new-run-cap/);
    assert.match(output(resumed), /after abandoning idle run/);

    assert.equal(sessionFiles(dir).length, 2);
    const old = readRunSession(file);
    assert.equal(old.status, 'abandoned');
    assert.equal(old.stopReason, null);
    assert.ok(old.abandonedAt);
    assert.equal(old.checkpoint.trigger, 'request');
    const successor = latestSession(dir);
    assert.notEqual(successor.runId, created.runId);
    assert.equal(old.successorRunId, successor.runId);
    assert.equal(successor.resumedFrom, created.runId);
    assert.equal(successor.openedBy, 'resume');
    assert.equal(successor.status, 'open');
    assert.equal(successor.agentSteps, 6);
    assert.equal(successor.resumeCount, 1);
    assert.deepEqual(successor.baselineDoneIds, created.baselineDoneIds);

    const abandoned = events(dir).filter((event) => event.type === 'run.abandoned');
    assert.equal(abandoned.length, 1);
    assert.equal(abandoned[0].runId, created.runId);
    assert.equal(abandoned[0].successorRunId, successor.runId);
    assert.deepEqual(Object.keys(abandoned[0]).sort(), ['change', 'idleMs', 'runId', 'successorRunId', 'time', 'type']);

    const status = buildStatusDocument(dir);
    assert.equal(status.metrics.openRuns, 1);
  } finally {
    cleanup(dir);
  }
});

test('a recent attempt state change keeps the session, even after a long silent step', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const created = readRunSession(file);
    rewrite(file, (session) => ({
      startedAt: ago(5 * HOUR),
      segmentStartedAt: ago(5 * HOUR),
      lastObservedAt: ago(3 * HOUR),
      budgets: { ...session.budgets, maxWallClockMs: 10 * HOUR },
    }));
    advanceAttempt(dir, created.checkpoint.attemptId, 'awaiting-review');
    const continued = spawnRun(dir);
    assert.equal(continued.status, 2, output(continued));
    assert.equal(sessionFiles(dir).length, 1);
    const session = readRunSession(file);
    assert.equal(session.runId, created.runId);
    assert.equal(session.status, 'open');
    assert.equal(Object.hasOwn(session, 'resumeCount'), false);
  } finally {
    cleanup(dir);
  }
});

test('an out-of-range idle period falls back to two hours', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    setConfig(dir, (config) => ({ ...config, run: { ...config.run, idleAbandonAfterMs: 10 } }));
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const created = readRunSession(file);
    rewrite(file, () => ({ startedAt: ago(HOUR), segmentStartedAt: ago(HOUR) }));
    advanceAttempt(dir, created.checkpoint.attemptId, 'awaiting-review');
    setAttemptUpdatedAt(dir, created.checkpoint.attemptId, ago(HOUR));
    assert.equal(spawnRun(dir).status, 2);
    assert.equal(sessionFiles(dir).length, 1);
    assert.equal(readRunSession(file).status, 'open');
  } finally {
    cleanup(dir);
  }
});

test('an interrupted abandonment is finished by the next run', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir).status, 2);
    const [file] = sessionFiles(dir);
    const created = readRunSession(file);
    rewrite(file, () => ({
      status: 'abandoned',
      abandonedAt: new Date().toISOString(),
      successorRunId: '11111111-1111-4111-8111-111111111111',
    }));
    const resumed = spawnRun(dir);
    assert.equal(resumed.status, 2, output(resumed));
    assert.equal(sessionFiles(dir).length, 2);
    const successor = latestSession(dir);
    assert.equal(successor.runId, '11111111-1111-4111-8111-111111111111');
    assert.equal(successor.resumedFrom, created.runId);
    assert.equal(successor.status, 'open');
  } finally {
    cleanup(dir);
  }
});

test('resume and abandonment are decided under the writer lease', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const { file } = startThenPause(dir);
    const before = fs.readFileSync(file, 'utf8');

    const lease = acquireWriterLease(dir, 'run');
    const contender = spawnRun(dir, ['--resume']);
    assert.notEqual(contender.status, 0, output(contender));
    assert.match(output(contender), /lease/i);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
    releaseWriterLease(dir, lease.leaseId);

    const resumed = spawnRun(dir, ['--resume']);
    assert.equal(resumed.status, 2, output(resumed));
    assert.equal(readRunSession(file).resumeCount, 1);

    rewrite(file, () => ({ startedAt: ago(5 * HOUR), segmentStartedAt: ago(5 * HOUR) }));
    const attemptId = readRunSession(file).checkpoint.attemptId;
    setAttemptUpdatedAt(dir, attemptId, ago(3 * HOUR));
    const idleBefore = fs.readFileSync(file, 'utf8');
    const held = acquireWriterLease(dir, 'run');
    const idle = spawnRun(dir);
    assert.notEqual(idle.status, 0, output(idle));
    assert.equal(fs.readFileSync(file, 'utf8'), idleBefore);
    assert.equal(sessionFiles(dir).length, 1);
    releaseWriterLease(dir, held.leaseId);
  } finally {
    cleanup(dir);
  }
});

function git(cwd, args) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    shell: false,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'idefactory-test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'idefactory-test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

const LOCAL = { IDEFACTORY_STATE: 'local' };

test('under the local store a pause leaves the tree clean and a linked worktree resumes it', async () => {
  const dir = tempProject();
  const linked = `${dir}-linked`;
  try {
    git(dir, ['init']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'idefactory-test']);
    await seed(dir, LOCAL);
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-m', 'seed']);
    git(dir, ['worktree', 'add', '-q', linked, '-b', 'linked']);

    const storeRuns = path.join(git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']), 'idefactory', 'orchestration', 'runs');
    assert.equal(spawnRun(dir, [], LOCAL).status, 2);
    const [file] = sessionFiles(dir, storeRuns);
    assert.ok(file, 'session lives in the git common dir store');
    expireClock(file);
    const porcelainBefore = git(dir, ['status', '--porcelain']);
    const paused = spawnRun(dir, [], LOCAL);
    assert.equal(paused.status, 0, output(paused));
    assert.equal(readRunSession(file).status, 'paused');
    assert.equal(git(dir, ['status', '--porcelain']), porcelainBefore);
    assert.equal(fs.existsSync(runsDirOf(dir)), false);

    const resumed = spawnRun(linked, ['--resume'], LOCAL);
    assert.equal(resumed.status, 2, output(resumed));
    assert.equal(readRunSession(file).resumeCount, 1);
    assert.equal(sessionFiles(linked, storeRuns).length, 1);

    const lease = acquireWriterLease(dir, 'run');
    const contender = spawnRun(linked, ['--resume'], LOCAL);
    assert.notEqual(contender.status, 0, output(contender));
    assert.match(output(contender), /lease/i);
    releaseWriterLease(dir, lease.leaseId);
  } finally {
    cleanup(dir);
    cleanup(linked);
  }
});

test('paused and abandoned sessions are not open runs, and the readers accept them', () => {
  const dir = tempProject();
  try {
    const base = {
      schemaVersion: 1,
      change: 'demo',
      budgets: { maxAgentSteps: 20, maxTasks: 20, maxWallClockMs: 14_400_000, maxFailures: 5 },
      agentSteps: 0,
      completedTasks: 0,
      failureCount: 0,
      lastRequestFingerprint: null,
    };
    writeRunSession(dir, { ...base, runId: 'run-open', status: 'open', stopReason: null, startedAt: '2026-12-01T10:00:00.000Z' });
    writeRunSession(dir, { ...base, runId: 'run-paused', status: 'paused', stopReason: 'paused', pauseCause: 'wall-clock', startedAt: '2026-12-01T11:00:00.000Z' });
    writeRunSession(dir, { ...base, runId: 'run-abandoned', status: 'abandoned', stopReason: null, startedAt: '2026-12-01T12:00:00.000Z' });
    assert.equal(buildStatusDocument(dir).metrics.openRuns, 1);
    const records = loadInsightRecords(dir);
    assert.equal(records.sessions.length, 3);
    assert.equal(records.unreadable.sessions, 0);
  } finally {
    cleanup(dir);
  }
});

test('pause, resume, and abandonment events record no authority decision', () => {
  for (const type of ['run.paused', 'run.resumed', 'run.abandoned']) {
    assert.equal(Object.hasOwn(EVENT_GATES, type), false, type);
  }
});

test('run help documents --resume and says it cannot be combined with --new-run', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['run', '--help']);
    assert.equal(result.code, 0);
    assert.match(result.out, /--resume/);
    assert.match(result.out, /Cannot be combined with --new-run/);
  } finally {
    cleanup(dir);
  }
});

test('run --resume after a condition stop is not refused', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    assert.equal(spawnRun(dir).status, 2);
    const stopped = spawnRun(dir);
    assert.equal(stopped.status, 0, output(stopped));
    assert.match(output(stopped), /unchanged-state/);
    const resumed = spawnRun(dir, ['--resume']);
    assert.equal(resumed.status, 0, output(resumed));
    assert.match(output(resumed), /unchanged-state/);
    assert.equal(sessionFiles(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('shipped factory-run skills name paused as a stop a later run continues without --new-run', () => {
  const copies = [
    '.agents/skills/factory-run/SKILL.md',
    '.claude/skills/factory-run/SKILL.md',
    '.cursor/skills/factory-run/SKILL.md',
    '.cline/skills/factory-run/SKILL.md',
    '.github/skills/factory-run/SKILL.md',
    'templates/skills/factory-run/SKILL.md',
  ];
  for (const rel of copies) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.match(text, /`paused` is not a failure: the next `run` continues the same session without `--new-run`/, rel);
    assert.doesNotMatch(text, /`wall-clock`/, `${rel} names paused, not wall-clock`);
  }
});
