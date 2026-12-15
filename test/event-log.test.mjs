import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { appendControlEvent, readControlEvents } from '../src/lib/event-log.mjs';
import { getWorkItem } from '../src/lib/work.mjs';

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

function ensureCleanGitCommit(dir) {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    git(dir, ['init']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'idefactory-test']);
  }
  git(dir, ['add', '-A']);
  const porcelain = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8', shell: false });
  assert.equal(porcelain.status, 0, porcelain.stderr || porcelain.stdout);
  if (porcelain.stdout.trim().length > 0) {
    const tree = git(dir, ['write-tree']);
    let parent = '';
    try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
    git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'checkpoint'])]);
  }
  return git(dir, ['rev-parse', 'HEAD']);
}

function events(dir) {
  const file = path.join(dir, '.factory/observability/events.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

test('approve and verify append redacted events and status does not', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const config = JSON.parse(fs.readFileSync(path.join(dir, '.factory/config.json'), 'utf8'));
    config.governance.policyVersion = 1;
    fs.writeFileSync(path.join(dir, '.factory/config.json'), JSON.stringify(config, null, 2));
    ensureCleanGitCommit(dir);
    const note = 'SUPER_SECRET_NOTE';
    const approved = await idefactory(dir, [
      'approve', 'spend-1', '--note', note,
      '--change', 'demo', '--task', '1.1', '--action', 'accept',
      '--approver', 'ada',
      '--expiry', new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    ]);
    assert.equal(approved.code, 0, approved.err);
    const approvalEvents = events(dir);
    assert.equal(approvalEvents.some((event) => event.type === 'approval.issued'), true);
    assert.equal(JSON.stringify(approvalEvents).includes(note), false);

    const beforeStatus = fs.readFileSync(path.join(dir, '.factory/observability/events.jsonl'), 'utf8');
    assert.equal((await idefactory(dir, ['status', '--json'])).code, 0);
    assert.equal(fs.readFileSync(path.join(dir, '.factory/observability/events.jsonl'), 'utf8'), beforeStatus);

    fs.writeFileSync(path.join(dir, 'check.mjs'), 'console.log("SECRET_LOG_TEXT");\n');
    const registry = {
      schemaVersion: 1,
      checks: {
        unit: { argv: ['node', 'check.mjs'], cwdPolicy: 'project', timeoutMs: 5000, artifacts: [] },
      },
    };
    fs.writeFileSync(path.join(dir, '.factory/checks.json'), JSON.stringify(registry, null, 2));
    fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), '- [ ] 1.1 Item\n');
    assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    const attempt = JSON.parse(started.out);
    ensureCleanGitCommit(dir);
    const verified = await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'unit']);
    assert.equal(verified.code, 0, verified.err);
    const verifyEvent = events(dir).find((event) => event.type === 'verification.recorded');
    assert.ok(verifyEvent);
    assert.equal(typeof verifyEvent.commandDigest, 'string');
    assert.equal(verifyEvent.exitCode, 0);
    assert.equal(JSON.stringify(events(dir)).includes('SECRET_LOG_TEXT'), false);
  } finally {
    cleanup(dir);
  }
});

function writeCheckRegistry(dir, exitByKind) {
  const checks = {};
  for (const [kind, code] of Object.entries(exitByKind)) {
    checks[kind] = {
      argv: [process.execPath, '-e', `process.exit(${code})`],
      cwdPolicy: 'project',
      timeoutMs: 30000,
      artifacts: [],
    };
  }
  fs.writeFileSync(
    path.join(dir, '.factory/checks.json'),
    `${JSON.stringify({ schemaVersion: 1, checks }, null, 2)}\n`,
  );
}

