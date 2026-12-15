import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { buildBlockedReport, recordStop } from '../src/lib/blocked-states.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { cleanup, idefactory } from './helpers.mjs';
import {
  attemptBytes,
  git,
  preflight,
  step,
  stopEvents,
  transition,
  transitionFixture,
  writeEvidenceFile,
} from './transition-fixture.mjs';

const CODE = 'invalid-evidence-input';
const MANGLED = '{reviewerId: reviewer-1, verdict: REJECT}';
const REJECT = { reviewerId: 'reviewer-1', verdict: 'REJECT', notes: 'the parser still drops a case' };
const scratch = [];
const projects = [];

after(() => {
  for (const dir of projects) cleanup(dir);
  for (const dir of scratch) fs.rmSync(dir, { recursive: true, force: true });
});

function evidenceFile(value, options) {
  const made = writeEvidenceFile(value, options);
  scratch.push(made.dir);
  return made.file;
}

function commitAll(dir, message = 'checkpoint') {
  git(dir, ['add', '-A']);
  if (git(dir, ['status', '--porcelain']).length > 0) {
    const tree = git(dir, ['write-tree']);
    let parent = '';
    try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
    git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message])]);
  }
}

/** A check that fails until fixed.flag exists, so a failing red is possible. */
function useFlagCheck(dir) {
  const argv = [process.execPath, '-e', "process.exit(require('fs').existsSync('fixed.flag') ? 0 : 1)"];
  const file = path.join(dir, '.factory/checks.json');
  const registry = JSON.parse(fs.readFileSync(file, 'utf8'));
  registry.checks.unit.argv = argv;
  fs.writeFileSync(file, `${JSON.stringify(registry, null, 2)}\n`);
  commitAll(dir);
}

function setFlag(dir, on) {
  const flag = path.join(dir, 'fixed.flag');
  if (on) fs.writeFileSync(flag, 'fixed\n');
  else fs.rmSync(flag, { force: true });
  commitAll(dir, on ? 'fix' : 'revert');
}

/** An attempt in awaiting-review with a failing red and a passing verification, implemented by engineer-1. */
async function reviewReady({ checks = ['unit'], stopAt = 'awaiting-review' } = {}) {
  const fixture = await transitionFixture({ checks });
  projects.push(fixture.dir);
  const { dir, attemptId } = fixture;
  if (checks.includes('unit')) useFlagCheck(dir);
  await step(dir, ['attempt', 'transition', attemptId, 'implementing', '--evidence', '{"implementerId":"engineer-1"}']);
  await step(dir, ['verify', 'run', attemptId, '--check', 'unit', '--red']);
  setFlag(dir, true);
  await step(dir, ['verify', 'run', attemptId, '--check', 'unit']);
  await step(dir, ['attempt', 'transition', attemptId, 'verifying']);
  const security = checks.filter((kind) => kind !== 'unit');
  if (security.length > 0) await step(dir, ['attempt', 'transition', attemptId, 'security-checking']);
  for (const kind of security) await step(dir, ['verify', 'run', attemptId, '--check', kind]);
  if (stopAt === 'security-checking') return fixture;
  await step(dir, ['attempt', 'transition', attemptId, 'awaiting-review']);
  return fixture;
}

function agentRecovery(blocked) {
  return blocked.recovery.options.filter((option) => option.supported && option.resolves && ['agent', 'independent'].includes(option.authority.level));
}

function evidenceRecords(dir, attemptId) {
  const { evidence } = getAttempt(dir, attemptId);
  return JSON.stringify({ red: evidence.red, reds: evidence.reds, redHistory: evidence.redHistory, verification: evidence.verification });
}

