import { ClassifiedError } from './blocked-error.mjs';
import { getAttempt, transitionAttempt } from './attempt.mjs';
import { requiresSecurityStage } from './risk-gates.mjs';
import { collectRepoEvidence } from './verification-evidence.mjs';
import { getWorkItem } from './work.mjs';

export const BEGIN_USAGE = 'Usage: idefactory attempt begin <attemptId> --by <implementerId> [--json] [--path dir]';
export const READY_USAGE = 'Usage: idefactory attempt ready <attemptId> [--json] [--path dir]';
export const HANDOFF_USAGE = 'Usage: idefactory attempt handoff <attemptId> [--json] [--path dir]';
export const ACCEPT_USAGE = 'Usage: idefactory attempt accept <attemptId> --by <reviewerId> [--outcome <met|partly|not met>] [--proportionality <fine|excessive|insufficient>] [--note <text>] [--json] [--path dir]';
export const REJECT_USAGE = 'Usage: idefactory attempt reject <attemptId> --by <reviewerId> --note <text> [--outcome <met|partly|not met>] [--proportionality <fine|excessive|insufficient>] [--json] [--path dir]';

function loadAttemptOrThrow(project, attemptId) {
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
  return attempt;
}

/**
 * Move an `assigned` attempt to `implementing` with implementer identity and repo `baseRev`.
 */
export function beginAttempt(project, attemptId, { by, env = process.env } = {}) {
  if (!attemptId || !by) throw new ClassifiedError('invalid-usage', BEGIN_USAGE);
  const attempt = loadAttemptOrThrow(project, attemptId);
  if (attempt.state !== 'assigned') {
    throw new ClassifiedError(
      'illegal-transition',
      `attempt begin requires state assigned (currently ${attempt.state})`,
    );
  }
  const { baseRev } = collectRepoEvidence(project, attempt);
  const evidence = {
    implementerId: by,
    ...(baseRev ? { baseRev } : {}),
  };
  return transitionAttempt(project, attemptId, 'implementing', {
    evidence,
    actorId: by,
    env,
    supplied: true,
  });
}

/**
 * Move an `implementing` or `red-confirmed` attempt to `verifying`, gathering `baseRev` and
 * `changedFiles` from repository state. Refuses other states explicitly (including `verifying`).
 */
export function readyAttempt(project, attemptId, { env = process.env } = {}) {
  if (!attemptId) throw new ClassifiedError('invalid-usage', READY_USAGE);
  const attempt = loadAttemptOrThrow(project, attemptId);
  if (attempt.state === 'verifying') {
    throw new ClassifiedError(
      'illegal-transition',
      `attempt ${attemptId} is already in verifying; run idefactory attempt handoff ${attemptId} to advance to review`,
    );
  }
  if (attempt.state === 'assigned') {
    throw new ClassifiedError(
      'illegal-transition',
      `attempt ${attemptId} is still in assigned; run idefactory attempt begin ${attemptId} --by <implementerId> first`,
    );
  }
  if (attempt.state !== 'implementing' && attempt.state !== 'red-confirmed') {
    throw new ClassifiedError(
      'illegal-transition',
      `attempt ready requires state implementing or red-confirmed (currently ${attempt.state})`,
    );
  }
  const { baseRev, changedFiles } = collectRepoEvidence(project, attempt);
  const evidence = {
    changedFiles,
    ...(baseRev ? { baseRev } : {}),
  };
  return transitionAttempt(project, attemptId, 'verifying', {
    evidence,
    env,
    supplied: true,
  });
}

/**
 * Move a `verifying` attempt to `security-checking` (when the work item requires a security
 * stage) or `awaiting-review` otherwise, relying on stored CLI check records.
 */
export function handoffAttempt(project, attemptId, { env = process.env } = {}) {
  if (!attemptId) throw new ClassifiedError('invalid-usage', HANDOFF_USAGE);
  const attempt = loadAttemptOrThrow(project, attemptId);
  if (attempt.state !== 'verifying') {
    throw new ClassifiedError(
      'illegal-transition',
      `attempt handoff requires state verifying (currently ${attempt.state})`,
    );
  }
  const item = getWorkItem(project, attempt.change, attempt.taskId);
  const nextState = requiresSecurityStage(item) ? 'security-checking' : 'awaiting-review';
  return transitionAttempt(project, attemptId, nextState, {
    evidence: {},
    env,
    supplied: true,
  });
}

/**
 * Record a reviewer or security-reviewer ACCEPT verdict without JSON.
 * From `security-checking` → `awaiting-review`; from `awaiting-review` → `accepted`.
 */
export function acceptAttempt(project, attemptId, { by, note = '', outcome = '', proportionality = '', env = process.env } = {}) {
  if (!attemptId || !by) throw new ClassifiedError('invalid-usage', ACCEPT_USAGE);
  const attempt = loadAttemptOrThrow(project, attemptId);
  if (attempt.state === 'security-checking') {
    const evidence = {
      securityReviewerId: by,
      verdict: 'ACCEPT',
      ...(outcome ? { outcome } : {}),
      ...(proportionality ? { proportionality } : {}),
      ...(note ? { notes: note } : {}),
    };
    return transitionAttempt(project, attemptId, 'awaiting-review', {
      evidence,
      actorId: by,
      env,
      supplied: true,
    });
  }
  if (attempt.state === 'awaiting-review') {
    const evidence = {
      reviewerId: by,
      verdict: 'ACCEPT',
      ...(outcome ? { outcome } : {}),
      ...(proportionality ? { proportionality } : {}),
      ...(note ? { notes: note } : {}),
    };
    return transitionAttempt(project, attemptId, 'accepted', {
      evidence,
      actorId: by,
      env,
      supplied: true,
    });
  }
  throw new ClassifiedError(
    'illegal-transition',
    `attempt accept requires state awaiting-review or security-checking (currently ${attempt.state})`,
  );
}

/**
 * Record a reviewer or security-reviewer REJECT verdict without JSON.
 * Structured multi-finding rejections remain on `attempt transition --evidence-file`.
 */
export function rejectAttempt(project, attemptId, { by, note, outcome = '', proportionality = '', env = process.env } = {}) {
  if (!attemptId || !by || !note) throw new ClassifiedError('invalid-usage', REJECT_USAGE);
  const attempt = loadAttemptOrThrow(project, attemptId);
  if (attempt.state === 'security-checking') {
    return transitionAttempt(project, attemptId, 'rejected', {
      evidence: {
        securityReviewerId: by,
        verdict: 'REJECT',
        ...(outcome ? { outcome } : {}),
        ...(proportionality ? { proportionality } : {}),
        notes: note,
      },
      actorId: by,
      env,
      supplied: true,
    });
  }
  if (attempt.state === 'awaiting-review') {
    return transitionAttempt(project, attemptId, 'rejected', {
      evidence: {
        reviewerId: by,
        verdict: 'REJECT',
        ...(outcome ? { outcome } : {}),
        ...(proportionality ? { proportionality } : {}),
        notes: note,
      },
      actorId: by,
      env,
      supplied: true,
    });
  }
  throw new ClassifiedError(
    'illegal-transition',
    `attempt reject requires state awaiting-review or security-checking (currently ${attempt.state})`,
  );
}
