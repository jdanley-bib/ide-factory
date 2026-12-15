import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { collectRepoEvidence } from '../src/lib/verification-evidence.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}

function initGit(dir) {
  git(dir, ['init']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test User']);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'init']);
  return git(dir, ['rev-parse', 'HEAD']);
}

async function runAllRequiredChecks(dir, attemptId) {
  const req = await idefactory(dir, ['requirements', 'demo', '1.1', '--json']);
  assert.equal(req.code, 0, req.err);
  const doc = JSON.parse(req.out);
  for (const check of doc.checks) {
    const res = await idefactory(dir, ['verify', 'run', attemptId, '--check', check.kind]);
    assert.equal(res.code, 0, res.err);
  }
}

async function setupProject({ withGit = true, security = false } = {}) {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const changeDir = path.join(dir, 'openspec', 'changes', 'demo');
  fs.mkdirSync(changeDir, { recursive: true });
  const taskLine = security
    ? '- [ ] 1.1 Harden auth token validation\n  ```yaml\n  factory:\n    securityProfile: security-sensitive\n    checks: [unit, sast]\n  ```\n'
    : '- [ ] 1.1 Implement greeting helper\n';
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), `# Tasks\n\n## 1. Work\n\n${taskLine}`);
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
  const head = withGit ? initGit(dir) : null;
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err);
  const attempt = JSON.parse(started.out);
  return { dir, attempt, head };
}

test('collectRepoEvidence gathers committed and uncommitted files and excludes factory run-state', async () => {
  const { dir, attempt, head } = await setupProject({ withGit: true });
  try {
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'a.mjs'), 'export const a = 1;\n');
    git(dir, ['add', 'src/a.mjs']);
    git(dir, ['commit', '-m', 'add a']);

    fs.writeFileSync(path.join(dir, 'src', 'b.mjs'), 'export const b = 2;\n');
    fs.writeFileSync(path.join(dir, '.factory', 'attempts', 'scratch.json'), '{}\n');

    const collected = collectRepoEvidence(dir, attempt);
    assert.equal(collected.baseRev, head);
    assert.deepEqual(collected.changedFiles, ['src/a.mjs', 'src/b.mjs']);
  } finally {
    cleanup(dir);
  }
});

test('collectRepoEvidence degrades cleanly outside a git repository', async () => {
  const { dir, attempt } = await setupProject({ withGit: false });
  try {
    const collected = collectRepoEvidence(dir, attempt);
    assert.equal(collected.baseRev, null);
    assert.deepEqual(collected.changedFiles, []);
  } finally {
    cleanup(dir);
  }
});

test('implementer and reviewer intent commands complete the full lifecycle without JSON', async () => {
  const { dir, attempt, head } = await setupProject({ withGit: true });
  try {
    // Calling ready from assigned is refused and points to attempt begin.
    const earlyReady = await idefactory(dir, ['attempt', 'ready', attempt.id]);
    assert.notEqual(earlyReady.code, 0);
    assert.match(earlyReady.err, /attempt begin/);

    // begin: assigned -> implementing
    const begun = await idefactory(dir, ['attempt', 'begin', attempt.id, '--by', 'engineer-1']);
    assert.equal(begun.code, 0, begun.err);
    const begunAttempt = JSON.parse(begun.out);
    assert.equal(begunAttempt.state, 'implementing');
    assert.equal(begunAttempt.implementerId, 'engineer-1');
    assert.equal(begunAttempt.evidence.baseRev, head);

    // Commit product change.
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'greet.mjs'), 'export const hi = () => "hi";\n');
    git(dir, ['add', 'src/greet.mjs']);
    git(dir, ['commit', '-m', 'add greet']);

    // ready: implementing -> verifying without JSON
    const readied = await idefactory(dir, ['attempt', 'ready', attempt.id]);
    assert.equal(readied.code, 0, readied.err);
    const readyAttempt = JSON.parse(readied.out);
    assert.equal(readyAttempt.state, 'verifying');
    assert.equal(readyAttempt.evidence.baseRev, head);
    assert.deepEqual(readyAttempt.evidence.changedFiles, ['src/greet.mjs']);

    // Re-calling ready from verifying is refused with clear error naming attempt handoff.
    const doubleReady = await idefactory(dir, ['attempt', 'ready', attempt.id]);
    assert.notEqual(doubleReady.code, 0);
    assert.match(doubleReady.err, /attempt handoff/);
    const afterDouble = JSON.parse((await idefactory(dir, ['attempt', 'show', attempt.id])).out);
    assert.equal(afterDouble.state, 'verifying');

    // handoff before verify run is refused with blocked-state --json report.
    const blockedHandoff = await idefactory(dir, ['attempt', 'handoff', attempt.id, '--json']);
    assert.notEqual(blockedHandoff.code, 0);
    const report = JSON.parse(blockedHandoff.out);
    assert.equal(report.ok, false);
    assert.ok(report.blocked);

    // Run required checks and hand off.
    await runAllRequiredChecks(dir, attempt.id);

    const handed = await idefactory(dir, ['attempt', 'handoff', attempt.id]);
    assert.equal(handed.code, 0, handed.err);
    assert.equal(JSON.parse(handed.out).state, 'awaiting-review');

    // accept: awaiting-review -> accepted
    const accepted = await idefactory(dir, [
      'attempt', 'accept', attempt.id,
      '--by', 'reviewer-1',
      '--outcome', 'met',
      '--proportionality', 'fine',
      '--note', 'Scenarios verified',
    ]);
    assert.equal(accepted.code, 0, accepted.err);
    const acceptedAttempt = JSON.parse(accepted.out);
    assert.equal(acceptedAttempt.state, 'accepted');
    assert.equal(acceptedAttempt.reviewerId, 'reviewer-1');
    assert.equal(acceptedAttempt.evidence.review.outcome, 'met');
    assert.equal(acceptedAttempt.evidence.review.proportionality, 'fine');
    assert.equal(acceptedAttempt.evidence.review.notes, 'Scenarios verified');
  } finally {
    cleanup(dir);
  }
});

