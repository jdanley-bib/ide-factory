import { checkTransition, getAttempt } from './attempt.mjs';
import { blockedReportForError, nextLine } from './blocked-states.mjs';
import { haltError, ClassifiedError } from './blocked-error.mjs';
import { readTransitionEvidence } from './evidence-input.mjs';
import { hasActiveLockout } from './govern.mjs';
import { halted } from './layout.mjs';

export const PREFLIGHT_SCHEMA_VERSION = 1;
export const PREFLIGHT_USAGE = 'Usage: idefactory attempt preflight <attemptId> <state> [--evidence json | --evidence-file path] [--json]';

/**
 * Evaluate a proposed attempt transition and its evidence exactly as `attempt transition` would
 * before its first write, and write nothing: no attempt, no event, no comment, no verdict.
 *
 * @param {string} project
 * @param {{ attemptId?: string, state?: string, flags: Record<string, string|boolean|undefined>, cwd?: string }} request
 * @returns {{ code: number, document: object, text: string }}
 */
export function preflightTransition(project, { attemptId, state, flags, cwd }) {
  if (!attemptId || !state) throw new ClassifiedError('invalid-usage', PREFLIGHT_USAGE);
  const document = {
    schemaVersion: PREFLIGHT_SCHEMA_VERSION,
    ok: false,
    attemptId,
    attemptState: getAttempt(project, attemptId)?.state ?? null,
    targetState: state,
    halted: halted(project),
    lockoutActive: hasActiveLockout(project),
  };
  try {
    if (document.halted) throw haltError();
    const evidence = readTransitionEvidence(flags, { cwd, project });
    const { atRetryCap } = checkTransition(project, attemptId, state, { evidence, supplied: true });
    if (atRetryCap) throw new ClassifiedError('review-rejection-cap', 'retry-cap: review rejection refused');
    document.ok = true;
    return {
      code: 0,
      document,
      text: `Preflight ok: attempt ${attemptId} in ${document.attemptState} may move to ${state}. Nothing was changed.`,
    };
  } catch (error) {
    const report = blockedReportForError(project, error, { attemptId, targetState: state });
    document.message = error.message || String(error);
    document.report = report;
    return {
      code: 1,
      document,
      text: [`Preflight refused: ${document.message}`, 'Nothing was changed.', nextLine(report)].join('\n'),
    };
  }
}
