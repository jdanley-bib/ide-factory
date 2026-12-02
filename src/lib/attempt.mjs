import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { classifyHandoffRefusal } from './handoff.mjs';
import { BlockedError, evidenceInputError } from './blocked-error.mjs';
import { assertIdentity } from './identity.mjs';
import { ledger, writeText } from './layout.mjs';
import {
  commentOnPullRequest,
  forgeDefersWrites,
  postVerdictComment,
  readPullRequestRecord,
} from './pull-request.mjs';
import {
  assertPassingCliSecurityEvidence,
  requiresSecurityStage,
} from './risk-gates.mjs';
import { runtimeTool } from './tools.mjs';
import { describeHold, getWorkItem, isHeld, updateWorkItem } from './work.mjs';
import { hasAnyFailingRed, retryKey } from './red-evidence.mjs';
import { redSatisfaction } from './red-exceptions.mjs';
import { assertMethodAccepted, hasMethodRecord } from './red-method.mjs';
import { resolveGitBinding } from './verification-evidence.mjs';
import {
  MISSING_RECORD_PREFIX,
  assertNoRequirementProblems,
  missingCheckReasons,
  redKindsFor,
} from './required-checks.mjs';

export const ATTEMPT_STATES = [
  'planned',
  'assigned',
  'implementing',
  'red-confirmed',
  'verifying',
  'security-checking',
  'awaiting-review',
  'accepted',
  'rejected',
  'finalized',
  'finalize-failed',
];

export const TRANSITIONS = {
  planned: ['assigned'],
  assigned: ['implementing'],
  implementing: ['red-confirmed', 'verifying'],
  'red-confirmed': ['verifying'],
  verifying: ['security-checking', 'awaiting-review'],
  'security-checking': ['awaiting-review', 'rejected'],
  'awaiting-review': ['accepted', 'rejected'],
  accepted: ['finalized', 'finalize-failed'],
  rejected: [],
  finalized: [],
  'finalize-failed': ['finalized'],
};

export function attemptsRoot(project) {
  return path.join(project, '.factory', 'attempts');
}

export function attemptPath(project, attemptId) {
  return path.join(attemptsRoot(project), `${attemptId}.json`);
}

/**
 * Every identity stored on an attempt as implementer or reviewer. Unreadable
 * attempt files are skipped; nothing is written.
 *
 * @returns {Set<string>}
 */
export function recordedAttemptIdentities(project) {
  const found = new Set();
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return found;
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
    } catch {
      continue;
    }
    for (const value of [
      attempt?.implementerId,
      attempt?.reviewerId,
      attempt?.evidence?.review?.reviewerId,
      attempt?.evidence?.securityReview?.reviewerId,
    ]) {
      if (typeof value === 'string' && value.length > 0) found.add(value);
    }
  }
  return found;
}

export function getAttempt(project, attemptId) {
  const file = attemptPath(project, attemptId);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Attempt states a new attempt may replace. Every other state is live. */
const REPLACEABLE_STATES = new Set(['rejected']);

/**
 * Counts of the evidence an attempt holds, in a fixed key order so digests over them are stable.
 * @returns {{ red: number, verification: number, method: number, exception: number, review: number }}
 */
export function evidenceCounts(attempt) {
  const evidence = attempt?.evidence || {};
  return {
    red: Object.keys(evidence.reds || {}).length
      + (evidence.red ? 1 : 0)
      + (evidence.redFailures || []).length,
    verification: (evidence.verification || []).length + (evidence.security || []).length,
    method: hasMethodRecord(attempt) ? 1 : 0,
    exception: Object.keys(evidence.redExceptions || {}).length,
    review: (evidence.review ? 1 : 0) + (evidence.securityReview ? 1 : 0),
  };
}

export function hasEvidence(counts) {
  return Object.values(counts).some((count) => count > 0);
}

/**
 * Attempt files for a work item that its pointer and history do not reference. Attempts
 * that predate the history are reported too; repairing the pointer records them.
 * @returns {{ attemptId: string, state: string }[]}
 */
export function orphanAttempts(project, item) {
  const referenced = new Set([
    item.attemptId,
    ...(item.attemptHistory || []).flatMap((entry) => [entry.previousAttemptId, entry.attemptId]),
  ].filter(Boolean));
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return [];
  const orphans = [];
  for (const name of fs.readdirSync(root).sort()) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
    } catch {
      continue;
    }
    if (attempt?.change !== item.change || attempt?.taskId !== item.id) continue;
    if (referenced.has(attempt.id)) continue;
    orphans.push({ attemptId: attempt.id, state: attempt.state });
  }
  return orphans;
}

