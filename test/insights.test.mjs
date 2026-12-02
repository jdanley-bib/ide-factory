import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { loadInsightRecords, toolLabelOf } from '../src/lib/insights.mjs';
import { cleanup, tempProject } from './helpers.mjs';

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
