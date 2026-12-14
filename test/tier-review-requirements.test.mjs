import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { AUTHORITY } from '../src/lib/authority.mjs';
import { initProject as install } from '../src/lib/install.mjs';
import { approve, doctor } from '../src/lib/govern.mjs';
import { resolveRequirements } from '../src/lib/required-checks.mjs';
import { evaluateTierCompletionGates } from '../src/lib/risk-gates.mjs';
import { readTiersConfig, resolveEffectiveTier } from '../src/lib/risk-tiers.mjs';
import { upsertWorkItem as saveWorkItem } from '../src/lib/work.mjs';
import { cleanup, tempProject } from './helpers.mjs';

function initGitRepo(project) {
  execFileSync('git', ['init', '-b', 'main'], { cwd: project, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: project, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: project, stdio: 'ignore' });
  fs.writeFileSync(path.join(project, 'README.md'), 'hello\n');
  execFileSync('git', ['add', '.'], { cwd: project, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: project, stdio: 'ignore' });
}

function gitHead(project) {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: project, encoding: 'utf8' }).trim();
}

function writeFakeVerifier(project) {
  const script = path.join(project, 'verify-principal.mjs');
  fs.writeFileSync(
    script,
    `const subject = process.argv[2] || 'reviewer@example.com';
console.log(JSON.stringify({
  provider: 'test-idp',
  subject,
  issuer: 'https://idp.example.com',
  verifiedAt: new Date().toISOString(),
}));
`,
  );
  return [process.execPath, script];
}

