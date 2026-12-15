import { notifyConfigErrors } from './notify.mjs';
import { inspectProductContext, listPendingDrafts } from './product-context.mjs';
import { ClassifiedError } from './blocked-error.mjs';
import { listReopenLines } from './attempt-reopen.mjs';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROLES, factoryPath, ledger, readText, resolveProjectRel, writeText } from './layout.mjs';
import { attemptsRoot, getAttempt, orphanAttempts, recordedAttemptIdentities } from './attempt.mjs';
import { evaluateDefinitionOfDone, readDefinitionOfDoneConfig } from './definition-of-done.mjs';
import { redStates } from './verification-status.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { describeException, listAllExceptions } from './red-exceptions.mjs';
import { describeCoverage, describeMethod, listAllMethods } from './red-method.mjs';
import { confirmPrincipal, configuredPrincipalProvider, readPolicyVersion } from './principal.mjs';
import { checkReport } from './check-report.mjs';
import { formatArgv, registeredArgv } from './checks-preview.mjs';
import { setupReadinessErrors } from './setup.mjs';
import { layoutFor, malformedAdapterNotes } from './adapters.mjs';
import {
  actionIds,
  actionRow,
  assertTarget,
  isExternalEffectAction,
  consentActionMessage,
  consentRow,
  unknownActionMessage,
} from './approval-actions.mjs';
import { writeScopedApproval } from './risk-gates.mjs';
import { resolveGitBinding } from './verification-evidence.mjs';
import { LOCKOUT_CREATE_USAGE, LOCKOUT_RESOLVE_USAGE } from './usage-lines.mjs';
import { describeHold, isHeld, listWorkItems, workCounts } from './work.mjs';
import { readTiersConfig, resolveEffectiveTier } from './risk-tiers.mjs';
import { boardConfigErrors, forgeConfigErrors, triageConfigErrors } from './integration-config.mjs';
import { configuredAuthority } from './authority.mjs';
import { effectiveShare } from './reflection-consent.mjs';
import { readSelection, toolFor } from './tools.mjs';

const REQUIRED = [
  '.factory/team.md',
  '.factory/routing.md',
  '.factory/decisions.md',
  '.factory/config.json',
  '.factory/governance.md',
  '.factory/profiles.json',
  '.factory/work/index.json',
  '.cursor/rules/factory.mdc',
  '.cursor/skills/factory-coordinator/SKILL.md',
  '.cursor/skills/factory-run/SKILL.md',
  '.github/agents/factory.agent.md',
  '.github/skills/factory-coordinator/SKILL.md',
  '.claude/skills/factory-coordinator/SKILL.md',
  '.cline/rules/factory.md',
  '.cline/skills/factory-coordinator/SKILL.md',
  ...ROLES.flatMap((role) => [
    `.factory/agents/${role}/charter.md`,
    `.factory/agents/${role}/history.md`,
  ]),
];

/**
 * Files a project must have for its recorded tool selection. A legacy project keeps the full
 * list. The neutral core needs only the shared files; a selected tool needs its own agent file
 * and a skill in every directory the selection reads.
 */
function requiredFor(project) {
  const selection = readSelection(project);
  if (selection === undefined) return { required: REQUIRED, warnings: [], legacy: true };
  const core = REQUIRED.filter((rel) => rel.startsWith('.factory/'));
  const coverRequired = [];
  for (const dir of layoutFor(selection).skillDirs) {
    coverRequired.push(`${dir}/factory-coordinator/SKILL.md`, `${dir}/factory-run/SKILL.md`);
  }
  const toolWarnings = [];
  const required = [...core, ...coverRequired];
  for (const id of selection) {
    const tool = toolFor(id);
    if (!tool) continue;
    if (tool.agent) required.push(tool.agent);
    for (const rule of tool.rules) {
      if (!fs.existsSync(path.join(project, rule))) toolWarnings.push(`missing ${rule} for ${tool.id}; run idefactory upgrade`);
    }
  }
  return { required: [...new Set(required)], warnings: toolWarnings, legacy: false };
}

function latestAcceptedAttemptForItem(project, item) {
  if (item?.attemptId) {
    const current = getAttempt(project, item.attemptId);
    if (current?.state === 'accepted') return current;
  }
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return null;
  const candidates = [];
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(readText(path.join(root, name)));
    } catch {
      continue;
    }
    if (attempt?.change === item?.change && attempt?.taskId === item?.id && attempt?.state === 'accepted') {
      candidates.push(attempt);
    }
  }
  candidates.sort((left, right) => String(right.updatedAt || '').localeCompare(String(left.updatedAt || '')));
  return candidates[0] || null;
}

