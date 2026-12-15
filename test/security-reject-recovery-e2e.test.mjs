import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { retryKey } from '../src/lib/red-evidence.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { nodeCheck, writeJson } from './factory-project.mjs';

const IMPLEMENTER = 'bc-engineer-1';
const SECURITY_REVIEWER = 'bc-security-reviewer-1';
const OTHER = 'reviewer-2';
const POLICY_VERSIONS = [1, 2];

function ok(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result;
}

function git(cwd, args) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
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
  const file = path.join(dir, '.gitignore');
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const lines = ['.factory/attempts/*', '!.factory/attempts/.gitkeep', '.factory/work/', '.factory/ledger.jsonl', '.factory/orchestration/*', '!.factory/orchestration/.gitkeep', '.factory/approvals/*', '!.factory/approvals/.gitkeep'];
  const extras = lines.filter((line) => !existing.split('\n').includes(line));
  if (extras.length) fs.writeFileSync(file, `${existing}${existing && !existing.endsWith('\n') ? '\n' : ''}${extras.join('\n')}\n`);
  git(dir, ['add', '-A']);
  if (git(dir, ['status', '--porcelain']).length > 0) {
    const tree = git(dir, ['write-tree']);
    let parent = '';
    try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
    git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'checkpoint'])]);
  }
}

function setUnitCheck(dir, script) {
  writeJson(dir, '.factory/checks.json', {
    schemaVersion: 1,
    checks: { unit: nodeCheck(script) },
  });
}

function digest(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function startCause(dir, attemptId) {
  return getWorkItem(dir, 'demo', '1.1').attemptHistory.find((entry) => entry.attemptId === attemptId)?.cause;
}

function evidenceDigest(dir, attemptId) {
  return digest(getAttempt(dir, attemptId).evidence);
}

function principalArgs(policyVersion, subject) {
  return policyVersion >= 2 ? ['--principal-provider', 'local', '--principal-subject', subject] : [];
}

async function seedChange(dir, policyVersion) {
  ok(await idefactory(dir, ['init']));
  const configPath = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  config.governance.policyVersion = policyVersion;
  if (policyVersion >= 2) {
    fs.writeFileSync(path.join(dir, 'verify-principal.mjs'), [
      'process.stdout.write(JSON.stringify({',
      '  provider: process.env.FACTORY_PRINCIPAL_PROVIDER,',
      '  subject: process.env.FACTORY_PRINCIPAL_SUBJECT,',
      '  issuer: "local-test",',
      '}));',
      '',
    ].join('\n'));
    config.governance.principalVerifier = { argv: [process.execPath, 'verify-principal.mjs'], timeoutMs: 5000, provider: 'local' };
  }
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  setUnitCheck(dir, 'process.exit(1)');
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
    '- [ ] 1.1 Stage fixture',
    '  factory:',
    '    kind: general',
    '    dependencies: []',
    '    checks: [unit]',
    '    securityProfile: security-sensitive',
    '    verificationProfile: cli',
    '    roles: [engineer, security-reviewer, reviewer, scribe]',
    '',
  ].join('\n'));
  ok(await idefactory(dir, ['sync-tasks', 'demo']));
}

async function startAttempt(dir) {
  const started = ok(await idefactory(dir, ['attempt', 'start', 'demo', '1.1']));
  return JSON.parse(started.out).id;
}

async function transition(dir, attemptId, state, evidence = {}) {
  return idefactory(dir, ['attempt', 'transition', attemptId, state, '--evidence', JSON.stringify(evidence)]);
}

async function reachSecurityChecking(dir) {
  const attemptId = await startAttempt(dir);
  setUnitCheck(dir, 'process.exit(1)');
  ensureCleanGitCommit(dir);
  ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit', '--red']));
  ok(await transition(dir, attemptId, 'implementing', { implementerId: IMPLEMENTER }));
  ok(await transition(dir, attemptId, 'red-confirmed'));
  setUnitCheck(dir, 'process.exit(0)');
  ensureCleanGitCommit(dir);
  ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']));
  ok(await transition(dir, attemptId, 'verifying'));
  ok(await transition(dir, attemptId, 'security-checking'));
  return attemptId;
}

function lockoutIdFrom(result) {
  const match = result.out.match(/Created lockout (\S+)/);
  assert.ok(match, result.out);
  return match[1];
}

async function rewriteAttempt(dir, attemptId, mutate) {
  const file = attemptPath(dir, attemptId);
  const original = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, JSON.stringify(mutate(getAttempt(dir, attemptId)), null, 2));
  return () => fs.writeFileSync(file, original);
}

