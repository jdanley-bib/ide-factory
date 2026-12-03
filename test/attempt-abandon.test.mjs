import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ABANDONABLE_STATES, abandonAttempt } from '../src/lib/attempt-abandon.mjs';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { BlockedError } from '../src/lib/blocked-error.mjs';
import { retryKey } from '../src/lib/red-evidence.mjs';
import { cliCommandKey, isMutatingCommand } from '../src/lib/writer-lease.mjs';
import { itemPath } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { nodeCheck, writeJson } from './factory-project.mjs';

const IMPLEMENTER = 'engineer-1';
const REVIEWER = 'reviewer-2';
const LIVE_STATES = ['planned', 'assigned', 'implementing', 'red-confirmed', 'verifying', 'security-checking', 'awaiting-review'];
const REFUSED_STATES = ['accepted', 'finalized', 'finalize-failed', 'rejected', 'abandoned'];

function ok(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result;
}

async function seed(dir, { policyVersion = 1 } = {}) {
  ok(await idefactory(dir, ['init']));
  const configFile = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  config.governance.policyVersion = policyVersion;
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
  writeJson(dir, '.factory/checks.json', {
    schemaVersion: 1,
    checks: { unit: nodeCheck('process.exit(1)') },
  });
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
    '- [ ] 1.1 Change the parser',
    '  factory:',
    '    kind: general',
    '    dependencies: []',
    '    checks: [unit]',
    '    verificationProfile: cli',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n'));
  ok(await idefactory(dir, ['sync-tasks', 'demo'], {}, { rawRegistry: true }));
}

async function startAttempt(dir) {
  return JSON.parse(ok(await idefactory(dir, ['attempt', 'start', 'demo', '1.1'])).out);
}

function rewriteAttempt(dir, attemptId, patch) {
  const attempt = getAttempt(dir, attemptId);
  const next = typeof patch === 'function' ? patch(attempt) : { ...attempt, ...patch };
  fs.writeFileSync(attemptPath(dir, attemptId), JSON.stringify(next, null, 2));
  return next;
}

function eventLines(dir) {
  const file = path.join(dir, '.factory', 'observability', 'events.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
}

/**
 * Every file under .factory, keyed by relative path, so a refusal can be shown to write nothing.
 * The blocked-state trail is left out: a refused CLI command writes it by design.
 */
function snapshot(dir, { skip = () => false } = {}) {
  const files = new Map();
  const walk = (current) => {
    if (!fs.existsSync(current)) return;
    for (const name of fs.readdirSync(current)) {
      const full = path.join(current, name);
      const rel = path.relative(dir, full);
      if (skip(rel)) continue;
      if (fs.statSync(full).isDirectory()) walk(full);
      else files.set(rel, fs.readFileSync(full, 'utf8'));
    }
  };
  walk(path.join(dir, '.factory'));
  return files;
}

const BLOCKED_TRAIL = (rel) => rel.split(path.sep)[1] === 'blocked';
const EVENT_LOG = (rel) => rel === path.join('.factory', 'observability', 'events.jsonl');

/** A refused CLI command writes its blocked trail and a stop or error event, and nothing else. */
function assertOnlyCommandErrorsAdded(dir, before, eventsBefore) {
  const added = eventLines(dir).slice(eventsBefore).map((line) => JSON.parse(line));
  for (const event of added) {
    assert.ok(['command.error', 'blocked.recorded'].includes(event.type), JSON.stringify(event));
  }
  assert.deepEqual(snapshot(dir, { skip: (rel) => BLOCKED_TRAIL(rel) || EVENT_LOG(rel) }),
    new Map([...before].filter(([rel]) => !BLOCKED_TRAIL(rel) && !EVENT_LOG(rel))));
}

function abandon(dir, attemptId, overrides = {}) {
  return abandonAttempt(dir, { attemptId, by: REVIEWER, reason: 'cannot reach a verdict', ...overrides });
}

test('every live state can be abandoned by an identity other than the implementer', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    assert.deepEqual([...ABANDONABLE_STATES].sort(), [...LIVE_STATES].sort());
    for (const state of LIVE_STATES) {
      rewriteAttempt(dir, attempt.id, { state, implementerId: IMPLEMENTER });
      const result = abandon(dir, attempt.id);
      assert.equal(result.state, 'abandoned', state);
      assert.equal(getAttempt(dir, attempt.id).state, 'abandoned', state);
      rewriteAttempt(dir, attempt.id, { state: 'planned' });
    }
  } finally {
    cleanup(dir);
  }
});

