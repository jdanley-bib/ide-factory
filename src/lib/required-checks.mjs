import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readText } from './layout.mjs';
import { isRequiredTestKind } from './red-evidence.mjs';
import { configuredPrincipalProvider, readPolicyVersion } from './principal.mjs';
import { isHumanGateRequired } from './risk-gates.mjs';
import { resolveEffectiveTier } from './risk-tiers.mjs';
import { listWorkItems } from './work.mjs';
import {
  commandDigest,
  gitSnapshot,
  recordValidity,
  validateCheckRecord,
} from './verification-evidence.mjs';

const DEFAULT_PROFILE = 'frontend-low';
export const MISSING_RECORD_PREFIX = 'Missing passing check evidence for:';

export function readProfiles(project) {
  const file = path.join(project, '.factory', 'profiles.json');
  if (!fs.existsSync(file)) return {};
  let parsed;
  try {
    parsed = JSON.parse(readText(file));
  } catch {
    throw new ClassifiedError('task-configuration-invalid', 'invalid .factory/profiles.json');
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
}

const REQUIREMENTS_SCHEMA_VERSION = 1;

/** The command that registers one check kind. */
export function registerCommand(kind) {
  return `idefactory checks add ${kind} --argv <part>...`;
}
const GATE_ACTIONS = ['accept', 'complete'];

function tryReadRegistry(project) {
  try {
    return { checks: readCheckRegistry(project), error: null };
  } catch (error) {
    return { checks: {}, error: error.message };
  }
}

function argvMapped(entry) {
  return Array.isArray(entry?.argv)
    && entry.argv.length > 0
    && entry.argv.every((part) => typeof part === 'string' && part.length > 0);
}

function gateSatisfiable(project) {
  if (readPolicyVersion(project) < 2) return { satisfiable: true, reason: null };
  try {
    configuredPrincipalProvider(project);
    return { satisfiable: true, reason: null };
  } catch (error) {
    return { satisfiable: false, reason: error.message };
  }
}

/**
 * The one requirement set for a work item: its checks with their sources, the kinds that need
 * red evidence, the human decisions it will need, its dependencies, and any problems that would
 * strand an attempt. Never throws for an item defect; problems are returned instead.
 */
export function resolveRequirements(project, item, options = {}) {
  const problems = [];
  const profileName = item?.factory?.verificationProfile || DEFAULT_PROFILE;
  const inferred = new Set(Array.isArray(item?.factory?.inferred) ? item.factory.inferred : []);
  const profileInferred = inferred.has('verificationProfile');
  const checksInferred = inferred.has('checks');

  const tierInfo = resolveEffectiveTier(project, item, { touchedPaths: options.touchedPaths || [] });
  if (tierInfo.exists && tierInfo.error) {
    problems.push({
      id: 'tiers-config',
      invariant: 'the risk tiers configuration must be valid JSON with valid tier ids',
      fix: '.factory/tiers.json',
      message: `${tierInfo.error}; fix .factory/tiers.json`,
    });
  }

  const useTierChecks = tierInfo.exists && !tierInfo.error && Boolean(tierInfo.tierConfig)
    && tierInfo.explicit;

  const own = Array.isArray(item?.factory?.checks) ? item.factory.checks : [];
  const byKind = new Map();
  const add = (kind, source, explicit) => {
    if (!byKind.has(kind)) byKind.set(kind, { sources: [], explicit: false });
    const entry = byKind.get(kind);
    if (!entry.sources.includes(source)) entry.sources.push(source);
    if (explicit) entry.explicit = true;
  };

  if (useTierChecks) {
    for (const kind of tierInfo.tierConfig.checks) {
      add(kind, `tier:${tierInfo.effectiveTier}`, tierInfo.explicit);
    }
    for (const kind of own) {
      if (!checksInferred) add(kind, 'item', true);
    }
  } else {
    const profiles = readProfiles(project);
    const fromProfile = Object.prototype.hasOwnProperty.call(profiles, profileName)
      ? profiles[profileName]?.checks
      : undefined;
    if (!Array.isArray(fromProfile) && !profileInferred) {
      problems.push({
        id: `undefined-profile:${profileName}`,
        invariant: `the verification profile "${profileName}" must be defined`,
        fix: '.factory/profiles.json',
        message: `unknown verification profile "${profileName}"; define it in .factory/profiles.json`,
      });
    }
    for (const kind of Array.isArray(fromProfile) ? fromProfile : []) add(kind, 'profile', !profileInferred);
    for (const kind of own) add(kind, 'item', !checksInferred);
  }

  const registry = tryReadRegistry(project);
  const registered = (kind) => !registry.error && argvMapped(registry.checks[kind]);
  const checks = [];
  const advisory = [];
  for (const [kind, entry] of byKind) {
    if (entry.explicit) checks.push({ kind, sources: entry.sources, basis: 'explicit' });
    else if (registered(kind)) checks.push({ kind, sources: entry.sources, basis: 'registered' });
    else {
      advisory.push({
        kind,
        sources: entry.sources,
        basis: 'inferred',
        reason: 'inferred from the task text and has no registered command',
      });
    }
  }

  if (registry.error) {
    problems.push({
      id: 'check-registry',
      invariant: 'the check registry must exist and be valid JSON',
      fix: '.factory/checks.json',
      message: `${registry.error}; fix .factory/checks.json`,
    });
  } else {
    for (const { kind } of checks) {
      if (!registered(kind)) {
        problems.push({
          id: `unmapped-kind:${kind}`,
          invariant: `the required check kind ${kind} must have a registered argv`,
          fix: '.factory/checks.json',
          message: `required check kind ${kind} has no argv in the check registry; register it with: ${registerCommand(kind)}`,
        });
      }
    }
  }

  const lightweight = item?.factory?.taskType === 'lightweight';
  const redKinds = lightweight ? [] : checks.map((entry) => entry.kind).filter((kind) => isRequiredTestKind(kind));

  const tierReview = useTierChecks ? tierInfo.review : null;
  const codeReviewRequired = Boolean(tierReview?.humanCodeReview);
  const verifiedRequired = Boolean(tierReview?.verifiedApproval || tierReview?.requirePolicyV2);
  const t0Ungated = Boolean(tierReview && tierInfo.effectiveTier === 'T0' && !codeReviewRequired && !verifiedRequired);

  const profileGateRequired = isHumanGateRequired(project, profileName);
  const acceptRequired = !t0Ungated && profileGateRequired;
  const completeRequired = verifiedRequired || (!t0Ungated && profileGateRequired);
  const gate = (acceptRequired || completeRequired || codeReviewRequired) ? gateSatisfiable(project) : { satisfiable: true, reason: null };
  const verifiedSatisfiable = !verifiedRequired || (readPolicyVersion(project) >= 2 && gate.satisfiable);

  const humanDecisions = [
    { action: 'accept', required: acceptRequired, satisfiable: gate.satisfiable },
    { action: 'complete', required: completeRequired, satisfiable: verifiedRequired ? verifiedSatisfiable : gate.satisfiable },
    ...(codeReviewRequired ? [{ action: 'code-review', required: true, satisfiable: gate.satisfiable }] : []),
  ];
  if (verifiedRequired && readPolicyVersion(project) < 2) {
    problems.push({
      id: 'tier-policy-v2',
      invariant: `tier ${tierInfo.effectiveTier} requires governance policy version 2 and a verified principal`,
      fix: '.factory/config.json governance.policyVersion = 2 and governance.principalVerifier',
      message: `tier ${tierInfo.effectiveTier} requires governance policy version 2 and a verified principal; set governance.policyVersion to 2 and configure governance.principalVerifier in .factory/config.json`,
    });
  } else if ((acceptRequired || completeRequired || codeReviewRequired) && !gate.satisfiable) {
    problems.push({
      id: 'unsatisfiable-gate',
      invariant: `the ${profileName} profile requires a human gate, but the policy cannot verify an approver`,
      fix: '.factory/config.json governance.principalVerifier (or set humanGate false in .factory/profiles.json)',
      message: `human gate for profile "${profileName}" cannot be satisfied: ${gate.reason}; configure governance.principalVerifier in .factory/config.json or set humanGate false in .factory/profiles.json`,
    });
  }

  const siblings = item?.change ? listWorkItems(project, item.change) : [];
  const dependencies = (Array.isArray(item?.dependencies) ? item.dependencies : []).map((id) => {
    const found = siblings.find((entry) => entry.id === id);
    return { id, exists: Boolean(found), status: found?.status || null };
  });
  for (const dep of dependencies) {
    if (!dep.exists) {
      problems.push({
        id: `missing-dependency:${dep.id}`,
        invariant: `the dependency ${dep.id} must exist in ${item.change}`,
        fix: `openspec/changes/${item.change}/tasks.md (then idefactory sync-tasks ${item.change})`,
        message: `dependency ${dep.id} does not exist in ${item.change}; fix tasks.md and run idefactory sync-tasks ${item.change}`,
      });
    }
  }

  return {
    schemaVersion: REQUIREMENTS_SCHEMA_VERSION,
    change: item?.change || null,
    taskId: item?.id || null,
    taskClass: lightweight ? 'lightweight' : 'code',
    verificationProfile: profileName,
    ...(tierInfo.effectiveTier ? { tier: tierInfo.effectiveTier } : {}),
    ...(tierInfo.testEffortGuideline ? { testEffortGuideline: tierInfo.testEffortGuideline } : {}),
    checks,
    advisory,
    redKinds,
    humanDecisions,
    dependencies,
    problems,
  };
}

/**
 * The checks an attempt must pass: the item's verification profile plus the item's own list.
 * An undefined profile name refuses rather than falling back to `unit`.
 */
export function requiredChecksFor(project, item) {
  const resolved = resolveRequirements(project, item);
  const profileProblem = resolved.problems.find((problem) => problem.id.startsWith('undefined-profile:'));
  if (profileProblem) throw new ClassifiedError('task-configuration-invalid', profileProblem.message);
  return resolved.checks.map((entry) => entry.kind);
}

/** The kinds that need a red for this item, from the full requirement set. */
export function redKindsFor(project, item) {
  if (!project) {
    if (item?.factory?.taskType === 'lightweight') return [];
    return (Array.isArray(item?.factory?.checks) ? item.factory.checks : []).filter(isRequiredTestKind);
  }
  return resolveRequirements(project, item).redKinds;
}

/** One line per problem, naming the invariant and where to fix it. */
export function describeProblems(problems) {
  return problems.map((problem) => `- ${problem.message}`);
}

export function assertNoRequirementProblems(project, item) {
  const { problems } = resolveRequirements(project, item);
  if (problems.length) {
    throw new ClassifiedError('task-configuration-invalid',
      `requirement problems for ${item.change}/${item.id}; no attempt started:\n${describeProblems(problems).join('\n')}`,
    );
  }
}

export function readCheckRegistry(project) {
  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(registryPath)) {
    throw new ClassifiedError('check-registry-invalid', 'missing check registry: .factory/checks.json');
  }
  let rawRegistry;
  try {
    rawRegistry = JSON.parse(readText(registryPath));
  } catch {
    throw new ClassifiedError('check-registry-invalid', 'invalid check registry JSON');
  }
  if (!rawRegistry || typeof rawRegistry !== 'object' || Array.isArray(rawRegistry)) {
    throw new ClassifiedError('check-registry-invalid', 'invalid check registry');
  }
  return rawRegistry.checks && typeof rawRegistry.checks === 'object' && !Array.isArray(rawRegistry.checks)
    ? rawRegistry.checks
    : {};
}

