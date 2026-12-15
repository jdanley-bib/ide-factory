import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, getAttempt, rejectionIntegrityCause, workItemRejectionCount } from '../src/lib/attempt.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { AUTHORITY, gateForEvent } from '../src/lib/authority.mjs';
import { createLockout, hasActiveLockout, resolveLockout } from '../src/lib/govern.mjs';
import { computeMetrics, loadInsightRecords } from '../src/lib/insights.mjs';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { getWorkItem, updateWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, seedChange, writeJson } from './factory-project.mjs';
import { FINALIZED_STEPS, at, attemptRecord, writeAttempts, writeEventLog } from './insights-fixtures.mjs';

const TASK = [
  '- [ ] 1.1 Add parser',
  '  factory:',
  '    kind: general',
  '    checks: [unit]',
  '    verificationProfile: cli',
  '    roles: [engineer, reviewer, scribe]',
  '',
].join('\n');

const IMPLEMENTER = 'bc-engineer-1';
const REVIEWER = 'reviewer-2';
const OTHER = 'reviewer-3';

const FINDINGS = [
  { id: 'F2', location: 'src/parse.mjs:40', severity: 'minor', evidence: 'src/parse.mjs:40', requiredChange: 'Rename the helper' },
  { id: 'F1', location: 'src/parse.mjs:12', severity: 'blocker', evidence: 'check unit record', requiredChange: 'Handle the empty input' },
];

function ok(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result;
}

function setUnit(dir, script) {
  writeJson(dir, '.factory/checks.json', { schemaVersion: 1, checks: { unit: nodeCheck(script) } });
}

function ignoreRunState(dir) {
  const lines = [
    '.factory/attempts/*', '!.factory/attempts/.gitkeep', '.factory/work/', '.factory/ledger.jsonl',
    '.factory/orchestration/*', '!.factory/orchestration/.gitkeep', '.factory/approvals/*', '!.factory/approvals/.gitkeep',
    '.factory/observability/', '.factory/runs/', '.factory/upgrade/',
  ];
  fs.writeFileSync(path.join(dir, '.gitignore'), `${lines.join('\n')}\n`);
}

async function seed(dir) {
  setUnit(dir, 'process.exit(1)');
  await seedChange(dir, { tasks: TASK, checks: { unit: nodeCheck('process.exit(1)') } });
  ignoreRunState(dir);
  commitAll(dir);
}

async function startAttempt(dir) {
  return JSON.parse(ok(await idefactory(dir, ['attempt', 'start', 'demo', '1.1'])).out).id;
}

async function transition(dir, attemptId, state, evidence = {}) {
  return idefactory(dir, ['attempt', 'transition', attemptId, state, '--evidence', JSON.stringify(evidence)]);
}

let cycle = 0;

async function reachReview(dir, attemptId) {
  cycle += 1;
  setUnit(dir, `process.exit(1); /* ${cycle} */`);
  commitAll(dir);
  ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit', '--red']));
  ok(await transition(dir, attemptId, 'implementing', { implementerId: IMPLEMENTER }));
  ok(await transition(dir, attemptId, 'red-confirmed'));
  setUnit(dir, `process.exit(0); /* ${cycle} */`);
  commitAll(dir);
  ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']));
  ok(await transition(dir, attemptId, 'verifying'));
  ok(await transition(dir, attemptId, 'awaiting-review'));
}

function currentAttemptId(dir) {
  return getWorkItem(dir, 'demo', '1.1').attemptId;
}

function reject(dir, attemptId, extra = {}) {
  return transition(dir, attemptId, 'rejected', {
    reviewerId: REVIEWER, verdict: 'REJECT', notes: 'needs work', ...extra,
  });
}

function lockoutRecords(dir) {
  const root = path.join(dir, '.factory/orchestration/lockouts');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).map((name) => JSON.parse(fs.readFileSync(path.join(root, name, 'created.json'), 'utf8')));
}

async function rejectFourTimes(dir) {
  let attemptId = await startAttempt(dir);
  for (let round = 1; round <= 3; round += 1) {
    await reachReview(dir, attemptId);
    ok(await reject(dir, attemptId, { findings: FINDINGS }));
    const next = currentAttemptId(dir);
    assert.notEqual(next, attemptId);
    attemptId = next;
  }
  await reachReview(dir, attemptId);
  return attemptId;
}

