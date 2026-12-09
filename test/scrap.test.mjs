import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { createLockout, hasActiveLockout } from '../src/lib/govern.mjs';
import { factoryPath } from '../src/lib/layout.mjs';
import { readLedgerEvents } from '../src/lib/run-session.mjs';
import { acquireWriterLease, releaseWriterLease } from '../src/lib/writer-lease.mjs';
import { cleanup, idefactory, mapMissingCheckKinds, tempProject } from './helpers.mjs';

function git(dir, args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8', shell: false });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
  }
  return res.stdout.trim();
}

function initGitRepo(dir) {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'Test User']);
  fs.writeFileSync(path.join(dir, 'README.md'), '# demo\n');
  git(dir, ['add', 'README.md']);
  git(dir, ['commit', '-m', 'init']);
}

function writeChange(dir, change, taskTitle = 'Implement feature') {
  const changeDir = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'proposal.md'), `# ${change}\n\n## Why\nDemo.\n`);
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), `# Tasks\n\n## 1. Work\n\n- [ ] 1.1 ${taskTitle}\n`);
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function seedFullChangeState(dir, change) {
  writeChange(dir, change);
  const attemptId = `att-${change}-1`;
  const runId = `run-${change}-1`;

  writeJson(factoryPath(dir, 'work', 'items', `${change}--1.1.json`), {
    change,
    id: '1.1',
    title: 'Implement feature',
    status: 'in_progress',
    attemptId,
  });
  writeJson(factoryPath(dir, 'work', 'index.json'), {
    version: 1,
    items: [{ change, id: '1.1', status: 'in_progress' }],
  });
  writeJson(factoryPath(dir, 'work', 'pending', `${change}.renumber.json`), { change, map: {} });
  writeJson(path.join(dir, '.factory', 'work', 'reconciliations', `rec-${change}.json`), {
    id: `rec-${change}`,
    change,
    status: 'applied',
    before: { '1.1': 'old' },
  });
  writeJson(factoryPath(dir, 'active-change.json'), { change });
  writeJson(factoryPath(dir, 'attempts', `${attemptId}.json`), {
    id: attemptId,
    change,
    taskId: '1.1',
    state: 'implementing',
    history: [],
  });
  writeJson(factoryPath(dir, 'orchestration', 'runs', `${runId}.json`), {
    schemaVersion: 1,
    runId,
    change,
    status: 'open',
    startedAt: new Date().toISOString(),
    lastObservedAt: new Date().toISOString(),
    budgets: { maxAgentSteps: 20, maxTasks: 50, maxWallClockMs: 60000, maxFailures: 5 },
    agentSteps: 1,
    completedTasks: 0,
    failureCount: 0,
    lastRequestFingerprint: null,
    stopReason: null,
  });
  const ledgerFile = factoryPath(dir, 'ledger.jsonl');
  fs.mkdirSync(path.dirname(ledgerFile), { recursive: true });
  fs.appendFileSync(ledgerFile, `${JSON.stringify({ at: new Date().toISOString(), event: 'run-session-opened', change, runId })}\n`);
  writeJson(factoryPath(dir, 'orchestration', 'finalizations', `${attemptId}.json`), {
    change,
    attemptId,
    phase: 'prepared',
  });
  writeJson(factoryPath(dir, 'blocked', `${change}--1.1.json`), {
    change,
    task: '1.1',
    status: 'open',
    invariant: { code: 'approval-missing', message: 'missing' },
  });
  writeJson(path.join(dir, '.factory', 'boards', `${change}.json`), {
    schemaVersion: 1,
    change,
    provider: 'azure-devops',
    workItem: { id: 4242, url: 'https://dev.azure.com/org/proj/_workitems/edit/4242' },
    state: 'in-progress',
    claims: [{ revision: 1, decision: 'start', at: new Date().toISOString() }],
  });
  writeJson(path.join(dir, '.factory', 'triage', `${change}.json`), {
    schemaVersion: 1,
    change,
    state: 'awaiting-human-approval',
    workItem: { id: 4242, url: 'https://dev.azure.com/org/proj/_workitems/edit/4242' },
  });
  writeJson(path.join(dir, '.factory', 'pull-requests', `${change}.json`), {
    change,
    provider: 'github',
    branch: `factory/${change}`,
    pullRequest: { number: 77, url: 'https://github.com/org/repo/pull/77' },
  });
  writeJson(path.join(dir, '.factory', 'mcp', 'plan-aaaaaaaaaaaa.json'), {
    id: 'plan-aaaaaaaaaaaa',
    change,
    kind: 'board-report',
    operations: [],
    effects: { writes: [] },
  });
  fs.writeFileSync(path.join(dir, '.factory', 'mcp', 'plan-aaaaaaaaaaaa.progress.jsonl'), '{"ok":true}\n');
  writeJson(path.join(dir, '.factory', 'methods', `meth-${change}.json`), {
    id: `meth-${change}`,
    change,
    attemptId,
  });
  writeJson(path.join(dir, '.factory', 'exceptions', 'red', `exc-${change}.json`), {
    id: `exc-${change}`,
    change,
    attemptId,
  });
  writeJson(path.join(dir, '.factory', 'exceptions', 'red-invalid', `inv-${change}.json`), {
    id: `inv-${change}`,
    change,
    attemptId,
  });
  writeJson(path.join(dir, '.factory', 'approvals', `app-${change}.json`), {
    schemaVersion: 1,
    change,
    task: '1.1',
    action: 'accept',
    approver: 'alice',
    issuance: new Date().toISOString(),
    expiry: new Date(Date.now() + 86400000).toISOString(),
    policyVersion: 1,
    note: 'ok',
  });
  return { attemptId, runId };
}

