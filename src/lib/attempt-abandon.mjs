import { attemptPath, getAttempt, REVIEW_REJECTION_CAP } from './attempt.mjs';
import { BlockedError, ClassifiedError } from './blocked-error.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { ledger, writeText } from './layout.mjs';
import { retryKey } from './red-evidence.mjs';
import { hasActiveLockout } from './govern.mjs';
import { confirmPrincipal, readPolicyVersion } from './principal.mjs';

export const ABANDONABLE_STATES = Object.freeze([
  'planned',
  'assigned',
  'implementing',
  'red-confirmed',
  'verifying',
  'security-checking',
  'awaiting-review',
]);

function requireText(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) throw new ClassifiedError('invalid-usage', `${label} is required; nothing was written`);
  return value.trim();
}

/**
 * Conclude a live attempt as `abandoned`. Every check runs before the one attempt-file write, so
 * a refusal changes nothing. The attempt keeps its evidence, grants no verdict, and leaves the work
 * item pointing at it; `attempt start` then replaces it with cause `after-abandon`.
 */
export function abandonAttempt(project, {
  attemptId,
  by,
  reason,
  principalProvider,
  principalSubject,
}) {
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
  if (!ABANDONABLE_STATES.includes(attempt.state)) {
    throw new ClassifiedError('attempt-state-conflict', `attempt abandon refuses an attempt in ${attempt.state}; only live attempts can be abandoned`);
  }
  const identity = assertIdentity(by, '--by');
  const note = requireText(reason, '--reason');
  if (typeof attempt.implementerId === 'string' && attempt.implementerId === identity) {
    throw new ClassifiedError('identity-conflict', 'the abandoning identity must differ from the implementer. Nothing was written.');
  }
  if (hasActiveLockout(project)) {
    throw new BlockedError(
      'attempt abandon refused: a reviewer lockout is active. Resolve it first. Nothing was written.',
      'reviewer-lockout',
      { change: attempt.change, task: attempt.taskId, attemptId },
    );
  }
  const counts = attempt.evidence?.retryCounts || {};
  if ((counts[retryKey('review-rejection')] || 0) >= REVIEW_REJECTION_CAP) {
    throw new ClassifiedError('review-rejection-cap', 'retry-cap: attempt abandon refused; the review rejection cap is reached. Nothing was written.');
  }
  if (readPolicyVersion(project) >= 2) {
    const principal = confirmPrincipal(project, { provider: principalProvider, subject: principalSubject });
    if (identity !== principal.subject) {
      throw new ClassifiedError('identity-conflict', 'the abandoning identity must equal the verified principal subject. Nothing was written.');
    }
  }

  const at = new Date().toISOString();
  const previousState = attempt.state;
  attempt.evidence = attempt.evidence || {};
  attempt.evidence.abandonment = { by: identity, reason: note, at, previousState };
  attempt.state = 'abandoned';
  attempt.updatedAt = at;
  attempt.history.push({ at, state: 'abandoned' });
  writeText(attemptPath(project, attempt.id), JSON.stringify(attempt, null, 2));
  ledger(project, 'attempt-abandon', { attemptId: attempt.id, previousState });
  appendControlEvent(project, {
    type: 'attempt.abandoned',
    time: at,
    id: attempt.id,
    attemptId: attempt.id,
    change: attempt.change,
    task: attempt.taskId,
    by: identity,
    previousState,
  });
  return attempt;
}
