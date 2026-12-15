import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { retryKey } from '../src/lib/red-evidence.mjs';
import { cliCommandKey, isMutatingCommand, isReadOnlyCommand } from '../src/lib/writer-lease.mjs';
import { cleanup, idefactory } from './helpers.mjs';
import {
  attemptBytes,
  factoryTreeDigest,
  preflight,
  step,
  toAwaitingReview,
  transition,
  transitionFixture,
  writeEvidenceFile,
} from './transition-fixture.mjs';

const GOOD = { reviewerId: 'reviewer-1', verdict: 'REJECT', notes: 'no' };
let review;
const tempDirs = [];

before(async () => {
  review = await transitionFixture();
  await toAwaitingReview(review.dir, review.attemptId);
});

after(() => {
  cleanup(review.dir);
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function goodFile() {
  const made = writeEvidenceFile(GOOD);
  tempDirs.push(made.dir);
  return made.file;
}

async function verifyingFixture() {
  const fixture = await transitionFixture();
  await step(fixture.dir, ['attempt', 'transition', fixture.attemptId, 'implementing']);
  await step(fixture.dir, ['attempt', 'transition', fixture.attemptId, 'verifying']);
  await step(fixture.dir, ['verify', 'run', fixture.attemptId, '--check', 'unit']);
  return fixture;
}

test('a valid transition is ok, names the states, and exits zero', async () => {
  const result = await preflight(review.dir, review.attemptId, 'rejected', ['--evidence-file', goodFile()]);
  assert.equal(result.code, 0, result.err + result.out);
  assert.deepEqual(
    { ...result.doc },
    {
      schemaVersion: 1,
      ok: true,
      attemptId: review.attemptId,
      attemptState: 'awaiting-review',
      targetState: 'rejected',
      halted: false,
      lockoutActive: false,
    },
  );
});

test('malformed inline JSON is refused with the classified report and a non-zero exit', async () => {
  const result = await preflight(review.dir, review.attemptId, 'rejected', ['--evidence', '{reviewerId:alice}']);
  assert.equal(result.code, 1);
  assert.equal(result.doc.ok, false);
  assert.equal(result.doc.attemptState, 'awaiting-review');
  assert.match(result.doc.message, /Invalid --evidence JSON/);
  assert.equal(result.doc.report.invariant.code, 'invalid-evidence-input');
  assert.equal(result.doc.report.targetState, 'rejected');
  assert.equal(result.doc.report.recovery.supported, true);
});

test('text output states the outcome and what was left alone', async () => {
  const ok = await idefactory(review.dir, ['attempt', 'preflight', review.attemptId, 'rejected', '--evidence-file', goodFile()]);
  assert.equal(ok.code, 0);
  assert.match(ok.out, /Preflight ok: attempt .* in awaiting-review may move to rejected\. Nothing was changed\./);
  const refused = await idefactory(review.dir, ['attempt', 'preflight', review.attemptId, 'rejected', '--evidence', 'x']);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /Preflight refused: Invalid --evidence JSON/);
  assert.match(refused.out, /Nothing was changed\./);
  assert.match(refused.out, /Next: idefactory attempt preflight .* rejected --evidence-file <file> \(an agent may run it\)/);
});

test('preflight leaves operational state unchanged and logs only failures', async () => {
  const stray = await verifyingFixture();
  try {
    fs.writeFileSync(path.join(stray.dir, 'stray.txt'), 'x\n');
    const cases = [
      { dir: review.dir, id: review.attemptId, state: 'rejected', args: ['--evidence-file', goodFile()] },
      { dir: review.dir, id: review.attemptId, state: 'rejected', args: ['--evidence', 'bad'] },
      { dir: review.dir, id: review.attemptId, state: 'verifying', args: ['--evidence', '{}'] },
      { dir: review.dir, id: review.attemptId, state: 'rejected', args: ['--evidence', JSON.stringify({ bogus: 1 })] },
      { dir: stray.dir, id: stray.attemptId, state: 'awaiting-review', args: [] },
      { dir: review.dir, id: 'no-such-attempt', state: 'rejected', args: [] },
    ];
    for (const item of cases) {
      const before = factoryTreeDigest(item.dir, { excludeEventLog: true });
      const eventFile = path.join(item.dir, '.factory', 'observability', 'events.jsonl');
      const eventsBefore = fs.existsSync(eventFile) ? fs.readFileSync(eventFile, 'utf8') : '';
      const result = await preflight(item.dir, item.id, item.state, item.args);
      assert.ok(result.doc, `${item.state}: ${result.err}${result.out}`);
      assert.equal(factoryTreeDigest(item.dir, { excludeEventLog: true }), before, `${item.state} ${item.args.join(' ')}`);
      const eventsAfter = fs.existsSync(eventFile) ? fs.readFileSync(eventFile, 'utf8') : '';
      assert.ok(eventsAfter.startsWith(eventsBefore));
      const added = eventsAfter.slice(eventsBefore.length).trim().split('\n').filter(Boolean).map(JSON.parse);
      assert.equal(added.length, result.code === 0 ? 0 : 1);
      if (result.code !== 0) {
        assert.equal(added[0].type, 'command.error');
        assert.equal(added[0].code, result.doc.report.invariant.code);
      }
    }
    const missing = await preflight(review.dir, 'no-such-attempt', 'rejected', []);
    assert.equal(missing.doc.ok, false);
    assert.equal(missing.doc.attemptState, null);
    assert.match(missing.doc.message, /Attempt not found/);
  } finally {
    cleanup(stray.dir);
  }
});

test('a passing preflight records no verdict, no reviewer, and no approval', async () => {
  const before = attemptBytes(review.dir, review.attemptId);
  const result = await preflight(review.dir, review.attemptId, 'rejected', ['--evidence-file', goodFile()]);
  assert.equal(result.doc.ok, true);
  assert.equal(attemptBytes(review.dir, review.attemptId), before);
  const attempt = getAttempt(review.dir, review.attemptId);
  assert.equal(attempt.reviewerId ?? null, null);
  assert.equal(attempt.evidence.review ?? null, null);
  assert.deepEqual(fs.readdirSync(path.join(review.dir, '.factory/approvals')).filter((name) => name !== 'plans'), ['.gitkeep']);
});

test('the preflight and the transition give the same answer for the same input', async () => {
  const stray = await verifyingFixture();
  try {
    fs.writeFileSync(path.join(stray.dir, 'stray.txt'), 'x\n');
    const cases = [
      { fixture: review, state: 'rejected', args: ['--evidence', '{"reviewerId": '] },
      { fixture: review, state: 'rejected', args: ['--evidence', JSON.stringify({ notes: 'no' })] },
      { fixture: review, state: 'rejected', args: ['--evidence', JSON.stringify({ ...GOOD, verdict: 'ACCEPT' })] },
      { fixture: review, state: 'verifying', args: ['--evidence', '{}'] },
      { fixture: review, state: 'accepted', args: ['--evidence', JSON.stringify({ verdict: 'ACCEPT' })] },
      { fixture: stray, state: 'awaiting-review', args: [] },
      { fixture: stray, state: 'awaiting-review', args: ['--evidence', JSON.stringify({ bogus: 1 })] },
      { fixture: stray, state: 'rejected', args: [] },
    ];
    for (const item of cases) {
      const { dir, attemptId } = item.fixture;
      const checked = await preflight(dir, attemptId, item.state, item.args);
      const real = await transition(dir, attemptId, item.state, item.args);
      assert.equal(checked.doc.ok, false);
      assert.equal(real.code, 1);
      assert.equal(checked.doc.message, real.doc.message, `${item.state} ${item.args.join(' ')}`);
      assert.equal(checked.doc.report.invariant.code, real.doc.blocked.invariant.code);
    }
  } finally {
    cleanup(stray.dir);
  }
});

test('the checks keep the order the transition always used', async () => {
  const stray = await verifyingFixture();
  try {
    fs.writeFileSync(path.join(stray.dir, 'stray.txt'), 'x\n');
    const unsupportedKey = await preflight(stray.dir, stray.attemptId, 'awaiting-review', ['--evidence', JSON.stringify({ bogus: 1 })]);
    assert.equal(unsupportedKey.doc.report.invariant.code, 'invalid-evidence-input');
    const gate = await preflight(stray.dir, stray.attemptId, 'awaiting-review', ['--evidence', '{}']);
    assert.equal(gate.doc.report.invariant.code, 'evidence-stale');
    const illegalWithGoodEvidence = await preflight(stray.dir, stray.attemptId, 'accepted', ['--evidence', '{}']);
    assert.match(illegalWithGoodEvidence.doc.message, /Illegal transition verifying/);
    const callerResult = await preflight(stray.dir, stray.attemptId, 'accepted', ['--evidence', JSON.stringify({ verification: [] })]);
    assert.match(callerResult.doc.message, /Illegal transition/);
  } finally {
    cleanup(stray.dir);
  }
});

test('HALT is reported and stops the recovery without blocking the check', async () => {
  fs.writeFileSync(path.join(review.dir, 'HALT'), 'stop\n');
  try {
    const result = await preflight(review.dir, review.attemptId, 'rejected', ['--evidence-file', goodFile()]);
    assert.equal(result.code, 1);
    assert.equal(result.doc.halted, true);
    assert.equal(result.doc.ok, false);
    assert.equal(result.doc.report.invariant.code, 'halted');
    const real = await transition(review.dir, review.attemptId, 'rejected', ['--evidence-file', goodFile()]);
    assert.notEqual(real.code, 0);
    assert.equal(getAttempt(review.dir, review.attemptId).state, 'awaiting-review');
  } finally {
    fs.rmSync(path.join(review.dir, 'HALT'));
  }
});

test('an active lockout is reported and offers no transition', async () => {
  await step(review.dir, ['lockout', 'create', '--agent', 'engineer-1', '--reviewer', 'reviewer-1', '--reason', 'test']);
  try {
    const result = await preflight(review.dir, review.attemptId, 'rejected', ['--evidence', 'bad']);
    assert.equal(result.doc.lockoutActive, true);
    assert.equal(result.doc.report.invariant.code, 'invalid-evidence-input');
    assert.equal(result.doc.report.recovery.supported, false);
  } finally {
    const id = fs.readdirSync(path.join(review.dir, '.factory/orchestration/lockouts'))[0];
    await step(review.dir, ['lockout', 'resolve', id, '--resolver', 'reviewer-2', '--reason', 'test over']);
  }
});

test('the retry cap is reported without writing the count', async () => {
  const fresh = await transitionFixture();
  try {
    await toAwaitingReview(fresh.dir, fresh.attemptId);
    const file = attemptPath(fresh.dir, fresh.attemptId);
    const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
    attempt.evidence.retryCounts = { [retryKey('review-rejection')]: 3 };
    fs.writeFileSync(file, JSON.stringify(attempt, null, 2));
    const before = attemptBytes(fresh.dir, fresh.attemptId);
    const evidence = writeEvidenceFile(GOOD);
    tempDirs.push(evidence.dir);
    const result = await preflight(fresh.dir, fresh.attemptId, 'rejected', ['--evidence-file', evidence.file]);
    assert.equal(result.doc.ok, false);
    assert.equal(result.doc.message, 'retry-cap: review rejection refused');
    assert.equal(result.doc.report.invariant.code, 'review-rejection-cap');
    assert.equal(result.doc.report.retry, 'never');
    assert.equal(attemptBytes(fresh.dir, fresh.attemptId), before);
    const refused = await transition(fresh.dir, fresh.attemptId, 'rejected', ['--evidence-file', evidence.file]);
    assert.equal(refused.code, 1);
    assert.equal(refused.doc.blocked.invariant.code, 'review-rejection-cap');
    assert.equal(getAttempt(fresh.dir, fresh.attemptId).evidence.retryCounts[retryKey('review-rejection')], 4);
  } finally {
    cleanup(fresh.dir);
  }
});

test('missing arguments print the usage without changing operational state', async () => {
  const before = factoryTreeDigest(review.dir, { excludeEventLog: true });
  const result = await idefactory(review.dir, ['attempt', 'preflight', review.attemptId]);
  assert.equal(result.code, 1);
  assert.match(result.err, /Usage: idefactory attempt preflight <attemptId> <state>/);
  assert.equal(factoryTreeDigest(review.dir, { excludeEventLog: true }), before);
});

test('help describes the command, its effects, and its output', async () => {
  const doc = JSON.parse((await idefactory(review.dir, ['help', 'attempt', 'preflight', '--json'])).out);
  assert.equal(doc.effects, 'read-only');
  assert.deepEqual(doc.flags.map((flag) => flag.name).sort(), ['evidence', 'evidence-file', 'json', 'path']);
  assert.match(JSON.stringify(doc), /writes no file/);
  const transitionHelp = (await idefactory(review.dir, ['help', 'attempt', 'transition'])).out;
  assert.match(transitionHelp, /attempt preflight/);
});

test('the preflight is classified read-only, so it never takes the writer lease', () => {
  assert.equal(isReadOnlyCommand('attempt preflight'), true);
  assert.equal(isMutatingCommand('attempt preflight'), false);
  assert.equal(cliCommandKey('attempt', ['preflight', 'x', 'rejected'], {}), 'attempt preflight');
});
