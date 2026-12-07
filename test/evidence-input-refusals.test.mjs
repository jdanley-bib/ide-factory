import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { buildAutonomyReport, classifyStop } from '../src/lib/autonomy.mjs';
import { BLOCKED_TABLE, resolveClearedRecords } from '../src/lib/blocked-states.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { insightsReport } from '../src/lib/insights.mjs';
import { cleanup } from './helpers.mjs';
import {
  attemptBytes,
  evidenceDir,
  stopEvents,
  toAwaitingReview,
  transition,
  transitionFixture,
  writeEvidenceFile,
} from './transition-fixture.mjs';

const CODE = 'invalid-evidence-input';
let ctx;
const tempDirs = [];

before(async () => {
  ctx = await transitionFixture();
  await toAwaitingReview(ctx.dir, ctx.attemptId);
});

after(() => {
  cleanup(ctx.dir);
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

function evidenceFile(content) {
  const made = writeEvidenceFile(null, { bytes: content });
  tempDirs.push(made.dir);
  return made.file;
}

const GOOD = { reviewerId: 'reviewer-1', verdict: 'REJECT', notes: 'no' };

const CASES = [
  { label: 'malformed inline JSON', state: 'rejected', args: () => ['--evidence', '{"reviewerId": '], message: /Invalid --evidence JSON.*--evidence-file/ },
  { label: 'quotes removed by the shell', state: 'rejected', args: () => ['--evidence', '{reviewerId:alice,verdict:REJECT}'], message: /Invalid --evidence JSON/ },
  { label: 'inline JSON that is a bare word', state: 'rejected', args: () => ['--evidence', 'REJECT'], message: /Invalid --evidence JSON/ },
  { label: 'evidence file holding an array', state: 'rejected', args: () => ['--evidence-file', evidenceFile('[1,2]')], message: /must hold a JSON object/ },
  { label: 'evidence file that is not JSON', state: 'rejected', args: () => ['--evidence-file', evidenceFile('{not json')], message: /is not valid JSON/ },
  { label: 'empty evidence file', state: 'rejected', args: () => ['--evidence-file', evidenceFile('')], message: /evidence file is empty/ },
  { label: 'missing evidence file', state: 'rejected', args: () => ['--evidence-file', path.join(evidenceDir(), 'none.json')], message: /evidence file not found/ },
  { label: 'directory as evidence file', state: 'rejected', args: () => ['--evidence-file', evidenceDir()], message: /evidence file is a directory/ },
  { label: 'inline JSON passed as the file value', state: 'rejected', args: () => ['--evidence-file', '{"reviewerId":"a"}'], message: /evidence file not found/ },
  { label: 'evidence flag without a value', state: 'rejected', args: () => ['--evidence'], message: /Usage: idefactory attempt transition/ },
  { label: 'both sources', state: 'rejected', args: () => ['--evidence', '{}', '--evidence-file', evidenceFile('{}')], message: /only one of --evidence and --evidence-file/ },
  {
    label: 'evidence file inside the worktree',
    state: 'rejected',
    args: () => {
      const file = path.join(ctx.dir, 'evidence-inside.json');
      fs.writeFileSync(file, JSON.stringify(GOOD));
      return ['--evidence-file', file];
    },
    message: /would leave the worktree dirty/,
    after: () => fs.rmSync(path.join(ctx.dir, 'evidence-inside.json'), { force: true }),
  },
  { label: 'unsupported key', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, bogus: 1 })], message: /unsupported evidence key "bogus"/ },
  { label: 'review key', state: 'rejected', args: () => ['--evidence', JSON.stringify({ review: 'text' })], message: /unsupported evidence key "review"/ },
  { label: 'wrong type', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, notes: 5 })], message: /evidence key "notes" must be a string/ },
  { label: 'array of the wrong type', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, changedFiles: 'a' })], message: /must be an array of strings/ },
  { label: 'invalid identity', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, reviewerId: 'has space' })], message: /is not a valid identity/ },
  { label: 'verdict that contradicts the transition', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, verdict: 'ACCEPT' })], message: /conflicts with the rejected transition/ },
  { label: 'caller-supplied verification', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, verification: [] })], message: /rejects caller-supplied verification check results/ },
  { label: 'caller-supplied red', state: 'rejected', args: () => ['--evidence', JSON.stringify({ ...GOOD, red: {} })], message: /rejects caller-supplied red check results/ },
  { label: 'rejection without a reviewer', state: 'rejected', args: () => ['--evidence', JSON.stringify({ notes: 'no' })], message: /rejected requires evidence\.reviewerId/ },
  { label: 'acceptance without a reviewer', state: 'accepted', args: () => ['--evidence', JSON.stringify({ verdict: 'ACCEPT' })], message: /accepted requires evidence\.reviewerId/ },
];

for (const item of CASES) {
  test(`${item.label} is classified invalid-evidence-input and changes nothing`, async () => {
    const args = item.args();
    const before = attemptBytes(ctx.dir, ctx.attemptId);
    const refused = await transition(ctx.dir, ctx.attemptId, item.state, args);
    item.after?.();
    assert.equal(refused.code, 1, refused.err + refused.out);
    assert.ok(refused.doc, `a --json report is printed: ${refused.out}${refused.err}`);
    assert.match(refused.doc.message, item.message);
    assert.equal(refused.doc.blocked.invariant.code, CODE);
    assert.equal(refused.doc.blocked.invariant.message, refused.doc.message);
    assert.equal(refused.doc.blocked.retry, 'safe');
    assert.equal(refused.doc.blocked.targetState, item.state);
    assert.equal(attemptBytes(ctx.dir, ctx.attemptId), before);
    assert.equal(getAttempt(ctx.dir, ctx.attemptId).state, 'awaiting-review');
  });
}