test('scrap --dry-run reports full inventory read-only even under a held writer lease', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    seedFullChangeState(dir, 'alpha');

    const lease = acquireWriterLease(dir, 'run');
    try {
      const res = await idefactory(dir, ['scrap', 'alpha', '--dry-run', '--json']);
      assert.equal(res.code, 0, res.err + res.out);
      const doc = JSON.parse(res.out);
      assert.equal(doc.schemaVersion, 1);
      assert.equal(doc.dryRun, true);
      assert.equal(doc.change, 'alpha');
      const categories = new Set(doc.remove.map((item) => item.category));
      for (const expected of [
        'openspec', 'work-item', 'work-pending', 'reconciliation', 'active-change',
        'attempt', 'run-session', 'finalization', 'blocked', 'board', 'triage',
        'pull-request', 'mcp-plan', 'mcp-progress', 'method', 'red-exception', 'red-invalidation',
      ]) {
        assert.ok(categories.has(expected), `missing category ${expected}`);
      }
      assert.equal(doc.revokeApprovals.length, 1);
      assert.equal(doc.revokeApprovals[0].id, 'app-alpha');
      assert.deepEqual(doc.closeRunSessions, ['run-alpha-1']);
      assert.equal(doc.externalWarnings.length, 2);
      // Confirm dry-run did not delete anything or revoke the approval
      assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'alpha')));
      assert.ok(!fs.existsSync(path.join(dir, '.factory', 'approvals', 'app-alpha.revoked.json')));
    } finally {
      releaseWriterLease(dir, lease.leaseId);
    }
  } finally {
    cleanup(dir);
  }
});

