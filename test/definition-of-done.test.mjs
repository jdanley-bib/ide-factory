import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { getAttempt } from '../src/lib/attempt.mjs';
import { completeWorkItem } from '../src/lib/complete.mjs';
import {
  evaluateDefinitionOfDone,
  readDefinitionOfDoneConfig,
  recordConfirmation,
} from '../src/lib/definition-of-done.mjs';
import { recordDemo } from '../src/lib/demo-evidence.mjs';
import { finalizationJournalPath } from '../src/lib/finalization-recovery.mjs';
import { recordHumanAcceptance, recordOutcomeVerdict } from '../src/lib/po-acceptance.mjs';
import { getWorkItem, updateWorkItem } from '../src/lib/work.mjs';
import { isMutatingCommand } from '../src/lib/writer-lease.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, readJson, writeJson } from './factory-project.mjs';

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

/**
 * Seed a project whose attempt is accepted with a passing unit check at a
 * clean HEAD. `dodConfig` is written before the commit so completion sees a
 * clean worktree: an object replaces the scaffolded file, `null` removes it,
 * and `'keep'` leaves the initialized template (with the raw flags passed
 * through `initIo`, the helper does not strip it).
 */
async function seedAccepted(dir, { dodConfig = 'keep', initIo = {}, checks = ['unit'] } = {}) {
  ok(await idefactory(dir, ['init'], {}, initIo));
  const registry = { unit: nodeCheck('process.exit(0)') };
  for (const kind of checks) registry[kind] = nodeCheck('process.exit(0)');
  writeJson(dir, '.factory/checks.json', { schemaVersion: 1, checks: registry });
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), TASKS);
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/value-brief.md'), BRIEF);
  if (dodConfig === null) {
    fs.rmSync(path.join(dir, '.factory/definition-of-done.json'), { force: true });
  } else if (dodConfig !== 'keep') {
    writeJson(dir, '.factory/definition-of-done.json', dodConfig);
  }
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

function dodConfigFor(tiers) {
  return { schemaVersion: 1, tiers };
}

const MANUAL_METRIC = { id: 'metric-and-baseline-recorded', kind: 'manual' };
const MANUAL_TRACKER = { id: 'tracker-updated', kind: 'manual' };

test('loader: absent file is not an error and enforces nothing', () => {
  const dir = tempProject();
  try {
    const loaded = readDefinitionOfDoneConfig(dir);
    assert.equal(loaded.exists, false);
    assert.equal(loaded.error, null);
    assert.equal(loaded.config, null);
    const evaluation = evaluateDefinitionOfDone(dir, {});
    assert.equal(evaluation.exists, false);
    assert.equal(evaluation.allowed, true);
    assert.deepEqual(evaluation.missing, []);
  } finally {
    cleanup(dir);
  }
});

test('loader: valid multi-tier file normalizes defaults', () => {
  const dir = tempProject();
  try {
    writeJson(dir, '.factory/definition-of-done.json', dodConfigFor({
      T0: { items: [] },
      T1: {
        items: [
          { id: 'demo-accepted', kind: 'derived', source: 'po-acceptance' },
          { id: 'metric-and-baseline-recorded', kind: 'manual' },
          { id: 'release-note-present', kind: 'derived', source: 'path', path: 'CHANGELOG.md', when: 'after-complete' },
          { id: 'project-note', kind: 'manual', label: 'extra annotations are ignored' },
        ],
      },
    }));
    const loaded = readDefinitionOfDoneConfig(dir);
    assert.equal(loaded.exists, true);
    assert.equal(loaded.error, null);
    assert.equal(loaded.config.schemaVersion, 1);
    const t1 = loaded.config.tiers.T1.items;
    assert.equal(t1[0].when, 'complete');
    assert.equal(t1[1].when, 'complete');
    assert.equal(t1[2].when, 'after-complete');
    assert.equal(t1[2].path, 'CHANGELOG.md');
    assert.deepEqual(loaded.config.tiers.T0.items, []);
  } finally {
    cleanup(dir);
  }
});