export function doctor(project, env = process.env) {
  const errors = [];
  const warnings = [];
  const layout = requiredFor(project);
  for (const rel of layout.required) {
    if (!fs.existsSync(resolveProjectRel(project, rel))) errors.push(`missing ${rel}`);
  }
  warnings.push(...layout.warnings);
  if (layout.legacy) {
    warnings.push('legacy adapter layout: no tools recorded. Run idefactory tools set <tool>... | none');
  }
  const configPath = path.join(project, '.factory', 'config.json');
  if (fs.existsSync(configPath)) {
    try {
      const config = JSON.parse(readText(configPath));
      if (config.runtime !== 'ide') errors.push('config.json runtime must be "ide"');
      if (config.ideation !== false) errors.push('config.json ideation must be false');
      for (const item of forgeConfigErrors(config.forge)) errors.push(item);
      for (const item of boardConfigErrors(config.board)) errors.push(item);
      for (const item of triageConfigErrors(config.triage)) errors.push(item);
      for (const item of notifyConfigErrors(config.notify)) errors.push(item);
      if (config.run?.maxNewRuns !== undefined) {
        warnings.push('run.maxNewRuns is deprecated; use run.maxNewRunsPerDay instead.');
      }
      if (effectiveShare(project, env).effective === 'undecided') {
        warnings.push('reflection sharing is undecided, so findings stay local. Run idefactory reflect share on or idefactory reflect share off');
      }
    } catch {
      errors.push('config.json is not valid JSON');
    }
  }
  if (!fs.existsSync(path.join(project, 'openspec'))) warnings.push('openspec/ is not initialized');
  if (fs.existsSync(path.join(project, 'HALT'))) warnings.push('HALT file is present');
  for (const entry of configuredAuthority(project).ignored) {
    warnings.push(`ignored authority entry ${entry.key}: ${entry.reason}`);
  }
  const policyVersion = readPolicyVersion(project);
  for (const item of setupReadinessErrors(project)) errors.push(item);
  const tiersLoaded = readTiersConfig(project);
  if (tiersLoaded.exists && tiersLoaded.error) {
    errors.push(tiersLoaded.error);
  } else if (tiersLoaded.exists) {
    for (const item of listWorkItems(project)) {
      if (item.status === 'done' || isHeld(item)) continue;
      const tierInfo = resolveEffectiveTier(project, item);
      if (tierInfo.explicit && tierInfo.review && (tierInfo.review.requirePolicyV2 || tierInfo.review.verifiedApproval)) {
        if (policyVersion < 2) {
          errors.push(`${item.change}/${item.id} has effective tier ${tierInfo.effectiveTier} which requires governance policy version 2 and a verified principal`);
        }
      }
    }
  }
  const doneLoaded = readDefinitionOfDoneConfig(project);
  if (doneLoaded.exists && doneLoaded.error) {
    errors.push(doneLoaded.error);
  } else if (doneLoaded.exists) {
    for (const item of listWorkItems(project)) {
      if (isHeld(item)) continue;
      const attempt = latestAcceptedAttemptForItem(project, item);
      const evaluation = evaluateDefinitionOfDone(project, { item, attempt });
      if (item.status === 'done') {
        for (const entry of evaluation.missing.filter((candidate) => candidate.when === 'after-complete')) {
          warnings.push(`${item.change}/${item.id} definition of done: item ${entry.id} is still missing — ${entry.hint}`);
        }
      } else if (attempt) {
        for (const entry of evaluation.missing.filter((candidate) => candidate.when === 'complete')) {
          warnings.push(`${item.change}/${item.id} definition of done: item ${entry.id} is unmet — ${entry.hint}`);
        }
      } else {
        for (const entry of evaluation.missing.filter(
          (candidate) => candidate.when === 'complete' && candidate.kind === 'derived' && candidate.source !== 'po-acceptance',
        )) {
          warnings.push(`${item.change}/${item.id} definition of done: item ${entry.id} is unmet — ${entry.hint}`);
        }
      }
    }
  }
  for (const note of malformedAdapterNotes(project)) warnings.push(note);
  const report = checkReport(project);
  const reported = new Set([...report.blocking, ...report.advisory].map((row) => row.kind));
  for (const row of report.blocking) {
    errors.push(`${row.change}/${row.task} requires check kind ${row.kind} with no registered command; register it with: ${row.command}`);
  }
  const advisoryBy = new Map();
  for (const row of report.advisory) {
    if (!advisoryBy.has(row.kind)) advisoryBy.set(row.kind, []);
    advisoryBy.get(row.kind).push(`${row.change}/${row.task}`);
  }
  for (const [kind, items] of advisoryBy) {
    warnings.push(`advisory check kind ${kind} for ${items.join(', ')} is inferred and has no registered command, so it is not enforced`);
  }
  for (const kind of unmappedCheckKinds(project)) {
    if (!reported.has(kind)) warnings.push(`unmapped check kind: ${kind}`);
  }
  for (const entry of inspectProductContext(project)) {
    if (entry.status === 'missing') {
      warnings.push(`missing product context file ${entry.relPath}; run idefactory upgrade to scaffold it`);
    } else if (entry.status === 'unfilled') {
      warnings.push(`unfilled product context template ${entry.relPath}`);
    }
  }
  for (const draft of listPendingDrafts(project)) {
    warnings.push(`pending product context draft ${draft.relPath}; review and merge or remove it`);
  }
  return { errors, warnings, policyVersion };
}

