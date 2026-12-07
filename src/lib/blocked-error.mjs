/**
 * An error that names the unmet invariant it stands for. The message is the text
 * the command already printed; the invariant lets a caller build a blocked-state report.
 */
export class BlockedError extends Error {
  constructor(message, invariant, context = {}) {
    super(message);
    this.name = 'BlockedError';
    this.invariant = invariant;
    this.context = context;
    if (invariant === 'halted') this.code = 'HALT';
  }
}

/** A classified refusal that retains ordinary Error catch behavior. */
export class ClassifiedError extends Error {
  constructor(invariant, message, options) {
    super(message, options);
    this.name = 'ClassifiedError';
    this.classification = invariant;
    this.context = options?.context || {};
  }
}

export const INVALID_EVIDENCE_INPUT = 'invalid-evidence-input';

/** A refusal of supplied transition evidence. It is thrown before the attempt changes. */
export function evidenceInputError(message) {
  return new BlockedError(message, INVALID_EVIDENCE_INPUT);
}

export const HALT_MESSAGE = 'HALT file present. Factory commands are stopped. Remove it with idefactory resume.';

export function haltError() {
  return new BlockedError(HALT_MESSAGE, 'halted');
}

export const ACTORS = ['human', 'independent-agent', 'implementing-agent', 'tooling'];
export const RETRY_CLASSES = ['safe', 'only-after-change', 'never'];