test('loader: invalid configurations fail closed naming file, tier, and item', () => {
  const cases = [
    ['invalid JSON', '{nope', /invalid JSON in \.factory\/definition-of-done\.json/],
    ['unsupported schemaVersion', { schemaVersion: 2, tiers: {} }, /unsupported schemaVersion 2.*definition-of-done\.json/],
    ['missing schemaVersion', { tiers: {} }, /unsupported schemaVersion null/],
    ['tiers not an object', { schemaVersion: 1, tiers: [] }, /must define a tiers object/],
    ['unknown tier', dodConfigFor({ T9: { items: [] } }), /unknown tier id "T9"/],
    ['items not an array', dodConfigFor({ T1: {} }), /tier "T1".*must define an items array/],
    ['duplicate id', dodConfigFor({ T1: { items: [MANUAL_METRIC, MANUAL_METRIC] } }), /duplicate .* "metric-and-baseline-recorded" for tier "T1"/],
    ['unknown kind', dodConfigFor({ T1: { items: [{ id: 'x', kind: 'automatic' }] } }), /item "x" for tier "T1".*kind/],
    ['unknown source', dodConfigFor({ T1: { items: [{ id: 'x', kind: 'derived', source: 'magic' }] } }), /item "x" for tier "T1".*unknown derived source "magic"/],
    ['unknown when', dodConfigFor({ T1: { items: [{ id: 'x', kind: 'manual', when: 'later' }] } }), /item "x" for tier "T1".*unknown when "later"/],
    ['path item without path', dodConfigFor({ T1: { items: [{ id: 'release-note-present', kind: 'derived', source: 'path' }] } }), /item "release-note-present".*must define a project-relative path/],
    ['path escaping project', dodConfigFor({ T1: { items: [{ id: 'release-note-present', kind: 'derived', source: 'path', path: '../CHANGELOG.md' }] } }), /project-relative path with no "\.\."/],
    ['absolute path', dodConfigFor({ T1: { items: [{ id: 'release-note-present', kind: 'derived', source: 'path', path: '/tmp/CHANGELOG.md' }] } }), /project-relative path/],
  ];
  for (const [label, content, pattern] of cases) {
    const dir = tempProject();
    try {
      fs.mkdirSync(path.join(dir, '.factory'), { recursive: true });
      const text = typeof content === 'string' ? content : `${JSON.stringify(content, null, 2)}\n`;
      fs.writeFileSync(path.join(dir, '.factory/definition-of-done.json'), text);
      const loaded = readDefinitionOfDoneConfig(dir);
      assert.equal(loaded.exists, true, label);
      assert.ok(loaded.error, `${label}: expected a loader error`);
      assert.match(loaded.error, pattern, label);
      assert.equal(loaded.config, null, label);
    } finally {
      cleanup(dir);
    }
  }
});

test('init scaffolds the template defaults; a project without the file reports no definition-of-done error', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init'], {}, { rawDefinitionOfDone: true }));
    const scaffolded = readJson(dir, '.factory/definition-of-done.json');
    const template = JSON.parse(fs.readFileSync(
      path.join(repoRoot, 'templates/factory/definition-of-done.json'), 'utf8',
    ));
    assert.deepEqual(scaffolded, template);
    assert.deepEqual(scaffolded.tiers.T0.items, []);
    assert.deepEqual(
      scaffolded.tiers.T1.items.map((entry) => entry.id),
      ['demo-accepted', 'metric-and-baseline-recorded', 'tracker-updated'],
    );
    assert.deepEqual(
      scaffolded.tiers.T2.items.map((entry) => entry.id),
      ['demo-accepted', 'metric-and-baseline-recorded', 'tracker-updated', 'flag-recorded', 'release-note-present'],
    );
    const releaseNote = scaffolded.tiers.T2.items.find((entry) => entry.id === 'release-note-present');
    assert.equal(releaseNote.source, 'path');
    assert.equal(releaseNote.path, 'CHANGELOG.md');
    const archived = scaffolded.tiers.T3.items.find((entry) => entry.id === 'change-archived');
    assert.equal(archived.when, 'after-complete');

    fs.rmSync(path.join(dir, '.factory/definition-of-done.json'));
    writeJson(dir, '.factory/checks.json', {
      schemaVersion: 1,
      checks: { unit: nodeCheck('process.exit(0)') },
    });
    const doc = await idefactory(dir, ['doctor']);
    assert.equal(doc.code, 0, doc.out + doc.err);
    assert.doesNotMatch(doc.out + doc.err, /definition-of-done/);
  } finally {
    cleanup(dir);
  }
});

