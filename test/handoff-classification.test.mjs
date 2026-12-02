import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { classifyStop } from '../src/lib/autonomy.mjs';
import { BLOCKED_TABLE, resolveClearedRecords } from '../src/lib/blocked-states.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { classifyHandoffRefusal } from '../src/lib/handoff.mjs';
import { checkStates, readCheckRegistry } from '../src/lib/required-checks.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const PASS_ARGV = [process.execPath, '-e', 'process.exit(0)'];
const FAIL_ARGV = [process.execPath, '-e', 'process.exit(1)'];

function git(cwd, args) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    shell: false,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'idefactory-test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'idefactory-test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

function entry(argv) {
  return { argv, cwdPolicy: 'project', timeoutMs: 30_000, artifacts: [] };
}

async function fixture({ checks = ['unit'], argv = {} } = {}) {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const registry = { schemaVersion: 1, checks: {} };
  for (const kind of checks) registry.checks[kind] = entry(argv[kind] || PASS_ARGV);
  fs.writeFileSync(path.join(dir, '.factory/checks.json'), `${JSON.stringify(registry, null, 2)}\n`);
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
    '- [ ] 1.1 Add parser',
    '  factory:',
    '    taskType: lightweight',
    '    kind: general',
    `    checks: [${checks.join(', ')}]`,
    '    verificationProfile: frontend-low',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, '.factory/profiles.json'), `${JSON.stringify({ 'frontend-low': { checks } }, null, 2)}\n`);
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'idefactory-test']);
  fs.writeFileSync(path.join(dir, '.gitignore'), '.factory/attempts/*\n.factory/work/\n.factory/ledger.jsonl\n.factory/orchestration/*\n.factory/observability/*\n.factory/blocked/*\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src/app.txt'), 'v1\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'checkpoint']);
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err);
  return { dir, attemptId: JSON.parse(started.out).id };
}

async function toVerifying(dir, attemptId) {
  for (const state of ['implementing', 'verifying']) {
    const moved = await idefactory(dir, ['attempt', 'transition', attemptId, state]);
    assert.equal(moved.code, 0, moved.err + moved.out);
  }
}

async function verify(dir, attemptId, kind) {
  return idefactory(dir, ['verify', 'run', attemptId, '--check', kind]);
}

async function handoff(dir, attemptId) {
  const result = await idefactory(dir, ['attempt', 'transition', attemptId, 'awaiting-review', '--json']);
  return { ...result, doc: result.out.trim().startsWith('{') ? JSON.parse(result.out) : null };
}

function attemptBytes(dir, attemptId) {
  return fs.readFileSync(attemptPath(dir, attemptId), 'utf8');
}

function stopEvents(dir) {
  return readControlEvents(dir).filter((event) => event.type === 'blocked.recorded');
}

test('check states carry through unpassed entries', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    const states = () => checkStates(getAttempt(dir, attemptId), ['unit'], {
      rawChecks: readCheckRegistry(dir),
      project: dir,
    }).map((item) => item.state);
    assert.deepEqual(states(), ['missing']);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    assert.deepEqual(states(), ['valid']);
    fs.writeFileSync(path.join(dir, 'src/stray.txt'), 'x\n');
    assert.deepEqual(states(), ['stale']);
  } finally {
    cleanup(dir);
  }
});

test('classifyHandoffRefusal orders red-missing, checks-unmet, then evidence-stale', () => {
  const stale = { kind: 'unit', state: 'stale', reason: 'r' };
  const missing = { kind: 'lint', state: 'missing', reason: 'r' };
  const failed = { kind: 'lint', state: 'failed', reason: 'r' };
  const untrusted = { kind: 'lint', state: 'untrusted', reason: 'r' };
  assert.equal(classifyHandoffRefusal({ unpassed: [stale], missingReds: ['unit'] }), 'red-missing');
  assert.equal(classifyHandoffRefusal({ unpassed: [], missingReds: ['unit'] }), 'red-missing');
  assert.equal(classifyHandoffRefusal({ unpassed: [stale, missing], missingReds: [] }), 'checks-unmet');
  assert.equal(classifyHandoffRefusal({ unpassed: [failed], missingReds: [] }), 'checks-unmet');
  assert.equal(classifyHandoffRefusal({ unpassed: [untrusted], missingReds: [] }), 'checks-unmet');
  assert.equal(classifyHandoffRefusal({ unpassed: [stale], missingReds: [] }), 'evidence-stale');
  assert.equal(classifyHandoffRefusal({ unpassed: [], missingReds: [] }), null);
});