test('a failed event append after completion leaves the work item done and warns', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const config = JSON.parse(fs.readFileSync(path.join(dir, '.factory/config.json'), 'utf8'));
    config.governance.policyVersion = 1;
    fs.writeFileSync(path.join(dir, '.factory/config.json'), JSON.stringify(config, null, 2));
    fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), '- [ ] 1.1 Add parser\n  factory:\n    kind: general\n    checks: [unit]\n    verificationProfile: cli\n');
    assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    const attempt = JSON.parse(started.out);
    writeCheckRegistry(dir, { unit: 1 });
    assert.equal((await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'unit', '--red'])).code, 0);
    assert.equal((await idefactory(dir, [
      'attempt', 'transition', attempt.id, 'implementing',
      '--evidence', JSON.stringify({ implementerId: 'engineer-1' }),
    ])).code, 0);
    assert.equal((await idefactory(dir, [
      'attempt', 'transition', attempt.id, 'red-confirmed', '--evidence', '{}',
    ])).code, 0);
    writeCheckRegistry(dir, { unit: 0 });
    ensureCleanGitCommit(dir);
    assert.equal((await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'unit'])).code, 0);
    for (const [state, evidence] of [
      ['verifying', {}],
      ['awaiting-review', {}],
      ['accepted', { reviewerId: 'reviewer-1', verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine' }],
    ]) {
      const moved = await idefactory(dir, [
        'attempt', 'transition', attempt.id, state, '--evidence', JSON.stringify(evidence),
      ]);
      assert.equal(moved.code, 0, moved.err);
    }
    fs.rmSync(path.join(dir, '.factory/observability/events.jsonl'));
    fs.mkdirSync(path.join(dir, '.factory/observability/events.jsonl'));
    const completed = await idefactory(dir, ['complete', 'demo', '1.1', '--attempt', attempt.id]);
    assert.match(`${completed.err}${completed.out}`, /event-log warning/);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('a plain failure of a mutating command appends command.error without its text', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const failed = await idefactory(dir, ['attempt', 'transition', 'no-such-attempt', 'accepted', '--evidence', '{}']);
    assert.notEqual(failed.code, 0);
    const rows = events(dir).filter((event) => event.type === 'command.error');
    assert.equal(rows.length, 1, JSON.stringify(rows));
    assert.deepEqual(Object.keys(rows[0]).sort(), ['code', 'command', 'time', 'type']);
    assert.equal(rows[0].command, 'attempt transition');
    assert.equal(rows[0].code, 'attempt-not-found');
    assert.equal(fs.readFileSync(path.join(dir, '.factory/observability/events.jsonl'), 'utf8').includes(failed.err.trim()), false);
  } finally {
    cleanup(dir);
  }
});

test('read-only failures append one classified event without storing supplied text', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const secret = 'PRIVATE_INPUT_123';
    const before = events(dir).length;
    const result = await idefactory(dir, ['attempt', 'preflight', 'missing', 'accepted', '--evidence', secret, '--json']);
    const report = JSON.parse(result.out);
    assert.equal(result.code, 1);
    const added = events(dir).slice(before);
    assert.equal(added.length, 1);
    assert.equal(added[0].type, 'command.error');
    assert.equal(added[0].code, report.report.invariant.code);
    assert.equal(added[0].command, 'attempt preflight');
    assert.doesNotMatch(JSON.stringify(added), new RegExp(secret));
  } finally {
    cleanup(dir);
  }
});

test('unknown commands do not persist input as the command name', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const secret = 'PRIVATE_COMMAND_123';
    const result = await idefactory(dir, [secret, '--json']);
    assert.equal(result.code, 1);
    const row = events(dir).at(-1);
    assert.equal(row.command, 'unknown');
    assert.equal(row.code, JSON.parse(result.out).blocked.invariant.code);
    assert.doesNotMatch(JSON.stringify(row), new RegExp(secret));
  } finally {
    cleanup(dir);
  }
});

test('an audit append failure warns without masking the original failure', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const file = path.join(dir, '.factory/observability/events.jsonl');
    if (fs.existsSync(file)) fs.rmSync(file);
    fs.mkdirSync(file, { recursive: true });
    const result = await idefactory(dir, ['help', 'not-a-command', '--json']);
    assert.equal(result.code, 1);
    const doc = JSON.parse(result.out);
    assert.match(doc.message, /Unknown help topic/);
    assert.match(doc.message, /event-log warning/);
    assert.equal(doc.blocked.invariant.code, 'invalid-usage');
  } finally {
    cleanup(dir);
  }
});

test('failed help outside an initialized project creates no factory state', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['help', 'not-a-command', '--json']);
    assert.equal(result.code, 1);
    assert.equal(JSON.parse(result.out).blocked.invariant.code, 'invalid-usage');
    assert.equal(fs.existsSync(path.join(dir, '.factory')), false);
  } finally {
    cleanup(dir);
  }
});

test('the event allowlist drops fields it does not name', () => {
  const dir = tempProject();
  try {
    appendControlEvent(dir, {
      type: 'allowlist.check',
      time: '2026-01-01T00:00:00.000Z',
      command: 'run',
      code: 'unclassified',
      secret: 'token-abc',
      message: 'raw error text',
    });
    const [row] = readControlEvents(dir);
    assert.equal(row.command, 'run');
    assert.equal(row.code, 'unclassified');
    assert.equal(row.secret, undefined);
    assert.equal(row.message, undefined);
  } finally {
    cleanup(dir);
  }
});

test('halt appends no event and resume appends halt.resumed', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    assert.equal((await idefactory(dir, ['halt'])).code, 0);
    assert.equal(events(dir).some((event) => event.type === 'halt.resumed'), false);
    assert.equal((await idefactory(dir, ['resume'])).code, 0);
    const resumed = events(dir).filter((event) => event.type === 'halt.resumed');
    assert.equal(resumed.length, 1);
    assert.equal(typeof resumed[0].time, 'string');
  } finally {
    cleanup(dir);
  }
});
