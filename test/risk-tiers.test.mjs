import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { startAttempt, transitionAttempt } from '../src/lib/attempt.mjs';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { resolveRequirements } from '../src/lib/required-checks.mjs';
import {
  detectExistenceOnlyTest,
  matchGlob,
  matchPathRules,
  readTiersConfig,
  resolveEffectiveTier,
  setWorkItemTier,
} from '../src/lib/risk-tiers.mjs';
import { getWorkItem, upsertWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { nodeCheck, writeJson } from './factory-project.mjs';

test('init scaffolds .factory/tiers.json and preserves existing file on re-init', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const tiersFile = path.join(dir, '.factory/tiers.json');
    const parsed = JSON.parse(fs.readFileSync(tiersFile, 'utf8'));
    assert.deepEqual(parsed.tiers.T0.checks, ['lint', 'build']);
    assert.ok(parsed.tiers.T1 && parsed.tiers.T2 && parsed.tiers.T3);
    assert.ok(parsed.pathRules.some((r) => r.pattern === '**/payments/**' && r.tier === 'T2'));

    const custom = { ...parsed, customMarker: true };
    fs.writeFileSync(tiersFile, `${JSON.stringify(custom, null, 2)}\n`);
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const after = JSON.parse(fs.readFileSync(tiersFile, 'utf8'));
    assert.equal(after.customMarker, true);
  } finally {
    cleanup(dir);
  }
});

test('readTiersConfig reports malformed JSON and unknown tier ids', () => {
  const dir = tempProject();
  try {
    fs.mkdirSync(path.join(dir, '.factory'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.factory/tiers.json'), '{bad json');
    const malformed = readTiersConfig(dir);
    assert.equal(malformed.exists, true);
    assert.match(malformed.error, /invalid JSON/);

    writeJson(dir, '.factory/tiers.json', {
      schemaVersion: 1,
      tiers: { T9: { checks: ['unit'] } },
      pathRules: [],
    });
    const unknown = readTiersConfig(dir);
    assert.equal(unknown.exists, true);
    assert.match(unknown.error, /unknown tier id "T9"/);
  } finally {
    cleanup(dir);
  }
});

test('matchGlob and matchPathRules compute highest matching tier floor', () => {
  assert.equal(matchGlob('**/payments/**', 'src/payments/charge.mjs'), true);
  assert.equal(matchGlob('**/payments/**', 'payments/index.mjs'), true);
  assert.equal(matchGlob('**/payments/**', 'src/billing/charge.mjs'), false);

  const rules = [
    { pattern: 'docs/**', tier: 'T1' },
    { pattern: '**/payments/**', tier: 'T2', reason: 'money handling' },
    { pattern: 'release/**', tier: 'T3', reason: 'release' },
  ];
  const res = matchPathRules(['docs/guide.md', 'src/payments/ledger.mjs', 'release/manifest.json'], rules);
  assert.equal(res.floorTier, 'T3');
  assert.equal(res.matchedRules.length, 3);
});

test('resolveEffectiveTier raises tier to T2 when touching a T2 path rule and honors value-brief tier', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const item = {
      change: 'demo',
      id: '1.1',
      title: 'Update checkout helper',
      factory: {
        tier: 'T1',
        paths: ['src/payments/checkout.mjs'],
        inferred: [],
      },
    };
    const resolved = resolveEffectiveTier(dir, item);
    assert.equal(resolved.effectiveTier, 'T2');
    assert.equal(resolved.pathFloor.floorTier, 'T2');

    const briefItem = {
      change: 'demo',
      id: '1.2',
      title: 'Add helper',
      factory: {
        slice: { id: 's1', riskTier: 'T2' },
        inferred: ['tier'],
      },
    };
    const fromBrief = resolveEffectiveTier(dir, briefItem);
    assert.equal(fromBrief.effectiveTier, 'T2');
    assert.equal(fromBrief.proposedSource, 'value-brief');
  } finally {
    cleanup(dir);
  }
});

test('human can raise tier freely; lowering below path rule requires decision entry in .factory/decisions.md', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    upsertWorkItem(dir, {
      change: 'demo',
      id: '1.1',
      title: 'Update payments copy',
      status: 'open',
      factory: {
        tier: 'T1',
        paths: ['src/payments/copy.mjs'],
        inferred: [],
      },
    });

    // Raising T2 -> T3 succeeds without a decision record
    const raised = await idefactory(dir, ['tier', 'set', 'demo', '1.1', 'T3', '--json']);
    assert.equal(raised.code, 0, raised.err);
    assert.equal(JSON.parse(raised.out).effectiveTier, 'T3');
    assert.equal(JSON.parse(raised.out).decisionRecorded, false);

    // Lowering below T2 path rule without --by/--reason is rejected
    const rejected = await idefactory(dir, ['tier', 'set', 'demo', '1.1', 'T1']);
    assert.notEqual(rejected.code, 0);
    assert.match(rejected.err, /requires --by <who> and --reason <why>/);

    // Lowering below T2 path rule with --by and --reason records a decision in .factory/decisions.md
    const lowered = await idefactory(dir, [
      'tier', 'set', 'demo', '1.1', 'T1',
      '--by', 'jason',
      '--reason', 'copy-only change with no payment logic',
      '--json',
    ]);
    assert.equal(lowered.code, 0, lowered.err);
    const parsed = JSON.parse(lowered.out);
    assert.equal(parsed.effectiveTier, 'T1');
    assert.equal(parsed.loweredBelowFloor, true);
    assert.equal(parsed.decisionRecorded, true);

    const decisions = fs.readFileSync(path.join(dir, '.factory/decisions.md'), 'utf8');
    assert.match(decisions, /Tier Lowering: demo\/1\.1/);
    assert.match(decisions, /\*\*By:\*\* jason/);
    assert.match(decisions, /copy-only change with no payment logic/);

    const updatedItem = getWorkItem(dir, 'demo', '1.1');
    assert.equal(resolveEffectiveTier(dir, updatedItem).effectiveTier, 'T1');
  } finally {
    cleanup(dir);
  }
});