test('issue 58 end to end: a mangled rejection is classified, preflighted, retried from a file, and recorded once', async () => {
  const { dir, attemptId } = await reviewReady();
  const attemptBefore = attemptBytes(dir, attemptId);
  const recordsBefore = evidenceRecords(dir, attemptId);

  const refused = await transition(dir, attemptId, 'rejected', ['--evidence', MANGLED]);
  assert.equal(refused.code, 1);
  const { blocked } = refused.doc;
  assert.equal(blocked.invariant.code, CODE);
  assert.equal(blocked.retry, 'safe');
  assert.equal(blocked.recovery.supported, true);
  const independent = blocked.recovery.options.find((option) => option.resolves && option.supported && option.authority.level === 'independent');
  assert.ok(independent, JSON.stringify(blocked.recovery.options));
  assert.match(independent.command, /attempt transition .* rejected --evidence-file <file>/);
  assert.equal(attemptBytes(dir, attemptId), attemptBefore);
  assert.equal(evidenceRecords(dir, attemptId), recordsBefore);
  const [stop] = stopEvents(dir).filter((event) => event.invariant === CODE);
  assert.ok(stop);
  const repeated = await transition(dir, attemptId, 'rejected', ['--evidence', MANGLED]);
  assert.equal(repeated.doc.blocked.invariant.code, CODE);
  assert.deepEqual(stopEvents(dir).filter((event) => event.invariant === CODE), [stop]);
  const failures = readControlEvents(dir).filter((event) => event.type === 'command.error');
  assert.deepEqual(failures.slice(-2).map((event) => event.code), [CODE, CODE]);
  assert.equal(JSON.stringify(failures).includes(MANGLED), false);
  assert.equal(fs.readFileSync(path.join(dir, '.factory', 'blocked', 'demo--1.1.json'), 'utf8').includes(MANGLED), false);

  const file = evidenceFile(REJECT);
  const checked = await preflight(dir, attemptId, 'rejected', ['--evidence-file', file]);
  assert.equal(checked.code, 0, checked.err + checked.out);
  assert.equal(checked.doc.ok, true);
  assert.equal(attemptBytes(dir, attemptId), attemptBefore);

  const retried = await transition(dir, attemptId, 'rejected', ['--evidence-file', file]);
  assert.equal(retried.code, 0, retried.err + retried.out);
  const attempt = getAttempt(dir, attemptId);
  assert.equal(attempt.state, 'rejected');
  assert.equal(attempt.reviewerId, 'reviewer-1');
  assert.equal(evidenceRecords(dir, attemptId), recordsBefore);
  assert.deepEqual(stopEvents(dir).filter((event) => event.invariant === CODE), [stop]);
  assert.equal(fs.existsSync(file), true, 'the CLI leaves the evidence file alone');
});

test('a stop recorded as unclassified by an earlier version recovers through the preflight route', async () => {
  const { dir, attemptId } = await reviewReady();
  const before = attemptBytes(dir, attemptId);
  const scope = { change: 'demo', task: '1.1', attemptId, attemptState: 'awaiting-review' };
  const old = buildBlockedReport(dir, { code: 'unclassified', message: 'A historical unclassified failure.', ...scope });
  assert.equal(old.invariant.code, 'unclassified');
  recordStop(dir, old);
  assert.equal(stopEvents(dir).at(-1).invariant, 'unclassified');

  const bad = await preflight(dir, attemptId, 'rejected', ['--evidence', MANGLED]);
  assert.equal(bad.code, 1);
  assert.equal(bad.doc.ok, false);
  assert.equal(bad.doc.report.invariant.code, CODE);
  const good = await preflight(dir, attemptId, 'rejected', ['--evidence-file', evidenceFile(REJECT)]);
  assert.equal(good.code, 0);
  assert.equal(good.doc.ok, true);
  assert.equal(attemptBytes(dir, attemptId), before);
  assert.equal(readControlEvents(dir).filter((event) => event.type === 'command.error').at(-1).code, CODE);
});

test('a verdict recorded by another identity between the refusal and the retry stops the retry', async () => {
  const { dir, attemptId } = await reviewReady();
  const refused = await transition(dir, attemptId, 'rejected', ['--evidence', MANGLED]);
  assert.equal(refused.doc.blocked.invariant.code, CODE);

  const other = evidenceFile({ reviewerId: 'reviewer-2', verdict: 'REJECT', notes: 'seen first' });
  await step(dir, ['attempt', 'transition', attemptId, 'rejected', '--evidence-file', other]);
  const settled = attemptBytes(dir, attemptId);

  const mine = evidenceFile(REJECT);
  const checked = await preflight(dir, attemptId, 'rejected', ['--evidence-file', mine]);
  assert.equal(checked.code, 1);
  assert.equal(checked.doc.ok, false);
  assert.equal(checked.doc.attemptState, 'rejected');
  assert.equal(checked.doc.report.recovery.supported, false);

  const retried = await transition(dir, attemptId, 'rejected', ['--evidence-file', mine]);
  assert.equal(retried.code, 1);
  assert.match(retried.doc.message, /Illegal transition rejected/);
  assert.equal(attemptBytes(dir, attemptId), settled);
  assert.equal(getAttempt(dir, attemptId).reviewerId, 'reviewer-2');
});