/**
 * Judge one required kind from the attempt's records. Any valid record passes; otherwise the
 * newest record's verdict is the state and reason. A kind with no record is `missing`.
 */
export function evaluateCheckKind(attempt, kind, rawEntry, {
  project,
  snapshot,
  requireCleanWorktree = true,
  exemptPaths = [],
}) {
  const results = [
    ...(attempt.evidence?.verification || []),
    ...(attempt.evidence?.security || []),
  ];
  const candidates = results.filter((entry) => entry.kind === kind || entry.check === kind);
  const registryDigest = commandDigest(rawEntry.argv);
  let newest = null;
  for (const record of candidates) {
    let verdict;
    try {
      validateCheckRecord(record);
      verdict = recordValidity(record, {
        project,
        attemptId: attempt.id,
        entry: { argv: rawEntry.argv, commandDigest: registryDigest, cwdPolicy: rawEntry.cwdPolicy, timeoutMs: rawEntry.timeoutMs, artifacts: rawEntry.artifacts || [] },
        snapshot,
        requireCleanWorktree,
        exemptPaths,
      });
    } catch (error) {
      verdict = { valid: false, kind: 'untrusted', reason: error.message };
    }
    if (verdict.valid) return { passed: true, state: 'valid', reason: null };
    newest = verdict;
  }
  if (!newest) return { passed: false, state: 'missing', reason: `${MISSING_RECORD_PREFIX} ${kind}` };
  return { passed: false, state: newest.kind, reason: newest.reason };
}