test('the new rows have the stated retry classes', () => {
  assert.equal(BLOCKED_TABLE['evidence-stale'].retry, 'safe');
  assert.equal(BLOCKED_TABLE['checks-unmet'].retry, 'only-after-change');
});

test('a stray file makes the handoff evidence-stale and removing it lets a repeat succeed', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    const recordsBefore = JSON.stringify(getAttempt(dir, attemptId).evidence.verification);
    fs.writeFileSync(path.join(dir, 'evidence.json'), '{}\n');
    const bytes = attemptBytes(dir, attemptId);

    const refused = await handoff(dir, attemptId);
    assert.equal(refused.code, 1, refused.err + refused.out);
    assert.equal(refused.doc.blocked.invariant.code, 'evidence-stale');
    assert.equal(refused.doc.blocked.retry, 'safe');
    assert.match(refused.doc.blocked.invariant.message, /uncommitted change outside factory run-state: evidence\.json/);
    assert.match(refused.doc.message, /awaiting-review requires passing check evidence for: unit/);
    assert.equal(refused.doc.blocked.recovery.supported, true);
    const resolving = refused.doc.blocked.recovery.options.filter((option) => option.supported && option.resolves);
    assert.equal(resolving[0].id, 'retry-transition');
    assert.match(resolving[0].command, new RegExp(`attempt transition ${attemptId} awaiting-review`));
    assert.equal(refused.doc.blocked.actor, 'implementing-agent');
    assert.equal(attemptBytes(dir, attemptId), bytes);

    const again = await handoff(dir, attemptId);
    assert.equal(again.doc.blocked.invariant.code, 'evidence-stale');
    assert.equal(attemptBytes(dir, attemptId), bytes);

    fs.rmSync(path.join(dir, 'evidence.json'));
    const ok = await idefactory(dir, ['attempt', 'transition', attemptId, 'awaiting-review']);
    assert.equal(ok.code, 0, ok.err + ok.out);
    const after = getAttempt(dir, attemptId);
    assert.equal(after.state, 'awaiting-review');
    assert.equal(JSON.stringify(after.evidence.verification), recordsBefore);
    assert.equal(after.history.at(-1).state, 'awaiting-review');
    assert.deepEqual(fs.readdirSync(path.join(dir, '.factory/approvals')), ['.gitkeep']);
  } finally {
    cleanup(dir);
  }
});

test('a moved revision is evidence-stale and offers verify run', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    fs.writeFileSync(path.join(dir, 'src/app.txt'), 'v2\n');
    git(dir, ['add', '-A']);
    git(dir, ['commit', '-q', '-m', 'product change']);
    const refused = await handoff(dir, attemptId);
    assert.equal(refused.doc.blocked.invariant.code, 'evidence-stale');
    const run = refused.doc.blocked.recovery.options.find((option) => option.id === 'run-verify');
    assert.equal(run.supported, true);
    assert.match(run.command, new RegExp(`verify run ${attemptId}`));
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    const ok = await idefactory(dir, ['attempt', 'transition', attemptId, 'awaiting-review']);
    assert.equal(ok.code, 0, ok.err + ok.out);
  } finally {
    cleanup(dir);
  }
});