test('states past the live set are refused, name the state, and write nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    for (const state of REFUSED_STATES) {
      rewriteAttempt(dir, attempt.id, { state, implementerId: IMPLEMENTER });
      const before = snapshot(dir);
      assert.throws(() => abandon(dir, attempt.id), new RegExp(`refuses an attempt in ${state}`), state);
      assert.deepEqual(snapshot(dir), before, state);
    }
  } finally {
    cleanup(dir);
  }
});

test('missing or empty --by and --reason are refused and write nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    const before = snapshot(dir);
    assert.throws(() => abandon(dir, attempt.id, { by: undefined }), /--by needs a value/);
    assert.throws(() => abandon(dir, attempt.id, { by: '' }), /--by needs a value/);
    assert.throws(() => abandon(dir, attempt.id, { reason: '' }), /--reason is required/);
    assert.throws(() => abandon(dir, attempt.id, { reason: '   ' }), /--reason is required/);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('the implementer cannot abandon its own attempt', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'security-checking' });
    const before = snapshot(dir);
    assert.throws(() => abandon(dir, attempt.id, { by: IMPLEMENTER }), /must differ from the implementer/);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('an active reviewer lockout refuses abandon with the reviewer-lockout invariant', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'awaiting-review' });
    ok(await idefactory(dir, ['lockout', 'create', '--agent', IMPLEMENTER, '--reviewer', REVIEWER, '--reason', 'failed review']));
    const before = snapshot(dir);
    assert.throws(
      () => abandon(dir, attempt.id),
      (error) => error instanceof BlockedError && error.invariant === 'reviewer-lockout',
    );
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('the review-rejection retry cap refuses abandon with retry-cap and writes nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, (current) => ({
      ...current,
      implementerId: IMPLEMENTER,
      state: 'awaiting-review',
      evidence: { ...current.evidence, retryCounts: { [retryKey('review-rejection')]: 4 } },
    }));
    const before = snapshot(dir);
    assert.throws(() => abandon(dir, attempt.id), /retry-cap: /);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('under policy version 2 the identity must be the verified principal subject', async () => {
  const dir = tempProject();
  try {
    await seed(dir, { policyVersion: 2 });
    const verifier = path.join(dir, 'verify-principal.mjs');
    fs.writeFileSync(verifier, [
      'const subject = process.env.FACTORY_PRINCIPAL_SUBJECT;',
      'if (subject !== "ada") process.exit(2);',
      'process.stdout.write(JSON.stringify({ provider: process.env.FACTORY_PRINCIPAL_PROVIDER, subject, issuer: "local-test" }));',
      '',
    ].join('\n'));
    const configFile = path.join(dir, '.factory/config.json');
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    config.governance.principalVerifier = { argv: [process.execPath, 'verify-principal.mjs'], timeoutMs: 5000, provider: 'local' };
    fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'awaiting-review' });

    const before = snapshot(dir);
    assert.throws(
      () => abandon(dir, attempt.id, { by: REVIEWER, principalProvider: 'local', principalSubject: 'ada' }),
      /must equal the verified principal subject/,
    );
    assert.throws(
      () => abandon(dir, attempt.id, { by: REVIEWER, principalProvider: 'local', principalSubject: REVIEWER }),
      /did not confirm the subject/,
    );
    assert.deepEqual(snapshot(dir), before);

    const done = abandon(dir, attempt.id, { by: 'ada', principalProvider: 'local', principalSubject: 'ada' });
    assert.equal(done.state, 'abandoned');
  } finally {
    cleanup(dir);
  }
});

