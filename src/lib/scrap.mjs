import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { BlockedError, ClassifiedError, haltError } from './blocked-error.mjs';
import { blockedDir, resolveOpenForChange, resolveScrappedBranchStop } from './blocked-states.mjs';
import { appendControlEvent, readControlEvents } from './event-log.mjs';
import { hasActiveLockout } from './govern.mjs';
import { assertIdentity } from './identity.mjs';
import { factoryPath, halted, ledger, readText } from './layout.mjs';
import { planDir } from './mcp-plan.mjs';
import { confirmPrincipal, readPolicyVersion } from './principal.mjs';
import { pullRequestRecordPath } from './pull-request.mjs';
import { exceptionsDir } from './red-exceptions.mjs';
import { invalidationsDir } from './red-invalidation.mjs';
import { methodsDir } from './red-method.mjs';
import { readLedgerEvents, runsDir, unmatchedOpenRunIds } from './run-session.mjs';
import { triageRecordPath } from './triage.mjs';
import { refreshIndex, workIndexPath, workItemsDir } from './work.mjs';

export const SCRAP_SCHEMA_VERSION = 1;
const CHANGE_NAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export const SCRAP_USAGE = [
  'Usage: idefactory scrap <change> --dry-run [--json] [--path dir]',
  '       idefactory scrap <change> --by <id> --reason "<why>" --confirm [--delete-branch] [--principal-provider <id> --principal-subject <id>] [--json] [--path dir]',
].join('\n');

export function assertScrapChangeName(change) {
  const name = String(change || '').trim();
  if (!CHANGE_NAME.test(name) || name === 'archive') {
    throw new ClassifiedError('invalid-usage', SCRAP_USAGE);
  }
  return name;
}

function readJsonSafe(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function displayPath(project, absPath) {
  const rel = path.relative(path.resolve(project), path.resolve(absPath));
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
    return rel.replace(/\\/g, '/');
  }
  return path.resolve(absPath);
}

function gitRun(project, args) {
  return spawnSync('git', args, {
    cwd: path.resolve(project),
    encoding: 'utf8',
    shell: false,
  });
}

function localBranchExists(project, branch) {
  const res = gitRun(project, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]);
  return res.status === 0;
}

function worktreesUsingBranch(project, branch) {
  const targetRef = `refs/heads/${branch}`;
  const res = gitRun(project, ['worktree', 'list', '--porcelain']);
  if (res.status !== 0) return [];
  const matches = [];
  let currentWorktree = null;
  for (const rawLine of String(res.stdout || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      currentWorktree = null;
      continue;
    }
    if (line.startsWith('worktree ')) {
      currentWorktree = line.slice('worktree '.length).trim();
    } else if (line.startsWith('branch ') && currentWorktree) {
      if (line.slice('branch '.length).trim() === targetRef) {
        matches.push(currentWorktree);
      }
    }
  }
  return matches;
}

function inspectGitBranch(project, change) {
  const branch = `factory/${change}`;
  const exists = localBranchExists(project, branch);
  const checkedOutWorktrees = exists ? worktreesUsingBranch(project, branch) : [];
  return { branch, exists, checkedOutWorktrees };
}

function closedRunIdsFromLedger(project) {
  const closed = new Set();
  for (const event of readLedgerEvents(project)) {
    if (event?.event === 'run-session-closed' && typeof event.runId === 'string' && event.runId) {
      closed.add(event.runId);
    }
  }
  return closed;
}

/**
 * Strictly read-only inspection of every artifact, approval, run session, git branch,
 * active lockout, and external link associated with a change.
 */
