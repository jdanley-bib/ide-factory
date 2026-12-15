import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import { completeWorkItem } from '../src/lib/complete.mjs';
import { recordDemo } from '../src/lib/demo-evidence.mjs';
import { finalizationJournalPath } from '../src/lib/finalization-recovery.mjs';
import {
  evaluateOutcomeGate,
  latestPoVerdict,
  recordHumanAcceptance,
  recordOutcomeVerdict,
} from '../src/lib/po-acceptance.mjs';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { readTiersConfig, resolveTierOutcomeAcceptance } from '../src/lib/risk-tiers.mjs';
import { canonicalJson } from '../src/lib/verification-evidence.mjs';
import { getWorkItem, listWorkItems, updateWorkItem } from '../src/lib/work.mjs';
import { isMutatingCommand } from '../src/lib/writer-lease.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, readJson, writeJson } from './factory-project.mjs';

const RAW = { rawOutcomeGate: true };
const IMPLEMENTER = 'engineer-1';
const REVIEWER = 'reviewer-1';
const PO_AGENT = 'po-agent-1';
const HUMAN_PO = 'human-po';

const TASKS = [
  '- [ ] 1.1 Add parser',
  '  - Operators can export status',
  '  - Exports are redacted',
  '  factory:',
  '    kind: general',
  '    checks: [unit]',
  '    verificationProfile: cli',
  '    roles: [engineer, reviewer, scribe]',
  '',
].join('\n');

const BRIEF = [
  '# Value Brief',
  '',
  '## Problem',
  'Operators cannot export parser status.',
  '',
  '## Outcome metric',
  'Operators export status in one click, from 0% to 100% of reviews.',
  '',
  '## Slices',
  '',
  '### S1: Export status',
  'Operators can export status.',
  '',
].join('\n');

function ok(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result;
}

function sha256(text) {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

function ignoreRunState(dir) {
  const lines = [
    '.factory/attempts/*', '!.factory/attempts/.gitkeep', '.factory/work/', '.factory/ledger.jsonl',
    '.factory/orchestration/*', '!.factory/orchestration/.gitkeep', '.factory/approvals/*', '!.factory/approvals/.gitkeep',
    '.factory/observability/', '.factory/runs/', '.factory/upgrade/',
  ];
  fs.writeFileSync(path.join(dir, '.gitignore'), `${lines.join('\n')}\n`);
}

async function transition(dir, attemptId, state, evidence = {}) {
  return idefactory(dir, ['attempt', 'transition', attemptId, state, '--evidence', JSON.stringify(evidence)]);
}

/** Seed a project whose attempt is accepted with a passing unit check at a clean HEAD. */
async function seedAccepted(dir, { brief = true } = {}) {
  ok(await idefactory(dir, ['init'], {}, RAW));
  writeJson(dir, '.factory/checks.json', { schemaVersion: 1, checks: { unit: nodeCheck('process.exit(0)') } });
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), TASKS);
  if (brief) fs.writeFileSync(path.join(dir, 'openspec/changes/demo/value-brief.md'), BRIEF);
  ignoreRunState(dir);
  ok(await idefactory(dir, ['sync-tasks', 'demo']));
  const started = ok(await idefactory(dir, ['attempt', 'start', 'demo', '1.1']));
  const attemptId = JSON.parse(started.out).id;
  fs.writeFileSync(path.join(dir, 'demo-script.md'), '# Demo\n1. Run the export.\n');
  fs.writeFileSync(path.join(dir, 'export-log.txt'), 'export complete, row count 42\n');
  const head = commitAll(dir);
  ok(await transition(dir, attemptId, 'implementing', { implementerId: IMPLEMENTER }));
  ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']));
  ok(await transition(dir, attemptId, 'verifying'));
  ok(await transition(dir, attemptId, 'awaiting-review'));
  ok(await transition(dir, attemptId, 'accepted', {
    reviewerId: REVIEWER, verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine',
  }));
  return { attemptId, head };
}

function recordDemoFor(dir, attemptId) {
  return recordDemo(dir, attemptId, { script: 'demo-script.md', artifacts: ['export-log.txt'] });
}