test('a successful abandon keeps every evidence record, the work item, and writes one event', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    const evidence = {
      red: null,
      verification: [{ kind: 'unit', exitCode: 0, passed: true }],
      security: [{ kind: 'threat-review', passed: true }],
      method: { choice: 'no-red' },
      review: null,
      securityReview: { verdict: 'REJECT', role: 'security-reviewer', reviewerId: REVIEWER },
    };
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'security-checking', evidence });
    const itemBefore = fs.readFileSync(itemPath(dir, 'demo', '1.1'), 'utf8');
    const eventsBefore = eventLines(dir).length;

    const done = abandon(dir, attempt.id, { reason: 'secret reason text' });
    const stored = getAttempt(dir, attempt.id);
    assert.equal(stored.state, 'abandoned');
    assert.equal(done.state, 'abandoned');
    assert.deepEqual(stored.evidence.abandonment.by, REVIEWER);
    assert.equal(stored.evidence.abandonment.reason, 'secret reason text');
    assert.equal(stored.evidence.abandonment.previousState, 'security-checking');
    assert.equal(stored.history.at(-1).state, 'abandoned');
    const { abandonment, ...rest } = stored.evidence;
    assert.deepEqual(rest, evidence);
    assert.equal(stored.evidence.review, null);

    assert.equal(fs.readFileSync(itemPath(dir, 'demo', '1.1'), 'utf8'), itemBefore);

    const added = eventLines(dir).slice(eventsBefore).map((line) => JSON.parse(line));
    assert.equal(added.length, 1);
    assert.equal(added[0].type, 'attempt.abandoned');
    assert.equal(added[0].attemptId, attempt.id);
    assert.equal(added[0].change, 'demo');
    assert.equal(added[0].task, '1.1');
    assert.equal(added[0].by, REVIEWER);
    assert.equal(added[0].previousState, 'security-checking');
    assert.doesNotMatch(JSON.stringify(added[0]), /secret reason text/);
  } finally {
    cleanup(dir);
  }
});

test('attempt abandon prints the abandoned attempt and exits 0', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'awaiting-review' });
    const result = await idefactory(dir, ['attempt', 'abandon', attempt.id, '--by', REVIEWER, '--reason', 'cannot reach a verdict']);
    assert.equal(result.code, 0, result.err + result.out);
    const printed = JSON.parse(result.out);
    assert.equal(printed.id, attempt.id);
    assert.equal(printed.state, 'abandoned');
    assert.equal(getAttempt(dir, attempt.id).state, 'abandoned');
  } finally {
    cleanup(dir);
  }
});

test('attempt abandon without --by or --reason prints its usage and writes nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    for (const args of [
      ['attempt', 'abandon', attempt.id, '--reason', 'x'],
      ['attempt', 'abandon', attempt.id, '--by', REVIEWER],
    ]) {
      const before = snapshot(dir, { skip: (rel) => BLOCKED_TRAIL(rel) || EVENT_LOG(rel) });
      const eventsBefore = eventLines(dir).length;
      const result = await idefactory(dir, args);
      assert.notEqual(result.code, 0);
      assert.match(result.err, /Usage: idefactory attempt abandon <attemptId> --by <id> --reason/);
      assertOnlyCommandErrorsAdded(dir, before, eventsBefore);
    }
  } finally {
    cleanup(dir);
  }
});

test('attempt abandon is refused while HALT is set and writes nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attempt = await startAttempt(dir);
    rewriteAttempt(dir, attempt.id, { implementerId: IMPLEMENTER, state: 'awaiting-review' });
    fs.writeFileSync(path.join(dir, 'HALT'), '');
    const before = snapshot(dir, { skip: (rel) => BLOCKED_TRAIL(rel) || EVENT_LOG(rel) });
    const eventsBefore = eventLines(dir).length;
    const result = await idefactory(dir, ['attempt', 'abandon', attempt.id, '--by', REVIEWER, '--reason', 'x']);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /HALT/);
    assertOnlyCommandErrorsAdded(dir, before, eventsBefore);
    assert.equal(getAttempt(dir, attempt.id).state, 'awaiting-review');
  } finally {
    cleanup(dir);
  }
});

test('attempt abandon is a mutating command under the writer lease', () => {
  assert.equal(cliCommandKey('attempt', ['abandon', 'a1']), 'attempt abandon');
  assert.equal(isMutatingCommand('attempt abandon'), true);
});

test('the unknown attempt subcommand message lists abandon', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const result = await idefactory(dir, ['attempt', 'bogus']);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /abandon/);
  } finally {
    cleanup(dir);
  }
});

test('the global help text does not change for abandon', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const result = await idefactory(dir, ['help']);
    assert.equal(result.code, 0);
    assert.doesNotMatch(result.out, /abandon/);
  } finally {
    cleanup(dir);
  }
});