test('scrap removes all per-change metadata, closes ledger sessions, revokes approvals, preserves unrelated state, and allows clean restart', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    assert.equal((await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test'])).code, 0);
    seedFullChangeState(dir, 'alpha');
    writeChange(dir, 'beta', 'Unrelated task');
    writeJson(factoryPath(dir, 'work', 'items', 'beta--1.1.json'), {
      change: 'beta',
      id: '1.1',
      title: 'Unrelated task',
      status: 'todo',
    });
    fs.mkdirSync(path.join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old', 'proposal.md'), '# old\n');

    const decisionsBefore = fs.readFileSync(path.join(dir, '.factory', 'decisions.md'), 'utf8');
    const approvalOriginal = fs.readFileSync(path.join(dir, '.factory', 'approvals', 'app-alpha.json'), 'utf8');

    const res = await idefactory(dir, ['scrap', 'alpha', '--by', 'alice', '--reason', 'secret restart rationale', '--confirm', '--json']);
    assert.equal(res.code, 0, res.err + res.out);
    const doc = JSON.parse(res.out);
    assert.equal(doc.dryRun, false);
    assert.equal(doc.by, 'alice');
    assert.equal(doc.revokedApprovals.length, 1);
    assert.deepEqual(doc.closedRunSessions, ['run-alpha-1']);

    // Per-change state is gone
    assert.ok(!fs.existsSync(path.join(dir, 'openspec', 'changes', 'alpha')));
    assert.ok(!fs.existsSync(factoryPath(dir, 'work', 'items', 'alpha--1.1.json')));
    assert.ok(!fs.existsSync(factoryPath(dir, 'active-change.json')));
    assert.ok(!fs.existsSync(path.join(dir, '.factory', 'boards', 'alpha.json')));
    assert.ok(!fs.existsSync(path.join(dir, '.factory', 'triage', 'alpha.json')));
    assert.ok(!fs.existsSync(path.join(dir, '.factory', 'pull-requests', 'alpha.json')));
    assert.ok(!fs.existsSync(path.join(dir, '.factory', 'mcp', 'plan-aaaaaaaaaaaa.json')));
    assert.ok(!fs.existsSync(path.join(dir, '.factory', 'mcp', 'plan-aaaaaaaaaaaa.progress.jsonl')));

    // Index refreshed with only beta
    const idx = JSON.parse(fs.readFileSync(factoryPath(dir, 'work', 'index.json'), 'utf8'));
    assert.deepEqual(idx.items.map((x) => x.change), ['beta']);

    // Unrelated change, archive, immutable approval original, and append-only decisions preserved
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'beta')));
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'archive', '2026-01-01-old', 'proposal.md')));
    assert.equal(fs.readFileSync(path.join(dir, '.factory', 'approvals', 'app-alpha.json'), 'utf8'), approvalOriginal);
    assert.ok(fs.existsSync(path.join(dir, '.factory', 'approvals', 'app-alpha.revoked.json')));

    const decisionsAfter = fs.readFileSync(path.join(dir, '.factory', 'decisions.md'), 'utf8');
    assert.ok(decisionsAfter.startsWith(decisionsBefore));
    assert.match(decisionsAfter, /scrapped alpha/);

    // Ledger has run-session-closed for run-alpha-1
    const ledgerEvents = readLedgerEvents(dir);
    assert.ok(ledgerEvents.some((e) => e.event === 'run-session-closed' && e.runId === 'run-alpha-1' && e.reason === 'scrapped'));

    // Event log has change.scrapped without reason text
    const events = readControlEvents(dir);
    const scrapped = events.find((e) => e.type === 'change.scrapped' && e.change === 'alpha');
    assert.ok(scrapped);
    assert.equal(scrapped.by, 'alice');
    assert.equal(JSON.stringify(scrapped).includes('secret restart rationale'), false);

    // Clean restart with the same change name does not trip ledger or stale triage/work state
    writeChange(dir, 'alpha', 'Fresh task from scratch');
    const synced = await idefactory(dir, ['sync-tasks', 'alpha']);
    assert.equal(synced.code, 0, synced.err + synced.out);
    mapMissingCheckKinds(dir, 'alpha');
    const started = await idefactory(dir, ['run', '--change', 'alpha']);
    assert.equal(started.code, 2, started.err + started.out);
    assert.match(started.out, /Change: alpha/);
    assert.match(started.out, /State: assigned/);
    assert.doesNotMatch(started.out, /att-alpha-1/);
    const freshItem = JSON.parse(fs.readFileSync(factoryPath(dir, 'work', 'items', 'alpha--1.1.json'), 'utf8'));
    assert.equal(freshItem.title, 'Fresh task from scratch');
  } finally {
    cleanup(dir);
  }
});

