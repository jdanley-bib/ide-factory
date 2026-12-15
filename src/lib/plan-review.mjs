import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { BlockedError, ClassifiedError, haltError } from './blocked-error.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { halted, readText, writeText } from './layout.mjs';
import { confirmPrincipal, readPolicyVersion } from './principal.mjs';
import {
  inferTierFromTask,
  normalizeTier,
  readTiersConfig,
  resolveTierPlanReview,
} from './risk-tiers.mjs';

export const PLAN_APPROVAL_SCHEMA_VERSION = 1;

function sha256(text) {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

function normalizeNewlines(text) {
  return String(text ?? '').replace(/\r\n/g, '\n');
}

function assertValidChangeName(change) {
  if (typeof change !== 'string' || !change.trim() || /[\\/]|\.\./.test(change)) {
    throw new ClassifiedError('invalid-usage', 'Give a valid OpenSpec change name');
  }
  return change.trim();
}

export function planApproveCommand(change) {
  return `idefactory plan approve ${change} --approver <id> --note "<why>"`;
}

export function planApprovalPath(project, change) {
  return path.join(project, '.factory', 'approvals', 'plans', `${change}.json`);
}

function parseBriefSections(briefText) {
  const lines = normalizeNewlines(briefText).split('\n');
  const sections = {};
  let currentHeading = '(preamble)';
  let buffer = [];
  const flush = () => {
    const content = buffer.join('\n').trim();
    if (currentHeading !== '(preamble)' || content) {
      sections[currentHeading] = sha256(content);
    }
  };
  for (const line of lines) {
    const match = line.match(/^##\s+(.+?)\s*$/);
    if (match) {
      flush();
      currentHeading = match[1].trim();
      buffer = [];
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

function parseTaskSnapshots(tasksText) {
  const tasks = {};
  for (const line of normalizeNewlines(tasksText).split('\n')) {
    const match = line.match(/^\s*-\s+\[([ xX])\]\s+(?:(\d+(?:\.\d+)*)\s+)?(.+)$/);
    if (!match) continue;
    const id = match[2] || `line-${Object.keys(tasks).length + 1}`;
    const title = match[3].trim().replace(/\s+/g, ' ');
    tasks[id] = sha256(title);
  }
  return tasks;
}

function extractBriefDrafter(briefText) {
  if (!briefText) return null;
  const match = normalizeNewlines(briefText).match(/^\s*(?:Drafted by|Author)\s*:\s*([^\n]+)$/im);
  return match ? match[1].trim() : null;
}

export function computePlanSnapshot(project, change) {
  const name = assertValidChangeName(change);
  const changeDir = path.join(project, 'openspec', 'changes', name);
  const tasksFile = path.join(changeDir, 'tasks.md');
  if (!fs.existsSync(tasksFile)) {
    throw new ClassifiedError('change-not-found', `OpenSpec change ${name} has no tasks.md at openspec/changes/${name}/tasks.md`);
  }
  const tasksText = normalizeNewlines(readText(tasksFile));
  const tasksDigest = sha256(tasksText);
  const taskSnapshots = parseTaskSnapshots(tasksText);

  const briefFile = path.join(changeDir, 'value-brief.md');
  const hasBrief = fs.existsSync(briefFile);
  const briefText = hasBrief ? normalizeNewlines(readText(briefFile)) : null;
  const valueBriefDigest = hasBrief ? sha256(briefText) : null;
  const briefSections = hasBrief ? parseBriefSections(briefText) : null;
  const briefDrafter = hasBrief ? extractBriefDrafter(briefText) : null;

  const planDigest = sha256(JSON.stringify({ valueBriefDigest, tasksDigest }));

  return {
    change: name,
    planDigest,
    valueBriefDigest,
    tasksDigest,
    hasBrief,
    briefSections,
    taskSnapshots,
    briefDrafter,
  };
}

export function readPlanApproval(project, change) {
  const file = planApprovalPath(project, change);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

export function diffPlanSnapshots(approved, current) {
  const changedFiles = [];
  const details = [];

  if ((approved.valueBriefDigest ?? null) !== (current.valueBriefDigest ?? null)) {
    changedFiles.push('value-brief.md');
    if (!approved.valueBriefDigest && current.valueBriefDigest) {
      details.push('value-brief.md was added');
    } else if (approved.valueBriefDigest && !current.valueBriefDigest) {
      details.push('value-brief.md was removed');
    } else {
      const prev = approved.briefSections || {};
      const next = current.briefSections || {};
      const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
      const changedSections = [];
      for (const key of keys) {
        if (prev[key] !== next[key]) changedSections.push(key);
      }
      if (changedSections.length > 0) {
        details.push(`value-brief.md changed sections: ${changedSections.join(', ')}`);
      } else {
        details.push('value-brief.md content changed');
      }
    }
  }

  if (approved.tasksDigest !== current.tasksDigest) {
    changedFiles.push('tasks.md');
    const prev = approved.taskSnapshots || {};
    const next = current.taskSnapshots || {};
    const added = [];
    const removed = [];
    const modified = [];
    for (const id of Object.keys(next)) {
      if (!(id in prev)) added.push(id);
      else if (prev[id] !== next[id]) modified.push(id);
    }
    for (const id of Object.keys(prev)) {
      if (!(id in next)) removed.push(id);
    }
    const parts = [];
    if (added.length) parts.push(`added [${added.join(', ')}]`);
    if (modified.length) parts.push(`modified [${modified.join(', ')}]`);
    if (removed.length) parts.push(`removed [${removed.join(', ')}]`);
    details.push(parts.length ? `tasks.md: ${parts.join('; ')}` : 'tasks.md content changed');
  }

  return {
    changedFiles,
    details,
    summary: details.join('; ') || 'plan digest changed',
  };
}

function tierForTask(task) {
  const explicit = normalizeTier(task?.slice?.riskTier || task?.factory?.riskTier);
  if (explicit) return explicit;
  return inferTierFromTask({
    title: task?.title || '',
    body: task?.title || '',
    kind: task?.factory?.kind || 'general',
    risk: task?.factory?.risk || 'medium',
    taskType: task?.factory?.taskType || 'code',
  });
}

export function isPlanReviewEnabled(project, change, tasks = []) {
  const tiersLoaded = readTiersConfig(project);
  if (!tiersLoaded.exists) {
    return { enabled: false, reason: 'no-tiers-config', tiers: [] };
  }
  if (tiersLoaded.error) {
    throw new ClassifiedError('invalid-usage', tiersLoaded.error);
  }
  const openTasks = (tasks || []).filter((t) => !t.done && t.status !== 'done');
  if (openTasks.length === 0) {
    return { enabled: false, reason: 'no-open-tasks', tiers: [] };
  }
  const tiers = [];
  let enabled = false;
  for (const task of openTasks) {
    const tierId = tierForTask(task);
    tiers.push(tierId);
    const entry = tiersLoaded.config.tiers?.[tierId];
    if (resolveTierPlanReview(tierId, entry)) {
      enabled = true;
    }
  }
  return { enabled, tiers: [...new Set(tiers)] };
}

export function evaluatePlanApproval(project, change, tasks = []) {
  const tasksFile = path.join(project, 'openspec', 'changes', change, 'tasks.md');
  if (!fs.existsSync(tasksFile)) {
    return { required: false, status: 'no-plan', tiers: [] };
  }
  const gate = isPlanReviewEnabled(project, change, tasks);
  if (!gate.enabled) {
    return { required: false, status: 'not-required', tiers: gate.tiers };
  }
  const approval = readPlanApproval(project, change);
  const command = planApproveCommand(change);
  if (!approval) {
    return { required: true, status: 'missing', tiers: gate.tiers, command };
  }
  const current = computePlanSnapshot(project, change);
  if (approval.planDigest === current.planDigest) {
    return { required: true, status: 'valid', tiers: gate.tiers, approval };
  }
  const diff = diffPlanSnapshots(approval, current);
  return { required: true, status: 'stale', tiers: gate.tiers, approval, diff, command };
}

export function assertPlanApproved(project, change, tasks = []) {
  const evaluation = evaluatePlanApproval(project, change, tasks);
  if (!evaluation.required || evaluation.status === 'valid') return evaluation;
  if (evaluation.status === 'missing') {
    throw new BlockedError(
      `Plan review gate is enabled for ${change} and no plan approval is recorded. Approve the plan with: ${evaluation.command}`,
      'plan-approval-missing',
      { change, command: evaluation.command, tiers: evaluation.tiers },
    );
  }
  throw new BlockedError(
    `Plan approval for ${change} is stale (${evaluation.diff.summary}). Re-approve the updated plan with: ${evaluation.command}`,
    'plan-approval-stale',
    {
      change,
      command: evaluation.command,
      changedFiles: evaluation.diff.changedFiles,
      changes: evaluation.diff.details,
      summary: evaluation.diff.summary,
    },
  );
}

export function approvePlan(project, change, {
  approver,
  note,
  principalProvider,
  principalSubject,
} = {}) {
  if (halted(project)) throw haltError();
  const name = assertValidChangeName(change);
  const approverId = assertIdentity(approver, '--approver');
  const trimmedNote = typeof note === 'string' ? note.trim() : '';
  if (!trimmedNote) {
    throw new ClassifiedError('invalid-usage', `Usage: ${planApproveCommand(name)} (--note is required)`);
  }

  const snapshot = computePlanSnapshot(project, name);

  if (approverId.toLowerCase() === 'product-owner') {
    throw new ClassifiedError('identity-conflict', 'Product Owner agent identity ("product-owner") cannot approve its own plan');
  }
  if (snapshot.briefDrafter && approverId.toLowerCase() === snapshot.briefDrafter.toLowerCase()) {
    throw new ClassifiedError('identity-conflict', `Approver "${approverId}" matches the brief drafter and cannot self-approve the plan`);
  }

  const policyVersion = readPolicyVersion(project);
  let principal = null;
  if (policyVersion >= 2) {
    principal = confirmPrincipal(project, {
      provider: principalProvider,
      subject: principalSubject,
    });
    if (principal.subject !== approverId) {
      throw new ClassifiedError('identity-conflict', 'verified principal subject must equal --approver');
    }
  }

  const approvedAt = new Date().toISOString();
  const record = {
    schemaVersion: PLAN_APPROVAL_SCHEMA_VERSION,
    change: name,
    approver: approverId,
    note: trimmedNote,
    approvedAt,
    policyVersion,
    planDigest: snapshot.planDigest,
    valueBriefDigest: snapshot.valueBriefDigest,
    tasksDigest: snapshot.tasksDigest,
    briefSections: snapshot.briefSections,
    taskSnapshots: snapshot.taskSnapshots,
    ...(principal ? { principal } : {}),
  };

  const file = planApprovalPath(project, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  writeText(file, `${JSON.stringify(record, null, 2)}\n`);

  const decisionsPath = path.join(project, '.factory', 'decisions.md');
  if (fs.existsSync(decisionsPath)) {
    const existing = readText(decisionsPath);
    const entry = `- ${approvedAt} — plan approved for \`${name}\` by \`${approverId}\` (${snapshot.planDigest}): ${trimmedNote}\n`;
    writeText(decisionsPath, existing.endsWith('\n') ? `${existing}${entry}` : `${existing}\n${entry}`);
  }

  appendControlEvent(project, {
    type: 'plan.approved',
    change: name,
    by: approverId,
    planDigest: snapshot.planDigest,
  });

  return { file, record };
}