test('manual confirmations append with value and confirmer; refusals write nothing', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({
        T1: {
          items: [
            { id: 'demo-accepted', kind: 'derived', source: 'po-acceptance' },
            MANUAL_METRIC,
            MANUAL_TRACKER,
          ],
        },
      }),
    });

    const { record } = recordConfirmation(dir, attemptId, {
      item: 'metric-and-baseline-recorded', by: PO_AGENT, value: 'activation rate baseline 12%',
    });
    assert.equal(record.item, 'metric-and-baseline-recorded');
    assert.equal(record.by, PO_AGENT);
    assert.equal(record.value, 'activation rate baseline 12%');
    assert.match(record.time, /^\d{4}-\d{2}-\d{2}T/);

    recordConfirmation(dir, attemptId, {
      item: 'tracker-updated', by: PO_AGENT, value: 'tracker item moved to Done', note: 'board', 
    });
    recordConfirmation(dir, attemptId, {
      item: 'metric-and-baseline-recorded', by: HUMAN_PO, value: 'activation rate baseline 12% (rechecked)',
    });
    let evidence = getAttempt(dir, attemptId).evidence.definitionOfDone;
    assert.deepEqual(
      evidence.map((entry) => entry.item),
      ['metric-and-baseline-recorded', 'tracker-updated', 'metric-and-baseline-recorded'],
    );
    assert.equal(evidence[1].note, 'board');

    const before = evidence.length;
    assert.throws(
      () => recordConfirmation(dir, attemptId, { item: 'nope', by: PO_AGENT, value: 'x' }),
      (error) => error.classification === 'done-item-unknown' && /not declared for tier T1/.test(error.message),
    );
    assert.throws(
      () => recordConfirmation(dir, attemptId, { item: 'demo-accepted', by: PO_AGENT, value: 'x' }),
      (error) => error.classification === 'done-item-derived' && /po-acceptance/.test(error.message),
    );
    assert.throws(
      () => recordConfirmation(dir, attemptId, { item: 'metric-and-baseline-recorded', by: PO_AGENT, value: '  ' }),
      (error) => error.classification === 'done-confirmation-invalid' && /--value/.test(error.message),
    );
    assert.throws(
      () => recordConfirmation(dir, attemptId, { item: 'metric-and-baseline-recorded', by: IMPLEMENTER, value: 'x' }),
      (error) => error.classification === 'identity-conflict',
    );
    assert.throws(
      () => recordConfirmation(dir, 'missing-attempt', { item: 'tracker-updated', by: PO_AGENT, value: 'x' }),
      (error) => error.classification === 'attempt-not-found',
    );
    evidence = getAttempt(dir, attemptId).evidence.definitionOfDone;
    assert.equal(evidence.length, before);
  } finally {
    cleanup(dir);
  }
});

