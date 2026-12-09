import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SELF_RECOVERY_LADDER, buildBlockedReport } from '../src/lib/blocked-states.mjs';
import { clearRecoveryRungs, readRecoveryRungsTried, recordRecoveryRung, resolveNewSessionBudgets, writeRunSession } from '../src/lib/run-session.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function seedSession(dir, change = 'demo') {
  return writeRunSession(dir, {
    schemaVersion: 1,
    runId: 'run-ladder-1',
    change,
    status: 'open',
    startedAt: '2026-12-08T10:00:00.000Z',
    lastObservedAt: '2026-12-08T10:00:00.000Z',
    budgets: resolveNewSessionBudgets({}),
    agentSteps: 1,
    completedTasks: 0,
    failureCount: 0,
    lastRequestFingerprint: null,
    stopReason: null,
  });
}

test('SELF_RECOVERY_LADDER defines the 5 ordered rungs with modelProfile hint on rung 4', () => {
  assert.deepEqual(
    SELF_RECOVERY_LADDER.map((r) => r.id),
    ['reread-spec-and-packet', 'shrink-item', 'fresh-context-role', 'stronger-model-profile', 'ask-reviewer-patch'],
  );
  const rung4 = SELF_RECOVERY_LADDER.find((r) => r.id === 'stronger-model-profile');
  assert.equal(rung4.modelProfile, 'stronger');
  const rung5 = SELF_RECOVERY_LADDER.find((r) => r.id === 'ask-reviewer-patch');
  assert.equal(rung5.authority, 'independent');
});

test('loop-detected offers next untried rung, skips tried rungs, skips higher-authority rungs, and escalates to human with rungsTried', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    seedSession(dir, 'demo');

    const first = buildBlockedReport(dir, { code: 'loop-detected', stopReason: 'loop-detected', change: 'demo', task: '1.1', attemptId: 'att-1' });
    assert.equal(first.actor, 'implementing-agent');
    assert.equal(first.recovery.options[0].id, 'reread-spec-and-packet');
    assert.match(first.recovery.options[0].command, /idefactory packet demo 1\.1/);

    recordRecoveryRung(dir, { change: 'demo', taskId: '1.1', rungId: 'reread-spec-and-packet' });
    const second = buildBlockedReport(dir, { code: 'loop-detected', stopReason: 'loop-detected', change: 'demo', task: '1.1', attemptId: 'att-1' });
    assert.equal(second.recovery.options[0].id, 'shrink-item');

    recordRecoveryRung(dir, { change: 'demo', taskId: '1.1', rungId: 'shrink-item' });
    recordRecoveryRung(dir, { change: 'demo', taskId: '1.1', rungId: 'fresh-context-role' });
    const fourth = buildBlockedReport(dir, { code: 'loop-detected', stopReason: 'loop-detected', change: 'demo', task: '1.1', attemptId: 'att-1' });
    assert.equal(fourth.recovery.options[0].id, 'stronger-model-profile');
    assert.equal(fourth.recovery.options[0].modelProfile, 'stronger');

    // After all 4 agent rungs are tried, an agent actor skips ask-reviewer-patch (independent) and escalates to human with rungsTried
    recordRecoveryRung(dir, { change: 'demo', taskId: '1.1', rungId: 'stronger-model-profile' });
    const agentExhausted = buildBlockedReport(dir, { code: 'loop-detected', stopReason: 'loop-detected', change: 'demo', task: '1.1', attemptId: 'att-1', actorAuthority: 'agent' });
    assert.equal(agentExhausted.actor, 'human');
    assert.deepEqual(agentExhausted.rungsTried, ['reread-spec-and-packet', 'shrink-item', 'fresh-context-role', 'stronger-model-profile']);
    assert.equal(agentExhausted.recovery.options.some((o) => o.id === 'ask-reviewer-patch'), false);

    // An independent actor IS offered ask-reviewer-patch
    const indep = buildBlockedReport(dir, { code: 'loop-detected', stopReason: 'loop-detected', change: 'demo', task: '1.1', attemptId: 'att-1', actorAuthority: 'independent' });
    assert.equal(indep.actor, 'independent-agent');
    assert.equal(indep.recovery.options[0].id, 'ask-reviewer-patch');

    // Clearing markers resets rungsTried
    assert.equal(clearRecoveryRungs(dir, 'demo', '1.1'), true);
    assert.deepEqual(readRecoveryRungsTried(dir, 'demo', '1.1'), []);
  } finally {
    cleanup(dir);
  }
});

test('idefactory attempt recover records rung on run session without modifying attempt file', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    seedSession(dir, 'demo');
    const attemptsDir = path.join(dir, '.factory', 'attempts');
    fs.mkdirSync(attemptsDir, { recursive: true });
    const attemptPath = path.join(attemptsDir, 'att-1.json');
    const original = JSON.stringify({ id: 'att-1', change: 'demo', taskId: '1.1', state: 'implementing', verification: [{ ok: false }] }, null, 2);
    fs.writeFileSync(attemptPath, original);

    const res = await idefactory(dir, ['attempt', 'recover', 'att-1', '--rung', 'reread-spec-and-packet', '--json']);
    assert.equal(res.code, 0, res.out + res.err);
    const parsed = JSON.parse(res.out);
    assert.deepEqual(parsed.rungsTried, ['reread-spec-and-packet']);
    assert.equal(fs.readFileSync(attemptPath, 'utf8'), original);
  } finally {
    cleanup(dir);
  }
});