export function status(project, _env) {
  const halt = fs.existsSync(path.join(project, 'HALT'));
  const active = readJson(factoryPath(project, 'active-change.json'));
  const team = fs.existsSync(path.join(project, '.factory', 'team.md'))
    ? readText(path.join(project, '.factory', 'team.md')).trim()
    : '(not installed)';
  const now = fs.existsSync(factoryPath(project, 'identity', 'now.md'))
    ? readText(factoryPath(project, 'identity', 'now.md')).trim()
    : '(none)';
  const changes = listChanges(project);
  const change = active?.change || '';
  const counts = workCounts(project, change || undefined);
  const workLine = change
    ? `${counts.todo} todo, ${counts.in_progress} in progress, ${counts.done} done, ${counts.blocked} blocked`
    : summarizeAllWork(project);
  const attemptLines = openAttemptRedLines(project, change || undefined);
  const orphanNotices = orphanAttemptLines(project, change || undefined);
  const heldLines = listWorkItems(project, change || undefined).filter(isHeld).map((item) => `- ${item.change}/${item.id} ${describeHold(item)}${item.hold.supersededBy?.length ? ` (superseded by ${item.hold.supersededBy.map((ref) => `${ref.change}/${ref.id}`).join(', ')})` : ''}`);
  const reopenLines = listReopenLines(project);
  const methodLines = listAllMethods(project).flatMap((row) => [
    `- ${describeMethod(row)}`,
    ...describeCoverage(row).map((line) => `  - ${line}`),
  ]);
  const exceptionLines = listAllExceptions(project).map((row) => `- ${describeException(row)}`);
  const checkLines = Object.entries(registeredArgv(project)).map(([kind, argv]) => `- ${kind}: ${formatArgv(argv)}`);
  return [
    'Factory status',
    `HALT: ${halt ? 'yes' : 'no'}`,
    `Active change: ${active?.change || '(none)'}`,
    `OpenSpec changes: ${changes.join(', ') || '(none)'}`,
    `Work queue: ${workLine}`,
    ...(heldLines.length ? ['Held items:', ...heldLines] : []),
    ...(attemptLines.length ? ['Open attempts:', ...attemptLines] : []),
    ...(orphanNotices.length ? ['Orphan attempts:', ...orphanNotices] : []),
    ...(reopenLines.length ? ['Reopened attempts:', ...reopenLines.map((line) => `- ${line}`)] : []),
    ...(methodLines.length ? ['Red methods:', ...methodLines] : []),
    ...(exceptionLines.length ? ['Red exceptions:', ...exceptionLines] : []),
    ...(checkLines.length ? ['Registered checks:', ...checkLines] : []),
    '',
    team,
    '',
    now,
    '',
  ].join('\n');
}

/** Notices only; nothing is repaired or written. */
export function orphanAttemptLines(project, change) {
  const lines = [];
  for (const item of listWorkItems(project, change)) {
    for (const orphan of orphanAttempts(project, item)) {
      lines.push(`- ${orphan.attemptId} ${item.change}/${item.id} (${orphan.state}) is not referenced by its work item. If it should be current, run idefactory attempt repoint ${item.change} ${item.id} --attempt ${orphan.attemptId}.`);
    }
  }
  return lines;
}

function openAttemptRedLines(project, change) {
  const lines = [];
  for (const item of listWorkItems(project, change)) {
    if (item.status !== 'in_progress' || !item.attemptId) continue;
    const attempt = getAttempt(project, item.attemptId);
    if (!attempt) continue;
    const reds = redStates(project, attempt, item)
      .filter((entry) => entry.state !== 'missing')
      .map((entry) => `${entry.kind}=${entry.state}`)
      .join(', ');
    lines.push(`- ${attempt.id} ${item.change}/${item.id} (${attempt.state})${reds ? `: red ${reds}` : ''}`);
  }
  return lines;
}