test('derived items evaluate from PO records, declared paths, and archive state', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({
        T1: {
          items: [
            { id: 'demo-accepted', kind: 'derived', source: 'po-acceptance' },
            { id: 'release-note-present', kind: 'derived', source: 'path', path: 'CHANGELOG.md' },
            { id: 'change-archived', kind: 'derived', source: 'change-archived' },
            MANUAL_METRIC,
          ],
        },
      }),
    });
    const item = getWorkItem(dir, 'demo', '1.1');
    const evaluate = () => evaluateDefinitionOfDone(dir, { item, attempt: getAttempt(dir, attemptId) });

    let evaluation = evaluate();
    assert.equal(evaluation.allowed, false);
    assert.deepEqual(
      evaluation.missing.map((entry) => entry.id).sort(),
      ['change-archived', 'demo-accepted', 'metric-and-baseline-recorded', 'release-note-present'],
    );
    assert.match(evaluation.missing.find((e) => e.id === 'release-note-present').hint, /CHANGELOG\.md/);

    // Path and archive state satisfy their items without any record.
    // Commit them first so the demo recording below sees a clean worktree.
    fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), '# Changelog\n');
    fs.mkdirSync(path.join(dir, 'openspec/changes/archive/2026-01-01-demo'), { recursive: true });
    commitAll(dir);
    evaluation = evaluate();
    assert.ok(!evaluation.missing.some((entry) => entry.id === 'release-note-present'));
    assert.ok(!evaluation.missing.some((entry) => entry.id === 'change-archived'));

    // PO verdict recorded but human acceptance missing: hint names idefactory accept.
    recordDemoFor(dir, attemptId);
    recordOutcomeVerdict(dir, attemptId, { verdict: 'ACCEPT', by: PO_AGENT });
    evaluation = evaluate();
    const demoMissing = evaluation.missing.find((entry) => entry.id === 'demo-accepted');
    assert.ok(demoMissing);
    assert.match(demoMissing.hint, /idefactory accept /);
    recordHumanAcceptance(dir, attemptId, { by: HUMAN_PO });
    evaluation = evaluate();
    assert.ok(!evaluation.missing.some((entry) => entry.id === 'demo-accepted'));

    // A stale demo un-satisfies the derived item again.
    const demoRecord = getAttempt(dir, attemptId).evidence.demo.at(-1);
    fs.writeFileSync(path.join(dir, demoRecord.artifacts[0].storedPath), 'tampered\n');
    evaluation = evaluate();
    assert.ok(evaluation.missing.some((entry) => entry.id === 'demo-accepted'));

    // Absent config allows everything.
    fs.rmSync(path.join(dir, '.factory/definition-of-done.json'));
    evaluation = evaluate();
    assert.equal(evaluation.exists, false);
    assert.equal(evaluation.allowed, true);
    assert.deepEqual(evaluation.missing, []);
  } finally {
    cleanup(dir);
  }

  const rejectedDir = tempProject();
  try {
    const { attemptId } = await seedAccepted(rejectedDir, {
      dodConfig: dodConfigFor({
        T1: { items: [{ id: 'demo-accepted', kind: 'derived', source: 'po-acceptance' }] },
      }),
    });
    recordDemoFor(rejectedDir, attemptId);
    recordOutcomeVerdict(rejectedDir, attemptId, {
      verdict: 'REJECT_OUTCOME', by: PO_AGENT, unmet: ['Operators can export status'],
    });
    const evaluation = evaluateDefinitionOfDone(rejectedDir, {
      item: getWorkItem(rejectedDir, 'demo', '1.1'),
      attempt: getAttempt(rejectedDir, attemptId),
    });
    assert.ok(evaluation.missing.some((entry) => entry.id === 'demo-accepted'));
    assert.match(evaluation.missing[0].hint, /accept-outcome/);
  } finally {
    cleanup(rejectedDir);
  }
});