test('two concurrent verdicts leave one verdict and one refusal', async () => {
  const { dir, attemptId } = await reviewReady();
  const files = ['reviewer-1', 'reviewer-2'].map((reviewerId) => evidenceFile({ reviewerId, verdict: 'REJECT', notes: reviewerId }));
  const results = await Promise.all(files.map((file) => idefactory(dir, ['attempt', 'transition', attemptId, 'rejected', '--evidence-file', file])));
  assert.deepEqual(results.map((result) => result.code).sort(), [0, 1], results.map((result) => result.err).join('\n'));
  const attempt = getAttempt(dir, attemptId);
  assert.equal(attempt.state, 'rejected');
  assert.ok(['reviewer-1', 'reviewer-2'].includes(attempt.reviewerId));
  assert.equal(attempt.history.filter((entry) => entry.state === 'rejected').length, 1);
});

async function refusedUnchanged(dir, attemptId, state, args) {
  const before = attemptBytes(dir, attemptId);
  const refused = await transition(dir, attemptId, state, args);
  assert.equal(refused.code, 1, refused.err + refused.out);
  assert.equal(attemptBytes(dir, attemptId), before);
  return refused;
}

test('a UTF-16LE evidence file written by PowerShell 5.1 is read and recorded', async () => {
  const { dir, attemptId } = await reviewReady();
  const bytes = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(REJECT), 'utf16le')]);
  const file = evidenceFile(null, { bytes });
  const checked = await preflight(dir, attemptId, 'rejected', ['--evidence-file', file]);
  assert.equal(checked.doc.ok, true, checked.out);
  await step(dir, ['attempt', 'transition', attemptId, 'rejected', '--evidence-file', file]);
  assert.equal(getAttempt(dir, attemptId).evidence.review.notes, REJECT.notes);
});

test('an evidence file inside the worktree is still refused', async () => {
  const { dir, attemptId } = await reviewReady();
  const inside = path.join(dir, 'evidence-inside.json');
  fs.writeFileSync(inside, JSON.stringify(REJECT));
  const refused = await refusedUnchanged(dir, attemptId, 'rejected', ['--evidence-file', inside]);
  assert.equal(refused.doc.blocked.invariant.code, CODE);
  assert.match(refused.doc.message, /would leave the worktree dirty/);
  fs.rmSync(inside);
});

test('a file that is not a JSON object is still refused', async () => {
  const { dir, attemptId } = await reviewReady();
  const refused = await refusedUnchanged(dir, attemptId, 'rejected', ['--evidence-file', evidenceFile([REJECT])]);
  assert.equal(refused.doc.blocked.invariant.code, CODE);
  assert.match(refused.doc.message, /must hold a JSON object/);
});

test('an active lockout leaves the refusal without a supported retry', async () => {
  const { dir, attemptId } = await reviewReady();
  await step(dir, ['lockout', 'create', '--agent', 'engineer-1', '--reviewer', 'reviewer-1', '--reason', 'earlier rejection']);
  const refused = await refusedUnchanged(dir, attemptId, 'rejected', ['--evidence', MANGLED]);
  assert.equal(refused.doc.blocked.invariant.code, CODE);
  assert.deepEqual(agentRecovery(refused.doc.blocked), []);
  const checked = await preflight(dir, attemptId, 'rejected', ['--evidence-file', evidenceFile(REJECT)]);
  assert.equal(checked.doc.lockoutActive, true);
});

test('HALT stops the transition and the recovery, and leaves the attempt alone', async () => {
  const { dir, attemptId } = await reviewReady();
  const halt = path.join(dir, 'HALT');
  fs.writeFileSync(halt, 'stop\n');
  try {
    const refused = await refusedUnchanged(dir, attemptId, 'rejected', ['--evidence-file', evidenceFile(REJECT)]);
    assert.equal(refused.doc.blocked.invariant.code, 'halted');
    assert.deepEqual(agentRecovery(refused.doc.blocked), []);
    const checked = await preflight(dir, attemptId, 'rejected', ['--evidence-file', evidenceFile(REJECT)]);
    assert.equal(checked.doc.halted, true);
    assert.equal(checked.doc.ok, false);
  } finally {
    fs.rmSync(halt, { force: true });
  }
});

test('a stale check at the review handoff is still refused as evidence-stale', async () => {
  const fixture = await transitionFixture();
  projects.push(fixture.dir);
  const { dir, attemptId } = fixture;
  await step(dir, ['attempt', 'transition', attemptId, 'implementing']);
  await step(dir, ['attempt', 'transition', attemptId, 'verifying']);
  await step(dir, ['verify', 'run', attemptId, '--check', 'unit']);
  fs.writeFileSync(path.join(dir, 'src/app.txt'), 'v2\n');
  commitAll(dir, 'change after verification');
  const refused = await refusedUnchanged(dir, attemptId, 'awaiting-review', []);
  assert.equal(refused.doc.blocked.invariant.code, 'evidence-stale');
  assert.equal(getAttempt(dir, attemptId).state, 'verifying');
});

