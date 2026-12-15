import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { initProject } from '../src/lib/install.mjs';
import { setupProject } from '../src/lib/setup.mjs';
import { approve } from '../src/lib/govern.mjs';
import { approvePlan } from '../src/lib/plan-review.mjs';
import { startAttempt, transitionAttempt } from '../src/lib/attempt.mjs';
import { runFactory } from '../src/lib/orchestrate.mjs';
import { buildStatusDocument } from '../src/lib/read-model.mjs';
import { getWorkItem, parkWorkItem, upsertWorkItem } from '../src/lib/work.mjs';

async function makeProject() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-run-park-'));
  initProject(dir);
  await setupProject(dir, { governance: 'lightweight', noTest: true });
  const profilesPath = path.join(dir, '.factory', 'profiles.json');
  const profiles = JSON.parse(fs.readFileSync(profilesPath, 'utf8'));
  profiles['high-risk'] = { checks: [], humanGate: true };
  fs.writeFileSync(profilesPath, JSON.stringify(profiles, null, 2));
  const changeDir = path.join(dir, 'openspec', 'changes', 'demo');
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), '# Tasks\n\n## 1. Slice A\n- [ ] 1.1 Item A\n\n## 2. Slice B\n- [ ] 2.1 Item B\n');
  approvePlan(dir, 'demo', { approver: 'human-po', note: 'test setup' });
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['add', '-A'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

function makeAwaitingReviewItem(dir, change, id, title) {
  upsertWorkItem(dir, {
    change,
    id,
    title,
    status: 'todo',
    factory: { verificationProfile: 'high-risk' },
  });
  const attempt = startAttempt(dir, change, id, { role: 'developer', modelProfile: 'default' });
  transitionAttempt(dir, attempt.id, 'implementing');
  transitionAttempt(dir, attempt.id, 'verifying');
  transitionAttempt(dir, attempt.id, 'awaiting-review');
  return attempt;
}

test('run parks human-gated item A and continues with ready item B', async () => {
  const dir = await makeProject();
  try {
    makeAwaitingReviewItem(dir, 'demo', '1.1', 'High-risk item A');
    upsertWorkItem(dir, { change: 'demo', id: '2.1', title: 'Ready item B', status: 'todo' });

    const res = runFactory(dir, process.env, { change: 'demo' });
    assert.equal(res.stopReason, 'needs-agent');
    assert.equal(res.request?.taskId, '2.1');

    const itemA = getWorkItem(dir, 'demo', '1.1');
    assert.equal(itemA.status, 'parked');
    assert.equal(itemA.parked?.reasonCode, 'approval-missing');
    assert.equal(itemA.parked?.unparkCondition?.kind, 'approval');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recording approval auto-unparks item A on the next run', async () => {
  const dir = await makeProject();
  try {
    makeAwaitingReviewItem(dir, 'demo', '1.1', 'High-risk item A');
    upsertWorkItem(dir, { change: 'demo', id: '2.1', title: 'Done item B', status: 'done' });

    // First run parks 1.1 and preserves stopReason: human-gate for single pending item
    const first = runFactory(dir, process.env, { change: 'demo' });
    assert.equal(first.stopReason, 'human-gate');
    assert.match(first.text, /^Parked items:/);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'parked');

    // Record approval for 1.1
    approve(dir, 'app-1', 'Approved high-risk accept', {
      change: 'demo',
      task: '1.1',
      action: 'accept',
      approver: 'jason',
      expiry: new Date(Date.now() + 3600_000).toISOString(),
    });

    // Next run auto-unparks 1.1 and picks it up
    const second = runFactory(dir, process.env, { change: 'demo' });
    assert.equal(second.stopReason, 'needs-agent');
    assert.equal(second.request?.taskId, '1.1');
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'todo');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('when every remaining item is parked, run stops once with parked-first summary and status --json exposes sanitized parkedItems', async () => {
  const dir = await makeProject();
  try {
    upsertWorkItem(dir, { change: 'demo', id: '1.1', title: 'Item A', status: 'todo' });
    upsertWorkItem(dir, { change: 'demo', id: '2.1', title: 'Item B', status: 'todo' });

    parkWorkItem(dir, 'demo', '1.1', {
      reasonCode: 'human-decision',
      question: 'Should we enable flag X? sensitive=super-secret-value-9999',
      unparkCondition: { kind: 'human-decision' },
    });
    parkWorkItem(dir, 'demo', '2.1', {
      reasonCode: 'approval-missing',
      question: 'Approve deploy for 2.1',
      unparkCondition: { kind: 'approval', ref: 'deploy' },
    });

    const res = runFactory(dir, process.env, { change: 'demo' });
    assert.equal(res.stopReason, 'blocked');
    assert.equal(res.request, null);
    assert.match(res.text, /^Parked items:\n- 1\.1 \[human-decision\]/);
    assert.match(res.text, /- 2\.1 \[approval-missing\]/);
    assert.equal(res.parkedItems.length, 2);

    const statusDoc = buildStatusDocument(dir);
    assert.equal(statusDoc.workCounts.parked, 2);
    assert.equal(statusDoc.parkedItems.length, 2);
    assert.equal(statusDoc.parkedItems[0].task, '1.1');
    assert.equal(statusDoc.parkedItems[0].unparkConditionKind, 'human-decision');
    assert.equal(JSON.stringify(statusDoc).includes('super-secret-value-9999'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
