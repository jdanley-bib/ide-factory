import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, git, nodeCheck, writeJson } from './factory-project.mjs';

function registry(kinds) {
  return {
    schemaVersion: 1,
    checks: Object.fromEntries(kinds.map((kind) => [kind, nodeCheck('process.exit(0)')])),
  };
}

function taskBlock({ taskType = 'code', checks = ['unit'] } = {}) {
  return [
    '- [ ] 1.1 Tune the parser setting',
    '  factory:',
    '    kind: general',
    '    dependencies: []',
    ...(taskType ? [`    taskType: ${taskType}`] : []),
    `    checks: [${checks.join(', ')}]`,
    '    verificationProfile: cli',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n');
}

async function seed(dir, { tasks = taskBlock(), kinds = ['unit'] } = {}) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const configFile = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  config.governance.policyVersion = 1;
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
  writeJson(dir, '.factory/checks.json', registry(kinds));
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), tasks);
  const synced = await idefactory(dir, ['sync-tasks', 'demo'], {}, { rawRegistry: true });
  assert.equal(synced.code, 0, synced.err + synced.out);
  commitAll(dir);
}

async function startAttempt(dir) {
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err + started.out);
  const { id } = JSON.parse(started.out);
  const moved = await idefactory(dir, [
    'attempt', 'transition', id, 'implementing', '--evidence', JSON.stringify({ implementerId: 'engineer-1' }),
  ]);
  assert.equal(moved.code, 0, moved.err + moved.out);
  return id;
}

function transition(dir, attemptId, state, extra = []) {
  return idefactory(dir, ['attempt', 'transition', attemptId, state, ...extra]);
}

function writeTestFile(dir, rel = 'test/new.test.mjs') {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
  fs.writeFileSync(path.join(dir, rel), "import { test } from 'node:test';\ntest('covers it', () => {});\n");
}

test('a code attempt with no red, exception, or method reaches awaiting-review once its checks pass', async () => {
  const dir = tempProject();
  try {
    await seed(dir, { tasks: taskBlock({ checks: ['unit', 'integration'] }), kinds: ['unit', 'integration'] });
    const attemptId = await startAttempt(dir);
    assert.equal((await transition(dir, attemptId, 'verifying')).code, 0);
    assert.equal((await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit'])).code, 0);
    assert.equal((await idefactory(dir, ['verify', 'run', attemptId, '--check', 'integration'])).code, 0);
    const handoff = await transition(dir, attemptId, 'awaiting-review');
    assert.equal(handoff.code, 0, handoff.err + handoff.out);
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');
  } finally {
    cleanup(dir);
  }
});

test('red-confirmed is still refused when no red is stored', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    const refused = await transition(dir, attemptId, 'red-confirmed');
    assert.notEqual(refused.code, 0, refused.out);
    assert.match(refused.err, /red-confirmed requires stored evidence\.red/);
    assert.equal(getAttempt(dir, attemptId).state, 'implementing');
  } finally {
    cleanup(dir);
  }
});

test('a proposed no-red method still blocks accept until a reviewer accepts it', async () => {
  const dir = tempProject();
  try {
    await seed(dir, { tasks: taskBlock({ taskType: null }) });
    const attemptId = await startAttempt(dir);
    writeTestFile(dir);
    commitAll(dir, 'add covering test');
    const proposed = await idefactory(dir, [
      'method', 'propose', attemptId, '--choice', 'no-red', '--reason', 'configuration',
      '--rationale', 'only edits a config value', '--implementer', 'engineer-1',
      '--kind', 'unit', '--test-path', 'test/new.test.mjs',
    ]);
    assert.equal(proposed.code, 0, proposed.err + proposed.out);
    const moved = await transition(dir, attemptId, 'verifying');
    assert.equal(moved.code, 0, moved.err + moved.out);
    const ran = await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']);
    assert.equal(ran.code, 0, ran.err + ran.out);
    const handoff = await transition(dir, attemptId, 'awaiting-review');
    assert.equal(handoff.code, 0, handoff.err + handoff.out);
    const accepted = await transition(dir, attemptId, 'accepted', ['--evidence', JSON.stringify({ reviewerId: 'reviewer-1' })]);
    assert.notEqual(accepted.code, 0, accepted.out);
    assert.match(accepted.err, /needs a method review before accept/);
  } finally {
    cleanup(dir);
  }
});

test('a missing check still refuses the handoff as checks-unmet and names the check', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    assert.equal((await transition(dir, attemptId, 'verifying')).code, 0);
    const refused = await idefactory(dir, ['attempt', 'transition', attemptId, 'awaiting-review', '--json']);
    assert.notEqual(refused.code, 0);
    const doc = JSON.parse(refused.out);
    assert.equal(doc.blocked.invariant.code, 'checks-unmet');
    assert.match(doc.message, /awaiting-review requires passing check evidence for: unit/);
    assert.equal(getAttempt(dir, attemptId).state, 'verifying');
    assert.ok(git(dir, ['rev-parse', 'HEAD']));
  } finally {
    cleanup(dir);
  }
});