function briefText(dir) {
  return fs.readFileSync(path.join(dir, 'openspec/changes/demo/value-brief.md'), 'utf8');
}

test('tier outcomeAcceptance defaults and doctor validation', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init'], {}, RAW));
    const loaded = readTiersConfig(dir);
    assert.equal(loaded.exists, true);
    assert.equal(loaded.error, null);
    assert.equal(resolveTierOutcomeAcceptance('T0', loaded.config.tiers.T0), false);
    assert.equal(resolveTierOutcomeAcceptance('T1', loaded.config.tiers.T1), true);
    assert.equal(resolveTierOutcomeAcceptance('T2', loaded.config.tiers.T2), true);
    assert.equal(resolveTierOutcomeAcceptance('T3', loaded.config.tiers.T3), true);

    const withoutField = readJson(dir, '.factory/tiers.json');
    for (const tier of ['T0', 'T1', 'T2', 'T3']) delete withoutField.tiers[tier].outcomeAcceptance;
    writeJson(dir, '.factory/tiers.json', withoutField);
    const reloaded = readTiersConfig(dir);
    assert.equal(reloaded.error, null);
    assert.equal(resolveTierOutcomeAcceptance('T0', reloaded.config.tiers.T0), false);
    assert.equal(resolveTierOutcomeAcceptance('T1', reloaded.config.tiers.T1), true);

    withoutField.tiers.T1.outcomeAcceptance = 'yes';
    writeJson(dir, '.factory/tiers.json', withoutField);
    const doc = await idefactory(dir, ['doctor']);
    assert.notEqual(doc.code, 0);
    assert.match(doc.out + doc.err, /\.factory\/tiers\.json/);
    assert.match(doc.out + doc.err, /T1/);
  } finally {
    cleanup(dir);
  }
});

test('ACCEPT verdict binds to the valid demo and criteria snapshot; refusals store nothing', async () => {
  const dir = tempProject();
  try {
    const { attemptId, head } = await seedAccepted(dir);
    const item = getWorkItem(dir, 'demo', '1.1');

    // No demo yet: refused and nothing stored.
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT }),
      /outcome-demo-missing|no demo record/,
    );
    assert.equal((getAttempt(dir, attemptId).evidence?.poAcceptance || []).length, 0);

    const { record } = recordDemoFor(dir, attemptId);
    const { record: verdict } = recordOutcomeVerdict(dir, attemptId, {
      verdict: 'ACCEPT', by: PO_AGENT, note: 'Demo meets the brief',
    });
    assert.equal(verdict.verdict, 'ACCEPT');
    assert.equal(verdict.by, PO_AGENT);
    assert.equal(verdict.sourceRevision, head);
    assert.match(verdict.demoDigest, /^sha256:[0-9a-f]{64}$/);
    assert.deepEqual(verdict.acceptanceCriteria, item.acceptanceCriteria);
    const { verdictDigest, ...withoutDigest } = verdict;
    assert.equal(verdictDigest, sha256(canonicalJson(withoutDigest)));
    assert.equal(verdict.demoDigest, sha256(canonicalJson(record)));
    assert.equal(getAttempt(dir, attemptId).state, 'accepted');

    // Implementer identity, unknown verdict, and unknown attempt are refused.
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: IMPLEMENTER }),
      /differ from the implementer/,
    );
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'MAYBE', by: PO_AGENT }),
      /--verdict must be one of/,
    );
    assert.throws(
      () => recordOutcomeVerdict(dir, 'no-such-attempt', { verdict: 'ACCEPT', by: PO_AGENT }),
      /attempt-not-found|Unknown attempt/,
    );
    assert.equal(getAttempt(dir, attemptId).evidence.poAcceptance.length, 1);
  } finally {
    cleanup(dir);
  }
});

test('verdict input requirements and stale demo refusal store nothing', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);

    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'REJECT_OUTCOME', by: PO_AGENT }),
      /--unmet/,
    );
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT_WITH_FOLLOWUP', by: PO_AGENT }),
      /--follow-up/,
    );

    fs.writeFileSync(path.join(dir, 'src-change.txt'), 'changed\n');
    commitAll(dir);
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT }),
      /stale.*demo status|outcome-demo-stale/,
    );
    assert.equal((getAttempt(dir, attemptId).evidence?.poAcceptance || []).length, 0);
  } finally {
    cleanup(dir);
  }
});

