import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ATTEMPT_STATES, TRANSITIONS, attemptPath } from '../src/lib/attempt.mjs';
import { buildBlockedReport } from '../src/lib/blocked-states.mjs';
import { cleanup } from './helpers.mjs';
import { preflight, step, toAwaitingReview, transitionFixture } from './transition-fixture.mjs';

const CODE = 'invalid-evidence-input';
let ctx;

before(async () => {
  ctx = await transitionFixture();
  await toAwaitingReview(ctx.dir, ctx.attemptId);
});

after(() => cleanup(ctx.dir));

function setState(state) {
  const file = attemptPath(ctx.dir, ctx.attemptId);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  attempt.state = state;
  fs.writeFileSync(file, JSON.stringify(attempt, null, 2));
}

function report(targetState, extra = {}) {
  return buildBlockedReport(ctx.dir, { code: CODE, attemptId: ctx.attemptId, targetState, ...extra });
}

const resolving = (doc) => doc.recovery.options.filter((option) => option.supported && option.resolves);

test('a reviewer verdict is an independent option', () => {
  setState('awaiting-review');
  for (const target of ['accepted', 'rejected']) {
    const doc = report(target);
    assert.equal(doc.retry, 'safe');
    assert.equal(doc.recovery.supported, true);
    const [first, ...rest] = resolving(doc);
    assert.equal(rest.length, 0);
    assert.equal(first.id, 'review-attempt');
    assert.equal(first.authority.level, 'independent');
    assert.equal(first.authority.enforcement, 'identity');
    assert.equal(first.actor, 'independent-agent');
    assert.equal(first.command, `idefactory attempt transition ${ctx.attemptId} ${target} --evidence-file <file>`);
    assert.equal(doc.actor, 'independent-agent');
    assert.equal(doc.level, 'independent');
    assert.equal(doc.targetState, target);
  }
});

test('the preflight option is listed, read-only, and does not resolve the stop', () => {
  setState('awaiting-review');
  const doc = report('rejected');
  const entry = doc.recovery.options.find((option) => option.id === 'preflight-transition');
  assert.equal(entry.supported, true);
  assert.equal(entry.resolves, false);
  assert.equal(entry.authority.level, 'agent');
  assert.equal(entry.command, `idefactory attempt preflight ${ctx.attemptId} rejected --evidence-file <file>`);
});

test('an implementer handoff is an agent option', () => {
  setState('verifying');
  const doc = report('awaiting-review');
  const [first] = resolving(doc);
  assert.equal(first.id, 'retry-with-evidence-file');
  assert.equal(first.authority.level, 'agent');
  assert.equal(first.actor, 'implementing-agent');
  assert.equal(doc.actor, 'implementing-agent');
  assert.equal(doc.level, 'agent');
  assert.equal(doc.recovery.options.find((option) => option.id === 'review-attempt').supported, false);
});

test('no option is supported once the state no longer allows the target', () => {
  for (const state of ['accepted', 'rejected', 'finalized']) {
    setState(state);
    const doc = report('rejected');
    assert.equal(doc.recovery.supported, false, state);
    assert.match(doc.recovery.message, /no supported recovery/);
    assert.equal(doc.actor, 'human');
    for (const option of doc.recovery.options) {
      assert.equal(option.supported, false);
      assert.equal('command' in option, false);
    }
  }
});

test('no option is supported without a target state', () => {
  setState('awaiting-review');
  const doc = report(undefined);
  assert.equal(doc.recovery.supported, false);
  assert.equal(doc.recovery.options.every((option) => !option.supported && !('command' in option)), true);
});

test('no transition is supported under HALT', () => {
  setState('awaiting-review');
  fs.writeFileSync(path.join(ctx.dir, 'HALT'), 'stop\n');
  try {
    const doc = report('rejected');
    assert.equal(doc.recovery.supported, false);
    assert.equal(doc.actor, 'human');
  } finally {
    fs.rmSync(path.join(ctx.dir, 'HALT'));
  }
  assert.equal(report('rejected').recovery.supported, true);
});

test('no transition is supported while a reviewer lockout is active', async () => {
  setState('awaiting-review');
  await step(ctx.dir, ['lockout', 'create', '--agent', 'engineer-1', '--reviewer', 'reviewer-1', '--reason', 'test']);
  const doc = report('rejected');
  assert.equal(doc.recovery.supported, false);
  assert.equal(doc.actor, 'human');
  const lockouts = path.join(ctx.dir, '.factory/orchestration/lockouts');
  const id = fs.readdirSync(lockouts)[0];
  await step(ctx.dir, ['lockout', 'resolve', id, '--resolver', 'reviewer-2', '--reason', 'test over']);
  assert.equal(report('rejected').recovery.supported, true);
});

test('the transition option agrees with the command in every attempt state and target', async () => {
  const targets = ['accepted', 'rejected', 'awaiting-review', 'verifying'];
  const seen = { allowed: 0, refused: 0 };
  for (const state of ATTEMPT_STATES) {
    setState(state);
    for (const target of targets) {
      const doc = report(target);
      const listed = doc.recovery.options.find((option) => option.id === (['accepted', 'rejected'].includes(target) ? 'review-attempt' : 'retry-with-evidence-file'));
      const advertised = doc.recovery.supported && listed.supported;
      const result = await preflight(ctx.dir, ctx.attemptId, target, ['--evidence', '{}']);
      const stateRefusal = /Illegal transition/.test(result.doc.message || '');
      assert.equal(advertised, !stateRefusal, `${state} to ${target}: table ${advertised}, command ${stateRefusal ? 'refuses the state' : 'accepts the state'}`);
      assert.equal(advertised, (TRANSITIONS[state] || []).includes(target));
      seen[advertised ? 'allowed' : 'refused'] += 1;
    }
  }
  assert.ok(seen.allowed > 0 && seen.refused > 0);
});