function summarizeAllWork(project) {
  const items = listWorkItems(project);
  if (!items.length) return 'empty';
  const counts = { todo: 0, in_progress: 0, done: 0, blocked: 0 };
  for (const item of items) {
    if (counts[item.status] !== undefined) counts[item.status] += 1;
  }
  return `${counts.todo} todo, ${counts.in_progress} in progress, ${counts.done} done, ${counts.blocked} blocked`;
}

/**
 * Issue a scoped approval JSON token and append its id to decisions.md.
 * Missing caller scope, validation failure, or a dirty non-run-state tree
 * writes nothing (no approval file, no decisions line).
 *
 * @param {string} project
 * @param {string} id
 * @param {string} note
 * @param {{ change?: string, task?: string, action?: string, approver?: string, expiry?: string }} [scope]
 * @returns {string} path written
 */
const APPROVE_USAGE = `Usage: idefactory approve <id> --note "..." --change <name> --task <id> --action <${actionIds().join('|')}> --approver <id> --expiry <iso> [--target <name>] [--standing]`;
const REVOKE_USAGE = 'Usage: idefactory revoke <id> --note "..." [--revoker <id> --principal-provider <id> --principal-subject <id>]';

export function approve(project, id, note, scope = {}) {
  if (typeof scope.action === 'string' && consentRow(scope.action)) {
    throw new ClassifiedError('invalid-usage', consentActionMessage(scope.action));
  }
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(id)) {
    throw new ClassifiedError('invalid-usage', APPROVE_USAGE);
  }
  if (!note) throw new ClassifiedError('invalid-usage', '--note is required');
  if (typeof scope.approver !== 'string' || scope.approver.length === 0) {
    throw new ClassifiedError('invalid-usage', 'approve needs --approver <id>: a person is required to approve this action');
  }
  if (!actionRow(scope.action)) {
    throw new ClassifiedError('invalid-usage', `${unknownActionMessage(scope.action)}\n${APPROVE_USAGE}`);
  }
  const external = isExternalEffectAction(scope.action);
  const standing = scope.standing === true;
  if (external) assertTarget(scope.target);
  else if (scope.target !== undefined) throw new ClassifiedError('invalid-usage', `--target applies only to external-effect actions, not ${scope.action}`);
  if (standing) {
    if (!external) throw new ClassifiedError('invalid-usage', `--standing applies only to external-effect actions, not ${scope.action}`);
    if (scope.task !== undefined) throw new ClassifiedError('invalid-usage', '--standing is not bound to a task; omit --task');
  }
  const decisions = path.join(project, '.factory', 'decisions.md');
  if (!fs.existsSync(decisions)) throw new ClassifiedError('factory-not-initialized', 'No .factory/decisions.md. Run idefactory init first.');

  const policyVersion = readPolicyVersion(project);
  if (standing && policyVersion < 2) {
    throw new ClassifiedError('verified-principal-required', 'a standing authorization needs governance policy version 2 and a verified principal');
  }
  let sourceRevision;
  if (!standing) {
    const binding = resolveGitBinding(project);
    if (!binding.worktreeClean || !binding.sourceRevision) {
      throw new ClassifiedError('worktree-not-clean', 'approval requires a clean worktree and resolvable HEAD (factory run-state dirt ignored)');
    }
    sourceRevision = binding.sourceRevision;
  }

  const issuance = new Date().toISOString();
  let principal;
  if (policyVersion >= 2) {
    principal = confirmPrincipal(project, {
      provider: scope.principalProvider,
      subject: scope.principalSubject,
    });
    if (scope.approver !== principal.subject) {
      throw new ClassifiedError('identity-conflict', 'approval approver must equal the verified principal subject');
    }
  }
  const record = standing
    ? {
      schemaVersion: 3,
      standing: true,
      change: scope.change,
      action: scope.action,
      target: scope.target,
      approver: scope.approver,
      issuance,
      expiry: scope.expiry,
      policyVersion,
      note,
      principal,
    }
    : {
      schemaVersion: principal ? 2 : 1,
      change: scope.change,
      task: scope.task,
      sourceRevision,
      action: scope.action,
      ...(external ? { target: scope.target } : {}),
      approver: scope.approver,
      issuance,
      expiry: scope.expiry,
      policyVersion,
      note,
      ...(principal ? { principal } : {}),
    };

  const file = writeScopedApproval(project, id, record);

  const stamp = stampNow();
  const entry = `\n## ${stamp.slice(0, 10)} accepted ${id}\n\nStatus: accepted\nId: ${id}\nNote: ${note}\n`;
  fs.appendFileSync(decisions, entry.endsWith('\n') ? entry : `${entry}\n`);
  ledger(project, 'accepted', { id });
  appendControlEvent(project, {
    type: 'approval.issued',
    time: issuance,
    id,
    change: scope.change,
    ...(standing ? {} : { task: scope.task }),
  });
  return file;
}

