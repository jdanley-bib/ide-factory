import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { classifyHandoffRefusal } from './handoff.mjs';
import { BlockedError, ClassifiedError, evidenceInputError } from './blocked-error.mjs';
import { assertIdentity } from './identity.mjs';
import { FINDING_FIELDS, FINDING_FIELD_LIMITS, FINDING_ID_PATTERN, FINDING_SEVERITIES, MAX_FINDINGS } from './findings.mjs';
import { ledger, writeText, factoryPath } from './layout.mjs';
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
import { assertMethodAccepted, hasMethodRecord } from './red-method.mjs';
import { resolveGitBinding, validateCheckRecord } from './verification-evidence.mjs';
import { appendControlEvent } from './event-log.mjs';
import { createLockout, hasActiveLockout } from './govern.mjs';
import { confirmPrincipal, configuredPrincipalProvider, readPolicyVersion } from './principal.mjs';
import {
  MISSING_RECORD_PREFIX,
  assertNoRequirementProblems,
  missingCheckReasons,
  requiredChecksFor,
} from './required-checks.mjs';

/** Review rejections an attempt may take before the next one is refused with retry-cap. */
export const REVIEW_REJECTION_CAP = 4;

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
  'abandoned',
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
  abandoned: [],
  finalized: [],
  'finalize-failed': ['finalized'],
};

export function attemptsRoot(project) {
  return factoryPath(project, 'attempts');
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
const REPLACEABLE_STATES = new Set(['rejected', 'abandoned']);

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
  if (!item) throw new ClassifiedError('work-item-not-found', `Work item not found: ${change}/${taskId}`);
  if (item.status === 'done') throw new ClassifiedError('work-item-complete', `Work item already done: ${change}/${taskId}`);
  if (isHeld(item)) {
    throw new ClassifiedError('work-item-held', `Work item ${change}/${taskId} is ${describeHold(item)}; resume it with idefactory sync-tasks ${change} --apply before starting an attempt`);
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
    cause: current ? (current.state === 'abandoned' ? 'after-abandon' : 'after-rejection') : 'first',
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

export const OUTCOME_VERDICTS = ['met', 'partly', 'not met'];
export const PROPORTIONALITY_VERDICTS = ['fine', 'excessive', 'insufficient'];

export const SUPPLIED_EVIDENCE_TYPES = {
  reviewerId: 'string',
  implementerId: 'string',
  securityReviewerId: 'string',
  verdict: 'string',
  outcome: 'string',
  proportionality: 'string',
  notes: 'string',
  findings: 'finding[]',
  changedFiles: 'string[]',
  baseRev: 'string',
  sessionId: 'string',
  modelProfile: 'string',
};

function assertFindings(value, nextState) {
  if (nextState !== 'rejected') {
    throw evidenceInputError('evidence key "findings" is accepted only when moving to rejected');
  }
  if (!Array.isArray(value)) {
    throw evidenceInputError('evidence key "findings" must be an array of finding records');
  }
  if (value.length > MAX_FINDINGS) {
    throw evidenceInputError(`evidence key "findings" holds at most ${MAX_FINDINGS} findings`);
  }
  const seen = new Set();
  value.forEach((finding, index) => {
    const label = `finding ${index + 1}`;
    if (!finding || typeof finding !== 'object' || Array.isArray(finding)) {
      throw evidenceInputError(`${label} must be an object with the fields ${FINDING_FIELDS.join(', ')}`);
    }
    for (const field of Object.keys(finding)) {
      if (!FINDING_FIELDS.includes(field)) {
        throw evidenceInputError(`${label} has an unsupported field "${field}"`);
      }
    }
    for (const field of FINDING_FIELDS) {
      if (typeof finding[field] !== 'string' || finding[field].trim() === '') {
        throw evidenceInputError(`${label} field "${field}" must be a non-empty string`);
      }
    }
    for (const [field, limit] of Object.entries(FINDING_FIELD_LIMITS)) {
      if (finding[field].length > limit) {
        throw evidenceInputError(`${label} field "${field}" is longer than ${limit} characters`);
      }
    }
    if (!FINDING_ID_PATTERN.test(finding.id)) {
      throw evidenceInputError(`${label} field "id" may use only letters, digits, ".", "_", and "-"`);
    }
    if (!FINDING_SEVERITIES.includes(finding.severity)) {
      throw evidenceInputError(`${label} field "severity" must be one of ${FINDING_SEVERITIES.join(', ')}`);
    }
    if (seen.has(finding.id)) {
      throw evidenceInputError(`${label} field "id" repeats "${finding.id}"; finding ids must be unique`);
    }
    seen.add(finding.id);
  });
}

/** Whether a review rejection of this attempt would be the one that reaches the retry cap. */
export function reviewRejectionAtCap(attempt, nextState) {
  if (nextState !== 'rejected') return false;
  if (attempt.state !== 'awaiting-review' && attempt.state !== 'security-checking') return false;
  return ((attempt.evidence?.retryCounts || {})[retryKey('review-rejection')] || 0) + 1 >= REVIEW_REJECTION_CAP;
}

/**
 * Every check `transitionAttempt` makes before its first write. It reads the attempt and the
 * project and writes nothing, so the transition and `attempt preflight` cannot disagree.
 * Throws the refusal the transition would throw; otherwise returns the attempt it loaded and
 * whether this review rejection would reach the retry cap.
 */
export function checkTransition(project, attemptId, nextState, { evidence = {}, supplied = false } = {}) {
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
  const allowed = TRANSITIONS[attempt.state] || [];
  if (!allowed.includes(nextState)) {
    const hint = nextState === 'abandoned' ? '; use idefactory attempt abandon' : '';
    throw new ClassifiedError('illegal-transition', `Illegal transition ${attempt.state} → ${nextState}${hint}`);
  }
  // Reject check-result payloads before any mutation so the attempt file stays unchanged.
  rejectCallerSuppliedCheckResults(evidence);
  if (supplied) assertSuppliedEvidence(attempt, nextState, evidence);
  validateEvidence(project, attempt, nextState, evidence);
  return { attempt, atRetryCap: reviewRejectionAtCap(attempt, nextState) };
}

/**
 * The number of attempts of one work item whose state is `rejected`. An abandoned attempt does
 * not count. Unreadable attempt files are skipped.
 */
export function workItemRejectionCount(project, change, taskId) {
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return 0;
  let count = 0;
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = getAttempt(project, name.slice(0, -'.json'.length));
    } catch {
      continue;
    }
    if (attempt?.change === change && attempt?.taskId === taskId && attempt.state === 'rejected') count += 1;
  }
  return count;
}

