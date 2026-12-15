import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { insightsReport, renderInsightsText } from '../src/lib/insights.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
}

async function prepareAwaitingReview(dir) {
  git(dir, ['init']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test']);
  await idefactory(dir, ['init', '--tools', 'cursor', '--yes']);
  const changeDir = path.join(dir, 'openspec', 'changes', 'value-check');
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'proposal.md'), '# Value check\n\n## Why\nDeliver outcome.\n');
  fs.writeFileSync(
    path.join(changeDir, 'tasks.md'),
    '- [ ] 1.1 Deliver slice outcome <!-- factory: {"role":"engineer","checks":["unit"],"verificationProfile":"cli"} -->\n',
  );
  await idefactory(dir, ['checks', 'add', 'unit', '--argv', process.execPath, '-e', 'process.exit(0)']);
  await idefactory(dir, ['checks', 'add', 'build', '--argv', process.execPath, '-e', 'process.exit(0)']);
  const synced = await idefactory(dir, ['sync-tasks', 'value-check']);
  assert.equal(synced.code, 0, synced.err + synced.out);
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'init']);

  const started = await idefactory(dir, ['attempt', 'start', 'value-check', '1.1']);
  assert.equal(started.code, 0, started.err);
  const attempt = JSON.parse(started.out);
  assert.equal((await idefactory(dir, ['attempt', 'begin', attempt.id, '--by', 'engineer-1'])).code, 0);
  assert.equal((await idefactory(dir, ['attempt', 'ready', attempt.id])).code, 0);
  const v = await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'unit']);
  assert.equal(v.code, 0, v.err + v.out);
  const b = await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'build']);
  assert.equal(b.code, 0, b.err + b.out);
  const h = await idefactory(dir, ['attempt', 'handoff', attempt.id]);
  assert.equal(h.code, 0, h.err + h.out);
  return attempt.id;
}

test('reviewer acceptance requires outcome and proportionality, blocks not met, and requires notes for partly', async () => {
  const dir = tempProject();
  try {
    const attemptId = await prepareAwaitingReview(dir);

    const missingOutcome = await idefactory(dir, [
      'attempt', 'accept', attemptId, '--by', 'reviewer-1', '--proportionality', 'fine',
    ]);
    assert.notEqual(missingOutcome.code, 0);
    assert.match(missingOutcome.err + missingOutcome.out, /outcome/i);
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');

    const missingProp = await idefactory(dir, [
      'attempt', 'accept', attemptId, '--by', 'reviewer-1', '--outcome', 'met',
    ]);
    assert.notEqual(missingProp.code, 0);
    assert.match(missingProp.err + missingProp.out, /proportionality/i);
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');

    const invalidOutcome = await idefactory(dir, [
      'attempt', 'accept', attemptId, '--by', 'reviewer-1', '--outcome', 'partial', '--proportionality', 'fine',
    ]);
    assert.notEqual(invalidOutcome.code, 0);
    assert.match(invalidOutcome.err + invalidOutcome.out, /outcome/i);

    const notMet = await idefactory(dir, [
      'attempt', 'accept', attemptId, '--by', 'reviewer-1', '--outcome', 'not met', '--proportionality', 'fine',
    ]);
    assert.notEqual(notMet.code, 0);
    assert.match(notMet.err + notMet.out, /not met/i);
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');

    const partlyNoNote = await idefactory(dir, [
      'attempt', 'accept', attemptId, '--by', 'reviewer-1', '--outcome', 'partly', '--proportionality', 'insufficient',
    ]);
    assert.notEqual(partlyNoNote.code, 0);
    assert.match(partlyNoNote.err + partlyNoNote.out, /notes/i);
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');

    const partlyWithNote = await idefactory(dir, [
      'attempt', 'accept', attemptId,
      '--by', 'reviewer-1',
      '--outcome', 'partly',
      '--proportionality', 'insufficient',
      '--note', 'Core path works; follow-up slice handles edge case',
    ]);
    assert.equal(partlyWithNote.code, 0, partlyWithNote.err);
    const stored = getAttempt(dir, attemptId);
    assert.equal(stored.state, 'accepted');
    assert.equal(stored.evidence.review.outcome, 'partly');
    assert.equal(stored.evidence.review.proportionality, 'insufficient');
    assert.equal(stored.evidence.review.notes, 'Core path works; follow-up slice handles edge case');
  } finally {
    cleanup(dir);
  }
});

