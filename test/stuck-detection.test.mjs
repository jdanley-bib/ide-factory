import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath } from '../src/lib/attempt.mjs';
import { buildBlockedReport } from '../src/lib/blocked-states.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import {
  buildStepFingerprint,
  computeDiffHash,
  DEFAULT_LOOP_REPEAT_THRESHOLD,
  detectConsecutiveLoop,
  resolveLoopRepeatThreshold,
} from '../src/lib/stuck-detection.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function initGit(dir) {
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'app.txt'), 'v1\n');
  execFileSync('git', ['add', 'app.txt'], { cwd: dir });
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: dir });
}

function appendFail(dir, attemptId, idx, stderrNote = 'SECRET_STDERR_LINE') {
  const file = attemptPath(dir, attemptId);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  const verification = [...(attempt.evidence?.verification || [])];
  verification.push({
    schemaVersion: 1,
    id: `fail-${attemptId}-${idx}`,
    kind: 'unit',
    runner: { name: 'idefactory', version: '0.2.0' },
    argv: [process.execPath, '-e', 'process.exit(1)'],
    commandDigest: 'sha256:cmd-unit',
    exitCode: 1,
    timedOut: false,
    passed: false,
    issuer: 'cli',
    attemptId,
    startedAt: `2026-12-08T10:0${idx}:00.000Z`,
    finishedAt: `2026-12-08T10:0${idx}:01.000Z`,
    logDigest: `sha256:log-${idx}`,
    output: stderrNote,
    artifactDigests: [],
    worktreeClean: false,
  });
  attempt.evidence = { ...(attempt.evidence || {}), verification };
  fs.writeFileSync(file, `${JSON.stringify(attempt, null, 2)}\n`);
}

test('resolveLoopRepeatThreshold uses default 3, valid range 2..10, and falls back to 3', () => {
  assert.equal(resolveLoopRepeatThreshold({}), DEFAULT_LOOP_REPEAT_THRESHOLD);
  assert.equal(resolveLoopRepeatThreshold({ run: { loopRepeatThreshold: 2 } }), 2);
  assert.equal(resolveLoopRepeatThreshold({ run: { loopRepeatThreshold: 10 } }), 10);
  assert.equal(resolveLoopRepeatThreshold({ run: { loopRepeatThreshold: 1 } }), 3);
  assert.equal(resolveLoopRepeatThreshold({ run: { loopRepeatThreshold: 11 } }), 3);
  assert.equal(resolveLoopRepeatThreshold({ run: { loopRepeatThreshold: '3' } }), 3);
});

test('detectConsecutiveLoop fires on N identical fingerprints and resets when diffHash changes', () => {
  const a = buildStepFingerprint({ checkKind: 'unit', failureCode: 'exit:1', diffHash: 'sha256:aaa', commandDigest: 'sha256:cmd' });
  const b = buildStepFingerprint({ checkKind: 'unit', failureCode: 'exit:1', diffHash: 'sha256:bbb', commandDigest: 'sha256:cmd' });
  assert.equal(detectConsecutiveLoop([a, a], 3).detected, false);
  assert.equal(detectConsecutiveLoop([a, a, a], 3).detected, true);
  assert.equal(detectConsecutiveLoop([a, a, b], 3).detected, false);
  assert.equal(detectConsecutiveLoop([a, b, b], 2).detected, true);
});

test('computeDiffHash changes on tracked edit or untracked file and returns no-git outside git', () => {
  const dir = tempProject();
  try {
    assert.equal(computeDiffHash(dir), 'no-git');
    initGit(dir);
    const h1 = computeDiffHash(dir);
    assert.match(h1, /^sha256:[0-9a-f]{64}$/);
    fs.writeFileSync(path.join(dir, 'app.txt'), 'v2\n');
    const h2 = computeDiffHash(dir);
    assert.notEqual(h1, h2);
    fs.writeFileSync(path.join(dir, 'extra.txt'), 'new\n');
    const h3 = computeDiffHash(dir);
    assert.notEqual(h2, h3);
  } finally {
    cleanup(dir);
  }
});

test('loop-detected blocked state classifies retry as only-after-change and includes human option', () => {
  const dir = tempProject();
  try {
    const report = buildBlockedReport(dir, { code: 'loop-detected', change: 'demo', task: '1.1' });
    assert.equal(report.invariant.code, 'loop-detected');
    assert.equal(report.retry, 'only-after-change');
    assert.ok(report.recovery.options.length >= 1);
    assert.equal(report.recovery.options[report.recovery.options.length - 1].authority.level, 'human');
  } finally {
    cleanup(dir);
  }
});

test('three identical failing fingerprints stop with loop-detected, log one code-only event, and clear when diff changes', async () => {
  const dir = tempProject();
  try {
    initGit(dir);
    await idefactory(dir, ['init']);
    await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test']);
    const tasksDir = path.join(dir, 'openspec', 'changes', 'demo');
    fs.mkdirSync(tasksDir, { recursive: true });
    fs.writeFileSync(path.join(tasksDir, 'tasks.md'), '# Tasks\n\n- [ ] 1.1 Demo task\n');
    await idefactory(dir, ['sync-tasks', 'demo']);

    // Run 1 starts the attempt and emits first agent-step request
    const r1 = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(r1.code, 2, r1.out + r1.err);
    const attemptId = getWorkItem(dir, 'demo', '1.1').attemptId;
    assert.ok(attemptId);

    // Clear lastRequestFingerprint between runs to simulate distinct agent turns with the same failing check + unchanged diff
    const runsDir = path.join(dir, '.factory', 'orchestration', 'runs');
    const clearFp = () => {
      for (const name of fs.readdirSync(runsDir).filter((n) => n.endsWith('.json'))) {
        const p = path.join(runsDir, name);
        const s = JSON.parse(fs.readFileSync(p, 'utf8'));
        s.lastRequestFingerprint = null;
        fs.writeFileSync(p, `${JSON.stringify(s, null, 2)}\n`);
      }
    };

    appendFail(dir, attemptId, 1);
    clearFp();
    const r2 = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(r2.code, 2, r2.out + r2.err);

    appendFail(dir, attemptId, 2);
    clearFp();
    const r3 = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(r3.code, 2, r3.out + r3.err);

    appendFail(dir, attemptId, 3);
    clearFp();
    const r4 = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(r4.code, 0, r4.out + r4.err);
    assert.match(r4.out, /loop-detected/);
    assert.match(r4.out, /unit/);
    assert.match(r4.out, /sha256:/);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');

    const events = readControlEvents(dir).filter((e) => e.type === 'loop-detected');
    assert.equal(events.length, 1);
    assert.equal(events[0].checkKind, 'unit');
    assert.equal(events[0].repeatCount, 3);
    assert.doesNotMatch(JSON.stringify(events[0]), /SECRET_STDERR_LINE/);

    // Edit the working tree so diffHash changes -> next run clears loop-detected without --new-run
    fs.writeFileSync(path.join(dir, 'app.txt'), 'v2-fix\n');
    const r5 = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(r5.code, 2, r5.out + r5.err);
  } finally {
    cleanup(dir);
  }
});