/** Why a stored check record cannot be trusted as the attempt's own, or null when none is in doubt. */
export function untrustedEvidenceReason(attempt) {
  const records = [...(attempt.evidence?.verification || []), ...(attempt.evidence?.security || [])];
  for (const record of records) {
    try {
      validateCheckRecord(record);
    } catch (error) {
      return error.message;
    }
    if (record.issuer !== 'cli' && record.issuer !== 'import') {
      return 'a check record has an issuer other than cli or import';
    }
    if (record.attemptId !== attempt.id) {
      return 'a check record names another attempt';
    }
  }
  return null;
}

/**
 * The integrity cause of a rejection, or null when it is clean on identity and evidence:
 * the rejecting identity is the implementer's, or a stored check record is not the attempt's own.
 */
export function rejectionIntegrityCause(attempt, rejectingId) {
  if (rejectingId && attempt.implementerId && rejectingId === attempt.implementerId) {
    return { cause: 'identity-conflict', reason: 'the rejecting identity is the implementer' };
  }
  const untrusted = untrustedEvidenceReason(attempt);
  if (untrusted) return { cause: 'untrusted-evidence', reason: untrusted };
  return null;
}

const rejectionOutcomes = new WeakMap();

/**
 * What a rejection did beyond recording itself: `nextAttempt` when the next attempt was opened,
 * `nextAttemptFailed` when it could not be, `lockout` when the factory wrote one, or an empty
 * object when an active lockout stopped the automation. Undefined for any other transition.
 */
