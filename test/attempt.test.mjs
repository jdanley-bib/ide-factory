import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { BASIC_TASK, commitAll, git, seedChange } from './factory-project.mjs';

async function start(dir) {
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err + started.out);
  return JSON.parse(started.out).id;
}

test('starting an attempt in a git project records the commit as its start revision', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { tasks: BASIC_TASK });
    const head = commitAll(dir);
    const attempt = getAttempt(dir, await start(dir));
    assert.equal(attempt.startRevision, head);
    assert.equal(attempt.evidence.baseRev, null);
    assert.equal(git(dir, ['rev-parse', 'HEAD']), head);
  } finally {
    cleanup(dir);
  }
});

test('starting an attempt where git has no commit records a null start revision', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { tasks: BASIC_TASK });
    const attempt = getAttempt(dir, await start(dir));
    assert.equal(attempt.startRevision, null);
  } finally {
    cleanup(dir);
  }
});

const GOOD_FINDING = {
  id: 'F1', location: 'src/a.mjs:3', severity: 'major', evidence: 'src/a.mjs:3', requiredChange: 'Handle empty input',
};

async function attemptInReview(dir) {
  await seedChange(dir, { tasks: BASIC_TASK });
  const attemptId = await start(dir);
  const file = attemptPath(dir, attemptId);
  const attempt = getAttempt(dir, attemptId);
  attempt.state = 'awaiting-review';
  attempt.implementerId = 'engineer-1';
  fs.writeFileSync(file, JSON.stringify(attempt, null, 2));
  return { attemptId, file };
}

function rejectWith(dir, attemptId, findings, extra = {}) {
  return idefactory(dir, [
    'attempt', 'transition', attemptId, 'rejected', '--evidence',
    JSON.stringify({ reviewerId: 'reviewer-1', verdict: 'REJECT', findings, ...extra }),
  ]);
}

test('valid findings are stored unchanged under the review verdict', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await attemptInReview(dir);
    const second = { ...GOOD_FINDING, id: 'F2.a-b_c', severity: 'blocker' };
    const result = await rejectWith(dir, attemptId, [GOOD_FINDING, second], { notes: 'see findings' });
    assert.equal(result.code, 0, result.err + result.out);
    const stored = getAttempt(dir, attemptId).evidence.review;
    assert.deepEqual(stored.findings, [GOOD_FINDING, second]);
    assert.equal(stored.notes, 'see findings');
  } finally {
    cleanup(dir);
  }
});

test('an invalid finding is refused and leaves the attempt file untouched', async () => {
  const dir = tempProject();
  try {
    const { attemptId, file } = await attemptInReview(dir);
    const before = fs.readFileSync(file, 'utf8');
    const cases = [
      [[{ ...GOOD_FINDING, requiredChange: undefined }], /finding 1 field "requiredChange"/],
      [[{ ...GOOD_FINDING, location: '  ' }], /finding 1 field "location"/],
      [[{ ...GOOD_FINDING, extra: 'x' }], /unsupported field "extra"/],
      [[{ ...GOOD_FINDING, severity: 'high' }], /field "severity" must be one of blocker, major, minor/],
      [[GOOD_FINDING, GOOD_FINDING], /finding 2 field "id" repeats "F1"/],
      [[{ ...GOOD_FINDING, id: 'bad id' }], /field "id" may use only/],
      [[{ ...GOOD_FINDING, id: 'x'.repeat(33) }], /field "id" is longer than 32/],
      [[{ ...GOOD_FINDING, requiredChange: 'x'.repeat(1001) }], /field "requiredChange" is longer than 1000/],
      [['text'], /finding 1 must be an object/],
      ['F1', /"findings" must be an array/],
      [Array.from({ length: 51 }, (_, index) => ({ ...GOOD_FINDING, id: `F${index}` })), /at most 50/],
    ];
    for (const [findings, pattern] of cases) {
      const result = await rejectWith(dir, attemptId, findings);
      assert.notEqual(result.code, 0, JSON.stringify(findings));
      assert.match(result.err, pattern);
      assert.equal(fs.readFileSync(file, 'utf8'), before);
    }
  } finally {
    cleanup(dir);
  }
});

test('findings are refused on any transition other than rejected', async () => {
  const dir = tempProject();
  try {
    const { attemptId, file } = await attemptInReview(dir);
    const before = fs.readFileSync(file, 'utf8');
    const result = await idefactory(dir, [
      'attempt', 'transition', attemptId, 'accepted', '--evidence',
      JSON.stringify({ reviewerId: 'reviewer-1', verdict: 'ACCEPT', findings: [GOOD_FINDING] }),
    ]);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /"findings" is accepted only when moving to rejected/);
    assert.equal(fs.readFileSync(file, 'utf8'), before);
  } finally {
    cleanup(dir);
  }
});

test('a rejection with notes and no findings stores no findings', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await attemptInReview(dir);
    const result = await idefactory(dir, [
      'attempt', 'transition', attemptId, 'rejected', '--evidence',
      JSON.stringify({ reviewerId: 'reviewer-1', notes: 'plain' }),
    ]);
    assert.equal(result.code, 0, result.err);
    assert.equal(getAttempt(dir, attemptId).evidence.review.notes, 'plain');
    assert.equal('findings' in getAttempt(dir, attemptId).evidence.review, false);
  } finally {
    cleanup(dir);
  }
});

test('a security rejection stores findings under the security verdict', async () => {
  const dir = tempProject();
  try {
    const { attemptId, file } = await attemptInReview(dir);
    const attempt = getAttempt(dir, attemptId);
    attempt.state = 'security-checking';
    fs.writeFileSync(file, JSON.stringify(attempt, null, 2));
    const result = await idefactory(dir, [
      'attempt', 'transition', attemptId, 'rejected', '--evidence',
      JSON.stringify({ securityReviewerId: 'sec-1', verdict: 'REJECT', findings: [GOOD_FINDING] }),
    ]);
    assert.equal(result.code, 0, result.err + result.out);
    assert.deepEqual(getAttempt(dir, attemptId).evidence.securityReview.findings, [GOOD_FINDING]);
  } finally {
    cleanup(dir);
  }
});