function assertMappedKind(rawChecks, kind) {
  const rawEntry = rawChecks[kind];
  if (rawEntry === undefined) {
    throw new ClassifiedError('check-registry-invalid', `Unknown or unmapped check kind: ${kind}`);
  }
  if (!Array.isArray(rawEntry?.argv) || rawEntry.argv.length === 0) {
    throw new ClassifiedError('check-registry-invalid', `Check kind has no argv mapping: ${kind}`);
  }
  if (!rawEntry.argv.every((part) => typeof part === 'string' && part.length > 0)) {
    throw new ClassifiedError('check-registry-invalid', `Check kind has no argv mapping: ${kind}`);
  }
  return rawEntry;
}

/**
 * Return the required kinds without a passing record, in order, each with its reason. Throws for
 * a kind the registry does not map. With stopAtFirst, the list holds at most one entry.
 */
export function unpassedChecks(attempt, required, {
  rawChecks,
  project,
  stopAtFirst = false,
  requireCleanWorktree = true,
  exemptPaths = [],
  snapshot = gitSnapshot(project, { exemptPaths }),
}) {
  const unpassed = [];
  for (const kind of required) {
    const rawEntry = assertMappedKind(rawChecks, kind);
    const verdict = evaluateCheckKind(attempt, kind, rawEntry, { project, snapshot, requireCleanWorktree, exemptPaths });
    if (!verdict.passed) {
      unpassed.push({ kind, reason: verdict.reason, state: verdict.state });
      if (stopAtFirst) break;
    }
  }
  return unpassed;
}