/**
 * Revoke an approval by writing a sibling record. The approval file is never edited.
 * Under policy version 2 the revoker must be a verified principal.
 */
export function revokeApproval(project, id, note, scope = {}) {
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(id)) throw new ClassifiedError('invalid-usage', REVOKE_USAGE);
  if (!note) throw new ClassifiedError('invalid-usage', '--note is required');
  const dir = path.join(project, '.factory', 'approvals');
  if (!fs.existsSync(path.join(dir, `${id}.json`))) throw new ClassifiedError('approval-not-found', `no approval ${id} to revoke`);
  const revokedFile = path.join(dir, `${id}.revoked.json`);
  if (fs.existsSync(revokedFile)) throw new ClassifiedError('approval-already-revoked', `approval ${id} is already revoked`);
  const decisions = path.join(project, '.factory', 'decisions.md');
  if (!fs.existsSync(decisions)) throw new ClassifiedError('factory-not-initialized', 'No .factory/decisions.md. Run idefactory init first.');

  const policyVersion = readPolicyVersion(project);
  let principal;
  let revoker = scope.revoker;
  if (policyVersion >= 2) {
    principal = confirmPrincipal(project, {
      provider: scope.principalProvider,
      subject: scope.principalSubject,
    });
    if (revoker !== principal.subject) {
      throw new ClassifiedError('identity-conflict', 'revoker must equal the verified principal subject');
    }
  } else if (revoker !== undefined) {
    assertIdentity(revoker, '--revoker');
  }
  const time = new Date().toISOString();
  writeJsonExclusive(revokedFile, {
    schemaVersion: 1,
    approvalId: id,
    time,
    note,
    ...(revoker ? { revoker } : {}),
    ...(principal ? { principal } : {}),
  });
  const stamp = stampNow();
  fs.appendFileSync(decisions, `\n## ${stamp.slice(0, 10)} revoked ${id}\n\nStatus: revoked\nId: ${id}\nNote: ${note}\n`);
  ledger(project, 'revoked', { id });
  appendControlEvent(project, { type: 'approval.revoked', time, id });
  return revokedFile;
}

function unmappedCheckKinds(project) {
  const profilesPath = path.join(project, '.factory', 'profiles.json');
  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(profilesPath) || !fs.existsSync(registryPath)) return [];
  let profiles;
  let registry;
  try {
    profiles = JSON.parse(readText(profilesPath));
    registry = JSON.parse(readText(registryPath));
  } catch {
    return [];
  }
  const mapped = new Set(Object.keys(registry?.checks || {}));
  const missing = new Set();
  for (const profile of Object.values(profiles || {})) {
    if (!profile || !Array.isArray(profile.checks)) continue;
    for (const kind of profile.checks) {
      if (typeof kind === 'string' && !mapped.has(kind)) missing.add(kind);
    }
  }
  return [...missing].sort();
}

export function reject(project, id, note) {
  return recordDecision(project, id, note, 'rejected');
}

/**
 * Create an immutable schema version 1 lockout event directory.
 * `idefactory lockout --agent ...` is an alias for this create path.
 *
 * @returns {{ id: string, createdPath: string }}
 */
export const LOCKOUT_CAUSES = ['retry-cap', 'identity-conflict', 'untrusted-evidence'];

export function createLockout(project, {
  agent,
  reviewer,
  reason,
  cause = null,
  attemptId = null,
  implementerId = null,
  implementerPrincipal = null,
}) {
  if (cause !== null && !LOCKOUT_CAUSES.includes(cause)) {
    throw new ClassifiedError('invalid-usage', `lockout cause must be one of ${LOCKOUT_CAUSES.join(', ')}`);
  }
  assertLockoutIdentity(project, agent, '--agent', LOCKOUT_CREATE_USAGE);
  assertLockoutIdentity(project, reviewer, '--reviewer', LOCKOUT_CREATE_USAGE);
  if (!reason || typeof reason !== 'string') {
    throw new ClassifiedError('invalid-usage', `lockout requires --reason\nUsage: ${LOCKOUT_CREATE_USAGE}`);
  }
  const who = reviewer;
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const createdPath = lockoutCreatedPath(project, id);
  const record = {
    schemaVersion: 1,
    id,
    agent,
    reviewer: who,
    reason,
    createdAt,
    ...(cause ? { cause } : {}),
    ...(attemptId ? { attemptId } : {}),
    ...(implementerId ? { implementerId } : {}),
    ...(implementerPrincipal ? { implementerPrincipal } : {}),
  };
  writeJsonExclusive(createdPath, record);
  ledger(project, 'lockout', { agent, reviewer: who, id });
  appendControlEvent(project, {
    type: 'lockout.created',
    time: createdAt,
    id,
    agent,
    ...(cause ? { cause } : {}),
  });
  return { id, createdPath, ...(cause ? { cause } : {}) };
}