test('the printed text of a refusal is the text it printed before', async () => {
  const refused = await transition(ctx.dir, ctx.attemptId, 'rejected', ['--evidence', '{"reviewerId": ']);
  assert.match(
    refused.doc.message,
    /^Invalid --evidence JSON: .*\. Pass the JSON with --evidence-file <path> to avoid shell quoting\.$/,
  );
});

test('other refusals keep their handling', async () => {
  const illegal = await transition(ctx.dir, ctx.attemptId, 'verifying', ['--evidence', '{}']);
  assert.equal(illegal.code, 1);
  assert.match(illegal.doc.message, /Illegal transition awaiting-review/);
  assert.equal(illegal.doc.blocked.invariant.code, 'illegal-transition');
});

test('the retry class and options of the new row', () => {
  const row = BLOCKED_TABLE[CODE];
  assert.equal(row.retry, 'safe');
  assert.deepEqual(row.options.map((entry) => entry.id), ['preflight-transition', 'review-attempt', 'retry-with-evidence-file']);
  assert.equal(row.options[0].resolves, false);
});

test('two identical refusals record one stop', async () => {
  const fresh = await transitionFixture();
  try {
    await toAwaitingReview(fresh.dir, fresh.attemptId);
    const bad = ['--evidence', '{"reviewerId": '];
    await transition(fresh.dir, fresh.attemptId, 'rejected', bad);
    assert.equal(readControlEvents(fresh.dir).filter((event) => event.type === 'command.error' && event.code === CODE).length, 1);
    await Promise.all([
      transition(fresh.dir, fresh.attemptId, 'rejected', bad),
      transition(fresh.dir, fresh.attemptId, 'rejected', bad),
    ]);
    await transition(fresh.dir, fresh.attemptId, 'rejected', bad);
    assert.equal(readControlEvents(fresh.dir).filter((event) => event.type === 'command.error').length, 4);
    const events = stopEvents(fresh.dir).filter((event) => event.invariant === CODE);
    assert.equal(events.length, 1);
    assert.equal(events[0].retry, 'safe');
    assert.equal(events[0].agentActionable, true);
    assert.equal(classifyStop(events[0]), 'handled');
  } finally {
    cleanup(fresh.dir);
  }
});

test('a recorded stop holds the table text and no evidence text', async () => {
  const fresh = await transitionFixture();
  try {
    await toAwaitingReview(fresh.dir, fresh.attemptId);
    const secret = 's3cret-token-ABCDEF';
    const refused = await transition(fresh.dir, fresh.attemptId, 'rejected', ['--evidence', `${secret} not json`]);
    assert.match(refused.doc.message, /Invalid --evidence JSON/);
    assert.ok(refused.doc.message.includes('s3cret'), 'the printed text still quotes the input');
    const record = JSON.parse(fs.readFileSync(path.join(fresh.dir, '.factory/blocked/demo--1.1.json'), 'utf8'));
    assert.equal(record.invariant.code, CODE);
    assert.equal(record.invariant.message, BLOCKED_TABLE[CODE].message);
    assert.equal(record.status, 'open');
    const persisted = [
      fs.readFileSync(path.join(fresh.dir, '.factory/blocked/demo--1.1.json'), 'utf8'),
      JSON.stringify(readControlEvents(fresh.dir)),
      ...fs.readdirSync(path.join(fresh.dir, '.factory/observability')).map((name) => fs.readFileSync(path.join(fresh.dir, '.factory/observability', name), 'utf8')),
    ].join('\n');
    assert.equal(persisted.includes('s3cret'), false);
  } finally {
    cleanup(fresh.dir);
  }
});

test('the record resolves when the transition later succeeds', async () => {
  const fresh = await transitionFixture();
  try {
    await toAwaitingReview(fresh.dir, fresh.attemptId);
    await transition(fresh.dir, fresh.attemptId, 'rejected', ['--evidence', '{"reviewerId": ']);
    const file = path.join(fresh.dir, '.factory/blocked/demo--1.1.json');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'open');
    assert.deepEqual(resolveClearedRecords(fresh.dir, 'demo'), []);

    const made = writeEvidenceFile(GOOD);
    tempDirs.push(made.dir);
    const ok = await transition(fresh.dir, fresh.attemptId, 'rejected', ['--evidence-file', made.file]);
    assert.equal(ok.code, 0, ok.err + ok.out);
    const resolved = resolveClearedRecords(fresh.dir, 'demo');
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].resolution.kind, 'new-attempt');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'resolved');
    assert.ok(stopEvents(fresh.dir).some((event) => event.invariant === CODE), 'the original stop stays in the log');
  } finally {
    cleanup(fresh.dir);
  }
});

test('measurement counts the refusal as handled and not as an unclassified failure', async () => {
  const fresh = await transitionFixture();
  try {
    await toAwaitingReview(fresh.dir, fresh.attemptId);
    for (let index = 0; index < 3; index += 1) {
      await transition(fresh.dir, fresh.attemptId, 'rejected', ['--evidence', `{"reviewerId": ${index}`]);
    }
    const insights = insightsReport(fresh.dir, {});
    assert.deepEqual(insights.groups[0].friction.unclassifiedFailuresByCommand, {});
    const autonomy = buildAutonomyReport(fresh.dir, {});
    assert.equal(autonomy.counts.interventions, 0);
    assert.equal(autonomy.counts.handledByInvariant['invalid-evidence-input'], 1);
  } finally {
    cleanup(fresh.dir);
  }
});