/**
 * Per-kind state for `verify status`, judged by the same rule as the gates.
 */
export function checkStates(attempt, required, {
  rawChecks,
  project,
  requireCleanWorktree = true,
  snapshot = gitSnapshot(project),
}) {
  return required.map((kind) => {
    const rawEntry = rawChecks[kind];
    if (rawEntry === undefined) {
      return { kind, state: 'missing', reason: `Unknown or unmapped check kind: ${kind}` };
    }
    const verdict = evaluateCheckKind(attempt, kind, assertMappedKind(rawChecks, kind), {
      project,
      snapshot,
      requireCleanWorktree,
    });
    return { kind, state: verdict.state, reason: verdict.reason };
  });
}

/** Required kinds with their reasons when no record passes the current gate. Used by review handoff and review entry. */
export function missingCheckReasons(project, attempt, item) {
  const required = requiredChecksFor(project, item);
  const rawChecks = readCheckRegistry(project);
  return unpassedChecks(attempt, required, { rawChecks, project });
}

export function missingChecks(project, attempt, item) {
  return missingCheckReasons(project, attempt, item).map((entry) => entry.kind);
}

/**
 * Return null when the record passes from attestation facts.
 * Ignores any caller-supplied `passed` boolean.
 */
export function attestationFailureReason(record, { attemptId, registryDigest, headSha }) {
  if (record.issuer !== 'cli' && record.issuer !== 'import') {
    return 'verification-command attestation requires issuer cli or import';
  }
  if (record.exitCode !== 0) {
    return `attestation exit code must be 0 for: ${record.kind || 'check'}`;
  }
  if (record.timedOut !== false) {
    return 'attestation must not be timedOut';
  }
  if (record.commandDigest !== registryDigest) {
    return 'attestation commandDigest does not match current registry argv';
  }
  if (record.attemptId !== attemptId) {
    return 'attestation attemptId does not match attempt';
  }
  if (record.sourceRevision !== headSha) {
    return 'attestation sourceRevision does not match current clean HEAD';
  }
  return null;
}