test('resolveRequirements uses tier checks for T0 and T2 and falls back to profiles.json when tiers.json is absent', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    writeJson(dir, '.factory/checks.json', {
      schemaVersion: 1,
      checks: {
        lint: nodeCheck('process.exit(0)'),
        build: nodeCheck('process.exit(0)'),
        unit: nodeCheck('process.exit(0)'),
        integration: nodeCheck('process.exit(0)'),
        contract: nodeCheck('process.exit(0)'),
        sast: nodeCheck('process.exit(0)'),
        'secret-scan': nodeCheck('process.exit(0)'),
        'dependency-audit': nodeCheck('process.exit(0)'),
      },
    });

    const t0Item = {
      change: 'demo',
      id: '1.1',
      title: 'Fix typo',
      factory: { tier: 'T0', inferred: ['checks', 'verificationProfile', 'securityProfile'] },
    };
    const t0Req = resolveRequirements(dir, t0Item);
    assert.equal(t0Req.tier, 'T0');
    assert.deepEqual(t0Req.checks.map((c) => c.kind), ['lint', 'build']);

    const t2Item = {
      change: 'demo',
      id: '1.2',
      title: 'Update payment handler',
      factory: { tier: 'T1', paths: ['src/payments/handler.mjs'], inferred: ['checks', 'verificationProfile', 'securityProfile'] },
    };
    const t2Req = resolveRequirements(dir, t2Item);
    assert.equal(t2Req.tier, 'T2');
    assert.deepEqual(
      t2Req.checks.map((c) => c.kind),
      ['unit', 'integration', 'contract', 'sast', 'secret-scan', 'dependency-audit'],
    );

    // Fallback to profiles.json when tiers.json is absent
    fs.unlinkSync(path.join(dir, '.factory/tiers.json'));
    const fallbackItem = {
      change: 'demo',
      id: '1.3',
      title: 'CLI helper',
      factory: { verificationProfile: 'cli', checks: ['unit'], inferred: [] },
    };
    const fallbackReq = resolveRequirements(dir, fallbackItem);
    assert.equal(fallbackReq.tier, undefined);
    assert.deepEqual(fallbackReq.checks.map((c) => c.kind), ['unit']);
  } finally {
    cleanup(dir);
  }
});