test('attempt reject optionally records outcome and proportionality', async () => {
  const dir = tempProject();
  try {
    const attemptId = await prepareAwaitingReview(dir);
    const rejected = await idefactory(dir, [
      'attempt', 'reject', attemptId,
      '--by', 'reviewer-1',
      '--outcome', 'not met',
      '--proportionality', 'excessive',
      '--note', 'Misses slice outcome and over-tests internals',
    ]);
    assert.equal(rejected.code, 0, rejected.err);
    const stored = getAttempt(dir, attemptId);
    assert.equal(stored.state, 'rejected');
    assert.equal(stored.evidence.review.outcome, 'not met');
    assert.equal(stored.evidence.review.proportionality, 'excessive');
  } finally {
    cleanup(dir);
  }
});

test('insights reports excessive proportionality share and ignores older attempts without the field', async () => {
  const dir = tempProject();
  try {
    await idefactory(dir, ['init', '--tools', 'cursor', '--yes']);
    const attemptsDir = path.join(dir, '.factory', 'attempts');
    fs.mkdirSync(attemptsDir, { recursive: true });
    const mkAttempt = (id, review) => ({
      id,
      change: 'metrics-demo',
      taskId: '1.1',
      state: 'finalized',
      createdAt: '2026-12-15T10:00:00.000Z',
      updatedAt: '2026-12-15T10:05:00.000Z',
      history: [
        { at: '2026-12-15T10:00:00.000Z', state: 'planned' },
        { at: '2026-12-15T10:05:00.000Z', state: 'finalized' },
      ],
      evidence: { review },
    });
    const records = [
      mkAttempt('att-1', { verdict: 'ACCEPT', outcome: 'met', proportionality: 'excessive' }),
      mkAttempt('att-2', { verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine' }),
      mkAttempt('att-3', { verdict: 'ACCEPT', outcome: 'partly', proportionality: 'fine' }),
      mkAttempt('att-4', { verdict: 'ACCEPT', outcome: 'met', proportionality: 'insufficient' }),
      mkAttempt('att-legacy', { verdict: 'ACCEPT' }),
    ];
    for (const rec of records) {
      fs.writeFileSync(path.join(attemptsDir, `${rec.id}.json`), JSON.stringify(rec, null, 2));
    }

    const report = insightsReport(dir);
    const { quality } = report.groups[0];
    assert.deepEqual(quality.excessiveProportionality, { count: 1, of: 4, share: 0.25 });
    assert.deepEqual(quality.proportionalityCounts, { fine: 2, excessive: 1, insufficient: 1 });
    assert.deepEqual(quality.outcomeCounts, { met: 3, partly: 1, 'not met': 0 });

    const text = renderInsightsText(report);
    assert.match(text, /excessive proportionality verdicts: 1 of 4 \(25%\)/);
  } finally {
    cleanup(dir);
  }
});

test('reviewer charters and factory-review skill include outcome, non-goals, and proportionality guidance', () => {
  const reviewerCharter = fs.readFileSync(
    path.join(repoRoot, 'templates/factory/agents/reviewer/charter.md'),
    'utf8',
  );
  const securityCharter = fs.readFileSync(
    path.join(repoRoot, 'templates/factory/agents/security-reviewer/charter.md'),
    'utf8',
  );
  const reviewSkill = fs.readFileSync(
    path.join(repoRoot, 'templates/skills/factory-review/SKILL.md'),
    'utf8',
  );
  assert.match(reviewerCharter, /slice outcome/i);
  assert.match(reviewerCharter, /non-goals/i);
  assert.match(reviewerCharter, /proportionality/i);
  assert.match(securityCharter, /slice outcome/i);
  assert.match(securityCharter, /non-goals/i);
  assert.match(reviewSkill, /slice outcome/i);
  assert.match(reviewSkill, /non-goals/i);
  assert.match(reviewSkill, /proportionality/i);
});
