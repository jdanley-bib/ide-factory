import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { getWorkItem, removeWorkItemFile, updateWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const IMPLEMENTER = 'bc-engineer-1';
const SECURITY_REVIEWER = 'bc-security-reviewer-1';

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
  if (git(dir, ['status', '--porcelain']).length > 0) {
    const tree = git(dir, ['write-tree']);
    let parent = '';
    try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
    git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'checkpoint'])]);
  }
}

function ensureFactoryGitignore(dir) {
  const file = path.join(dir, '.gitignore');
  const lines = [
    '.factory/attempts/*',
    '!.factory/attempts/.gitkeep',
    '.factory/work/',
    '.factory/ledger.jsonl',
    '.factory/orchestration/*',
    '!.factory/orchestration/.gitkeep',
    '.factory/approvals/*',
    '!.factory/approvals/.gitkeep',
  ];
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const extras = lines.filter((line) => !existing.split('\n').includes(line));
  if (extras.length > 0) {
    fs.writeFileSync(file, `${existing}${existing && !existing.endsWith('\n') ? '\n' : ''}${extras.join('\n')}\n`);
  }
}

function writeCheckRegistry(dir, exitByKind) {
  const checks = {};
  for (const [kind, code] of Object.entries(exitByKind)) {
    checks[kind] = {
      argv: [process.execPath, '-e', `process.exit(${code})`],
      cwdPolicy: 'project',
      timeoutMs: 30_000,
      artifacts: [],
    };
  }
  fs.writeFileSync(
    path.join(dir, '.factory', 'checks.json'),
    `${JSON.stringify({ schemaVersion: 1, checks }, null, 2)}\n`,
  );
}

async function seedChange(dir, {
  securityProfile = 'security-sensitive',
  checks = ['unit'],
  roles = ['engineer', 'security-reviewer', 'reviewer', 'scribe'],
} = {}) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const configPath = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  config.governance.policyVersion = 1;
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'openspec/changes/demo/tasks.md'),
    [
      '- [ ] 1.1 Stage fixture',
      '  factory:',
      '    kind: general',
      '    dependencies: []',
      `    checks: [${checks.join(', ')}]`,
      `    securityProfile: ${securityProfile}`,
      '    verificationProfile: cli',
      `    roles: [${roles.join(', ')}]`,
      '',
    ].join('\n'),
  );
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
}

async function recordRed(dir, attemptId) {
  writeCheckRegistry(dir, { unit: 1 });
  const result = await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit', '--red']);
  assert.equal(result.code, 0, result.err + result.out);
}

async function recordPassingChecks(dir, attemptId, kinds) {
  writeCheckRegistry(dir, Object.fromEntries(kinds.map((kind) => [kind, 0])));
  ensureFactoryGitignore(dir);
  ensureCleanGitCommit(dir);
  for (const kind of kinds) {
    const result = await idefactory(dir, ['verify', 'run', attemptId, '--check', kind]);
    assert.equal(result.code, 0, result.err + result.out);
  }
}

async function transition(dir, attemptId, state, evidence = {}) {
  return idefactory(dir, ['attempt', 'transition', attemptId, state, '--evidence', JSON.stringify(evidence)]);
}

async function startAttempt(dir) {
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err + started.out);
  return JSON.parse(started.out).id;
}

async function reachVerifying(dir, attemptId, kinds) {
  await recordRed(dir, attemptId);
  assert.equal((await transition(dir, attemptId, 'implementing', { implementerId: IMPLEMENTER })).code, 0);
  assert.equal((await transition(dir, attemptId, 'red-confirmed')).code, 0);
  await recordPassingChecks(dir, attemptId, kinds);
  assert.equal((await transition(dir, attemptId, 'verifying')).code, 0);
}

async function reachSecurityChecking(dir) {
  await seedChange(dir);
  const attemptId = await startAttempt(dir);
  await reachVerifying(dir, attemptId, ['unit']);
  assert.equal((await transition(dir, attemptId, 'security-checking')).code, 0);
  await recordPassingChecks(dir, attemptId, ['threat-review']);
  return attemptId;
}

