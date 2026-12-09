import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { initProject } from '../src/lib/install.mjs';
import {
  getWorkItem,
  isParked,
  isReady,
  isUnparkConditionMet,
  parkWorkItem,
  selectReady,
  unparkWorkItem,
  upsertWorkItem,
  workCounts,
} from '../src/lib/work.mjs';
import { createLockout } from '../src/lib/govern.mjs';
import { run } from '../src/lib/run.mjs';

function makeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-work-park-'));
  initProject(dir);
  return dir;
}

async function runCli(argv, cwd) {
  let stdout = '';
  let stderr = '';
  const code = await run(argv, {
    cwd,
    stdout: { write(chunk) { stdout += chunk; } },
    stderr: { write(chunk) { stderr += chunk; } },
    isTTY: false,
  });
  return { code, stdout, stderr };
}

test('parkWorkItem and unparkWorkItem update status, metadata, isReady, and workCounts', () => {
  const dir = makeProject();
  try {
    upsertWorkItem(dir, { change: 'demo', id: '1.1', title: 'Task A', status: 'todo' });
    upsertWorkItem(dir, { change: 'demo', id: '1.2', title: 'Task B', status: 'todo' });

    const parked = parkWorkItem(dir, 'demo', '1.1', {
      reasonCode: 'human-decision',
      question: 'Pick option A or B?',
      unparkCondition: { kind: 'human-decision' },
      runId: 'run-1',
    });

    assert.equal(parked.status, 'parked');
    assert.equal(isParked(parked), true);
    assert.equal(isReady(dir, parked), false);
    assert.equal(parked.parked.reasonCode, 'human-decision');
    assert.equal(parked.parked.question, 'Pick option A or B?');
    assert.deepEqual(parked.parked.unparkCondition, { kind: 'human-decision' });

    const next = selectReady(dir, 'demo');
    assert.equal(next?.id, '1.2');
    assert.deepEqual(workCounts(dir, 'demo'), { todo: 1, in_progress: 0, done: 0, blocked: 0, parked: 1 });

    const unparked = unparkWorkItem(dir, 'demo', '1.1', { reason: 'Use option A', resolvedBy: 'human-decision' });
    assert.equal(unparked.status, 'todo');
    assert.equal(isParked(unparked), false);
    assert.equal(unparked.parked, undefined);
    assert.equal(isReady(dir, unparked), true);
    assert.deepEqual(workCounts(dir, 'demo'), { todo: 2, in_progress: 0, done: 0, blocked: 0, parked: 0 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('isUnparkConditionMet evaluates approval, dependency-change, and human-decision conditions', () => {
  const dir = makeProject();
  try {
    upsertWorkItem(dir, { change: 'demo', id: '1.1', title: 'Dep', status: 'todo' });
    upsertWorkItem(dir, { change: 'demo', id: '1.2', title: 'Waiter', status: 'todo', dependencies: ['1.1'] });

    const parkedDep = parkWorkItem(dir, 'demo', '1.2', {
      reasonCode: 'no-ready-work',
      question: 'Waiting on 1.1',
      unparkCondition: { kind: 'dependency-change', deps: ['1.1'] },
    });
    assert.equal(isUnparkConditionMet(dir, parkedDep).met, false);

    upsertWorkItem(dir, { change: 'demo', id: '1.1', title: 'Dep', status: 'done' });
    assert.deepEqual(isUnparkConditionMet(dir, parkedDep), { met: true, resolution: 'dependency-completed' });

    const parkedApproval = parkWorkItem(dir, 'demo', '1.2', {
      reasonCode: 'approval-missing',
      question: 'Need approval',
      unparkCondition: { kind: 'approval', ref: 'accept' },
    });
    assert.equal(isUnparkConditionMet(dir, parkedApproval, null, { isApproved: () => false }).met, false);
    assert.deepEqual(
      isUnparkConditionMet(dir, parkedApproval, null, { isApproved: () => true }),
      { met: true, resolution: 'approval-recorded' },
    );

    const parkedLockout = parkWorkItem(dir, 'demo', '1.2', {
      reasonCode: 'reviewer-lockout',
      question: 'Lockout active',
      unparkCondition: { kind: 'human-decision', ref: 'lockout' },
    });
    assert.equal(isUnparkConditionMet(dir, parkedLockout, null, { hasLockout: () => true }).met, false);
    assert.deepEqual(
      isUnparkConditionMet(dir, parkedLockout, null, { hasLockout: () => false }),
      { met: true, resolution: 'lockout-resolved' },
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('idefactory work unpark unparks human-decision items and refuses approval, dependency, or lockout bypass', async () => {
  const dir = makeProject();
  try {
    upsertWorkItem(dir, { change: 'demo', id: '1.1', title: 'Decision task', status: 'todo' });
    upsertWorkItem(dir, { change: 'demo', id: '1.2', title: 'Approval task', status: 'todo' });
    upsertWorkItem(dir, { change: 'demo', id: '1.3', title: 'Dep task', status: 'todo' });

    parkWorkItem(dir, 'demo', '1.1', {
      reasonCode: 'human-decision',
      question: 'Choose path',
      unparkCondition: { kind: 'human-decision' },
    });
    parkWorkItem(dir, 'demo', '1.2', {
      reasonCode: 'approval-missing',
      question: 'Approve accept',
      unparkCondition: { kind: 'approval', ref: 'accept' },
    });
    parkWorkItem(dir, 'demo', '1.3', {
      reasonCode: 'no-ready-work',
      question: 'Wait for dep',
      unparkCondition: { kind: 'dependency-change', deps: ['1.1'] },
    });

    // Refuses approval bypass
    const approvalRes = await runCli(['work', 'unpark', '1.2', '--change', 'demo', '--reason', 'override', '--path', dir], dir);
    assert.notEqual(approvalRes.code, 0);
    assert.equal(getWorkItem(dir, 'demo', '1.2').status, 'parked');

    // Refuses dependency bypass
    const depRes = await runCli(['work', 'unpark', '1.3', '--change', 'demo', '--reason', 'override', '--path', dir], dir);
    assert.notEqual(depRes.code, 0);
    assert.equal(getWorkItem(dir, 'demo', '1.3').status, 'parked');

    // Succeeds for human-decision when no lockout is active
    const okRes = await runCli(['work', 'unpark', '1.1', '--change', 'demo', '--reason', 'Use option B', '--path', dir], dir);
    assert.equal(okRes.code, 0);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'todo');

    // Refuses when an active reviewer lockout exists
    parkWorkItem(dir, 'demo', '1.1', {
      reasonCode: 'human-decision',
      question: 'Another question',
      unparkCondition: { kind: 'human-decision' },
    });
    createLockout(dir, { agent: 'dev', reviewer: 'rev', reason: 'locked' });
    const lockRes = await runCli(['work', 'unpark', '1.1', '--change', 'demo', '--reason', 'override', '--path', dir], dir);
    assert.notEqual(lockRes.code, 0);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'parked');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