export function rejectionOutcomeOf(attempt) {
  return rejectionOutcomes.get(attempt);
}

function afterRejection(project, attempt, rejectingId, env) {
  if (hasActiveLockout(project)) return {};
  const integrity = rejectionIntegrityCause(attempt, rejectingId);
  const count = workItemRejectionCount(project, attempt.change, attempt.taskId);
  const capped = count >= REVIEW_REJECTION_CAP;
  const cause = integrity?.cause || (capped ? 'retry-cap' : null);
  if (cause) {
    const reason = integrity
      ? `${cause}: ${integrity.reason}; attempt ${attempt.id}`
      : `${cause}: ${count} rejected attempts for ${attempt.change}/${attempt.taskId}; attempt ${attempt.id}`;
    const lockout = createLockout(project, {
      agent: attempt.implementerId || attempt.implementerRole || 'implementer',
      reviewer: rejectingId || 'reviewer',
      reason,
      cause,
      attemptId: attempt.id,
      implementerId: attempt.implementerId || null,
      implementerPrincipal: attempt.implementerPrincipal || null,
    });
    return { lockout: { id: lockout.id, cause } };
  }
  try {
    const next = startAttempt(project, attempt.change, attempt.taskId, {
      role: attempt.implementerRole || 'engineer',
      modelProfile: attempt.modelProfile || 'coding-standard',
      env,
    });
    appendControlEvent(project, {
      type: 'attempt.corrective-opened',
      time: new Date().toISOString(),
      change: attempt.change,
      task: attempt.taskId,
      previousAttemptId: attempt.id,
      attemptId: next.id,
    });
    return { nextAttempt: { id: next.id, state: next.state } };
  } catch (error) {
    return { nextAttemptFailed: { code: error.invariant || 'error', message: error.message } };
  }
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
    if (counts[key] >= REVIEW_REJECTION_CAP) {
      attempt.updatedAt = new Date().toISOString();
      writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
      throw new ClassifiedError('review-rejection-cap', 'retry-cap: review rejection refused');
    }
  }

  if (nextState === 'implementing') {
    const implId = evidence.implementerId || actorId || attempt.implementerId;
    if (implId) attempt.implementerId = implId;
    const implSession = resolveSessionId(evidence, env);
    if (implSession) attempt.implementerSession = implSession;
    const implModelProfile = resolveModelProfile(evidence, env);
    if (implModelProfile) attempt.implementerModelProfile = implModelProfile;
    if (readPolicyVersion(project) >= 2 && attempt.implementerId) {
      try {
        attempt.implementerPrincipal = verifyAttemptPrincipal(project, attempt.implementerId);
      } catch {
        // Principal confirmation is strictly enforced on acceptance and lockout resolution.
      }
    }
  }
  const mainReviewerVerdict = attempt.state === 'awaiting-review'
    && (nextState === 'accepted' || nextState === 'rejected');
  if (mainReviewerVerdict) {
    const reviewerId = evidence.reviewerId || actorId || attempt.reviewerId;
    let reviewerPrincipal = null;
    let independenceLevel = null;
    const reviewerSession = resolveSessionId(evidence, env);
    const reviewerModelProfile = resolveModelProfile(evidence, env);
    if (nextState === 'accepted') {
      let implementerPrincipal = attempt.implementerPrincipal || null;
      if (readPolicyVersion(project) >= 2) {
        if (!implementerPrincipal && attempt.implementerId) {
          implementerPrincipal = verifyAttemptPrincipal(project, attempt.implementerId);
        }
        if (!implementerPrincipal) {
          throw new ClassifiedError(
            'verified-principal-required',
            'policy version 2 requires a verified implementer principal on acceptance',
          );
        }
        reviewerPrincipal = verifyAttemptPrincipal(project, reviewerId);
        if (samePrincipal(implementerPrincipal, reviewerPrincipal)) {
          throw new ClassifiedError(
            'identity-conflict',
            'reviewer verified principal must differ from implementer verified principal',
          );
        }
        attempt.implementerPrincipal = implementerPrincipal;
      }
      independenceLevel = classifyIndependence({
        implementerPrincipal,
        reviewerPrincipal,
        implementerSession: attempt.implementerSession || null,
        reviewerSession,
        implementerModelProfile: attempt.implementerModelProfile || null,
        reviewerModelProfile,
      });
    }
    const reviewOutcome = nonEmptyString(evidence.outcome);
    const reviewProportionality = nonEmptyString(evidence.proportionality);
    attempt.reviewerId = reviewerId;
    attempt.evidence.review = {
      verdict: nextState === 'accepted' ? 'ACCEPT' : 'REJECT',
      role: 'reviewer',
      reviewerId: attempt.reviewerId,
      notes: evidence.notes || '',
      ...(reviewOutcome ? { outcome: reviewOutcome } : {}),
      ...(reviewProportionality ? { proportionality: reviewProportionality } : {}),
      ...(Array.isArray(evidence.findings) && evidence.findings.length > 0 ? { findings: evidence.findings } : {}),
      ...(reviewerPrincipal ? { principal: reviewerPrincipal } : {}),
      ...(reviewerSession ? { sessionId: reviewerSession } : {}),
      ...(reviewerModelProfile ? { modelProfile: reviewerModelProfile } : {}),
      ...(independenceLevel ? { independenceLevel } : {}),
      at: new Date().toISOString(),
    };
  }
  const securityVerdict = securityHandoffVerdict(attempt, nextState, evidence);
  const securityReviewerId = securityReviewerIdFrom(evidence);
  if (securityVerdict) {
    const secOutcome = nonEmptyString(evidence.outcome);
    const secProportionality = nonEmptyString(evidence.proportionality);
    attempt.evidence.securityReview = {
      verdict: securityVerdict,
      role: 'security-reviewer',
      ...(securityReviewerId ? { reviewerId: securityReviewerId } : {}),
      ...(secOutcome ? { outcome: secOutcome } : {}),
      ...(secProportionality ? { proportionality: secProportionality } : {}),
      ...(nextState === 'rejected' && Array.isArray(evidence.findings) && evidence.findings.length > 0
        ? { findings: evidence.findings }
        : {}),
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

  if (nextState === 'rejected') {
    const rejectingId = mainReviewerVerdict ? attempt.reviewerId : securityReviewerId || attempt.reviewerId;
    rejectionOutcomes.set(attempt, afterRejection(project, attempt, rejectingId, env));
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
    if (type === 'finding[]') assertFindings(value, nextState);
    if (IDENTITY_EVIDENCE_KEYS.includes(key)) assertSuppliedIdentity(value, `evidence key "${key}"`);
    if (type === 'string[]' && !(Array.isArray(value) && value.every((item) => typeof item === 'string'))) {
      throw evidenceInputError(`evidence key "${key}" must be an array of strings`);
    }
    if (key === 'outcome' && !OUTCOME_VERDICTS.includes(value.trim())) {
      throw evidenceInputError(`evidence key "outcome" must be one of ${OUTCOME_VERDICTS.join(', ')}`);
    }
    if (key === 'proportionality' && !PROPORTIONALITY_VERDICTS.includes(value.trim())) {
      throw evidenceInputError(`evidence key "proportionality" must be one of ${PROPORTIONALITY_VERDICTS.join(', ')}`);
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
  if (nextState === 'security-checking' && attempt.state === 'verifying') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    if (!requiresSecurityStage(item, project)) {
      throw new ClassifiedError('security-stage-mismatch', 'only security-stage work can transition verifying → security-checking');
    }
  }
  if (nextState === 'red-confirmed') {
    if (!hasAnyFailingRed(attempt)) {
      throw new ClassifiedError('stored-red-required',
        'red-confirmed requires stored evidence.red from verify run (passed:false); do not supply red in the transition payload',
      );
    }
  }
  if (nextState === 'awaiting-review' && attempt.state === 'verifying') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    if (requiresSecurityStage(item, project)) {
      throw new ClassifiedError('security-stage-mismatch',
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
    if (missing.length) {
      const named = missing.map((entry) => entry.kind).join(', ');
      const reasons = missing
        .filter((entry) => !entry.reason.startsWith(MISSING_RECORD_PREFIX))
        .map((entry) => `${entry.kind}: ${entry.reason}`);
      const detail = reasons.length ? ` (${reasons.join('; ')})` : '';
      throw new BlockedError(
        `awaiting-review requires passing check evidence for: ${named}${detail}`,
        classifyHandoffRefusal({ unpassed: missing }),
        { change: attempt.change, task: attempt.taskId, attemptId: attempt.id },
      );
    }
  }
  if (nextState === 'awaiting-review' && attempt.state === 'security-checking') {
    const item = getWorkItem(project, attempt.change, attempt.taskId);
    assertPassingCliSecurityEvidence(project, attempt, item, requiredChecksFor(project, item));
    if (requiresSecurityStage(item)) {
      assertSecurityReviewerVerdict(attempt, evidence, 'ACCEPT');
    }
  }
  if (nextState === 'rejected' && attempt.state === 'security-checking') {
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
    const outcome = nonEmptyString(evidence.outcome);
    if (!outcome) {
      throw evidenceInputError(`accepted requires evidence.outcome (${OUTCOME_VERDICTS.join(', ')})`);
    }
    if (!OUTCOME_VERDICTS.includes(outcome)) {
      throw evidenceInputError(`evidence key "outcome" must be one of ${OUTCOME_VERDICTS.join(', ')}`);
    }
    if (outcome === 'not met') {
      throw evidenceInputError('accepted is refused when evidence.outcome is "not met"');
    }
    if (outcome === 'partly' && !nonEmptyString(evidence.notes)) {
      throw evidenceInputError('accepted with evidence.outcome "partly" requires non-empty evidence.notes');
    }
    const proportionality = nonEmptyString(evidence.proportionality);
    if (!proportionality) {
      throw evidenceInputError(`accepted requires evidence.proportionality (${PROPORTIONALITY_VERDICTS.join(', ')})`);
    }
    if (!PROPORTIONALITY_VERDICTS.includes(proportionality)) {
      throw evidenceInputError(`evidence key "proportionality" must be one of ${PROPORTIONALITY_VERDICTS.join(', ')}`);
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
    throw new ClassifiedError('identity-conflict', 'securityReviewerId must differ from implementerId');
  }
}

function mergeEvidence(attempt, nextState, evidence) {
  // red / verification / security are never written here; verify run owns those fields.
  if (evidence.changedFiles) attempt.evidence.changedFiles = evidence.changedFiles;
  if (evidence.baseRev) attempt.evidence.baseRev = evidence.baseRev;
  if (evidence.implementerId) attempt.implementerId = evidence.implementerId;
}

function nonEmptyString(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveSessionId(evidence, env) {
  return nonEmptyString(evidence?.sessionId) || nonEmptyString(env?.IDEFACTORY_SESSION_ID);
}

function resolveModelProfile(evidence, env) {
  return nonEmptyString(evidence?.modelProfile) || nonEmptyString(env?.IDEFACTORY_MODEL_PROFILE);
}

function samePrincipal(a, b) {
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  return typeof a.provider === 'string' && a.provider.length > 0
    && typeof a.subject === 'string' && a.subject.length > 0
    && a.provider === b.provider
    && a.subject === b.subject;
}

function verifyAttemptPrincipal(project, subject) {
  return confirmPrincipal(project, {
    provider: configuredPrincipalProvider(project),
    subject,
  });
}

function classifyIndependence({
  implementerPrincipal,
  reviewerPrincipal,
  implementerSession,
  reviewerSession,
  implementerModelProfile,
  reviewerModelProfile,
}) {
  if (implementerPrincipal && reviewerPrincipal && !samePrincipal(implementerPrincipal, reviewerPrincipal)) {
    return 'principal-independent';
  }
  const distinctSession = Boolean(implementerSession && reviewerSession && implementerSession !== reviewerSession);
  const distinctProfile = Boolean(
    implementerModelProfile && reviewerModelProfile && implementerModelProfile !== reviewerModelProfile,
  );
  if (distinctSession || distinctProfile) {
    return 'session-independent';
  }
  return 'identity-only';
}