for (const policyVersion of POLICY_VERSIONS) {
  test(`a security rejection is refused, then accepted, locked out, resolved, and replaced under policy version ${policyVersion}`, async () => {
    const dir = tempProject();
    try {
      await seedChange(dir, policyVersion);
      const rejectedId = await reachSecurityChecking(dir);
      assert.equal(getAttempt(dir, rejectedId).state, 'security-checking');

      const implementerReviewer = await transition(dir, rejectedId, 'rejected', {
        verdict: 'REJECT', securityReviewerId: IMPLEMENTER,
      });
      assert.notEqual(implementerReviewer.code, 0);
      assert.equal(getAttempt(dir, rejectedId).state, 'security-checking');

      const noVerdict = await transition(dir, rejectedId, 'rejected', { securityReviewerId: SECURITY_REVIEWER });
      assert.notEqual(noVerdict.code, 0);
      assert.equal(getAttempt(dir, rejectedId).state, 'security-checking');

      ok(await transition(dir, rejectedId, 'rejected', { verdict: 'REJECT', securityReviewerId: SECURITY_REVIEWER }));
      assert.equal(getAttempt(dir, rejectedId).state, 'rejected');
      const evidenceAfterReject = evidenceDigest(dir, rejectedId);

      const lockout = lockoutIdFrom(ok(await idefactory(dir, [
        'lockout', 'create', '--agent', IMPLEMENTER, '--reviewer', SECURITY_REVIEWER, '--reason', 'security rejection',
      ])));
      const stopped = await idefactory(dir, ['run', '--change', 'demo', '--json']);
      assert.notEqual(stopped.code, 0, stopped.out);
      const stop = JSON.parse(stopped.out);
      assert.equal(stop.stopReason, 'lockout');
      assert.equal(stop.blocked.invariant.code, 'reviewer-lockout');

      const lockedAgentResolves = await idefactory(dir, [
        'lockout', 'resolve', lockout, '--resolver', IMPLEMENTER, '--reason', 'fixed', ...principalArgs(policyVersion, IMPLEMENTER),
      ]);
      assert.notEqual(lockedAgentResolves.code, 0);
      assert.match(lockedAgentResolves.err, /other than the locked agent/);

      ok(await idefactory(dir, ['lockout', 'resolve', lockout, '--resolver', OTHER, '--reason', 'security fix recorded']));

      const replacementId = await startAttempt(dir);
      assert.notEqual(replacementId, rejectedId);
      assert.equal(startCause(dir, replacementId), 'after-rejection');
      assert.equal(evidenceDigest(dir, rejectedId), evidenceAfterReject);
    } finally {
      cleanup(dir);
    }
  });

  test(`a live attempt that cannot be rejected is abandoned and replaced under policy version ${policyVersion}`, async () => {
    const dir = tempProject();
    try {
      await seedChange(dir, policyVersion);
      const liveId = await reachSecurityChecking(dir);

      const blockedStart = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
      assert.notEqual(blockedStart.code, 0);
      assert.match(blockedStart.err, /attempt-active|has recorded evidence/);

      const abandon = (by, extra = []) => idefactory(dir, [
        'attempt', 'abandon', liveId, '--by', by, '--reason', 'security review cannot finish', ...principalArgs(policyVersion, by), ...extra,
      ]);

      const byImplementer = await abandon(IMPLEMENTER);
      assert.notEqual(byImplementer.code, 0);
      assert.match(byImplementer.err, /differ from the implementer/);
      assert.equal(getAttempt(dir, liveId).state, 'security-checking');

      const lockout = lockoutIdFrom(ok(await idefactory(dir, [
        'lockout', 'create', '--agent', IMPLEMENTER, '--reviewer', SECURITY_REVIEWER, '--reason', 'security review',
      ])));
      const underLockout = await abandon(SECURITY_REVIEWER);
      assert.notEqual(underLockout.code, 0);
      assert.match(underLockout.err, /reviewer lockout is active/);
      assert.equal(getAttempt(dir, liveId).state, 'security-checking');
      ok(await idefactory(dir, ['lockout', 'resolve', lockout, '--resolver', OTHER, '--reason', 'review restarted']));

      const restoreCap = await rewriteAttempt(dir, liveId, (attempt) => ({
        ...attempt,
        evidence: { ...attempt.evidence, retryCounts: { [retryKey('review-rejection')]: 4 } },
      }));
      const atCap = await abandon(SECURITY_REVIEWER);
      assert.notEqual(atCap.code, 0);
      assert.match(atCap.err, /retry-cap/);
      restoreCap();

      const done = JSON.parse(ok(await abandon(SECURITY_REVIEWER)).out);
      assert.equal(done.state, 'abandoned');
      assert.equal(getAttempt(dir, liveId).state, 'abandoned');
      const evidenceAfterAbandon = evidenceDigest(dir, liveId);

      const replacementId = await startAttempt(dir);
      assert.notEqual(replacementId, liveId);
      assert.equal(startCause(dir, replacementId), 'after-abandon');
      assert.equal(evidenceDigest(dir, liveId), evidenceAfterAbandon);
    } finally {
      cleanup(dir);
    }
  });
}