test('ACCEPT_WITH_FOLLOWUP appends a draft follow-up slice to the brief and queues nothing', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    const itemsBefore = listWorkItems(dir, 'demo').length;
    const tasksBefore = fs.readFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), 'utf8');

    const { record: verdict } = recordOutcomeVerdict(dir, attemptId, {
      verdict: 'ACCEPT_WITH_FOLLOWUP',
      by: PO_AGENT,
      followUp: 'Slice: export an audit log of every export.',
      unmet: ['Exports are redacted'],
    });
    const brief = briefText(dir);
    assert.match(brief, /### Follow-up slice \(draft\)/);
    assert.match(brief, /Source: demo\/1\.1 attempt/);
    assert.match(brief, /Slice: export an audit log/);
    assert.match(brief, /Exports are redacted/);
    assert.equal(verdict.followUpBlock.briefDigestAfter, sha256(brief));
    assert.equal(listWorkItems(dir, 'demo').length, itemsBefore);
    assert.equal(fs.readFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), 'utf8'), tasksBefore);
  } finally {
    cleanup(dir);
  }
});

test('ACCEPT_WITH_FOLLOWUP without a brief refuses atomically', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, { brief: false });
    recordDemoFor(dir, attemptId);
    assert.throws(
      () => recordOutcomeVerdict(dir, attemptId, {
        verdict: 'ACCEPT_WITH_FOLLOWUP', by: PO_AGENT, followUp: 'Slice: later',
      }),
      /outcome-brief-missing|no value-brief\.md/,
    );
    assert.equal((getAttempt(dir, attemptId).evidence?.poAcceptance || []).length, 0);
  } finally {
    cleanup(dir);
  }
});

test('REJECT_OUTCOME rejects the attempt and the next packet carries the unmet criteria', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);

    // The generic transition path cannot reject an accepted attempt.
    const generic = await transition(dir, attemptId, 'rejected', { reviewerId: REVIEWER, verdict: 'REJECT' });
    assert.notEqual(generic.code, 0);
    assert.equal(getAttempt(dir, attemptId).state, 'accepted');

    const { record: verdict } = recordOutcomeVerdict(dir, attemptId, {
      verdict: 'REJECT_OUTCOME',
      by: PO_AGENT,
      unmet: ['Operators can export status'],
      note: 'Demo shows no export control',
    });
    assert.deepEqual(verdict.unmet, ['Operators can export status']);
    assert.equal(getAttempt(dir, attemptId).state, 'rejected');

    const packet = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'engineer');
    assert.match(packet, /Prior rejections/);
    assert.match(packet, /outcome rejection/);
    assert.ok(packet.includes('Operators can export status'));
    assert.ok(packet.includes(attemptId));
  } finally {
    cleanup(dir);
  }
});

test('human acceptance binds to the latest verdict and enforces identity rules', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);

    // No verdict yet.
    assert.throws(
      () => recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO }),
      /outcome-verdict-missing|no current PO outcome verdict/,
    );

    const { record: v1 } = recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    for (const by of ['product-owner', IMPLEMENTER, PO_AGENT]) {
      assert.throws(() => recordHumanAcceptance(dir, attemptId, { by }), /identity-conflict|must differ|cannot accept/);
    }
    assert.equal((getAttempt(dir, attemptId).evidence?.humanAcceptance || []).length, 0);

    const { record: accepted } = recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO, note: 'Outcome accepted' });
    assert.equal(accepted.by, HUMAN_PO);
    assert.equal(accepted.verdictDigest, v1.verdictDigest);

    // A newer verdict supersedes the human acceptance.
    const { record: v2 } = recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT, note: 're-judged' });
    const attempt = getAttempt(dir, attemptId);
    assert.equal(attempt.evidence.poAcceptance.length, 2);
    assert.equal(latestPoVerdict(attempt).verdictDigest, v2.verdictDigest);
    const item = getWorkItem(dir, 'demo', '1.1');
    const gate = evaluateOutcomeGate(dir, item, attempt);
    assert.equal(gate.allowed, false);
    assert.equal(gate.code, 'outcome-human-missing');
  } finally {
    cleanup(dir);
  }
});