test('risk-gates security stage activates for T2 security-patterned checks and skips for T0 lint/build', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    writeJson(dir, '.factory/checks.json', {
      schemaVersion: 1,
      checks: {
        lint: nodeCheck('process.exit(0)'),
        build: nodeCheck('process.exit(0)'),
        unit: nodeCheck('process.exit(0)'),
        integration: nodeCheck('process.exit(0)'),
        contract: nodeCheck('process.exit(0)'),
        sast: nodeCheck('process.exit(0)'),
        'secret-scan': nodeCheck('process.exit(0)'),
        'dependency-audit': nodeCheck('process.exit(0)'),
      },
    });

    upsertWorkItem(dir, {
      change: 'demo',
      id: '1.1',
      title: 'Trivial lint fix',
      status: 'open',
      factory: { tier: 'T0', securityProfile: 'dependency-basic', inferred: ['checks', 'verificationProfile'] },
    });
    const t0Attempt = startAttempt(dir, 'demo', '1.1', { role: 'engineer' });
    transitionAttempt(dir, t0Attempt.id, 'implementing');
    transitionAttempt(dir, t0Attempt.id, 'verifying');
    assert.throws(
      () => transitionAttempt(dir, t0Attempt.id, 'security-checking'),
      /security-stage/i,
    );
    assert.throws(
      () => transitionAttempt(dir, t0Attempt.id, 'awaiting-review'),
      /requires passing check evidence for: lint, build/,
    );

    upsertWorkItem(dir, {
      change: 'demo',
      id: '1.2',
      title: 'Payment routing update',
      status: 'open',
      factory: {
        tier: 'T1',
        paths: ['src/payments/route.mjs'],
        securityProfile: 'dependency-basic',
        inferred: ['checks', 'verificationProfile'],
      },
    });
    const t2Attempt = startAttempt(dir, 'demo', '1.2', { role: 'engineer' });
    transitionAttempt(dir, t2Attempt.id, 'implementing');
    transitionAttempt(dir, t2Attempt.id, 'verifying');
    assert.throws(
      () => transitionAttempt(dir, t2Attempt.id, 'awaiting-review'),
      /security-checking/i,
    );
    const t2Sec = transitionAttempt(dir, t2Attempt.id, 'security-checking');
    assert.equal(t2Sec.state, 'security-checking');
  } finally {
    cleanup(dir);
  }
});

test('file-existence-only tests are flagged in reviewer packet and T0/T1 packets include test-effort guidelines', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    fs.mkdirSync(path.join(dir, 'test'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'test/vacuous.test.mjs'),
      "import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nassert.equal(fs.existsSync('foo.js'), true);\n",
    );
    fs.writeFileSync(
      path.join(dir, 'test/behavioral.test.mjs'),
      "import assert from 'node:assert/strict';\nimport fs from 'node:fs';\nassert.equal(fs.existsSync('foo.js'), true);\nassert.equal(1 + 1, 2);\n",
    );

    assert.equal(detectExistenceOnlyTest(fs.readFileSync(path.join(dir, 'test/vacuous.test.mjs'), 'utf8')), true);
    assert.equal(detectExistenceOnlyTest(fs.readFileSync(path.join(dir, 'test/behavioral.test.mjs'), 'utf8')), false);

    const t0Item = {
      change: 'demo',
      id: '1.1',
      title: 'Fix typo',
      acceptanceCriteria: ['Typo is fixed'],
      factory: {
        tier: 'T0',
        paths: ['test/vacuous.test.mjs', 'test/behavioral.test.mjs'],
        inferred: ['checks', 'verificationProfile', 'securityProfile'],
      },
    };
    const reviewerPacket = renderWorkPacket(dir, t0Item, 'reviewer');
    assert.match(reviewerPacket, /Risk tier: T0/);
    assert.match(reviewerPacket, /Test-effort guideline \(T0\): Lint and build only/);
    assert.match(reviewerPacket, /Acceptance evidence warnings \(file-existence-only tests\)/);
    assert.match(reviewerPacket, /test\/vacuous\.test\.mjs/);
    assert.doesNotMatch(reviewerPacket, /test\/behavioral\.test\.mjs/);

    const t1Item = {
      change: 'demo',
      id: '1.2',
      title: 'Add parser',
      acceptanceCriteria: ['Parser handles valid input'],
      factory: {
        tier: 'T1',
        inferred: ['checks', 'verificationProfile', 'securityProfile'],
      },
    };
    const t1Packet = renderWorkPacket(dir, t1Item, 'engineer');
    assert.match(t1Packet, /Risk tier: T1/);
    assert.match(t1Packet, /Test-effort guideline \(T1\): Unit tests for new logic and one acceptance test per acceptance criterion/);
  } finally {
    cleanup(dir);
  }
});
