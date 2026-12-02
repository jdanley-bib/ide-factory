import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { loadInsightRecords, toolLabelOf } from '../src/lib/insights.mjs';
import {
  createRunSession,
  openOrResumeRunSession,
  readRunSession,
  runSessionPath,
  writeRunSession,
  BUILTIN_RUN_BUDGETS,
} from '../src/lib/run-session.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { BASIC_TASK, seedChange } from './factory-project.mjs';
import { sessionRecord, writeRecord } from './insights-fixtures.mjs';

const NO_HOST = { CURSOR_AGENT: '' };

async function startAttempt(dir, env) {
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1'], env);
  assert.equal(started.code, 0, started.err + started.out);
  return JSON.parse(started.out).id;
}

test('an attempt created while IDEFACTORY_TOOL=copilot records copilot', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { tasks: BASIC_TASK });
    const id = await startAttempt(dir, { IDEFACTORY_TOOL: 'copilot' });
    assert.equal(getAttempt(dir, id).tool, 'copilot');
  } finally {
    cleanup(dir);
  }
});

test('an attempt records the detected host when no override is set and unknown when nothing identifies the tool', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { tasks: BASIC_TASK });
    const hosted = await startAttempt(dir, { IDEFACTORY_TOOL: '', CURSOR_AGENT: '1' });
    assert.equal(getAttempt(dir, hosted).tool, 'grok-build');
  } finally {
    cleanup(dir);
  }
  const bare = tempProject();
  try {
    await seedChange(bare, { tasks: BASIC_TASK });
    const id = await startAttempt(bare, { IDEFACTORY_TOOL: '', ...NO_HOST });
    assert.equal(getAttempt(bare, id).tool, 'unknown');
  } finally {
    cleanup(bare);
  }
});

test('an invalid label is stored as unknown', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { tasks: BASIC_TASK });
    const id = await startAttempt(dir, { IDEFACTORY_TOOL: 'emacs' });
    assert.equal(getAttempt(dir, id).tool, 'unknown');
    const session = createRunSession(dir, { change: 'demo', budgets: BUILTIN_RUN_BUDGETS, env: { IDEFACTORY_TOOL: 'emacs' } });
    assert.equal(session.tool, 'unknown');
  } finally {
    cleanup(dir);
  }
});

test('a run session round-trips through read and write keeping its tool', () => {
  const dir = tempProject();
  try {
    const created = createRunSession(dir, { change: 'demo', budgets: BUILTIN_RUN_BUDGETS, env: { IDEFACTORY_TOOL: 'claude' } });
    assert.equal(created.tool, 'claude');
    const file = runSessionPath(dir, created.runId);
    const read = readRunSession(file);
    assert.equal(read.tool, 'claude');
    writeRunSession(dir, { ...read, agentSteps: 3 });
    const again = readRunSession(file);
    assert.equal(again.tool, 'claude');
    assert.equal(again.agentSteps, 3);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).tool, 'claude');
  } finally {
    cleanup(dir);
  }
});

test('opening or resuming a run session records the tool on a new session and keeps it on resume', () => {
  const dir = tempProject();
  try {
    const first = openOrResumeRunSession(dir, { change: 'demo', budgets: BUILTIN_RUN_BUDGETS, env: { IDEFACTORY_TOOL: 'cline' } });
    assert.equal(first.tool, 'cline');
    const resumed = openOrResumeRunSession(dir, { change: 'demo', budgets: BUILTIN_RUN_BUDGETS, env: { IDEFACTORY_TOOL: 'claude' } });
    assert.equal(resumed.runId, first.runId);
    assert.equal(resumed.tool, 'cline');
    const next = openOrResumeRunSession(dir, { change: 'demo', budgets: BUILTIN_RUN_BUDGETS, newRun: true, env: { IDEFACTORY_TOOL: 'claude' } });
    assert.notEqual(next.runId, first.runId);
    assert.equal(next.tool, 'claude');
  } finally {
    cleanup(dir);
  }
});

test('a record without a label reads as unknown', () => {
  const dir = tempProject();
  try {
    writeRecord(dir, '.factory/orchestration/runs/run-1.json', sessionRecord());
    writeRecord(dir, '.factory/attempts/a.json', { id: 'a' });
    const records = loadInsightRecords(dir);
    assert.equal(records.sessions[0].tool, undefined);
    assert.equal(toolLabelOf(records.sessions[0]), 'unknown');
    assert.equal(toolLabelOf(records.attempts[0]), 'unknown');
  } finally {
    cleanup(dir);
  }
});

function normalize(text) {
  return text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '<id>')
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, '<time>');
}

async function observe(dir, label) {
  const env = { IDEFACTORY_TOOL: label };
  const seen = [];
  await startAttempt(dir, env);
  for (const args of [
    ['authorize', '--change', 'demo', '--action', 'deploy', '--target', 'staging', '--json'],
    ['authorize', '--change', 'demo', '--task', '1.1', '--action', 'accept', '--json'],
    ['run', '--change', 'demo', '--json'],
    ['complete', 'demo', '1.1', '--attempt', 'missing', '--json'],
    ['next', 'demo', '--json'],
  ]) {
    const result = await idefactory(dir, args, env);
    seen.push({ args: args.slice(0, 2), code: result.code, out: normalize(result.out), err: normalize(result.err) });
  }
  const events = readControlEvents(dir).map((event) => ({ type: event.type, invariant: event.invariant, code: event.code, actor: event.actor }));
  return { seen, events };
}

test('no authorization or blocked-state result changes with the label', async () => {
  const first = tempProject();
  const second = tempProject();
  try {
    await seedChange(first, { tasks: BASIC_TASK });
    fs.cpSync(first, second, { recursive: true });
    const under = await observe(first, 'copilot');
    const other = await observe(second, 'claude');
    assert.deepEqual(under, other);
    assert.ok(under.seen.some((row) => row.out.includes('"blocked"')));
    assert.ok(under.seen.some((row) => row.out.includes('"authorized": false')));
  } finally {
    cleanup(first);
    cleanup(second);
  }
});