test('attempt reject opens corrective attempt below cap without JSON', async () => {
  const { dir, attempt } = await setupProject({ withGit: true });
  try {
    assert.equal((await idefactory(dir, ['attempt', 'begin', attempt.id, '--by', 'engineer-1'])).code, 0);
    assert.equal((await idefactory(dir, ['attempt', 'ready', attempt.id])).code, 0);
    await runAllRequiredChecks(dir, attempt.id);
    assert.equal((await idefactory(dir, ['attempt', 'handoff', attempt.id])).code, 0);

    const rejected = await idefactory(dir, ['attempt', 'reject', attempt.id, '--by', 'reviewer-1', '--note', 'Missing edge case']);
    assert.equal(rejected.code, 0, rejected.err);
    const payload = JSON.parse(rejected.out);
    assert.equal(payload.state, 'rejected');
    assert.equal(payload.evidence.review.notes, 'Missing edge case');
    assert.ok(payload.nextAttempt?.id, 'clean rejection below cap should open next attempt');
  } finally {
    cleanup(dir);
  }
});

test('security-stage handoff, accept, and identity-conflict refusal work via intent commands', async () => {
  const { dir, attempt } = await setupProject({ withGit: true, security: true });
  try {
    assert.equal((await idefactory(dir, ['attempt', 'begin', attempt.id, '--by', 'engineer-1'])).code, 0);
    assert.equal((await idefactory(dir, ['attempt', 'ready', attempt.id])).code, 0);
    await runAllRequiredChecks(dir, attempt.id);

    const handed = await idefactory(dir, ['attempt', 'handoff', attempt.id]);
    assert.equal(handed.code, 0, handed.err);
    assert.equal(JSON.parse(handed.out).state, 'security-checking');

    // Same identity refused on security-checking accept.
    const conflict = await idefactory(dir, ['attempt', 'accept', attempt.id, '--by', 'engineer-1']);
    assert.notEqual(conflict.code, 0);
    assert.match(conflict.err, /differ from implementerId/);
    assert.equal(JSON.parse((await idefactory(dir, ['attempt', 'show', attempt.id])).out).state, 'security-checking');

    // Distinct security reviewer advances to awaiting-review.
    const secOk = await idefactory(dir, ['attempt', 'accept', attempt.id, '--by', 'sec-1', '--note', 'Clean']);
    assert.equal(secOk.code, 0, secOk.err);
    const afterSec = JSON.parse(secOk.out);
    assert.equal(afterSec.state, 'awaiting-review');
    assert.equal(afterSec.evidence.securityReview.reviewerId, 'sec-1');
    assert.equal(afterSec.evidence.securityReview.verdict, 'ACCEPT');
  } finally {
    cleanup(dir);
  }
});