test('scrap cleans local run-state store in git worktrees and handles orphaned metadata when OpenSpec dir is already deleted', async () => {
  const dir = tempProject();
  try {
    initGitRepo(dir);
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    seedFullChangeState(dir, 'local-change');
    // Manually delete openspec/changes/local-change first
    fs.rmSync(path.join(dir, 'openspec', 'changes', 'local-change'), { recursive: true, force: true });

    const res = await idefactory(dir, ['scrap', 'local-change', '--by', 'alice', '--reason', 'orphan cleanup', '--confirm', '--json']);
    assert.equal(res.code, 0, res.err + res.out);
    assert.ok(!fs.existsSync(factoryPath(dir, 'work', 'items', 'local-change--1.1.json')));
    assert.ok(!fs.existsSync(factoryPath(dir, 'attempts', 'att-local-change-1.json')));
    assert.ok(!fs.existsSync(factoryPath(dir, 'orchestration', 'runs', 'run-local-change-1.json')));

    // Second scrap reports change-not-found
    const again = await idefactory(dir, ['scrap', 'local-change', '--by', 'alice', '--reason', 'again', '--confirm', '--json']);
    assert.equal(again.code, 1);
    assert.equal(JSON.parse(again.out).blocked.invariant.code, 'change-not-found');
  } finally {
    cleanup(dir);
  }
});

test('scrap succeeds with warning and activeLockout event flag when a project-wide lockout is active', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    seedFullChangeState(dir, 'locked-change');
    createLockout(dir, { agent: 'engineer-1', reviewer: 'reviewer-1', reason: 'test lockout' });
    assert.equal(hasActiveLockout(dir), true);

    const res = await idefactory(dir, ['scrap', 'locked-change', '--by', 'alice', '--reason', 'abandon', '--confirm', '--json']);
    assert.equal(res.code, 0, res.err + res.out);
    const doc = JSON.parse(res.out);
    assert.equal(doc.activeLockout, true);
    assert.ok(doc.warnings.some((w) => w.includes('lockout resolve')));
    assert.equal(hasActiveLockout(dir), true);

    const event = readControlEvents(dir).find((e) => e.type === 'change.scrapped' && e.change === 'locked-change');
    assert.equal(event.activeLockout, true);
  } finally {
    cleanup(dir);
  }
});

test('scrap guardrails refuse missing --confirm, missing --by, missing --reason, HALT, and held writer lease', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    writeChange(dir, 'guarded');

    const noConfirm = await idefactory(dir, ['scrap', 'guarded', '--by', 'alice', '--reason', 'r', '--json']);
    assert.equal(noConfirm.code, 1);
    assert.equal(JSON.parse(noConfirm.out).blocked.invariant.code, 'invalid-usage');
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'guarded')));

    const noBy = await idefactory(dir, ['scrap', 'guarded', '--reason', 'r', '--confirm', '--json']);
    assert.equal(noBy.code, 1);
    assert.equal(JSON.parse(noBy.out).blocked.invariant.code, 'invalid-usage');

    const noReason = await idefactory(dir, ['scrap', 'guarded', '--by', 'alice', '--confirm', '--json']);
    assert.equal(noReason.code, 1);
    assert.equal(JSON.parse(noReason.out).blocked.invariant.code, 'invalid-usage');

    // Held writer lease blocks mutating scrap
    const lease = acquireWriterLease(dir, 'run');
    try {
      const leased = await idefactory(dir, ['scrap', 'guarded', '--by', 'alice', '--reason', 'r', '--confirm', '--json']);
      assert.equal(leased.code, 1);
      assert.equal(JSON.parse(leased.out).blocked.invariant.code, 'lease-held');
      assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'guarded')));
    } finally {
      releaseWriterLease(dir, lease.leaseId);
    }

    // HALT blocks mutating scrap
    assert.equal((await idefactory(dir, ['halt'])).code, 0);
    const haltedRes = await idefactory(dir, ['scrap', 'guarded', '--by', 'alice', '--reason', 'r', '--confirm', '--json']);
    assert.equal(haltedRes.code, 1);
    assert.equal(JSON.parse(haltedRes.out).blocked.invariant.code, 'halted');
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'guarded')));
  } finally {
    cleanup(dir);
  }
});