test('CLI confirm-done round-trips, respects HALT, is mutating, and documents its flags', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({ T1: { items: [MANUAL_METRIC] } }),
    });
    const done = ok(await idefactory(dir, [
      'confirm-done', attemptId,
      '--item', 'metric-and-baseline-recorded',
      '--by', PO_AGENT,
      '--value', 'activation rate baseline 12%',
    ]));
    const record = JSON.parse(done.out).record;
    assert.equal(record.item, 'metric-and-baseline-recorded');
    assert.equal(record.value, 'activation rate baseline 12%');
    assert.equal(getAttempt(dir, attemptId).evidence.definitionOfDone.length, 1);
    assert.equal(isMutatingCommand('confirm-done'), true);

    fs.writeFileSync(path.join(dir, 'HALT'), '');
    const haltedResult = await idefactory(dir, [
      'confirm-done', attemptId,
      '--item', 'metric-and-baseline-recorded',
      '--by', PO_AGENT,
      '--value', 'activation rate baseline 13%',
    ]);
    assert.notEqual(haltedResult.code, 0);
    assert.match(haltedResult.out + haltedResult.err, /HALT/);
    assert.equal(getAttempt(dir, attemptId).evidence.definitionOfDone.length, 1);
    fs.rmSync(path.join(dir, 'HALT'));

    const missingValue = await idefactory(dir, [
      'confirm-done', attemptId, '--item', 'metric-and-baseline-recorded', '--by', PO_AGENT,
    ]);
    assert.notEqual(missingValue.code, 0);
    assert.match(missingValue.out + missingValue.err, /confirm-done/);

    const help = ok(await idefactory(dir, ['help', 'confirm-done']));
    for (const flag of ['--item', '--by', '--value', '--note']) assert.ok(help.out.includes(flag), flag);
  } finally {
    cleanup(dir);
  }
});