test('human acceptance after REJECT_OUTCOME is refused; policy v2 principal is enforced', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    recordOutcomeVerdict(dir, attemptId, {
      verdict: 'REJECT_OUTCOME', by: PO_AGENT, unmet: ['Operators can export status'],
    });
    assert.throws(
      () => recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO }),
      /REJECT_OUTCOME|outcome-rejected/,
    );
  } finally {
    cleanup(dir);
  }

  const dir2 = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir2);
    recordDemoFor(dir2, attemptId);
    recordOutcomeVerdict(dir2, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    const config = readJson(dir2, '.factory/config.json');
    const script = 'process.stdout.write(JSON.stringify({provider:process.env.FACTORY_PRINCIPAL_PROVIDER,subject:process.env.FACTORY_PRINCIPAL_SUBJECT,issuer:"test-issuer"}))';
    config.governance = {
      ...(config.governance || {}),
      policyVersion: 2,
      principalVerifier: { provider: 'test-idp', argv: [process.execPath, '-e', script] },
    };
    writeJson(dir2, '.factory/config.json', config);

    assert.throws(
      () => recordHumanAcceptance(dir2, attemptId, { by: HUMAN_PO }),
      /verified principal|verified-principal-required/,
    );
    assert.equal((getAttempt(dir2, attemptId).evidence?.humanAcceptance || []).length, 0);

    const { record } = recordHumanAcceptance(dir2, attemptId, {
      by: HUMAN_PO,
      principalProvider: 'test-idp',
      principalSubject: HUMAN_PO,
    });
    assert.equal(record.principal.provider, 'test-idp');
    assert.equal(record.principal.subject, HUMAN_PO);
    assert.equal(record.principal.issuer, 'test-issuer');
  } finally {
    cleanup(dir2);
  }
});

test('CLI accept-outcome and accept round-trip, refuse caller-supplied digests, and respect HALT', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);

    const refused = await idefactory(dir, [
      'accept-outcome', attemptId, '--verdict', 'ACCEPT', '--by', PO_AGENT, '--digest', 'sha256:deadbeef',
    ]);
    assert.notEqual(refused.code, 0);
    assert.match(refused.out + refused.err, /--digest/);
    assert.equal((getAttempt(dir, attemptId).evidence?.poAcceptance || []).length, 0);

    const verdictOut = ok(await idefactory(dir, [
      'accept-outcome', attemptId, '--verdict', 'ACCEPT', '--by', PO_AGENT, '--note', 'Demo meets the brief',
    ]));
    const verdictDoc = JSON.parse(verdictOut.out);
    assert.equal(verdictDoc.record.verdict, 'ACCEPT');
    assert.match(verdictDoc.record.verdictDigest, /^sha256:/);

    const acceptOut = ok(await idefactory(dir, ['accept', attemptId, '--by', HUMAN_PO, '--note', 'Accepted']));
    assert.equal(JSON.parse(acceptOut.out).record.by, HUMAN_PO);

    fs.writeFileSync(path.join(dir, 'HALT'), 'stop\n');
    const halted = await idefactory(dir, [
      'accept-outcome', attemptId, '--verdict', 'ACCEPT', '--by', PO_AGENT,
    ]);
    assert.notEqual(halted.code, 0);
    assert.match(halted.out + halted.err, /HALT/);
    fs.rmSync(path.join(dir, 'HALT'));

    assert.equal(isMutatingCommand('accept-outcome'), true);
    assert.equal(isMutatingCommand('accept'), true);

    const helpOutcome = ok(await idefactory(dir, ['help', 'accept-outcome']));
    for (const flag of ['--verdict', '--by', '--unmet', '--follow-up']) assert.ok(helpOutcome.out.includes(flag), flag);
    const helpAccept = ok(await idefactory(dir, ['help', 'accept']));
    for (const flag of ['--by', '--principal-provider', '--principal-subject']) assert.ok(helpAccept.out.includes(flag), flag);
  } finally {
    cleanup(dir);
  }
});