test('a rejection below the cap opens the next attempt with the findings and needs no lockout', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const rejectedId = await startAttempt(dir);
    await reachReview(dir, rejectedId);

    const result = ok(await reject(dir, rejectedId, { findings: FINDINGS }));
    assert.equal(getAttempt(dir, rejectedId).state, 'rejected');
    assert.deepEqual(getAttempt(dir, rejectedId).evidence.review.findings, FINDINGS);
    assert.equal(hasActiveLockout(dir), false);

    const nextId = currentAttemptId(dir);
    assert.notEqual(nextId, rejectedId);
    assert.equal(getAttempt(dir, nextId).state, 'assigned');
    assert.equal(JSON.parse(result.out).nextAttempt.id, nextId);

    const history = getWorkItem(dir, 'demo', '1.1').attemptHistory.find((entry) => entry.attemptId === nextId);
    assert.equal(history.cause, 'after-rejection');
    assert.equal(history.previousAttemptId, rejectedId);

    const run = await idefactory(dir, ['run', '--change', 'demo']);
    assert.equal(run.code, 2, run.err + run.out);
    assert.match(run.out, /^Role: engineer$/m);

    const packet = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'engineer');
    assert.match(packet, /Prior rejections/);
    for (const finding of FINDINGS) {
      assert.ok(packet.includes(finding.id), `packet lists ${finding.id}`);
      assert.ok(packet.includes(finding.requiredChange), `packet lists ${finding.requiredChange}`);
    }
    assert.ok(packet.indexOf('F1') < packet.indexOf('F2'), 'blocker is listed before minor');
    assert.ok(packet.includes(rejectedId));
    assert.doesNotMatch(renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'reviewer'), /Prior rejections/);

    const events = readControlEvents(dir).filter((event) => event.type === 'attempt.corrective-opened');
    assert.equal(events.length, 1);
    assert.equal(events[0].attemptId, nextId);
    assert.equal(events[0].previousAttemptId, rejectedId);
    assert.equal(JSON.stringify(events[0]).includes('Handle the empty input'), false);
  } finally {
    cleanup(dir);
  }
});

test('the fourth rejection of a work item is recorded, locks out with retry-cap, and opens no attempt', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const fourthId = await rejectFourTimes(dir);

    const result = ok(await reject(dir, fourthId, { findings: FINDINGS }));
    assert.equal(getAttempt(dir, fourthId).state, 'rejected');
    assert.deepEqual(getAttempt(dir, fourthId).evidence.review.findings, FINDINGS);
    assert.equal(currentAttemptId(dir), fourthId);

    const lockouts = lockoutRecords(dir);
    assert.equal(lockouts.length, 1);
    assert.equal(lockouts[0].cause, 'retry-cap');
    assert.equal(lockouts[0].agent, IMPLEMENTER);
    assert.equal(hasActiveLockout(dir), true);
    assert.equal(JSON.parse(result.out).lockout.cause, 'retry-cap');

    const run = await idefactory(dir, ['run', '--change', 'demo', '--json']);
    assert.notEqual(run.code, 0, run.out);
    const stop = JSON.parse(run.out);
    assert.equal(stop.stopReason, 'lockout');
    assert.equal(stop.blocked.invariant.code, 'reviewer-lockout');
    assert.equal(stop.blocked.actor, 'human');
    assert.equal(stop.blocked.level, 'human');
    assert.ok(stop.blocked.recovery.options.find((option) => option.id === 'resolve-capped-lockout').supported);
    assert.equal(stop.blocked.recovery.options.find((option) => option.id === 'resolve-lockout').supported, false);
  } finally {
    cleanup(dir);
  }
});

test('a rejection of a fifth attempt after the cap lockout is resolved locks out again', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const fourthId = await rejectFourTimes(dir);
    ok(await reject(dir, fourthId));
    const [lockout] = fs.readdirSync(path.join(dir, '.factory/orchestration/lockouts'));
    ok(await idefactory(dir, ['lockout', 'resolve', lockout, '--resolver', OTHER, '--reason', 'person reviewed the findings']));
    assert.equal(hasActiveLockout(dir), false);

    const fifthId = await startAttempt(dir);
    assert.notEqual(fifthId, fourthId);
    await reachReview(dir, fifthId);
    ok(await reject(dir, fifthId));
    assert.equal(currentAttemptId(dir), fifthId);
    assert.equal(lockoutRecords(dir).filter((record) => record.cause === 'retry-cap').length, 2);
    assert.equal(hasActiveLockout(dir), true);
  } finally {
    cleanup(dir);
  }
});