/** Compatibility alias for createLockout (CLI `lockout --agent ...`). */
export function lockout(project, options) {
  return createLockout(project, options);
}

function readLinkedLockoutAttempt(project, created) {
  if (!created?.attemptId || typeof created.attemptId !== 'string') return null;
  const file = factoryPath(project, 'work', 'attempts', `${created.attemptId}.json`);
  if (!fs.existsSync(file)) return null;
  return readJsonFile(file);
}

/**
 * Resolve a versioned lockout id or a legacy `*lockout*.md` basename.
 * Exact repeats succeed without rewriting; conflicting inputs fail closed.
 *
 * @returns {{ id: string, resolvedPath: string }}
 */
export function resolveLockout(project, id, { resolver, reason }) {
  if (!id || typeof id !== 'string') {
    throw new ClassifiedError('invalid-usage', `Usage: ${LOCKOUT_RESOLVE_USAGE}`);
  }
  assertLockoutIdentity(project, resolver, '--resolver', LOCKOUT_RESOLVE_USAGE);
  if (!reason || typeof reason !== 'string') {
    throw new ClassifiedError('invalid-usage', `lockout resolve requires --reason\nUsage: ${LOCKOUT_RESOLVE_USAGE}`);
  }

  const legacy = findLegacyLockout(project, id);
  if (legacy) {
    return resolveLegacyLockout(project, legacy, { resolver, reason });
  }

  const createdPath = lockoutCreatedPath(project, id);
  if (!fs.existsSync(createdPath)) {
    throw new ClassifiedError('lockout-not-found', `Lockout not found: ${id}`);
  }
  const created = readJsonFile(createdPath);
  if (!isValidCreatedRecord(created) || created.id !== id) {
    throw new ClassifiedError('lockout-record-conflict', `Lockout creation record is invalid: ${id}`);
  }
  const linkedAttempt = readLinkedLockoutAttempt(project, created);
  const blockedImplementerId = created.implementerId || linkedAttempt?.implementerId || null;
  const blockedImplementerPrincipal = created.implementerPrincipal || linkedAttempt?.implementerPrincipal || null;
  if (resolver === created.agent || (blockedImplementerId && resolver === blockedImplementerId)) {
    throw new ClassifiedError('identity-conflict', "lockout resolve needs an identity other than the locked agent's", {
      context: {
        lockoutResolverConflict: !fs.existsSync(lockoutResolvedPath(project, id)),
        lockoutResolverCapped: created.cause === 'retry-cap',
      },
    });
  }
  if (readPolicyVersion(project) >= 2) {
    const resolverPrincipal = confirmPrincipal(project, {
      provider: configuredPrincipalProvider(project),
      subject: resolver,
    });
    if (
      blockedImplementerPrincipal
      && resolverPrincipal.provider === blockedImplementerPrincipal.provider
      && resolverPrincipal.subject === blockedImplementerPrincipal.subject
    ) {
      throw new ClassifiedError(
        'identity-conflict',
        "lockout resolve needs a verified principal other than the rejected attempt implementer's",
        {
          context: {
            lockoutResolverConflict: !fs.existsSync(lockoutResolvedPath(project, id)),
            lockoutResolverCapped: created.cause === 'retry-cap',
          },
        },
      );
    }
  }

  const resolvedPath = lockoutResolvedPath(project, id);
  const resolution = {
    schemaVersion: 1,
    resolver,
    reason,
    resolvedAt: new Date().toISOString(),
  };
  return writeOrMatchResolution(project, id, resolvedPath, resolution);
}

/**
 * True when an unresolved versioned lockout or unresolved legacy markdown note
 * is present under `.factory/orchestration/`.
 */
