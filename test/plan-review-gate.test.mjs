import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { readJson, writeJson } from './factory-project.mjs';
import {
  approvePlan,
  evaluatePlanApproval,
  planApprovalPath,
} from '../src/lib/plan-review.mjs';
import { readTiersConfig, resolveTierPlanReview } from '../src/lib/risk-tiers.mjs';

const RAW = { rawPlanGate: true };

function writeChange(dir, change, { tasks, brief } = {}) {
  const changeDir = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), tasks);
  if (brief !== undefined) {
    fs.writeFileSync(path.join(changeDir, 'value-brief.md'), brief);
  }
}

const T1_TASKS = [
  '- [ ] 1.1 Add checkout summary',
  '  factory:',
  '    riskTier: T1',
  '    checks: [unit]',
  '    verificationProfile: frontend-low',
  '',
].join('\n');

const T0_TASKS = [
  '- [ ] 1.1 Fix typo in README',
  '  factory:',
  '    riskTier: T0',
  '    checks: [lint]',
  '',
].join('\n');

const SAMPLE_BRIEF = [
  '# Value Brief',
  '',
  '## Problem',
  'Users cannot see checkout totals before submitting.',
  '',
  '## Outcome metric',
  'Reduce checkout abandonment from 22% to 15%.',
  '',
  '## Non-goals',
  'No tax calculation changes.',
  '',
].join('\n');

test('tier planReview defaults and doctor validation', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const loaded = readTiersConfig(dir);
    assert.equal(loaded.exists, true);
    assert.equal(loaded.error, null);
    assert.equal(resolveTierPlanReview('T0', loaded.config.tiers.T0), false);
    assert.equal(resolveTierPlanReview('T1', loaded.config.tiers.T1), true);
    assert.equal(resolveTierPlanReview('T2', loaded.config.tiers.T2), true);
    assert.equal(resolveTierPlanReview('T3', loaded.config.tiers.T3), true);

    // Omitting planReview in tiers.json falls back to T0=false, T1-T3=true.
    const withoutField = readJson(dir, '.factory/tiers.json');
    for (const t of ['T0', 'T1', 'T2', 'T3']) delete withoutField.tiers[t].planReview;
    writeJson(dir, '.factory/tiers.json', withoutField);
    const reloaded = readTiersConfig(dir);
    assert.equal(reloaded.error, null);
    assert.equal(resolveTierPlanReview('T0', reloaded.config.tiers.T0), false);
    assert.equal(resolveTierPlanReview('T1', reloaded.config.tiers.T1), true);

    // Non-boolean planReview fails doctor naming .factory/tiers.json and the tier.
    withoutField.tiers.T1.planReview = 'yes';
    writeJson(dir, '.factory/tiers.json', withoutField);
    const doc = await idefactory(dir, ['doctor']);
    assert.notEqual(doc.code, 0);
    assert.match(doc.out + doc.err, /\.factory\/tiers\.json/);
    assert.match(doc.out + doc.err, /T1/);
  } finally {
    cleanup(dir);
  }
});

test('sync-tasks refuses unapproved non-T0 change and allows T0 without approval', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    writeChange(dir, 'feat-t1', { tasks: T1_TASKS, brief: SAMPLE_BRIEF });
    writeChange(dir, 'typo-t0', { tasks: T0_TASKS });

    const refused = await idefactory(dir, ['sync-tasks', 'feat-t1'], {}, RAW);
    assert.notEqual(refused.code, 0);
    assert.match(refused.out + refused.err, /idefactory plan approve feat-t1/);
    const workDir = path.join(dir, '.factory', 'work');
    const createdT1 = fs.existsSync(workDir)
      ? fs.readdirSync(workDir).filter((f) => f.startsWith('feat-t1--'))
      : [];
    assert.equal(createdT1.length, 0);

    // T0 syncs without plan approval.
    const t0 = await idefactory(dir, ['sync-tasks', 'typo-t0'], {}, RAW);
    assert.equal(t0.code, 0, t0.out + t0.err);

    // Approving feat-t1 allows sync-tasks to succeed.
    const approved = await idefactory(
      dir,
      ['plan', 'approve', 'feat-t1', '--approver', 'human-po', '--note', 'Looks good', '--json'],
      {},
      RAW,
    );
    assert.equal(approved.code, 0, approved.out + approved.err);
    const parsed = JSON.parse(approved.out);
    assert.equal(parsed.record.change, 'feat-t1');
    assert.equal(parsed.record.approver, 'human-po');
    assert.match(parsed.record.planDigest, /^sha256:/);
    assert.match(parsed.record.valueBriefDigest, /^sha256:/);
    assert.match(parsed.record.tasksDigest, /^sha256:/);
    assert.equal(fs.existsSync(planApprovalPath(dir, 'feat-t1')), true);

    const decisions = fs.readFileSync(path.join(dir, '.factory', 'decisions.md'), 'utf8');
    assert.match(decisions, /plan approved for `feat-t1` by `human-po`/);

    const synced = await idefactory(dir, ['sync-tasks', 'feat-t1'], {}, RAW);
    assert.equal(synced.code, 0, synced.out + synced.err);
  } finally {
    cleanup(dir);
  }
});