test('a reviewer identity equal to the implementer writes an identity-conflict lockout and opens no attempt', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    ok(await reject(dir, attemptId, { reviewerId: IMPLEMENTER, findings: FINDINGS }));
    assert.equal(getAttempt(dir, attemptId).state, 'rejected');
    assert.equal(currentAttemptId(dir), attemptId);
    const lockouts = lockoutRecords(dir);
    assert.equal(lockouts.length, 1);
    assert.equal(lockouts[0].cause, 'identity-conflict');
    assert.equal(lockouts[0].agent, IMPLEMENTER);
  } finally {
    cleanup(dir);
  }
});

test('a rejection of an attempt whose record names another attempt writes an untrusted-evidence lockout', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    const file = attemptPath(dir, attemptId);
    const attempt = getAttempt(dir, attemptId);
    attempt.evidence.verification = attempt.evidence.verification.map((record) => ({ ...record, attemptId: 'someone-elses-attempt' }));
    fs.writeFileSync(file, JSON.stringify(attempt, null, 2));

    ok(await reject(dir, attemptId));
    assert.equal(getAttempt(dir, attemptId).state, 'rejected');
    assert.equal(currentAttemptId(dir), attemptId);
    assert.deepEqual(lockoutRecords(dir).map((record) => record.cause), ['untrusted-evidence']);
  } finally {
    cleanup(dir);
  }
});

test('insights reports lockouts per completed item and corrective attempts', () => {
  const dir = tempProject();
  try {
    writeAttempts(dir, [1, 2, 3, 4].map((n) => attemptRecord({
      id: `done-${n}`, taskId: `1.${n}`, steps: FINALIZED_STEPS(5),
    })));
    writeEventLog(dir, [
      { type: 'lockout.created', time: at(20) },
      { type: 'lockout.created', time: at(21), cause: 'retry-cap' },
      { type: 'attempt.corrective-opened', time: at(22) },
      { type: 'attempt.corrective-opened', time: at(23) },
      { type: 'attempt.corrective-opened', time: at(24) },
    ]);
    const { friction } = computeMetrics(loadInsightRecords(dir));
    assert.deepEqual(friction.lockoutsPerCompletedItem, { lockouts: 2, completedItems: 4, perItem: 0.5 });
    assert.equal(friction.correctiveAttempts, 3);
  } finally {
    cleanup(dir);
  }
});

test('insights gives no per-item value when nothing was completed', () => {
  const dir = tempProject();
  try {
    writeEventLog(dir, [{ type: 'lockout.created', time: at(20) }]);
    const { friction } = computeMetrics(loadInsightRecords(dir));
    assert.deepEqual(friction.lockoutsPerCompletedItem, { lockouts: 1, completedItems: 0, perItem: null });
  } finally {
    cleanup(dir);
  }
});

test('a notes-only rejection is stored as before and still opens the next attempt', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    ok(await reject(dir, attemptId, { notes: 'plain notes' }));
    assert.equal(getAttempt(dir, attemptId).evidence.review.notes, 'plain notes');
    assert.equal(getAttempt(dir, attemptId).evidence.review.findings, undefined);
    assert.notEqual(currentAttemptId(dir), attemptId);
    assert.equal(hasActiveLockout(dir), false);
  } finally {
    cleanup(dir);
  }
});

test('a manual lockout still blocks run and complete after a rejection', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    ok(await reject(dir, attemptId));
    ok(await idefactory(dir, ['lockout', 'create', '--agent', IMPLEMENTER, '--reviewer', REVIEWER, '--reason', 'person decided']));
    assert.equal(lockoutRecords(dir)[0].cause, undefined);
    const run = await idefactory(dir, ['run', '--change', 'demo']);
    assert.notEqual(run.code, 0);
    assert.match(run.out + run.err, /lockout/i);
  } finally {
    cleanup(dir);
  }
});