test('complete refuses T1 unnamed baseline, writes no journal, then completes once recorded', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({ T1: { items: [MANUAL_METRIC, MANUAL_TRACKER] } }),
    });
    const journal = finalizationJournalPath(dir, attemptId);
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => error.invariant === 'definition-of-done-unmet'
        && /metric-and-baseline-recorded/.test(error.message)
        && /confirm-done/.test(error.message),
    );
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');
    assert.equal(fs.existsSync(journal), false);

    recordConfirmation(dir, attemptId, {
      item: 'metric-and-baseline-recorded', by: PO_AGENT, value: 'activation rate baseline 12%',
    });
    recordConfirmation(dir, attemptId, {
      item: 'tracker-updated', by: PO_AGENT, value: 'tracker item moved to Done',
    });
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('complete names every missing item together and never refuses for after-complete items', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({
        T1: {
          items: [
            MANUAL_METRIC,
            MANUAL_TRACKER,
            { id: 'flag-recorded', kind: 'manual' },
            { id: 'change-archived', kind: 'derived', source: 'change-archived', when: 'after-complete' },
          ],
        },
      }),
    });
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => error.invariant === 'definition-of-done-unmet'
        && /metric-and-baseline-recorded/.test(error.message)
        && /tracker-updated/.test(error.message)
        && /flag-recorded/.test(error.message)
        && !/change-archived/.test(error.message),
    );

    for (const [item, value] of [
      ['metric-and-baseline-recorded', 'activation rate baseline 12%'],
      ['tracker-updated', 'tracker item moved to Done'],
      ['flag-recorded', 'flag export-status visible to operators'],
    ]) {
      recordConfirmation(dir, attemptId, { item, by: PO_AGENT, value });
    }
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('complete judges a T0 item against the T0 list only', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      checks: ['lint', 'build'],
      dodConfig: dodConfigFor({
        T0: { items: [MANUAL_TRACKER] },
        T1: { items: [MANUAL_METRIC, MANUAL_TRACKER] },
      }),
    });
    updateWorkItem(dir, 'demo', '1.1', { factory: { ...getWorkItem(dir, 'demo', '1.1').factory, tier: 'T0' } });
    ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'lint']));
    ok(await idefactory(dir, ['verify', 'run', attemptId, '--check', 'build']));

    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {}),
      (error) => error.invariant === 'definition-of-done-unmet'
        && /tracker-updated/.test(error.message)
        && !/metric-and-baseline-recorded/.test(error.message),
    );

    recordConfirmation(dir, attemptId, {
      item: 'tracker-updated', by: PO_AGENT, value: 'tracker item moved to Done',
    });
    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('complete skips the gate when the file is absent and refuses classified on invalid config', async () => {
  const absentDir = tempProject();
  try {
    const { attemptId } = await seedAccepted(absentDir, { dodConfig: null });
    const result = completeWorkItem(absentDir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(absentDir);
  }

  const invalidDir = tempProject();
  try {
    const { attemptId } = await seedAccepted(invalidDir, {
      dodConfig: dodConfigFor({ T1: { items: [MANUAL_METRIC, MANUAL_METRIC] } }),
    });
    assert.throws(
      () => completeWorkItem(invalidDir, 'demo', '1.1', attemptId, {}),
      (error) => error.classification === 'definition-of-done-invalid'
        && /definition-of-done\.json/.test(error.message)
        && /T1/.test(error.message),
    );
    assert.equal(getWorkItem(invalidDir, 'demo', '1.1').status, 'in_progress');
    assert.equal(fs.existsSync(finalizationJournalPath(invalidDir, attemptId)), false);
  } finally {
    cleanup(invalidDir);
  }
});

test('a resumed completion proceeds from the frozen journal after a post-journal crash', async () => {
  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({ T1: { items: [MANUAL_METRIC] } }),
    });
    recordConfirmation(dir, attemptId, {
      item: 'metric-and-baseline-recorded', by: PO_AGENT, value: 'activation rate baseline 12%',
    });
    let crashed = false;
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attemptId, {
        faultHook: (boundary) => {
          if (boundary === 'after-journal-create' && !crashed) {
            crashed = true;
            throw new Error('injected crash after journal');
          }
        },
      }),
      /injected crash after journal/,
    );
    assert.equal(crashed, true);
    assert.equal(fs.existsSync(finalizationJournalPath(dir, attemptId)), true);
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');

    const result = completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    assert.equal(result.item.status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('doctor fails on invalid config and explains missing items as warnings', async () => {
  const invalidDir = tempProject();
  try {
    ok(await idefactory(invalidDir, ['init']));
    writeJson(invalidDir, '.factory/definition-of-done.json', dodConfigFor({
      T1: { items: [MANUAL_METRIC, MANUAL_METRIC] },
    }));
    const doc = await idefactory(invalidDir, ['doctor']);
    assert.notEqual(doc.code, 0);
    assert.match(doc.out + doc.err, /\.factory\/definition-of-done\.json/);
    assert.match(doc.out + doc.err, /T1/);
    assert.match(doc.out + doc.err, /metric-and-baseline-recorded/);
  } finally {
    cleanup(invalidDir);
  }

  const dir = tempProject();
  try {
    const { attemptId } = await seedAccepted(dir, {
      dodConfig: dodConfigFor({
        T1: {
          items: [
            MANUAL_METRIC,
            { id: 'change-archived', kind: 'derived', source: 'change-archived', when: 'after-complete' },
          ],
        },
      }),
    });
    let doc = await idefactory(dir, ['doctor']);
    assert.equal(doc.code, 0, doc.out + doc.err);
    assert.match(doc.out + doc.err, /metric-and-baseline-recorded/);
    assert.match(doc.out + doc.err, /confirm-done/);

    recordConfirmation(dir, attemptId, {
      item: 'metric-and-baseline-recorded', by: PO_AGENT, value: 'activation rate baseline 12%',
    });
    completeWorkItem(dir, 'demo', '1.1', attemptId, {});
    doc = await idefactory(dir, ['doctor']);
    assert.equal(doc.code, 0, doc.out + doc.err);
    assert.match(doc.out + doc.err, /change-archived/);
  } finally {
    cleanup(dir);
  }
});