export function hasActiveLockout(project) {
  const orch = factoryPath(project, 'orchestration');
  if (!fs.existsSync(orch)) return false;

  const lockoutsDir = path.join(orch, 'lockouts');
  if (fs.existsSync(lockoutsDir)) {
    for (const entry of fs.readdirSync(lockoutsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const createdPath = path.join(lockoutsDir, entry.name, 'created.json');
      if (!fs.existsSync(createdPath)) continue;
      const created = readJsonFile(createdPath);
      if (!isValidCreatedRecord(created)) return true;
      if (created.legacyPath) continue; // legacy activity decided from the markdown + matching events
      const resolvedPath = path.join(lockoutsDir, entry.name, 'resolved.json');
      if (!fs.existsSync(resolvedPath) || !isValidResolvedRecord(readJsonFile(resolvedPath))) {
        return true;
      }
    }
  }

  for (const name of fs.readdirSync(orch)) {
    if (!name.includes('lockout') || !name.endsWith('.md')) continue;
    if (!legacyLockoutResolved(project, name)) return true;
  }
  return false;
}

function lockoutCauseOf(project, id) {
  try {
    const created = readJsonFile(lockoutCreatedPath(project, id));
    return LOCKOUT_CAUSES.includes(created?.cause) ? created.cause : null;
  } catch {
    return null;
  }
}

/** True when an unresolved lockout that the factory wrote at the rejection cap is present. */
export function hasActiveCappedLockout(project) {
  const lockoutsDir = path.join(factoryPath(project, 'orchestration'), 'lockouts');
  if (!fs.existsSync(lockoutsDir)) return false;
  for (const entry of fs.readdirSync(lockoutsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const createdPath = path.join(lockoutsDir, entry.name, 'created.json');
    if (!fs.existsSync(createdPath)) continue;
    const created = readJsonFile(createdPath);
    if (!isValidCreatedRecord(created) || created.cause !== 'retry-cap') continue;
    const resolvedPath = path.join(lockoutsDir, entry.name, 'resolved.json');
    if (!fs.existsSync(resolvedPath) || !isValidResolvedRecord(readJsonFile(resolvedPath))) return true;
  }
  return false;
}

function resolveLegacyLockout(project, legacy, { resolver, reason }) {
  const { basename, absPath, relPath, body, digest, agent } = legacy;
  if (resolver === agent) {
    throw new ClassifiedError('identity-conflict', "lockout resolve needs an identity other than the locked agent's", {
      context: {
        lockoutResolverConflict: !fs.existsSync(lockoutResolvedPath(project, basename)),
        lockoutResolverCapped: false,
      },
    });
  }
  if (readPolicyVersion(project) >= 2) {
    confirmPrincipal(project, {
      provider: configuredPrincipalProvider(project),
      subject: resolver,
    });
  }

  const createdPath = lockoutCreatedPath(project, basename);
  if (!fs.existsSync(createdPath)) {
    const created = {
      schemaVersion: 1,
      id: basename,
      agent,
      reviewer: legacy.reviewer,
      reason: legacy.reason,
      createdAt: new Date().toISOString(),
      legacyPath: relPath,
      legacyDigest: digest,
    };
    writeJsonExclusive(createdPath, created);
  } else {
    const existing = readJsonFile(createdPath);
    if (!isValidCreatedRecord(existing)
      || existing.legacyPath !== relPath
      || existing.legacyDigest !== digest) {
      throw new ClassifiedError('lockout-record-conflict', `Legacy lockout creation reference conflict: ${basename}`);
    }
  }

  // Never rename or delete the legacy note; re-read to prove bytes unchanged so far.
  const currentBody = fs.readFileSync(absPath, 'utf8');
  if (contentDigest(currentBody) !== digest) {
    throw new ClassifiedError('lockout-record-conflict', `Legacy lockout note changed during resolve: ${basename}`);
  }

  const resolvedPath = lockoutResolvedPath(project, basename);
  const resolution = {
    schemaVersion: 1,
    resolver,
    reason,
    resolvedAt: new Date().toISOString(),
  };
  const result = writeOrMatchResolution(project, basename, resolvedPath, resolution);
  const afterBody = fs.readFileSync(absPath, 'utf8');
  if (contentDigest(afterBody) !== digest) {
    throw new ClassifiedError('lockout-record-conflict', `Legacy lockout note must not be mutated: ${basename}`);
  }
  return result;
}

function writeOrMatchResolution(project, id, resolvedPath, resolution) {
  if (fs.existsSync(resolvedPath)) {
    const existing = readJsonFile(resolvedPath);
    if (!isValidResolvedRecord(existing)) {
      throw new ClassifiedError('lockout-record-conflict', `Lockout resolution record is invalid: ${id}`);
    }
    if (existing.resolver === resolution.resolver && existing.reason === resolution.reason) {
      return { id, resolvedPath };
    }
    throw new ClassifiedError('lockout-record-conflict', `Lockout already resolved with conflicting inputs: ${id}`);
  }
  writeJsonExclusive(resolvedPath, resolution);
  ledger(project, 'lockout-resolve', { id, resolver: resolution.resolver });
  const cause = lockoutCauseOf(project, id);
  appendControlEvent(project, {
    type: 'lockout.resolved',
    time: resolution.resolvedAt,
    id,
    resolver: resolution.resolver,
    ...(cause ? { cause } : {}),
  });
  return { id, resolvedPath };
}

function findLegacyLockout(project, id) {
  if (id.includes('/') || id.includes('\\') || id === '..' || id === '.') return null;
  const orch = factoryPath(project, 'orchestration');
  if (!id.includes('lockout') || !id.endsWith('.md')) return null;
  const absPath = path.join(orch, id);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) return null;
  const body = fs.readFileSync(absPath, 'utf8');
  const fields = parseLegacyLockoutFields(body);
  return {
    basename: id,
    absPath,
    relPath: `.factory/orchestration/${id}`,
    body,
    digest: contentDigest(body),
    agent: fields.agent,
    reviewer: fields.reviewer,
    reason: fields.reason,
  };
}

function legacyLockoutResolved(project, basename) {
  const absPath = factoryPath(project, 'orchestration', basename);
  if (!fs.existsSync(absPath)) return false;
  const body = fs.readFileSync(absPath, 'utf8');
  const digest = contentDigest(body);
  const relPath = `.factory/orchestration/${basename}`;
  const createdPath = lockoutCreatedPath(project, basename);
  const resolvedPath = lockoutResolvedPath(project, basename);
  if (!fs.existsSync(createdPath) || !fs.existsSync(resolvedPath)) return false;
  const created = readJsonFile(createdPath);
  const resolved = readJsonFile(resolvedPath);
  return isValidCreatedRecord(created)
    && created.legacyPath === relPath
    && created.legacyDigest === digest
    && isValidResolvedRecord(resolved);
}

function assertLockoutIdentity(project, value, label, usage) {
  try {
    return assertIdentity(value, label);
  } catch (error) {
    if (typeof value === 'string' && recordedAttemptIdentities(project).has(value)) return value;
    throw new ClassifiedError('invalid-usage', `${error.message}\nUsage: ${usage}`);
  }
}

function parseLegacyLockoutFields(body) {
  const agent = (body.match(/^Agent:\s*(.+)$/m) || [])[1]?.trim() || '';
  const reviewer = (body.match(/^Reviewer:\s*(.+)$/m) || [])[1]?.trim() || 'reviewer';
  const reason = (body.match(/^Reason:\s*(.+)$/m) || [])[1]?.trim() || '';
  try {
    assertIdentity(agent, 'legacy lockout note "Agent:" line');
  } catch (error) {
    throw new ClassifiedError('lockout-record-conflict', `legacy lockout note must name a valid Agent: ${error.message}`);
  }
  return { agent, reviewer, reason };
}

function isValidCreatedRecord(record) {
  return Boolean(
    record
    && record.schemaVersion === 1
    && typeof record.id === 'string'
    && typeof record.agent === 'string'
    && typeof record.reason === 'string'
    && typeof record.createdAt === 'string',
  );
}

function isValidResolvedRecord(record) {
  return Boolean(
    record
    && record.schemaVersion === 1
    && typeof record.resolver === 'string'
    && typeof record.reason === 'string'
    && typeof record.resolvedAt === 'string',
  );
}

function lockoutCreatedPath(project, id) {
  return factoryPath(project, 'orchestration', 'lockouts', id, 'created.json');
}

function lockoutResolvedPath(project, id) {
  return factoryPath(project, 'orchestration', 'lockouts', id, 'resolved.json');
}

function contentDigest(text) {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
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

function readJsonFile(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function recordDecision(project, id, note, status) {
  if (!id || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/.test(id)) {
    throw new ClassifiedError('invalid-usage', `Usage: idefactory ${status === 'accepted' ? 'approve' : 'reject'} <id> --note "..."`);
  }
  if (!note) throw new ClassifiedError('invalid-usage', '--note is required');
  const decisions = path.join(project, '.factory', 'decisions.md');
  if (!fs.existsSync(decisions)) throw new ClassifiedError('factory-not-initialized', 'No .factory/decisions.md. Run idefactory init first.');
  const stamp = stampNow();
  const entry = `\n## ${stamp.slice(0, 10)} ${status} ${id}\n\nStatus: ${status}\nId: ${id}\nNote: ${note}\n`;
  fs.appendFileSync(decisions, entry.endsWith('\n') ? entry : `${entry}\n`);
  const file = path.join(project, '.factory', 'approvals', `${stamp}-${id}.md`);
  writeText(file, `# ${status} ${id}\n\n${note}\n`);
  ledger(project, status, { id });
  if (status === 'rejected') {
    appendControlEvent(project, {
      type: 'decision.rejected',
      time: new Date().toISOString(),
      id,
    });
  }
  return file;
}

function listChanges(project) {
  const dir = path.join(project, 'openspec', 'changes');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
    .map((entry) => entry.name)
    .sort();
}

function readJson(file) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function stampNow() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}