test('editing value-brief.md or tasks.md invalidates approval and stops next', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    writeChange(dir, 'change-a', { tasks: T1_TASKS, brief: SAMPLE_BRIEF });
    writeChange(dir, 'change-b', { tasks: T1_TASKS, brief: SAMPLE_BRIEF });

    assert.equal((await idefactory(dir, ['plan', 'approve', 'change-a', '--approver', 'human-po', '--note', 'ok'], {}, RAW)).code, 0);
    assert.equal((await idefactory(dir, ['plan', 'approve', 'change-b', '--approver', 'human-po', '--note', 'ok'], {}, RAW)).code, 0);
    assert.equal((await idefactory(dir, ['sync-tasks', 'change-a'], {}, RAW)).code, 0);
    assert.equal((await idefactory(dir, ['sync-tasks', 'change-b'], {}, RAW)).code, 0);

    // Edit change-a's value-brief.md after approval.
    const updatedBrief = SAMPLE_BRIEF.replace('15%', '10%');
    fs.writeFileSync(path.join(dir, 'openspec', 'changes', 'change-a', 'value-brief.md'), updatedBrief);

    // Explicit next for change-a stops with stale approval and lists what changed.
    const nextA = await idefactory(dir, ['next', '--change', 'change-a'], {}, RAW);
    assert.notEqual(nextA.code, 0);
    assert.match(nextA.out + nextA.err, /stale/i);
    assert.match(nextA.out + nextA.err, /value-brief\.md/);
    assert.match(nextA.out + nextA.err, /Outcome metric/);
    assert.match(nextA.out + nextA.err, /idefactory plan approve change-a/);

    // Global next (with no active-change lock) skips stale change-a with a warning and hands out change-b.
    const activeChangeFile = path.join(dir, '.factory', 'active-change.txt');
    if (fs.existsSync(activeChangeFile)) fs.unlinkSync(activeChangeFile);
    const activeJson = path.join(dir, '.factory', 'active-change.json');
    if (fs.existsSync(activeJson)) fs.unlinkSync(activeJson);
    const nextAny = await idefactory(dir, ['next'], {}, RAW);
    assert.equal(nextAny.code, 0, nextAny.out + nextAny.err);
    assert.match(nextAny.out, /Warning: skipping change-a/);
    assert.match(nextAny.out, /Work item: change-b\/1\.1/);

    // Re-approving change-a clears staleness.
    assert.equal((await idefactory(dir, ['plan', 'approve', 'change-a', '--approver', 'human-po', '--note', 're-approved'], {}, RAW)).code, 0);
    const nextAAfter = await idefactory(dir, ['next', '--change', 'change-a'], {}, RAW);
    assert.equal(nextAAfter.code, 0, nextAAfter.out + nextAAfter.err);
    assert.match(nextAAfter.out, /Work item: change-a\/1\.1/);

    // Editing tasks.md also marks stale and lists changed task ids.
    const updatedTasks = `${T1_TASKS}- [ ] 1.2 Add receipt email\n`;
    fs.writeFileSync(path.join(dir, 'openspec', 'changes', 'change-a', 'tasks.md'), updatedTasks);
    const evalRes = evaluatePlanApproval(dir, 'change-a', [{ id: '1.1', done: false, factory: { riskTier: 'T1' } }]);
    assert.equal(evalRes.status, 'stale');
    assert.match(evalRes.diff.summary, /tasks\.md: added \[1\.2\]/);
  } finally {
    cleanup(dir);
  }
});

test('plan approve refuses PO self-approval and enforces policy v2 principal', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    writeChange(dir, 'self-check', { tasks: T1_TASKS, brief: SAMPLE_BRIEF });

    const selfRes = await idefactory(dir, ['plan', 'approve', 'self-check', '--approver', 'product-owner', '--note', 'self'], {}, RAW);
    assert.notEqual(selfRes.code, 0);
    assert.match(selfRes.out + selfRes.err, /product-owner/i);
    assert.equal(fs.existsSync(planApprovalPath(dir, 'self-check')), false);

    // Policy v2 without verified principal refuses and writes nothing.
    const cfg = readJson(dir, '.factory/config.json');
    cfg.governance = { ...(cfg.governance || {}), policyVersion: 2 };
    writeJson(dir, '.factory/config.json', cfg);
    const v2Fail = await idefactory(dir, ['plan', 'approve', 'self-check', '--approver', 'human-po', '--note', 'ok'], {}, RAW);
    assert.notEqual(v2Fail.code, 0);
    assert.equal(fs.existsSync(planApprovalPath(dir, 'self-check')), false);

    // Missing change refuses and writes nothing.
    assert.throws(() => approvePlan(dir, 'does-not-exist', { approver: 'human-po', note: 'ok' }));
  } finally {
    cleanup(dir);
  }
});

test('help plan approve documents required and principal flags', async () => {
  const dir = tempProject();
  try {
    const res = await idefactory(dir, ['help', 'plan', 'approve']);
    assert.equal(res.code, 0);
    assert.match(res.out, /--approver/);
    assert.match(res.out, /--note/);
    assert.match(res.out, /--principal-provider/);
    assert.match(res.out, /--principal-subject/);
  } finally {
    cleanup(dir);
  }
});