test('complete still fails when one identity implemented and reviewed a corrective attempt', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const first = await startAttempt(dir);
    await reachReview(dir, first);
    ok(await reject(dir, first));
    if (currentAttemptId(dir) === first) await startAttempt(dir);
    const second = currentAttemptId(dir);
    assert.notEqual(second, first);
    await reachReview(dir, second);
    ok(await transition(dir, second, 'accepted', { reviewerId: IMPLEMENTER, verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine' }));
    const done = await idefactory(dir, ['complete', 'demo', '1.1', '--attempt', second]);
    assert.notEqual(done.code, 0);
    assert.match(done.err, /reviewer|differ|distinct/i);
    assert.notEqual(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('the work item rejection count counts rejected attempts of that item only', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init']));
    const root = path.join(dir, '.factory/attempts');
    fs.mkdirSync(root, { recursive: true });
    const put = (id, change, taskId, state) => fs.writeFileSync(path.join(root, `${id}.json`), JSON.stringify({ id, change, taskId, state }));
    put('a1', 'demo', '1.1', 'rejected');
    put('a2', 'demo', '1.1', 'rejected');
    put('a3', 'demo', '1.1', 'rejected');
    put('a4', 'demo', '1.1', 'abandoned');
    put('a5', 'demo', '1.2', 'rejected');
    put('a6', 'other', '1.1', 'rejected');
    put('a7', 'demo', '1.1', 'awaiting-review');
    fs.writeFileSync(path.join(root, 'broken.json'), '{');
    assert.equal(workItemRejectionCount(dir, 'demo', '1.1'), 3);
    assert.equal(workItemRejectionCount(dir, 'demo', '1.2'), 1);
    assert.equal(workItemRejectionCount(dir, 'demo', '9.9'), 0);
  } finally {
    cleanup(dir);
  }
});

test('the integrity check flags an equal identity and an untrusted record, not failing or stale ones', () => {
  const record = (extra = {}) => ({ kind: 'unit', exitCode: 0, issuer: 'cli', attemptId: 'a1', passed: true, ...extra });
  const attemptWith = (verification, extra = {}) => ({ id: 'a1', implementerId: 'eng-1', evidence: { verification }, ...extra });
  assert.equal(rejectionIntegrityCause(attemptWith([record()]), 'rev-1'), null);
  assert.equal(rejectionIntegrityCause(attemptWith([record({ exitCode: 1, passed: false })]), 'rev-1'), null);
  assert.equal(rejectionIntegrityCause(attemptWith([record({ sourceRevision: 'old' })]), 'rev-1'), null);
  assert.equal(rejectionIntegrityCause(attemptWith([]), 'rev-1'), null);
  assert.equal(rejectionIntegrityCause(attemptWith([], { implementerId: null }), 'rev-1'), null);
  assert.equal(rejectionIntegrityCause(attemptWith([record()]), 'eng-1').cause, 'identity-conflict');
  assert.equal(rejectionIntegrityCause(attemptWith([record({ attemptId: 'other' })]), 'rev-1').cause, 'untrusted-evidence');
  assert.equal(rejectionIntegrityCause(attemptWith([record({ issuer: 'agent' })]), 'rev-1').cause, 'untrusted-evidence');
  assert.equal(rejectionIntegrityCause(attemptWith([record({ exitCode: undefined })]), 'rev-1').cause, 'untrusted-evidence');
  assert.equal(rejectionIntegrityCause(attemptWith(['not a record']), 'rev-1').cause, 'untrusted-evidence');
});

test('a rejection that cannot open the next attempt stays recorded and the manual start still works', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    updateWorkItem(dir, 'demo', '1.1', { hold: { kind: 'deferred' } });
    const result = ok(await reject(dir, attemptId, { findings: FINDINGS }));
    const printed = JSON.parse(result.out);
    assert.equal(printed.state, 'rejected');
    assert.equal(printed.nextAttempt, undefined);
    assert.ok(printed.nextAttemptFailed.code);
    assert.match(printed.nextAttemptFailed.message, /deferred/);
    assert.equal(currentAttemptId(dir), attemptId);
    assert.equal(hasActiveLockout(dir), false);
    assert.equal(readControlEvents(dir).filter((event) => event.type === 'attempt.corrective-opened').length, 0);

    updateWorkItem(dir, 'demo', '1.1', { hold: null });
    const nextId = await startAttempt(dir);
    assert.notEqual(nextId, attemptId);
    assert.equal(getWorkItem(dir, 'demo', '1.1').attemptHistory.find((entry) => entry.attemptId === nextId).cause, 'after-rejection');
  } finally {
    cleanup(dir);
  }
});

test('an active lockout stops the automation and a second lockout is not written', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    ok(await idefactory(dir, ['lockout', 'create', '--agent', IMPLEMENTER, '--reviewer', REVIEWER, '--reason', 'person decided']));
    const printed = JSON.parse(ok(await reject(dir, attemptId, { reviewerId: IMPLEMENTER })).out);
    assert.equal(printed.state, 'rejected');
    assert.equal(printed.nextAttempt, undefined);
    assert.equal(printed.lockout, undefined);
    assert.equal(currentAttemptId(dir), attemptId);
    assert.equal(lockoutRecords(dir).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('a rejection passed as an evidence file prints the opened attempt the same way', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    const file = path.join(tempProject(), 'evidence.json');
    fs.writeFileSync(file, JSON.stringify({ reviewerId: REVIEWER, verdict: 'REJECT', findings: FINDINGS }));
    const printed = JSON.parse(ok(await idefactory(dir, ['attempt', 'transition', attemptId, 'rejected', '--evidence-file', file])).out);
    assert.equal(printed.nextAttempt.id, currentAttemptId(dir));
    assert.equal(printed.nextAttempt.state, 'assigned');
    assert.deepEqual(getAttempt(dir, attemptId).evidence.review.findings, FINDINGS);
    cleanup(path.dirname(file));
  } finally {
    cleanup(dir);
  }
});

test('a manual lockout record has no cause, an unknown cause is refused, and the cause reaches the events', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init']));
    const manual = createLockout(dir, { agent: IMPLEMENTER, reviewer: REVIEWER, reason: 'by hand' });
    const manualRecord = JSON.parse(fs.readFileSync(manual.createdPath, 'utf8'));
    assert.deepEqual(Object.keys(manualRecord).sort(), ['agent', 'createdAt', 'id', 'reason', 'reviewer', 'schemaVersion']);
    assert.throws(() => createLockout(dir, { agent: IMPLEMENTER, reviewer: REVIEWER, reason: 'x', cause: 'because' }), /cause must be one of/);
    const capped = createLockout(dir, { agent: IMPLEMENTER, reviewer: REVIEWER, reason: 'cap', cause: 'retry-cap' });
    assert.equal(JSON.parse(fs.readFileSync(capped.createdPath, 'utf8')).cause, 'retry-cap');

    resolveLockout(dir, manual.id, { resolver: OTHER, reason: 'fine' });
    assert.equal(hasActiveLockout(dir), true);
    resolveLockout(dir, capped.id, { resolver: OTHER, reason: 'a person decided' });
    assert.equal(hasActiveLockout(dir), false);

    const events = readControlEvents(dir);
    assert.equal(events.find((event) => event.type === 'lockout.created' && event.id === manual.id).cause, undefined);
    assert.equal(events.find((event) => event.type === 'lockout.created' && event.id === capped.id).cause, 'retry-cap');
    assert.equal(gateForEvent(events.find((event) => event.type === 'lockout.resolved' && event.id === manual.id)), 'resolve-lockout');
    assert.equal(gateForEvent(events.find((event) => event.type === 'lockout.resolved' && event.id === capped.id)), 'resolve-capped-lockout');
  } finally {
    cleanup(dir);
  }
});

test('the gate levels of the two lockout resolutions differ', () => {
  assert.equal(AUTHORITY['resolve-capped-lockout'].level, 'human');
  assert.equal(AUTHORITY['resolve-capped-lockout'].enforcement, 'none');
  assert.equal(AUTHORITY['resolve-lockout'].level, 'independent');
  assert.equal(AUTHORITY['resolve-lockout'].enforcement, 'identity');
});

test('an integrity lockout and a manual lockout keep the independent resolve option', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    await reachReview(dir, attemptId);
    ok(await reject(dir, attemptId, { reviewerId: IMPLEMENTER }));
    const stop = JSON.parse((await idefactory(dir, ['run', '--change', 'demo', '--json'])).out);
    assert.equal(stop.blocked.invariant.code, 'reviewer-lockout');
    assert.equal(stop.blocked.actor, 'independent-agent');
    const options = stop.blocked.recovery.options;
    assert.equal(options.find((option) => option.id === 'resolve-lockout').supported, true);
    assert.equal(options.find((option) => option.id === 'resolve-capped-lockout').supported, false);
  } finally {
    cleanup(dir);
  }
});