test('a missing check is checks-unmet with only-after-change', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    const bytes = attemptBytes(dir, attemptId);
    const refused = await handoff(dir, attemptId);
    assert.equal(refused.doc.blocked.invariant.code, 'checks-unmet');
    assert.equal(refused.doc.blocked.retry, 'only-after-change');
    const ids = refused.doc.blocked.recovery.options.filter((option) => option.supported).map((option) => option.id);
    assert.ok(ids.includes('verify-status'));
    assert.ok(ids.includes('run-verify'));
    assert.equal(attemptBytes(dir, attemptId), bytes);
  } finally {
    cleanup(dir);
  }
});

test('a failed check is checks-unmet', async () => {
  const { dir, attemptId } = await fixture({ argv: { unit: FAIL_ARGV } });
  try {
    await toVerifying(dir, attemptId);
    await verify(dir, attemptId, 'unit');
    assert.equal(getAttempt(dir, attemptId).evidence.verification.at(-1).exitCode, 1);
    const refused = await handoff(dir, attemptId);
    assert.equal(refused.doc.blocked.invariant.code, 'checks-unmet');
  } finally {
    cleanup(dir);
  }
});

test('a stale check beside a missing one is checks-unmet', async () => {
  const { dir, attemptId } = await fixture({ checks: ['unit', 'lint'] });
  try {
    await toVerifying(dir, attemptId);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    fs.writeFileSync(path.join(dir, 'stray.txt'), 'x\n');
    const refused = await handoff(dir, attemptId);
    assert.equal(refused.doc.blocked.invariant.code, 'checks-unmet');
  } finally {
    cleanup(dir);
  }
});

test('HALT still stops the handoff', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    fs.writeFileSync(path.join(dir, 'HALT'), 'stop\n');
    const halted = await handoff(dir, attemptId);
    assert.notEqual(halted.code, 0);
    assert.equal(getAttempt(dir, attemptId).state, 'verifying');
  } finally {
    cleanup(dir);
  }
});

test('the stop is recorded once, as handled, and resolves from live evaluation', async () => {
  const { dir, attemptId } = await fixture();
  try {
    await toVerifying(dir, attemptId);
    assert.equal((await verify(dir, attemptId, 'unit')).code, 0);
    fs.writeFileSync(path.join(dir, 'stray.txt'), 'x\n');
    await Promise.all([handoff(dir, attemptId), handoff(dir, attemptId)]);
    await handoff(dir, attemptId);
    const events = stopEvents(dir).filter((event) => event.invariant === 'evidence-stale');
    assert.equal(events.length, 1);
    assert.equal(events[0].retry, 'safe');
    assert.equal(events[0].agentActionable, true);
    assert.equal(classifyStop(events[0]), 'handled');
    const file = path.join(dir, '.factory/blocked/demo--1.1.json');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'open');

    assert.deepEqual(resolveClearedRecords(dir, 'demo'), []);
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'open');
    const countBefore = getAttempt(dir, attemptId).evidence.verification.length;

    fs.rmSync(path.join(dir, 'stray.txt'));
    const resolved = resolveClearedRecords(dir, 'demo');
    assert.equal(resolved.length, 1);
    assert.equal(resolved[0].resolution.kind, 'evidence-valid');
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).status, 'resolved');
    assert.equal(getAttempt(dir, attemptId).evidence.verification.length, countBefore);
    assert.ok(readControlEvents(dir).some((event) => event.type === 'blocked.resolved' && event.invariant === 'evidence-stale' && event.resolution === 'evidence-valid'));
    assert.equal(getAttempt(dir, attemptId).state, 'verifying');
  } finally {
    cleanup(dir);
  }
});

test('an unclassified failure is still recorded as a command error', async () => {
  const { dir, attemptId } = await fixture();
  try {
    const refused = await idefactory(dir, ['attempt', 'transition', attemptId, 'accepted', '--json']);
    assert.notEqual(refused.code, 0);
    assert.ok(readControlEvents(dir).some((event) => event.type === 'command.error' && event.code === 'unclassified'));
  } finally {
    cleanup(dir);
  }
});