function setPolicyV2(project, verifierArgv) {
  const file = path.join(project, '.factory', 'config.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  config.governance = {
    ...(config.governance || {}),
    policyVersion: 2,
    principalVerifier: {
      provider: 'test-idp',
      argv: verifierArgv,
    },
  };
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

function writeWorkItem(project, change, id, factory) {
  const item = {
    id,
    change,
    title: `Task ${id}`,
    status: 'in-progress',
    dependencies: [],
    factory,
  };
  saveWorkItem(project, item);
  return item;
}

test('install scaffolds tier review defaults and preserves existing tiers.json', () => {
  const project = tempProject();
  try {
    install(project);
    const loaded = readTiersConfig(project);
    assert.equal(loaded.exists, true);
    assert.equal(loaded.error, null);
    assert.deepEqual(loaded.config.tiers.T0.review, {
      humanCodeReview: false,
      verifiedApproval: false,
      requirePolicyV2: false,
    });
    assert.deepEqual(loaded.config.tiers.T2.review, {
      humanCodeReview: true,
      verifiedApproval: false,
      requirePolicyV2: false,
    });
    assert.deepEqual(loaded.config.tiers.T3.review, {
      humanCodeReview: true,
      verifiedApproval: true,
      requirePolicyV2: true,
    });

    const tiersFile = path.join(project, '.factory', 'tiers.json');
    const custom = `${JSON.stringify({ ...loaded.config, customMarker: true }, null, 2)}\n`;
    fs.writeFileSync(tiersFile, custom);
    install(project);
    assert.equal(fs.readFileSync(tiersFile, 'utf8'), custom);
  } finally {
    cleanup(project);
  }
});

test('readTiersConfig rejects non-boolean review fields and resolveEffectiveTier applies defaults when omitted', () => {
  const project = tempProject();
  try {
    install(project);
    const tiersFile = path.join(project, '.factory', 'tiers.json');

    // Omitted review applies defaults
    const base = JSON.parse(fs.readFileSync(tiersFile, 'utf8'));
    delete base.tiers.T2.review;
    fs.writeFileSync(tiersFile, `${JSON.stringify(base, null, 2)}\n`);
    const resolved = resolveEffectiveTier(project, { title: 'x', factory: { tier: 'T2' } });
    assert.equal(resolved.error, null);
    assert.deepEqual(resolved.review, {
      humanCodeReview: true,
      verifiedApproval: false,
      requirePolicyV2: false,
    });

    // Non-boolean review field fails cleanly
    base.tiers.T2.review = { humanCodeReview: 'yes' };
    fs.writeFileSync(tiersFile, `${JSON.stringify(base, null, 2)}\n`);
    const invalid = readTiersConfig(project);
    assert.equal(invalid.exists, true);
    assert.match(invalid.error, /\.factory\/tiers\.json/);
    assert.match(invalid.error, /T2/);
  } finally {
    cleanup(project);
  }
});

test('authority table includes verified-tier-approval at human/principal', () => {
  assert.equal(AUTHORITY['verified-tier-approval'].level, 'human');
  assert.equal(AUTHORITY['verified-tier-approval'].enforcement, 'principal');
});

test('T0 completes without a human gate, T2 requires code-review approval, and T3 requires policy v2 verified principal', () => {
  const project = tempProject();
  try {
    install(project);
    initGitRepo(project);
    const head = gitHead(project);

    // T0 item needs no human even when profile has humanGate: true
    const t0Item = writeWorkItem(project, 'demo', 't0', {
      tier: 'T0',
      verificationProfile: 'release',
      checks: ['lint', 'build'],
    });
    const t0Gate = evaluateTierCompletionGates(project, {
      item: t0Item,
      change: 'demo',
      task: 't0',
      implementerId: 'eng-1',
    });
    assert.equal(t0Gate.allowed, true);

    // T2 item without code-review is refused (even with a complete approval)
    const t2Item = writeWorkItem(project, 'demo', 't2', {
      tier: 'T2',
      verificationProfile: 'frontend-low',
      checks: ['unit'],
    });
    const t2Missing = evaluateTierCompletionGates(project, {
      item: t2Item,
      change: 'demo',
      task: 't2',
      implementerId: 'eng-1',
    });
    assert.equal(t2Missing.allowed, false);
    assert.equal(t2Missing.action, 'code-review');
    assert.match(t2Missing.message, /code-review/i);

    const expiry = new Date(Date.now() + 3600_000).toISOString();
    approve(project, 'appr-complete-only', 'complete only', {
      change: 'demo',
      task: 't2',
      sourceRevision: head,
      action: 'complete',
      approver: 'human-reviewer',
      expiry,
    });
    const t2CompleteOnly = evaluateTierCompletionGates(project, {
      item: t2Item,
      change: 'demo',
      task: 't2',
      implementerId: 'eng-1',
    });
    assert.equal(t2CompleteOnly.allowed, false);
    assert.equal(t2CompleteOnly.action, 'code-review');

    approve(project, 'appr-code-review', 'human code review', {
      change: 'demo',
      task: 't2',
      sourceRevision: head,
      action: 'code-review',
      approver: 'human-reviewer',
      expiry,
    });
    const t2Allowed = evaluateTierCompletionGates(project, {
      item: t2Item,
      change: 'demo',
      task: 't2',
      implementerId: 'eng-1',
    });
    assert.equal(t2Allowed.allowed, true);

    // T3 item under policy v1 is refused
    const t3Item = writeWorkItem(project, 'demo', 't3', {
      tier: 'T3',
      verificationProfile: 'frontend-low',
      checks: ['unit'],
    });
    approve(project, 'appr-t3-cr-v1', 'cr v1', {
      change: 'demo',
      task: 't3',
      sourceRevision: head,
      action: 'code-review',
      approver: 'human-reviewer',
      expiry,
    });
    const t3V1 = evaluateTierCompletionGates(project, {
      item: t3Item,
      change: 'demo',
      task: 't3',
      implementerId: 'eng-1',
    });
    assert.equal(t3V1.allowed, false);
    assert.match(t3V1.message, /policy version 2/i);

    // Upgrade to policy v2 with verified principal
    const verifier = writeFakeVerifier(project);
    setPolicyV2(project, verifier);
    execFileSync('git', ['add', '.'], { cwd: project, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'policy v2'], { cwd: project, stdio: 'ignore' });
    const headV2 = gitHead(project);

    approve(project, 'appr-t3-cr-v2', 'cr v2', {
      change: 'demo',
      task: 't3',
      sourceRevision: headV2,
      action: 'code-review',
      approver: 'reviewer@example.com',
      principalProvider: 'test-idp',
      principalSubject: 'reviewer@example.com',
      expiry,
    });
    approve(project, 'appr-t3-complete-v2', 'complete v2', {
      change: 'demo',
      task: 't3',
      sourceRevision: headV2,
      action: 'complete',
      approver: 'reviewer@example.com',
      principalProvider: 'test-idp',
      principalSubject: 'reviewer@example.com',
      expiry,
    });
    const t3V2 = evaluateTierCompletionGates(project, {
      item: t3Item,
      change: 'demo',
      task: 't3',
      implementerId: 'eng-1',
    });
    assert.equal(t3V2.allowed, true);
  } finally {
    cleanup(project);
  }
});

test('resolveRequirements and doctor report tier review and T3 policy v2 readiness', () => {
  const project = tempProject();
  try {
    install(project);
    const configFile = path.join(project, '.factory', 'config.json');
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    config.setup = { ...(config.setup || {}), noTestDecision: 'unit-only' };
    fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);

    // Policy v1 with no open T3 item stays healthy
    const healthy = doctor(project);
    assert.equal(healthy.errors.some((e) => /policy version 2/i.test(e)), false);

    // T2 requirements disclose code-review
    const t2Item = writeWorkItem(project, 'demo', 't2', {
      tier: 'T2',
      verificationProfile: 'frontend-low',
      checks: ['unit'],
    });
    const t2Req = resolveRequirements(project, t2Item);
    assert.equal(t2Req.humanDecisions.some((d) => d.action === 'code-review' && d.required), true);

    // Open T3 item under policy v1 fails doctor and reports problem in resolveRequirements
    const t3Item = writeWorkItem(project, 'demo', 't3', {
      tier: 'T3',
      verificationProfile: 'frontend-low',
      checks: ['unit'],
    });
    const t3Req = resolveRequirements(project, t3Item);
    assert.equal(t3Req.problems.some((p) => p.id === 'tier-policy-v2'), true);

    const unhealthy = doctor(project);
    assert.equal(unhealthy.errors.some((e) => e.includes('demo/t3') && /policy version 2/i.test(e)), true);
  } finally {
    cleanup(project);
  }
});