export function startAttempt(project, change, taskId, {
  role = 'engineer',
  modelProfile = 'coding-standard',
  env = process.env,
} = {}) {
  const item = getWorkItem(project, change, taskId);
  if (!item) throw new Error(`Work item not found: ${change}/${taskId}`);
  if (item.status === 'done') throw new Error(`Work item already done: ${change}/${taskId}`);
  if (isHeld(item)) {
    throw new Error(`Work item ${change}/${taskId} is ${describeHold(item)}; resume it with idefactory sync-tasks ${change} --apply before starting an attempt`);
  }
  assertNoRequirementProblems(project, item);

  const current = item.attemptId ? getAttempt(project, item.attemptId) : null;
  if (current && !REPLACEABLE_STATES.has(current.state)) {
    const evidence = evidenceCounts(current);
    if (hasEvidence(evidence)) {
      throw new BlockedError(
        `attempt ${current.id} for ${change}/${taskId} is ${current.state} and has recorded evidence. Continue it; a second attempt would orphan that evidence.`,
        'attempt-active',
        { change, task: taskId, attemptId: current.id, attemptState: current.state, evidence },
      );
    }
    return { ...current, reused: true };
  }

  const attemptId = randomUUID();
  const attempt = {
    id: attemptId,
    change,
    taskId,
    state: 'planned',
    implementerRole: role,
    implementerId: null,
    reviewerId: null,
    startRevision: resolveGitBinding(project).sourceRevision ?? null,
    modelProfile,
    tool: runtimeTool(env).label,
    evidence: {
      red: null,
      verification: [],
      security: [],
      review: null,
      changedFiles: [],
      baseRev: null,
    },
    history: [{ at: new Date().toISOString(), state: 'planned' }],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  fs.mkdirSync(attemptsRoot(project), { recursive: true });
  writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
  const at = new Date().toISOString();
  const historyEntry = {
    previousAttemptId: current ? current.id : null,
    attemptId,
    cause: current ? 'after-rejection' : 'first',
    at,
  };
  updateWorkItem(project, change, taskId, {
    status: 'in_progress',
    attemptId,
    attemptHistory: [...(item.attemptHistory || []), historyEntry],
  });
  ledger(project, 'attempt-start', { attemptId, change, taskId });
  return transitionAttempt(project, attemptId, 'assigned', {
    evidence: { assignedRole: role },
  });
}

const IDENTITY_EVIDENCE_KEYS = ['reviewerId', 'implementerId', 'securityReviewerId'];

export const SUPPLIED_EVIDENCE_TYPES = {
  reviewerId: 'string',
  implementerId: 'string',
  securityReviewerId: 'string',
  verdict: 'string',
  notes: 'string',
  changedFiles: 'string[]',
  baseRev: 'string',
};

/** Whether a review rejection of this attempt would be the one that reaches the retry cap. */
export function reviewRejectionAtCap(attempt, nextState) {
  if (nextState !== 'rejected') return false;
  if (attempt.state !== 'awaiting-review' && attempt.state !== 'security-checking') return false;
  return ((attempt.evidence?.retryCounts || {})[retryKey('review-rejection')] || 0) + 1 >= 4;
}

/**
 * Every check `transitionAttempt` makes before its first write. It reads the attempt and the
 * project and writes nothing, so the transition and `attempt preflight` cannot disagree.
 * Throws the refusal the transition would throw; otherwise returns the attempt it loaded and
 * whether this review rejection would reach the retry cap.
 */
export function checkTransition(project, attemptId, nextState, { evidence = {}, supplied = false } = {}) {
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new Error(`Attempt not found: ${attemptId}`);
  const allowed = TRANSITIONS[attempt.state] || [];
  if (!allowed.includes(nextState)) {
    throw new Error(`Illegal transition ${attempt.state} → ${nextState}`);
  }
  // Reject check-result payloads before any mutation so the attempt file stays unchanged.
  rejectCallerSuppliedCheckResults(evidence);
  if (supplied) assertSuppliedEvidence(attempt, nextState, evidence);
  validateEvidence(project, attempt, nextState, evidence);
  return { attempt, atRetryCap: reviewRejectionAtCap(attempt, nextState) };
}

export function transitionAttempt(project, attemptId, nextState, {
  evidence = {},
  actorId = null,
  env = process.env,
  supplied = false,
} = {}) {
  const { attempt } = checkTransition(project, attemptId, nextState, { evidence, supplied });
  if (nextState === 'rejected' && (attempt.state === 'awaiting-review' || attempt.state === 'security-checking')) {
    const key = retryKey('review-rejection');
    const counts = { ...(attempt.evidence.retryCounts || {}) };
    counts[key] = (counts[key] || 0) + 1;
    attempt.evidence.retryCounts = counts;
    if (counts[key] >= 4) {
      attempt.updatedAt = new Date().toISOString();
      writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
      throw new Error('retry-cap: review rejection refused');
    }
  }

  if (nextState === 'implementing' && actorId) attempt.implementerId = actorId;
  const mainReviewerVerdict = attempt.state === 'awaiting-review'
    && (nextState === 'accepted' || nextState === 'rejected');
  if (mainReviewerVerdict) {
    attempt.reviewerId = evidence.reviewerId || actorId || attempt.reviewerId;
    attempt.evidence.review = {
      verdict: nextState === 'accepted' ? 'ACCEPT' : 'REJECT',
      role: 'reviewer',
      reviewerId: attempt.reviewerId,
      notes: evidence.notes || '',
      at: new Date().toISOString(),
    };
  }
  const securityVerdict = securityHandoffVerdict(attempt, nextState, evidence);
  const securityReviewerId = securityReviewerIdFrom(evidence);
  if (securityVerdict) {
    attempt.evidence.securityReview = {
      verdict: securityVerdict,
      role: 'security-reviewer',
      ...(securityReviewerId ? { reviewerId: securityReviewerId } : {}),
    };
  }
  mergeEvidence(attempt, nextState, evidence);
  attempt.state = nextState;
  attempt.updatedAt = new Date().toISOString();
  attempt.history.push({ at: attempt.updatedAt, state: nextState });
  writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
  ledger(project, 'attempt-transition', { attemptId, state: nextState });

  // Task 1.1: post the stored accept/reject verdict once a pull request record exists.
  // Missing-record and dedupe behavior are covered by later tasks; skip when absent.
  // With MCP plans the agent applies each post, so an explicit `pr comment` does it.
  const deferred = forgeDefersWrites(project);
  if (mainReviewerVerdict && !deferred) {
    if (readPullRequestRecord(project, attempt.change)) {
      commentOnPullRequest(project, attemptId, env);
    }
  }
  if (securityVerdict && !deferred && readPullRequestRecord(project, attempt.change)) {
    postVerdictComment(project, {
      attemptId,
      verdict: securityVerdict,
      role: 'security-reviewer',
      ...(securityReviewerId ? { reviewerId: securityReviewerId } : {}),
    }, env);
  }

  return attempt;
}

function securityHandoffVerdict(attempt, nextState, evidence) {
  if (
    attempt.state !== 'security-checking'
    || !['awaiting-review', 'rejected'].includes(nextState)
  ) return '';
  if (typeof evidence?.verdict !== 'string') return '';
  return evidence.verdict.trim();
}

function securityReviewerIdFrom(evidence) {
  if (typeof evidence?.securityReviewerId !== 'string') return '';
  return evidence.securityReviewerId.trim();
}

/**
 * Refuse evidence from the command line that the transition would silently ignore:
 * unsupported keys, values of the wrong type, and a reviewer verdict that contradicts
 * the transition. Runs before any write.
 */
export function assertSuppliedEvidence(attempt, nextState, evidence) {
  for (const [key, value] of Object.entries(evidence)) {
    if (!Object.prototype.hasOwnProperty.call(SUPPLIED_EVIDENCE_TYPES, key)) {
      if (key === 'review') {
        throw evidenceInputError('unsupported evidence key "review"; put review text in top-level "notes"');
      }
      throw evidenceInputError(`unsupported evidence key "${key}"`);
    }
    const type = SUPPLIED_EVIDENCE_TYPES[key];
    if (type === 'string' && typeof value !== 'string') {
      throw evidenceInputError(`evidence key "${key}" must be a string`);
    }
    if (IDENTITY_EVIDENCE_KEYS.includes(key)) assertSuppliedIdentity(value, `evidence key "${key}"`);
    if (type === 'string[]' && !(Array.isArray(value) && value.every((item) => typeof item === 'string'))) {
      throw evidenceInputError(`evidence key "${key}" must be an array of strings`);
    }
  }
  if (attempt.state === 'awaiting-review' && (nextState === 'accepted' || nextState === 'rejected')) {
    const expected = nextState === 'accepted' ? 'ACCEPT' : 'REJECT';
    const verdict = typeof evidence.verdict === 'string' ? evidence.verdict.trim().toUpperCase() : '';
    if (verdict && verdict !== expected) {
      throw evidenceInputError(
        `verdict "${evidence.verdict}" conflicts with the ${nextState} transition; send ${expected} or omit verdict`,
      );
    }
  }
}

function assertSuppliedIdentity(value, label) {
  try {
    return assertIdentity(value, label);
  } catch (error) {
    throw evidenceInputError(error.message);
  }
}

function rejectCallerSuppliedCheckResults(evidence) {
  if (!evidence || typeof evidence !== 'object') return;
  for (const key of ['red', 'verification', 'security', 'redExceptions', 'redException']) {
    if (Object.prototype.hasOwnProperty.call(evidence, key)) {
      throw evidenceInputError(
        `attempt transition rejects caller-supplied ${key} check results; use idefactory verify run`,
      );
    }
  }
}

function validateEvidence(project, attempt, nextState, evidence) {
  if (nextState === 'red-confirmed') {
    if (!hasAnyFailingRed(attempt)) {
      throw new Error(
        'red-confirmed requires stored evidence.red from verify run (passed:false); do not supply red in the transition payload',
      );
    }
  }
  if (nextState === 'verifying') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    const missing = redKindsFor(project, item)
      .filter((kind) => redSatisfaction(project, attempt, kind) === 'missing');
    if (missing.length) {
      throw new Error(
        `verifying requires a recorded failing CLI red for: ${missing.join(', ')} (or a red exception)`,
      );
    }
  }
  if (nextState === 'awaiting-review' && attempt.state === 'verifying') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    if (requiresSecurityStage(item)) {
      throw new Error(
        'security-sensitive work cannot transition verifying → awaiting-review; remain in verifying and use security-checking',
      );
    }
  }
  if (
    nextState === 'awaiting-review'
    && (attempt.state === 'verifying' || attempt.state === 'security-checking')
  ) {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    const missing = item ? missingCheckReasons(project, attempt, item) : [];
    const missingReds = item
      ? redKindsFor(project, item).filter((kind) => redSatisfaction(project, attempt, kind) === 'missing')
      : [];
    if (missing.length || missingReds.length) {
      const parts = [];
      if (missing.length) {
        const named = missing.map((entry) => entry.kind).join(', ');
        const reasons = missing
          .filter((entry) => !entry.reason.startsWith(MISSING_RECORD_PREFIX))
          .map((entry) => `${entry.kind}: ${entry.reason}`);
        const detail = reasons.length ? ` (${reasons.join('; ')})` : '';
        parts.push(`awaiting-review requires passing check evidence for: ${named}${detail}`);
      }
      if (missingReds.length) {
        parts.push(`awaiting-review requires a recorded failing CLI red for: ${missingReds.join(', ')} (or a red exception)`);
      }
      throw new BlockedError(
        parts.join('; '),
        classifyHandoffRefusal({ unpassed: missing, missingReds }),
        { change: attempt.change, task: attempt.taskId, attemptId: attempt.id },
      );
    }
  }
  if (nextState === 'awaiting-review' && attempt.state === 'security-checking') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    assertPassingCliSecurityEvidence(project, attempt, item);
    if (requiresSecurityStage(item)) {
      assertSecurityReviewerVerdict(attempt, evidence, 'ACCEPT');
    }
  }
  if (nextState === 'rejected' && attempt.state === 'security-checking') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    if (!requiresSecurityStage(item)) {
      throw new Error(
        'only security-stage work can transition security-checking → rejected',
      );
    }
    assertSecurityReviewerVerdict(attempt, evidence, 'REJECT');
  }
  if (nextState === 'accepted') {
    if (!evidence.reviewerId && !attempt.reviewerId) {
      throw evidenceInputError('accepted requires evidence.reviewerId');
    }
    assertMethodAccepted(project, attempt);
    if (evidence.verdict && String(evidence.verdict).toUpperCase() !== 'ACCEPT') {
      throw evidenceInputError('accepted requires verdict ACCEPT');
    }
  }
  if (
    nextState === 'rejected'
    && attempt.state === 'awaiting-review'
    && !evidence.reviewerId
    && !attempt.reviewerId
  ) {
    throw evidenceInputError('rejected requires evidence.reviewerId');
  }
}

function assertSecurityReviewerVerdict(attempt, evidence, requiredVerdict) {
  const verdict = typeof evidence?.verdict === 'string'
    ? evidence.verdict.trim().toUpperCase()
    : '';
  if (verdict !== requiredVerdict) {
    throw evidenceInputError(
      `security-stage work requires verdict ${requiredVerdict} to leave security-checking`,
    );
  }
  const securityReviewerId = typeof evidence?.securityReviewerId === 'string'
    ? evidence.securityReviewerId.trim()
    : '';
  if (!securityReviewerId) {
    throw evidenceInputError(
      'security-stage work requires evidence.securityReviewerId to leave security-checking',
    );
  }
  if (securityReviewerId === attempt.implementerId) {
    throw new Error('securityReviewerId must differ from implementerId');
  }
}

function mergeEvidence(attempt, nextState, evidence) {
  // red / verification / security are never written here; verify run owns those fields.
  if (evidence.changedFiles) attempt.evidence.changedFiles = evidence.changedFiles;
  if (evidence.baseRev) attempt.evidence.baseRev = evidence.baseRev;
  if (evidence.implementerId) attempt.implementerId = evidence.implementerId;
}