test('a security-sensitive item still needs its security verdict and an independent identity', async () => {
  const { dir, attemptId } = await reviewReady({ checks: ['unit', 'threat-review'], stopAt: 'security-checking' });
  const clear = { securityReviewerId: 'security-1', verdict: 'ACCEPT', notes: 'no findings' };
  const withoutVerdict = { securityReviewerId: clear.securityReviewerId, notes: clear.notes };

  const missing = await refusedUnchanged(dir, attemptId, 'awaiting-review', ['--evidence-file', evidenceFile(withoutVerdict)]);
  assert.match(missing.doc.message, /requires verdict ACCEPT/);
  assert.equal(missing.doc.blocked.invariant.code, CODE);

  const same = await refusedUnchanged(dir, attemptId, 'awaiting-review', ['--evidence-file', evidenceFile({ ...clear, securityReviewerId: 'engineer-1' })]);
  assert.match(same.doc.message, /securityReviewerId must differ from implementerId/);
  assert.equal(same.doc.blocked.invariant.code, 'identity-conflict');
  assert.equal(getAttempt(dir, attemptId).state, 'security-checking');
});

test('after a recovered rejection the normal workflow runs to a finalized attempt, and the recovery approves nothing', async () => {
  const { dir, attemptId: first } = await reviewReady();
  const approvals = path.join(dir, '.factory/approvals');
  const approvalFiles = () => fs.readdirSync(approvals).filter((name) => name !== '.gitkeep' && name !== 'plans');
  assert.deepEqual(approvalFiles(), []);

  const refused = await transition(dir, first, 'rejected', ['--evidence', MANGLED]);
  assert.equal(refused.doc.blocked.invariant.code, CODE);
  await step(dir, ['attempt', 'transition', first, 'rejected', '--evidence-file', evidenceFile(REJECT)]);
  assert.equal(getAttempt(dir, first).state, 'rejected');
  assert.deepEqual(approvalFiles(), [], 'the recovery recorded no approval');
  assert.equal(getAttempt(dir, first).evidence.review.verdict, 'REJECT');

  await step(dir, ['lockout', 'create', '--agent', 'engineer-1', '--reviewer', 'reviewer-1', '--reason', 'the parser still drops a case']);
  const lockouts = path.join(dir, '.factory/orchestration/lockouts');
  const [lockoutId] = fs.readdirSync(lockouts);
  await step(dir, ['lockout', 'resolve', lockoutId, '--resolver', 'reviewer-2', '--reason', 'a replacement attempt starts']);

  setFlag(dir, false);
  const started = await step(dir, ['attempt', 'start', 'demo', '1.1']);
  const second = JSON.parse(started.out).id;
  assert.notEqual(second, first);
  await step(dir, ['attempt', 'transition', second, 'implementing', '--evidence', '{"implementerId":"engineer-2"}']);
  const red = await step(dir, ['verify', 'run', second, '--check', 'unit', '--red']);
  assert.match(red.out, /"passed": false/);
  setFlag(dir, true);
  await step(dir, ['verify', 'run', second, '--check', 'unit']);
  await step(dir, ['attempt', 'transition', second, 'verifying']);
  await step(dir, ['attempt', 'transition', second, 'awaiting-review']);
  const accepted = evidenceFile({ reviewerId: 'reviewer-2', verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine', notes: 'the case is handled' });
  assert.equal((await preflight(dir, second, 'accepted', ['--evidence-file', accepted])).doc.ok, true);
  await step(dir, ['attempt', 'transition', second, 'accepted', '--evidence-file', accepted]);
  assert.deepEqual(approvalFiles(), [], 'acceptance recorded no approval');

  const needsApproval = await idefactory(dir, ['complete', 'demo', '1.1', '--attempt', second, '--json']);
  assert.equal(needsApproval.code, 1);
  assert.equal(JSON.parse(needsApproval.out).blocked.invariant.code, 'approval-missing');
  assert.equal(getAttempt(dir, second).state, 'accepted');

  await step(dir, [
    'approve', 'gate-complete', '--note', 'reviewed the replacement',
    '--change', 'demo', '--task', '1.1', '--action', 'complete',
    '--approver', 'ada', '--expiry', new Date(Date.now() + 3_600_000).toISOString(),
  ]);
  await step(dir, ['complete', 'demo', '1.1', '--attempt', second]);
  assert.equal(getAttempt(dir, second).state, 'finalized');
});