test('complete refuses T1 without an accepted outcome, writes no journal, then completes after both judgments', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    const journal = finalizationJournalPath(dir, attemptId);

    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => error.invariant === 'outcome-acceptance-missing' && /accept-outcome/.test(error.message),
    );
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');
    assert.equal(fs.existsSync(journal), false);

    recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => error.invariant === 'outcome-human-missing' && /idefactory accept /.test(error.message),
    );
    assert.equal(fs.existsSync(journal), false);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');

    recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO, note: 'Accepted' });
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('complete proceeds for T0 and when tiers.json is absent', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    updateWorkItem(dir, 'demo', '1.1', { factory: { ...getWorkItem(dir, 'demo', '1.1').factory, tier: 'T0' } });
    assert.equal(evaluateOutcomeGate(dir, getWorkItem(dir, 'demo', '1.1'), getAttempt(dir, attemptId)).allowed, true);
    const exit0 = nodeCheck('process.exit(0)');
    writeJson(dir, '.factory/checks.json', { schemaVersion: 1, checks: { unit: exit0, lint: exit0, build: exit0 } });
    commitAll(dir);
    ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']));
    ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'lint']));
    ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'build']));
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir);
  }

  const dir2 = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir2);
    fs.rmSync(path.join(dir2, '.factory/tiers.json'));
    commitAll(dir2);
    ok(await idefactory(dir2, ['verify', 'run', attemptId, '--check', 'unit']));
    const item = getWorkItem(dir2, 'demo', '1.1');
    assert.equal(evaluateOutcomeGate(dir2, item, getAttempt(dir2, attemptId)).allowed, true);
    const result = completeWorkItem(dir2, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir2);
  }
});

test('a stale verdict (demo moved or criteria changed) refuses complete naming re-record and re-judge', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO });

    // Tamper with the stored demo artifact: the demo is stale while checks stay valid.
    const demoRecord = getAttempt(dir, attemptId).evidence.demo.at(-1);
    fs.writeFileSync(path.join(dir, demoRecord.artifacts[0].storedPath), 'tampered\n');
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => /stale/.test(error.message) && /demo record/.test(error.message) && /accept-outcome/.test(error.message),
    );
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');
  } finally {
    cleanup(dir);
  }

  const dir2 = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir2);
    recordDemoFor(dir2, attemptId);
    recordOutcomeVerdict(dir2, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    recordHumanAcceptance(dir2, attemptId, { by: HUMAN_PO });
    updateWorkItem(dir2, 'demo', '1.1', { acceptanceCriteria: ['Something else'] });
    const gate = evaluateOutcomeGate(dir2, getWorkItem(dir2, 'demo', '1.1'), getAttempt(dir2, attemptId));
    assert.equal(gate.allowed, false);
    assert.match(gate.message, /stale/);
    assert.match(gate.message, /accept-outcome/);
  } finally {
    cleanup(dir2);
  }
});

test('ACCEPT_WITH_FOLLOWUP completes after human acceptance without re-demoing (brief-append exemption)', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    recordOutcomeVerdict(dir, attemptId, {
      verdict: 'ACCEPT_WITH_FOLLOWUP',
      by: PO_AGENT,
      followUp: 'Slice: export an audit log.',
    });
    recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO });
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
    assert.match(briefText(dir), /Follow-up slice \(draft\)/);
  } finally {
    cleanup(dir);
  }
});

test('a journaled completion is not re-gated on resume after a superseding verdict', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir);
    recordDemoFor(dir, attemptId);
    recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO });

    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {
        faultHook: (boundary) => {
          if (boundary === 'after-journal-create') throw new Error('injected fault at after-journal-create');
        },
      }),
      /injected fault/,
    );
    assert.equal(fs.existsSync(finalizationJournalPath(dir, attemptId)), true);

    // The gate is not re-evaluated on resume: even with the demo now stale
    // (the gate would refuse a fresh complete), the frozen journal resumes.
    const demoRecord = getAttempt(dir, attemptId).evidence.demo.at(-1);
    fs.writeFileSync(path.join(dir, demoRecord.artifacts[0].storedPath), 'tampered\n');
    assert.equal(evaluateOutcomeGate(dir, getWorkItem(dir, 'demo', '1.1'), getAttempt(dir, attemptId)).allowed, false);
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir);
  }
});
