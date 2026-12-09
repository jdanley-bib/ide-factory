import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { buildCheckpoint } from '../src/lib/run-checkpoint.mjs';
import { resolveNewSessionBudgets, writeRunSession } from '../src/lib/run-session.mjs';
import { ackWatchdog, resolveStallThresholdMinutes, scanWatchdog } from '../src/lib/watchdog.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

function seedSession(dir, overrides = {}) {
  const base = {
    schemaVersion: 1,
    runId: 'run-stalled-1',
    change: 'demo',
    status: 'open',
    startedAt: '2026-12-08T10:00:00.000Z',
    lastObservedAt: '2026-12-08T10:00:00.000Z',
    budgets: resolveNewSessionBudgets({}),
    agentSteps: 2,
    completedTasks: 0,
    failureCount: 0,
    lastRequestFingerprint: null,
    stopReason: null,
    ...overrides,
  };
  return writeRunSession(dir, {
    ...base,
    checkpoint: buildCheckpoint(dir, base, { trigger: 'request', now: new Date('2026-12-08T10:00:00.000Z') }),
  });
}

test('resolveStallThresholdMinutes uses default 30, valid range 5..1440, and falls back to 30', () => {
  assert.equal(resolveStallThresholdMinutes({}), 30);
  assert.equal(resolveStallThresholdMinutes({ watchdog: { stallThresholdMinutes: 15 } }), 15);
  assert.equal(resolveStallThresholdMinutes({ watchdog: { stallThresholdMinutes: 5 } }), 5);
  assert.equal(resolveStallThresholdMinutes({ watchdog: { stallThresholdMinutes: 1440 } }), 1440);
  assert.equal(resolveStallThresholdMinutes({ watchdog: { stallThresholdMinutes: 4 } }), 30);
  assert.equal(resolveStallThresholdMinutes({ watchdog: { stallThresholdMinutes: 1441 } }), 30);
});

test('watchdog scan exits 0 with empty plan when no session is stalled', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    const res = await idefactory(dir, ['watchdog', 'scan', '--json']);
    assert.equal(res.code, 0, res.out + res.err);
    const parsed = JSON.parse(res.out);
    assert.equal(parsed.schemaVersion, 1);
    assert.deepEqual(parsed.stalled, []);
  } finally {
    cleanup(dir);
  }
});

test('watchdog scan is read-only, idempotent, lists stalled sessions with checkpoint and recommended action, and ack clears them', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init']);
    seedSession(dir, { runId: 'run-open-1', change: 'alpha', status: 'open', resumeCount: 1 });
    seedSession(dir, { runId: 'run-loop-1', change: 'beta', status: 'closed', stopReason: 'loop-detected' });
    seedSession(dir, { runId: 'run-human-1', change: 'gamma', status: 'paused', stopReason: 'human-gate' });

    const now = new Date('2026-12-08T11:00:00.000Z');
    const beforeFiles = fs.readdirSync(path.join(dir, '.factory', 'orchestration', 'runs')).sort();
    const first = scanWatchdog(dir, { now });
    const second = scanWatchdog(dir, { now });
    const afterFiles = fs.readdirSync(path.join(dir, '.factory', 'orchestration', 'runs')).sort();

    assert.deepEqual(afterFiles, beforeFiles);
    assert.deepEqual(second.stalled, first.stalled);
    assert.equal(first.stalled.length, 3);
    assert.equal(first.stalled.find((s) => s.runId === 'run-open-1').recommendedAction, 'resume');
    assert.equal(first.stalled.find((s) => s.runId === 'run-loop-1').recommendedAction, 'restart-with-fresh-context');
    assert.equal(first.stalled.find((s) => s.runId === 'run-human-1').recommendedAction, 'escalate');
    assert.ok(first.stalled.find((s) => s.runId === 'run-open-1').checkpoint);

    const acked = ackWatchdog(dir, {
      runId: 'run-open-1',
      action: 'resume',
      actor: 'watchdog-automation',
      reason: 'SECRET_REASON_TEXT',
      now,
    });
    assert.equal(acked.ok, true);

    const events = readControlEvents(dir).filter((e) => e.type === 'watchdog.acked');
    assert.equal(events.length, 1);
    assert.equal(events[0].runId, 'run-open-1');
    assert.equal(events[0].action, 'resume');
    assert.equal(events[0].actor, 'watchdog-automation');
    assert.doesNotMatch(JSON.stringify(events[0]), /SECRET_REASON_TEXT/);

    const afterAck = scanWatchdog(dir, { now });
    assert.equal(afterAck.stalled.some((s) => s.runId === 'run-open-1'), false);
  } finally {
    cleanup(dir);
  }
});

test('watchdog automation doc and factory-cloud skill copies name watchdog scan, ack, and 15-minute schedule', () => {
  const doc = fs.readFileSync(path.join(repoRoot, 'docs', 'watchdog-automation.md'), 'utf8');
  assert.match(doc, /idefactory watchdog scan/);
  assert.match(doc, /idefactory watchdog ack/);
  assert.match(doc, /15 minutes/);

  for (const rel of [
    'templates/skills/factory-cloud/SKILL.md',
    '.cursor/skills/factory-cloud/SKILL.md',
    '.claude/skills/factory-cloud/SKILL.md',
  ]) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.match(text, /idefactory watchdog scan/, rel);
    assert.match(text, /idefactory watchdog ack/, rel);
    assert.match(text, /15-minute/, rel);
  }
});