function rejectVerdict() {
  return { verdict: 'REJECT', securityReviewerId: SECURITY_REVIEWER };
}

test('REJECT succeeds after the work item stops requiring the security stage', async () => {
  const dir = tempProject();
  try {
    const attemptId = await reachSecurityChecking(dir);
    updateWorkItem(dir, 'demo', '1.1', {
      factory: { ...getWorkItem(dir, 'demo', '1.1').factory, securityProfile: 'dependency-basic', checks: ['unit'] },
    });

    const rejected = await transition(dir, attemptId, 'rejected', rejectVerdict());
    assert.equal(rejected.code, 0, rejected.err + rejected.out);
    assert.equal(getAttempt(dir, attemptId).state, 'rejected');
  } finally {
    cleanup(dir);
  }
});

test('REJECT succeeds when the work item can no longer be found', async () => {
  const dir = tempProject();
  try {
    const attemptId = await reachSecurityChecking(dir);
    removeWorkItemFile(dir, 'demo', '1.1');

    const rejected = await transition(dir, attemptId, 'rejected', rejectVerdict());
    assert.equal(rejected.code, 0, rejected.err + rejected.out);
    assert.equal(getAttempt(dir, attemptId).state, 'rejected');
  } finally {
    cleanup(dir);
  }
});

test('security-checking entry is allowed for security-sensitive work', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir);
    const attemptId = await startAttempt(dir);
    await reachVerifying(dir, attemptId, ['unit']);

    const entered = await transition(dir, attemptId, 'security-checking');
    assert.equal(entered.code, 0, entered.err + entered.out);
    assert.equal(getAttempt(dir, attemptId).state, 'security-checking');
  } finally {
    cleanup(dir);
  }
});

test('security-checking entry is refused when the work item cannot be found', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir);
    const attemptId = await startAttempt(dir);
    await reachVerifying(dir, attemptId, ['unit']);
    removeWorkItemFile(dir, 'demo', '1.1');

    const entered = await transition(dir, attemptId, 'security-checking');
    assert.notEqual(entered.code, 0);
    assert.equal(getAttempt(dir, attemptId).state, 'verifying');
  } finally {
    cleanup(dir);
  }
});

test('REJECT is refused without a verdict, without a reviewer, or from the implementer', async () => {
  const cases = [
    { verdict: 'REJECT', securityReviewerId: SECURITY_REVIEWER, label: 'no verdict', omit: 'verdict' },
    { verdict: 'REJECT', label: 'no reviewer', omit: 'securityReviewerId' },
    { verdict: 'REJECT', securityReviewerId: IMPLEMENTER, label: 'implementer as reviewer' },
  ];
  for (const { label, omit, ...evidence } of cases) {
    const dir = tempProject();
    try {
      const attemptId = await reachSecurityChecking(dir);
      if (omit) delete evidence[omit];
      const rejected = await transition(dir, attemptId, 'rejected', evidence);
      assert.notEqual(rejected.code, 0, label);
      assert.equal(getAttempt(dir, attemptId).state, 'security-checking', label);
    } finally {
      cleanup(dir);
    }
  }
});

test('security-checking entry is refused for work that does not require the stage', async () => {
  const dir = tempProject();
  try {
    await seedChange(dir, { securityProfile: 'dependency-basic', checks: ['unit'], roles: ['engineer', 'reviewer', 'scribe'] });
    assert.equal(getWorkItem(dir, 'demo', '1.1').factory.securityProfile, 'dependency-basic');
    const attemptId = await startAttempt(dir);
    await reachVerifying(dir, attemptId, ['unit']);

    const entered = await transition(dir, attemptId, 'security-checking');
    assert.notEqual(entered.code, 0, 'entry to security-checking must be refused');
    assert.equal(getAttempt(dir, attemptId).state, 'verifying');
  } finally {
    cleanup(dir);
  }
});
