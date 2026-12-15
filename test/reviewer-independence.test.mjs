import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getAttempt, transitionAttempt } from '../src/lib/attempt.mjs';
import { createLockout, resolveLockout } from '../src/lib/govern.mjs';
import { buildInsights, renderInsightsText } from '../src/lib/insights.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { git, transitionFixture } from './transition-fixture.mjs';

function setPolicy(dir, version, verifier) {
  const configPath = path.join(dir, '.factory', 'config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  config.governance.policyVersion = version;
  if (verifier) config.governance.principalVerifier = verifier;
  else delete config.governance.principalVerifier;
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

function writeVerifier(dir, allowedSubjects = ['alice@example.com', 'bob@example.com']) {
  const scriptDir = path.join(dir, '.factory', 'orchestration');
  fs.mkdirSync(scriptDir, { recursive: true });
  const script = path.join(scriptDir, 'verify-principal.mjs');
  fs.writeFileSync(script, [
    `const allowed = new Set(${JSON.stringify(allowedSubjects)});`,
    'const provider = process.env.FACTORY_PRINCIPAL_PROVIDER;',
    'const subject = process.env.FACTORY_PRINCIPAL_SUBJECT;',
    'if (!allowed.has(subject)) process.exit(2);',
    'process.stdout.write(JSON.stringify({ provider, subject, issuer: "local-test" }));',
    '',
  ].join('\n'));
  return {
    argv: [process.execPath, script],
    timeoutMs: 5000,
    provider: 'test-idp',
  };
}

async function setupAwaitingReview({ policyVersion = 1, verifierSubjects = null, implementerId = 'alice@example.com', env = {}, evidence = {} } = {}) {
  const { dir, attemptId } = await transitionFixture({ checks: ['unit'] });
  if (policyVersion >= 2) {
    setPolicy(dir, policyVersion, writeVerifier(dir, verifierSubjects || ['alice@example.com', 'bob@example.com']));
    git(dir, ['add', '.factory/config.json']);
    git(dir, ['commit', '-q', '-m', 'policy v2']);
  }
  transitionAttempt(dir, attemptId, 'implementing', {
    actorId: implementerId,
    evidence,
    env,
  });
  transitionAttempt(dir, attemptId, 'verifying', { actorId: implementerId, env });
  assert.equal((await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit'])).code, 0);
  transitionAttempt(dir, attemptId, 'awaiting-review', { actorId: implementerId, env });
  return { dir, attemptId };
}

test('policy v2 refuses acceptance when implementer and reviewer share a verified principal', async () => {
  const { dir, attemptId } = await setupAwaitingReview({
    policyVersion: 2,
    implementerId: 'alice@example.com',
    env: { IDEFACTORY_SESSION_ID: 'sess-1' },
  });
  try {
    assert.throws(
      () => transitionAttempt(dir, attemptId, 'accepted', {
        evidence: { reviewerId: 'alice@example.com', outcome: 'met', proportionality: 'fine', verdict: 'ACCEPT', sessionId: 'sess-2' },
      }),
      (err) => err.classification === 'identity-conflict',
    );
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');
  } finally {
    cleanup(dir);
  }
});

test('policy v2 refuses acceptance when reviewer principal is not confirmed', async () => {
  const { dir, attemptId } = await setupAwaitingReview({
    policyVersion: 2,
    verifierSubjects: ['alice@example.com'],
    implementerId: 'alice@example.com',
  });
  try {
    assert.throws(
      () => transitionAttempt(dir, attemptId, 'accepted', {
        evidence: { reviewerId: 'unverified@example.com', outcome: 'met', proportionality: 'fine', verdict: 'ACCEPT' },
      }),
      (err) => err.classification === 'verified-principal-required',
    );
    assert.equal(getAttempt(dir, attemptId).state, 'awaiting-review');
  } finally {
    cleanup(dir);
  }
});

test('policy v2 accepts distinct verified principals and records principal-independent', async () => {
  const { dir, attemptId } = await setupAwaitingReview({
    policyVersion: 2,
    implementerId: 'alice@example.com',
  });
  try {
    const accepted = transitionAttempt(dir, attemptId, 'accepted', {
      evidence: { reviewerId: 'bob@example.com', outcome: 'met', proportionality: 'fine', verdict: 'ACCEPT' },
    });
    assert.equal(accepted.state, 'accepted');
    assert.equal(accepted.evidence.review.independenceLevel, 'principal-independent');
    assert.equal(accepted.evidence.review.principal.subject, 'bob@example.com');
  } finally {
    cleanup(dir);
  }
});

test('policy v1 classifies distinct session or model profile as session-independent and plain ids as identity-only', async () => {
  const sess = await setupAwaitingReview({
    policyVersion: 1,
    implementerId: 'eng-1',
    env: { IDEFACTORY_SESSION_ID: 'session-a' },
  });
  const plain = await setupAwaitingReview({
    policyVersion: 1,
    implementerId: 'eng-1',
  });
  try {
    const sessAccepted = transitionAttempt(sess.dir, sess.attemptId, 'accepted', {
      evidence: { reviewerId: 'rev-1', outcome: 'met', proportionality: 'fine', verdict: 'ACCEPT' },
      env: { IDEFACTORY_SESSION_ID: 'session-b' },
    });
    assert.equal(sessAccepted.evidence.review.independenceLevel, 'session-independent');

    const idOnlyAccepted = transitionAttempt(plain.dir, plain.attemptId, 'accepted', {
      evidence: { reviewerId: 'rev-1', outcome: 'met', proportionality: 'fine', verdict: 'ACCEPT' },
    });
    assert.equal(idOnlyAccepted.evidence.review.independenceLevel, 'identity-only');
  } finally {
    cleanup(sess.dir);
    cleanup(plain.dir);
  }
});

test('lockout resolve refuses the rejected attempt implementer under policy v1 and v2', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    setPolicy(dir, 2, writeVerifier(dir, ['alice@example.com', 'bob@example.com']));

    const created = createLockout(dir, {
      agent: 'engineer-role',
      reviewer: 'bob@example.com',
      reason: 'retry-cap',
      cause: 'retry-cap',
      attemptId: 'att-rejected-1',
      implementerId: 'alice@example.com',
      implementerPrincipal: {
        provider: 'test-idp',
        subject: 'alice@example.com',
        issuer: 'local-test',
        verifiedAt: new Date().toISOString(),
      },
    });
    const record = JSON.parse(fs.readFileSync(created.createdPath, 'utf8'));
    assert.equal(record.attemptId, 'att-rejected-1');
    assert.equal(record.implementerId, 'alice@example.com');

    assert.throws(
      () => resolveLockout(dir, created.id, { resolver: 'alice@example.com', reason: 'self-resolving' }),
      (err) => err.classification === 'identity-conflict',
    );

    const resolved = resolveLockout(dir, created.id, { resolver: 'bob@example.com', reason: 'reviewed findings' });
    assert.ok(fs.existsSync(resolved.resolvedPath));
  } finally {
    cleanup(dir);
  }
});

test('insights reports independence level per accepted attempt and handles legacy attempts as unknown', () => {
  const report = buildInsights({
    attempts: [
      {
        id: 'att-1',
        change: 'demo',
        taskId: '1.1',
        state: 'finalized',
        createdAt: '2026-12-10T10:00:00.000Z',
        history: [{ state: 'planned', at: '2026-12-10T10:00:00.000Z' }, { state: 'finalized', at: '2026-12-10T10:05:00.000Z' }],
        evidence: { review: { verdict: 'ACCEPT', independenceLevel: 'principal-independent' } },
      },
      {
        id: 'att-2',
        change: 'demo',
        taskId: '1.2',
        state: 'accepted',
        createdAt: '2026-12-10T10:10:00.000Z',
        history: [{ state: 'planned', at: '2026-12-10T10:10:00.000Z' }, { state: 'accepted', at: '2026-12-10T10:15:00.000Z' }],
        evidence: { review: { verdict: 'ACCEPT', independenceLevel: 'session-independent' } },
      },
      {
        id: 'att-3',
        change: 'demo',
        taskId: '1.3',
        state: 'finalized',
        createdAt: '2026-12-10T10:20:00.000Z',
        history: [{ state: 'planned', at: '2026-12-10T10:20:00.000Z' }, { state: 'finalized', at: '2026-12-10T10:25:00.000Z' }],
        evidence: { review: { verdict: 'ACCEPT' } },
      },
    ],
    events: [],
    sessions: [],
    unreadable: { attempts: 0, events: 0, sessions: 0 },
  });

  const group = report.groups[0];
  assert.deepEqual(group.independence.counts, {
    'principal-independent': 1,
    'session-independent': 1,
    'identity-only': 0,
    unknown: 1,
  });
  assert.deepEqual(group.independence.attempts, [
    { id: 'att-1', change: 'demo', taskId: '1.1', independenceLevel: 'principal-independent' },
    { id: 'att-2', change: 'demo', taskId: '1.2', independenceLevel: 'session-independent' },
    { id: 'att-3', change: 'demo', taskId: '1.3', independenceLevel: 'unknown' },
  ]);

  const text = renderInsightsText(report);
  assert.match(text, /Independence/);
  assert.match(text, /att-1: principal-independent/);
  assert.match(text, /att-2: session-independent/);
  assert.match(text, /att-3: unknown/);
});