test('retained local factory/<change> branch blocks sync-tasks and run until deleted, then clears permanently', async () => {
  const dir = tempProject();
  try {
    initGitRepo(dir);
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    assert.equal((await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test'])).code, 0);
    writeChange(dir, 'branchy');
    git(dir, ['branch', 'factory/branchy']);

    // Default scrap keeps local branch and sets branchRetained: true
    const scrapped = await idefactory(dir, ['scrap', 'branchy', '--by', 'alice', '--reason', 'restart', '--confirm', '--json']);
    assert.equal(scrapped.code, 0, scrapped.err + scrapped.out);
    const doc = JSON.parse(scrapped.out);
    assert.equal(doc.branchRetained, true);
    assert.equal(doc.branchDeleted, false);
    assert.equal(doc.git.exists, true);

    const scrapEvent = readControlEvents(dir).find((e) => e.type === 'change.scrapped' && e.change === 'branchy');
    assert.equal(scrapEvent.branchRetained, true);

    // Re-create change while stale branch still exists -> sync-tasks and run refuse
    writeChange(dir, 'branchy', 'New start');
    const syncRefused = await idefactory(dir, ['sync-tasks', 'branchy', '--json']);
    assert.equal(syncRefused.code, 1);
    const syncBlocked = JSON.parse(syncRefused.out).blocked;
    assert.equal(syncBlocked.invariant.code, 'scrapped-branch-present');
    assert.equal(syncBlocked.actor, 'human');

    const runRefused = await idefactory(dir, ['run', '--change', 'branchy', '--json']);
    assert.equal(runRefused.code, 1);
    assert.equal(JSON.parse(runRefused.out).blocked.invariant.code, 'scrapped-branch-present');

    // Delete the retained branch -> guard clears and records scrap.branch-cleared
    git(dir, ['branch', '-D', 'factory/branchy']);
    const syncOk = await idefactory(dir, ['sync-tasks', 'branchy']);
    assert.equal(syncOk.code, 0, syncOk.err + syncOk.out);

    const events = readControlEvents(dir);
    assert.ok(events.some((e) => e.type === 'scrap.branch-cleared' && e.change === 'branchy'));
    assert.ok(events.some((e) => e.type === 'blocked.resolved' && e.change === 'branchy' && e.resolution === 'branch-cleared'));

    // Creating a fresh factory/branchy branch later does NOT false-positive
    git(dir, ['branch', 'factory/branchy']);
    mapMissingCheckKinds(dir, 'branchy');
    const runOk = await idefactory(dir, ['run', '--change', 'branchy']);
    assert.equal(runOk.code, 2, runOk.err + runOk.out);
  } finally {
    cleanup(dir);
  }
});

test('scrap --delete-branch refuses when branch is checked out and deletes when unattached', async () => {
  const dir = tempProject();
  try {
    initGitRepo(dir);
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    writeChange(dir, 'delbranch');
    git(dir, ['checkout', '-b', 'factory/delbranch']);

    // Checked out -> refuses with scrap-branch-in-use and deletes nothing
    const refused = await idefactory(dir, ['scrap', 'delbranch', '--by', 'alice', '--reason', 'restart', '--confirm', '--delete-branch', '--json']);
    assert.equal(refused.code, 1);
    assert.equal(JSON.parse(refused.out).blocked.invariant.code, 'scrap-branch-in-use');
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', 'delbranch')));

    // Switch back to main -> --delete-branch succeeds and removes branch
    git(dir, ['checkout', 'main']);
    const ok = await idefactory(dir, ['scrap', 'delbranch', '--by', 'alice', '--reason', 'restart', '--confirm', '--delete-branch', '--json']);
    assert.equal(ok.code, 0, ok.err + ok.out);
    const doc = JSON.parse(ok.out);
    assert.equal(doc.branchDeleted, true);
    assert.equal(doc.branchRetained, false);
    assert.equal(doc.git.exists, false);
    const verify = spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/factory/delbranch'], { cwd: dir });
    assert.notEqual(verify.status, 0);
  } finally {
    cleanup(dir);
  }
});

test('idefactory help scrap prints targeted text and JSON help', async () => {
  const dir = tempProject();
  try {
    const textHelp = await idefactory(dir, ['help', 'scrap']);
    assert.equal(textHelp.code, 0, textHelp.err);
    assert.match(textHelp.out, /--dry-run/);
    assert.match(textHelp.out, /--confirm/);
    assert.match(textHelp.out, /--delete-branch/);

    const jsonHelp = await idefactory(dir, ['help', 'scrap', '--json']);
    assert.equal(jsonHelp.code, 0, jsonHelp.err);
    const doc = JSON.parse(jsonHelp.out);
    assert.equal(doc.schemaVersion, 1);
    assert.equal(doc.effects, 'writes');
  } finally {
    cleanup(dir);
  }
});