export function inspectScrap(project, change) {
  const name = assertScrapChangeName(change);
  const remove = [];
  const addRemove = (category, absPath, kind = 'file') => {
    remove.push({ category, path: displayPath(project, absPath), kind, _absPath: absPath });
  };

  // 1. OpenSpec change directory
  const openspecDir = path.join(project, 'openspec', 'changes', name);
  if (fs.existsSync(openspecDir)) {
    addRemove('openspec', openspecDir, 'dir');
  }

  // 2. Work items (read directly without creating dirs)
  const itemsDir = workItemsDir(project);
  if (fs.existsSync(itemsDir)) {
    for (const entry of fs.readdirSync(itemsDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(itemsDir, entry);
      if (entry.startsWith(`${name}--`)) {
        addRemove('work-item', abs);
      } else {
        const parsed = readJsonSafe(abs);
        if (parsed?.change === name) addRemove('work-item', abs);
      }
    }
  }

  // 3. Pending renumber file
  const pendingRenumber = factoryPath(project, 'work', 'pending', `${name}.renumber.json`);
  if (fs.existsSync(pendingRenumber)) {
    addRemove('work-pending', pendingRenumber);
  }

  // 4. Reconciliations
  const reconciliationsDir = path.join(project, '.factory', 'work', 'reconciliations');
  if (fs.existsSync(reconciliationsDir)) {
    for (const entry of fs.readdirSync(reconciliationsDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(reconciliationsDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name) addRemove('reconciliation', abs);
    }
  }

  // 5. Active change pointer
  const activeFile = factoryPath(project, 'active-change.json');
  if (fs.existsSync(activeFile)) {
    const parsed = readJsonSafe(activeFile);
    if (parsed?.change === name) addRemove('active-change', activeFile);
  }

  // 6. Attempts
  const attemptIds = new Set();
  const attemptsDir = factoryPath(project, 'attempts');
  if (fs.existsSync(attemptsDir)) {
    for (const entry of fs.readdirSync(attemptsDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(attemptsDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name) {
        if (typeof parsed.id === 'string' && parsed.id) attemptIds.add(parsed.id);
        addRemove('attempt', abs);
      }
    }
  }

  // 6b. Demo evidence stored for those attempts
  const demoDir = factoryPath(project, 'demo');
  if (fs.existsSync(demoDir)) {
    for (const attemptId of [...attemptIds].sort()) {
      const abs = path.join(demoDir, attemptId);
      if (fs.existsSync(abs)) addRemove('demo-evidence', abs, 'dir');
    }
  }

  // 7. Run sessions + ledger open run ids
  const sessionRunIds = new Set();
  const rDir = runsDir(project);
  if (fs.existsSync(rDir)) {
    for (const entry of fs.readdirSync(rDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(rDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name) {
        if (typeof parsed.runId === 'string' && parsed.runId) sessionRunIds.add(parsed.runId);
        addRemove('run-session', abs);
      }
    }
  }
  const alreadyClosed = closedRunIdsFromLedger(project);
  const closeRunSessionsSet = new Set();
  for (const runId of sessionRunIds) {
    if (!alreadyClosed.has(runId)) closeRunSessionsSet.add(runId);
  }
  for (const runId of unmatchedOpenRunIds(project, name)) {
    closeRunSessionsSet.add(runId);
  }
  const closeRunSessions = [...closeRunSessionsSet].sort();

  // 8. Finalization journals
  const finDir = factoryPath(project, 'orchestration', 'finalizations');
  if (fs.existsSync(finDir)) {
    for (const entry of fs.readdirSync(finDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(finDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name || (typeof parsed?.attemptId === 'string' && attemptIds.has(parsed.attemptId))) {
        addRemove('finalization', abs);
      }
    }
  }

  // 9. Blocked records
  const bDir = blockedDir(project);
  if (fs.existsSync(bDir)) {
    for (const entry of fs.readdirSync(bDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(bDir, entry);
      if (entry.startsWith(`${name}--`)) {
        addRemove('blocked', abs);
      } else {
        const parsed = readJsonSafe(abs);
        if (parsed?.change === name) addRemove('blocked', abs);
      }
    }
  }

  // 10. Board, triage, pull-request records + external warnings
  const externalWarnings = [];
  const seenWorkItemIds = new Set();

  const boardFile = path.join(project, '.factory', 'boards', `${name}.json`);
  if (fs.existsSync(boardFile)) {
    const parsed = readJsonSafe(boardFile);
    if (parsed?.workItem?.id) {
      seenWorkItemIds.add(parsed.workItem.id);
      externalWarnings.push({
        kind: 'work-item',
        id: parsed.workItem.id,
        url: parsed.workItem.url || null,
        message: `Linked work item #${parsed.workItem.id}${parsed.workItem.url ? ` (${parsed.workItem.url})` : ''} was not modified remotely; update or reset it manually if needed.`,
      });
    }
    addRemove('board', boardFile);
  }

  const triageFile = triageRecordPath(project, name);
  if (fs.existsSync(triageFile)) {
    const parsed = readJsonSafe(triageFile);
    if (parsed?.workItem?.id && !seenWorkItemIds.has(parsed.workItem.id)) {
      seenWorkItemIds.add(parsed.workItem.id);
      externalWarnings.push({
        kind: 'work-item',
        id: parsed.workItem.id,
        url: parsed.workItem.url || null,
        message: `Linked triage work item #${parsed.workItem.id}${parsed.workItem.url ? ` (${parsed.workItem.url})` : ''} was not modified remotely; update or reset it manually if needed.`,
      });
    }
    addRemove('triage', triageFile);
  }

  const prFile = pullRequestRecordPath(project, name);
  if (fs.existsSync(prFile)) {
    const parsed = readJsonSafe(prFile);
    if (parsed?.pullRequest?.number || parsed?.pullRequest?.url) {
      externalWarnings.push({
        kind: 'pull-request',
        id: parsed.pullRequest.number ?? null,
        url: parsed.pullRequest.url || null,
        message: `Linked pull request${parsed.pullRequest.number ? ` #${parsed.pullRequest.number}` : ''}${parsed.pullRequest.url ? ` (${parsed.pullRequest.url})` : ''} was not closed remotely; close or abandon it manually if needed.`,
      });
    }
    addRemove('pull-request', prFile);
  }

  // 11. Pending MCP plans + progress logs
  const mcpDir = planDir(project);
  if (fs.existsSync(mcpDir)) {
    for (const entry of fs.readdirSync(mcpDir).sort()) {
      if (!entry.startsWith('plan-') || !entry.endsWith('.json')) continue;
      const abs = path.join(mcpDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name) {
        addRemove('mcp-plan', abs);
        const planId = entry.slice(0, -'.json'.length);
        const progressAbs = path.join(mcpDir, `${planId}.progress.jsonl`);
        if (fs.existsSync(progressAbs)) {
          addRemove('mcp-progress', progressAbs);
        }
      }
    }
  }

  // 12. Red methods & method reviews
  const mDir = methodsDir(project);
  if (fs.existsSync(mDir)) {
    for (const entry of fs.readdirSync(mDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(mDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name || (typeof parsed?.attemptId === 'string' && attemptIds.has(parsed.attemptId))) {
        addRemove('method', abs);
      }
    }
  }

  // 13. Red exceptions & invalidations
  const eDir = exceptionsDir(project);
  if (fs.existsSync(eDir)) {
    for (const entry of fs.readdirSync(eDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(eDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name || (typeof parsed?.attemptId === 'string' && attemptIds.has(parsed.attemptId))) {
        addRemove('red-exception', abs);
      }
    }
  }

  const invDir = invalidationsDir(project);
  if (fs.existsSync(invDir)) {
    for (const entry of fs.readdirSync(invDir).sort()) {
      if (!entry.endsWith('.json')) continue;
      const abs = path.join(invDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name || (typeof parsed?.attemptId === 'string' && attemptIds.has(parsed.attemptId))) {
        addRemove('red-invalidation', abs);
      }
    }
  }

  // 14. Active change-scoped approvals (revoked via sibling .revoked.json, never deleted)
  const revokeApprovals = [];
  const approvalsDir = path.join(project, '.factory', 'approvals');
  if (fs.existsSync(approvalsDir)) {
    for (const entry of fs.readdirSync(approvalsDir).sort()) {
      if (!entry.endsWith('.json') || entry.endsWith('.revoked.json')) continue;
      const id = entry.slice(0, -'.json'.length);
      const revokedFile = path.join(approvalsDir, `${id}.revoked.json`);
      if (fs.existsSync(revokedFile)) continue;
      const abs = path.join(approvalsDir, entry);
      const parsed = readJsonSafe(abs);
      if (parsed?.change === name) {
        revokeApprovals.push({
          id,
          path: displayPath(project, abs),
          revokedPath: displayPath(project, revokedFile),
          _revokedAbsPath: revokedFile,
        });
      }
    }
  }

  const activeLockout = hasActiveLockout(project);
  const git = inspectGitBranch(project, name);
  const hasAnyState = remove.length > 0 || revokeApprovals.length > 0 || closeRunSessions.length > 0;

  return {
    change: name,
    hasAnyState,
    remove,
    revokeApprovals,
    closeRunSessions,
    activeLockout,
    git,
    externalWarnings,
  };
}

function publicRemove(entries) {
  return entries.map(({ category, path: rel, kind }) => ({ category, path: rel, kind }));
}

function publicApprovals(entries) {
  return entries.map(({ id, path: rel, revokedPath }) => ({ id, path: rel, revokedPath }));
}

function writeJsonExclusive(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'wx');
  try {
    fs.writeFileSync(fd, `${JSON.stringify(value, null, 2)}\n`);
  } finally {
    fs.closeSync(fd);
  }
}

function appendScrapDecision(project, { change, by, reason, removedCount, revokedCount, closedRunCount, branchDeleted, branchRetained, activeLockout, time }) {
  const factoryDir = path.join(project, '.factory');
  if (!fs.existsSync(factoryDir)) return;
  const decisions = path.join(factoryDir, 'decisions.md');
  if (!fs.existsSync(decisions)) fs.writeFileSync(decisions, '# Decisions\n\n');
  const date = time.slice(0, 10);
  const lines = [
    '',
    `## ${date} scrapped ${change}`,
    '',
    'Status: scrapped',
    `Change: ${change}`,
    `By: ${by}`,
    `Reason: ${reason}`,
    `Removed: ${removedCount} artifact(s), revoked ${revokedCount} approval(s), closed ${closedRunCount} run session(s) in ledger`,
    ...(branchDeleted ? [`Branch: deleted local factory/${change}`] : []),
    ...(branchRetained ? [`Branch: retained local factory/${change} (guard active until deleted or renamed)`] : []),
    ...(activeLockout ? ['Warning: an active project-wide reviewer lockout remained unresolved'] : []),
    '',
  ];
  fs.appendFileSync(decisions, lines.join('\n'));
}

/**
 * Preview (`dryRun: true`) or execute (`confirm: true`) scrapping a change and all associated
 * per-change factory metadata.
 */
export function scrapChange(project, change, {
  dryRun = false,
  confirm = false,
  by,
  reason,
  deleteBranch = false,
  principalProvider,
  principalSubject,
} = {}) {
  const name = assertScrapChangeName(change);

  if (dryRun) {
    const inspection = inspectScrap(project, name);
    if (!inspection.hasAnyState) {
      throw new ClassifiedError('change-not-found', `No OpenSpec directory or factory metadata found for change: ${name}`, { change: name });
    }
    const warnings = [];
    if (inspection.activeLockout) {
      warnings.push('An active project-wide reviewer lockout exists and will remain unresolved; run idefactory lockout resolve <id> separately.');
    }
    if (inspection.git.exists) {
      warnings.push(
        deleteBranch
          ? (inspection.git.checkedOutWorktrees.length > 0
            ? `Local branch ${inspection.git.branch} is checked out in ${inspection.git.checkedOutWorktrees.join(', ')}; --delete-branch will refuse until switched or removed.`
            : `Local branch ${inspection.git.branch} will be deleted (--delete-branch).`)
          : `Local branch ${inspection.git.branch} will be kept; subsequent board claim, sync-tasks, and run for ${name} will refuse until you delete or rename it (or pass --delete-branch now).`,
      );
    }
    return {
      schemaVersion: SCRAP_SCHEMA_VERSION,
      dryRun: true,
      change: name,
      remove: publicRemove(inspection.remove),
      revokeApprovals: publicApprovals(inspection.revokeApprovals),
      closeRunSessions: inspection.closeRunSessions,
      activeLockout: inspection.activeLockout,
      git: inspection.git,
      externalWarnings: inspection.externalWarnings,
      warnings,
    };
  }

  if (halted(project)) throw haltError();
  if (!confirm) {
    throw new ClassifiedError('invalid-usage', `scrap requires --confirm to delete files (use --dry-run to preview without writing).\n${SCRAP_USAGE}`);
  }
  if (typeof by !== 'string' || by.trim().length === 0) {
    throw new ClassifiedError('invalid-usage', `scrap needs --by <id>: a person is required to scrap a change.\n${SCRAP_USAGE}`);
  }
  const actorId = assertIdentity(by, '--by');
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (!note) {
    throw new ClassifiedError('invalid-usage', `--reason is required.\n${SCRAP_USAGE}`);
  }

  let principal = null;
  if (readPolicyVersion(project) >= 2) {
    principal = confirmPrincipal(project, {
      provider: principalProvider,
      subject: principalSubject,
    });
    if (principal.subject !== actorId) {
      throw new ClassifiedError('identity-conflict', 'verified principal subject must equal --by');
    }
  }

  const inspection = inspectScrap(project, name);
  if (!inspection.hasAnyState) {
    throw new ClassifiedError('change-not-found', `No OpenSpec directory or factory metadata found for change: ${name}`, { change: name });
  }

  if (deleteBranch && inspection.git.exists && inspection.git.checkedOutWorktrees.length > 0) {
    throw new ClassifiedError(
      'scrap-branch-in-use',
      `Cannot delete local branch ${inspection.git.branch}: it is checked out in ${inspection.git.checkedOutWorktrees.join(', ')}. Switch branches or remove the worktree first. Nothing was deleted.`,
      { change: name },
    );
  }

  const now = new Date().toISOString();

  // 1. Close unclosed run sessions in ledger.jsonl BEFORE deleting session files
  for (const runId of inspection.closeRunSessions) {
    ledger(project, 'run-session-closed', { change: name, runId, reason: 'scrapped' });
  }

  // 2. Revoke active change-scoped approvals via immutable sibling .revoked.json records
  for (const approval of inspection.revokeApprovals) {
    writeJsonExclusive(approval._revokedAbsPath, {
      schemaVersion: 1,
      approvalId: approval.id,
      time: now,
      note: `scrapped: ${note}`,
      revoker: actorId,
      ...(principal ? { principal } : {}),
    });
  }

  // 3. Delete per-change files and OpenSpec directory
  let removedWorkItems = false;
  for (const entry of inspection.remove) {
    if (entry.kind === 'dir') {
      fs.rmSync(entry._absPath, { recursive: true, force: true });
    } else if (fs.existsSync(entry._absPath)) {
      fs.unlinkSync(entry._absPath);
      if (entry.category === 'work-item') removedWorkItems = true;
    }
  }

  if (removedWorkItems || fs.existsSync(workIndexPath(project))) {
    if (fs.existsSync(workItemsDir(project)) || fs.existsSync(workIndexPath(project))) {
      refreshIndex(project);
    }
  }

  // 4. Optional local branch deletion
  let branchDeleted = false;
  if (deleteBranch && inspection.git.exists) {
    const del = gitRun(project, ['branch', '-D', inspection.git.branch]);
    if (del.status !== 0) {
      throw new ClassifiedError(
        'external-tool-failed',
        `Failed to delete local branch ${inspection.git.branch}: ${(del.stderr || del.stdout || '').trim() || `exit ${del.status}`}`,
      );
    }
    branchDeleted = true;
  }
  const branchRetained = Boolean(inspection.git.exists && !branchDeleted);

  // 5. Append-only audit records
  appendScrapDecision(project, {
    change: name,
    by: actorId,
    reason: note,
    removedCount: inspection.remove.length,
    revokedCount: inspection.revokeApprovals.length,
    closedRunCount: inspection.closeRunSessions.length,
    branchDeleted,
    branchRetained,
    activeLockout: inspection.activeLockout,
    time: now,
  });

  ledger(project, 'change-scrapped', {
    change: name,
    by: actorId,
    removedCount: inspection.remove.length,
    revokedApprovalCount: inspection.revokeApprovals.length,
    closedRunCount: inspection.closeRunSessions.length,
    branchDeleted,
    branchRetained,
    activeLockout: inspection.activeLockout,
  });

  resolveOpenForChange(project, name, 'scrapped');

  appendControlEvent(project, {
    type: 'change.scrapped',
    time: now,
    change: name,
    by: actorId,
    ...(inspection.activeLockout ? { activeLockout: true } : {}),
    ...(branchRetained ? { branchRetained: true } : {}),
  });

  const warnings = [];
  if (inspection.activeLockout) {
    warnings.push('Warning: an active project-wide reviewer lockout remains unresolved. Resolve it with idefactory lockout resolve <id> --resolver <id> --reason "<why>".');
  }
  if (branchRetained) {
    warnings.push(`Warning: local branch ${inspection.git.branch} was retained. Delete it (git branch -D ${inspection.git.branch}) or rename it (git branch -m ${inspection.git.branch} <new-name>) before running board claim, sync-tasks, or run for ${name}.`);
  }

  return {
    schemaVersion: SCRAP_SCHEMA_VERSION,
    dryRun: false,
    change: name,
    by: actorId,
    removed: publicRemove(inspection.remove),
    revokedApprovals: publicApprovals(inspection.revokeApprovals),
    closedRunSessions: inspection.closeRunSessions,
    activeLockout: inspection.activeLockout,
    branchDeleted,
    branchRetained,
    git: {
      ...inspection.git,
      exists: branchDeleted ? false : inspection.git.exists,
    },
    externalWarnings: inspection.externalWarnings,
    warnings,
  };
}

/**
 * Guard called by `board claim`, `sync-tasks`, and `run`.
 * Refuses with `scrapped-branch-present` when the latest scrap for `<change>` retained
 * a local `factory/<change>` branch that still exists in git. Once the branch is deleted
 * or renamed, records `scrap.branch-cleared` so a future fresh branch does not false-positive.
 */
export function assertNoRetainedScrappedBranch(project, change) {
  if (!change) return { blocked: false };
  let last = null;
  for (const event of readControlEvents(project)) {
    if (event.change !== change) continue;
    if (event.type === 'change.scrapped' || event.type === 'scrap.branch-cleared') {
      last = event;
    }
  }
  if (!last || last.type !== 'change.scrapped' || last.branchRetained !== true) {
    return { blocked: false };
  }
  const branch = `factory/${change}`;
  if (localBranchExists(project, branch)) {
    throw new BlockedError(
      `Local branch ${branch} retained from an earlier scrap still exists. Delete it (git branch -D ${branch}) or rename it (git branch -m ${branch} <new-name>) before starting ${change} again.`,
      'scrapped-branch-present',
      { change },
    );
  }
  appendControlEvent(project, {
    type: 'scrap.branch-cleared',
    time: new Date().toISOString(),
    change,
  });
  resolveScrappedBranchStop(project, change);
  return { blocked: false, cleared: true };
}
