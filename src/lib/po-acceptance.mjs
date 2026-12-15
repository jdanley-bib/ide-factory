import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { attemptPath, getAttempt } from './attempt.mjs';
import { ClassifiedError, haltError } from './blocked-error.mjs';
import { demoStatus } from './demo-evidence.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { halted, ledger, readText, writeText } from './layout.mjs';
import { confirmPrincipal, readPolicyVersion } from './principal.mjs';
import {
  readTiersConfig,
  resolveEffectiveTier,
  resolveTierOutcomeAcceptance,
} from './risk-tiers.mjs';
import { canonicalJson } from './verification-evidence.mjs';
import { getWorkItem } from './work.mjs';

export const PO_ACCEPTANCE_SCHEMA_VERSION = 1;
export const PO_OUTCOME_VERDICTS = Object.freeze(['ACCEPT', 'ACCEPT_WITH_FOLLOWUP', 'REJECT_OUTCOME']);

function sha256(text) {
  return `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;
}

function digestOf(value) {
  return sha256(canonicalJson(value));
}

export function acceptOutcomeCommand(attemptId) {
  return `idefactory accept-outcome ${attemptId} --verdict ACCEPT --by <po-id>`;
}

export function acceptHumanCommand(attemptId) {
  return `idefactory accept ${attemptId} --by <human-po-id>`;
}

export function poVerdicts(attempt) {
  return Array.isArray(attempt?.evidence?.poAcceptance) ? attempt.evidence.poAcceptance : [];
}

export function latestPoVerdict(attempt) {
  const verdicts = poVerdicts(attempt);
  return verdicts.length > 0 ? verdicts[verdicts.length - 1] : null;
}

export function humanAcceptances(attempt) {
  return Array.isArray(attempt?.evidence?.humanAcceptance) ? attempt.evidence.humanAcceptance : [];
}

function isVerdictRecord(value) {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && PO_OUTCOME_VERDICTS.includes(value.verdict)
    && typeof value.verdictDigest === 'string'
    && /^sha256:[0-9a-f]{64}$/.test(value.verdictDigest)
    && typeof value.demoDigest === 'string'
    && typeof value.sourceRevision === 'string'
    && Array.isArray(value.acceptanceCriteria);
}

export function briefRelPath(change) {
  return `openspec/changes/${change}/value-brief.md`;
}

function briefDigestNow(project, change) {
  const file = path.join(project, 'openspec', 'changes', change, 'value-brief.md');
  if (!fs.existsSync(file)) return null;
  return sha256(readText(file));
}

/**
 * Paths whose change alone never stales check or demo validity for this attempt:
 * the change's value-brief.md while its content is exactly the pre-append snapshot
 * or the snapshot plus the marked follow-up block from the latest verdict.
 */
export function outcomeExemptPaths(project, attempt) {
  const latest = latestPoVerdict(attempt);
  const block = latest?.followUpBlock;
  if (!block || typeof block !== 'object') return [];
  const rel = briefRelPath(attempt.change);
  const now = briefDigestNow(project, attempt.change);
  if (now === block.briefDigestBefore || now === block.briefDigestAfter) return [rel];
  return [];
}

export function isOutcomeGateEnabled(project, item) {
  const loaded = readTiersConfig(project);
  if (!loaded.exists) return false;
  if (loaded.error) throw new ClassifiedError('invalid-usage', loaded.error);
  const tierInfo = resolveEffectiveTier(project, item);
  if (!tierInfo.exists || tierInfo.error) return false;
  return resolveTierOutcomeAcceptance(tierInfo.effectiveTier, tierInfo.tierConfig);
}

function sameStringArray(a, b) {
  const left = Array.isArray(a) ? a : [];
  const right = Array.isArray(b) ? b : [];
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function verdictStaleReason(project, item, attempt, verdict) {
  const criteriaNow = Array.isArray(item?.acceptanceCriteria)
    ? item.acceptanceCriteria.filter((entry) => typeof entry === 'string')
    : [];
  if (!sameStringArray(criteriaNow, verdict.acceptanceCriteria)) {
    return 'acceptance criteria changed since the PO verdict';
  }
  const outcomeNow = item?.slice?.outcome ?? null;
  if ((verdict.sliceOutcome ?? null) !== outcomeNow) {
    return 'slice outcome changed since the PO verdict';
  }
  const demoRecords = Array.isArray(attempt.evidence?.demo) ? attempt.evidence.demo : [];
  const latestDemo = demoRecords.length > 0 ? demoRecords[demoRecords.length - 1] : null;
  if (!latestDemo || digestOf(latestDemo) !== verdict.demoDigest) {
    return 'a newer demo record exists since the PO verdict';
  }
  const status = demoStatus(project, attempt.id, { exemptPaths: outcomeExemptPaths(project, attempt) });
  if (status.state !== 'valid') {
    return `demo is ${status.state}${status.reason ? ` (${status.reason})` : ''}`;
  }
  return null;
}

/**
 * Whether `complete` may proceed for this item: when the outcome gate is enabled,
 * the latest PO verdict must be ACCEPT or ACCEPT_WITH_FOLLOWUP, not stale, and
 * human-accepted. Read-only; returns the classified code and resolving command.
 */
export function evaluateOutcomeGate(project, item, attempt) {
  const enabled = isOutcomeGateEnabled(project, item);
  if (!enabled) return { allowed: true, tier: null, enabled: false };
  const tierInfo = resolveEffectiveTier(project, item);
  const tier = tierInfo.effectiveTier || null;
  const latest = latestPoVerdict(attempt);
  if (!latest || !isVerdictRecord(latest)) {
    return {
      allowed: false,
      enabled: true,
      tier,
      code: 'outcome-acceptance-missing',
      message: `PO acceptance gate is enabled for ${tier} ${item.change}/${item.id} and no current PO outcome verdict is recorded. Record the PO verdict with: ${acceptOutcomeCommand(attempt.id)}`,
    };
  }
  if (latest.verdict === 'REJECT_OUTCOME') {
    return {
      allowed: false,
      enabled: true,
      tier,
      code: 'outcome-acceptance-missing',
      message: `The latest PO verdict for attempt ${attempt.id} is REJECT_OUTCOME, so the work returns to the implementer. A new attempt needs a new verdict with: ${acceptOutcomeCommand(attempt.id)}`,
    };
  }
  const staleReason = verdictStaleReason(project, item, attempt, latest);
  if (staleReason) {
    return {
      allowed: false,
      enabled: true,
      tier,
      code: 'outcome-acceptance-missing',
      message: `PO outcome verdict for attempt ${attempt.id} is stale (${staleReason}). Re-record the demo with: idefactory demo record ${attempt.id} --script <file> --artifact <path>... then re-judge the outcome with: ${acceptOutcomeCommand(attempt.id)}`,
    };
  }
  const accepted = humanAcceptances(attempt).some(
    (record) => record && typeof record === 'object' && record.verdictDigest === latest.verdictDigest,
  );
  if (!accepted) {
    return {
      allowed: false,
      enabled: true,
      tier,
      code: 'outcome-human-missing',
      message: `PO verdict ${latest.verdict} is recorded for attempt ${attempt.id} but no human PO has accepted it. Record the human acceptance with: ${acceptHumanCommand(attempt.id)}`,
    };
  }
  return { allowed: true, tier, enabled: true };
}

/**
 * Whether the recorded PO judgments themselves satisfy outcome acceptance —
 * latest verdict `ACCEPT`/`ACCEPT_WITH_FOLLOWUP`, not stale, human-accepted —
 * regardless of whether the tier enables the gate. This is the record half of
 * `evaluateOutcomeGate`, reused by the definition-of-done derived item.
 */
export function evaluateOutcomeAcceptanceRecords(project, item, attempt) {
  if (!attempt || !item) return { satisfied: false, state: 'missing' };
  const latest = latestPoVerdict(attempt);
  if (!latest || !isVerdictRecord(latest)) return { satisfied: false, state: 'missing' };
  if (latest.verdict === 'REJECT_OUTCOME') return { satisfied: false, state: 'rejected' };
  const staleReason = verdictStaleReason(project, item, attempt, latest);
  if (staleReason) return { satisfied: false, state: 'stale', reason: staleReason };
  const accepted = humanAcceptances(attempt).some(
    (record) => record && typeof record === 'object' && record.verdictDigest === latest.verdictDigest,
  );
  if (!accepted) return { satisfied: false, state: 'human-missing' };
  return { satisfied: true, state: 'accepted', verdict: latest };
}

function cleanStringList(values, flag) {
  if (values === undefined || values === null) return [];
  const list = Array.isArray(values) ? values : [values];
  const cleaned = [];
  for (const value of list) {
    if (typeof value !== 'string' || !value.trim()) {
      throw new ClassifiedError('invalid-usage', `${flag} needs a non-empty text value`);
    }
    cleaned.push(value.trim());
  }
  return cleaned;
}

export function buildFollowUpBlock({ change, taskId, attemptId, text, unmet }) {
  const lines = [
    '',
    '### Follow-up slice (draft)',
    '',
    `Source: ${change}/${taskId} attempt ${attemptId}`,
    '',
  ];
  if (unmet.length > 0) {
    lines.push('Unmet or partial criteria:', ...unmet.map((entry) => `- ${entry}`), '');
  }
  lines.push(String(text).trim(), '');
  return lines.join('\n');
}

/**
 * Record the PO agent's outcome verdict on an accepted attempt, bound to the
 * latest valid demo record and the item's slice outcome and criteria snapshot.
 * REJECT_OUTCOME rejects the attempt; ACCEPT_WITH_FOLLOWUP appends the draft
 * follow-up slice to the change's value-brief.md in the same command.
 */
export function recordOutcomeVerdict(project, attemptId, {
  verdict,
  by,
  note = '',
  unmet = [],
  followUp = '',
} = {}) {
  if (halted(project)) throw haltError();
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Unknown attempt: ${attemptId}`);
  const verdictValue = typeof verdict === 'string' ? verdict.trim().toUpperCase() : '';
  if (!PO_OUTCOME_VERDICTS.includes(verdictValue)) {
    throw new ClassifiedError(
      'invalid-usage',
      `--verdict must be one of ${PO_OUTCOME_VERDICTS.join(', ')} (got ${verdict ? JSON.stringify(verdict) : 'no value'})`,
    );
  }
  const byId = assertIdentity(by, '--by');
  if (attempt.implementerId && byId === attempt.implementerId) {
    throw new ClassifiedError('identity-conflict', 'PO agent identity (--by) must differ from the implementer');
  }
  if (attempt.state !== 'accepted') {
    throw new ClassifiedError('attempt-state-conflict', `accept-outcome requires an accepted attempt (state=${attempt.state})`);
  }
  const unmetClean = cleanStringList(unmet, '--unmet');
  const followUpText = typeof followUp === 'string' ? followUp.trim() : '';
  if (verdictValue === 'REJECT_OUTCOME' && unmetClean.length === 0) {
    throw new ClassifiedError('invalid-usage', '--unmet "<criterion>" is required with --verdict REJECT_OUTCOME');
  }
  if (verdictValue === 'ACCEPT_WITH_FOLLOWUP' && !followUpText) {
    throw new ClassifiedError('invalid-usage', '--follow-up "<draft slice text>" is required with --verdict ACCEPT_WITH_FOLLOWUP');
  }

  const demo = demoStatus(project, attemptId, { exemptPaths: outcomeExemptPaths(project, attempt) });
  if (demo.state === 'missing') {
    throw new ClassifiedError(
      'outcome-demo-missing',
      `no demo record exists for attempt ${attemptId}; record one with: idefactory demo record ${attemptId} --script <file> --artifact <path>...`,
    );
  }
  if (demo.state !== 'valid') {
    throw new ClassifiedError(
      'outcome-demo-stale',
      `demo for attempt ${attemptId} is stale (${demo.reason || 'unknown reason'}); check it with: idefactory demo status ${attemptId}`,
    );
  }
  const demoRecords = Array.isArray(attempt.evidence?.demo) ? attempt.evidence.demo : [];
  const demoRecord = demoRecords[demoRecords.length - 1];

  const item = getWorkItem(project, attempt.change, attempt.taskId);
  if (!item) {
    throw new ClassifiedError('work-item-not-found', `Work item not found: ${attempt.change}/${attempt.taskId}`);
  }

  let followUpBlock = null;
  if (verdictValue === 'ACCEPT_WITH_FOLLOWUP') {
    const rel = briefRelPath(attempt.change);
    const briefFile = path.join(project, 'openspec', 'changes', attempt.change, 'value-brief.md');
    if (!fs.existsSync(briefFile)) {
      throw new ClassifiedError('outcome-brief-missing', `change ${attempt.change} has no value-brief.md at ${rel}; cannot append a follow-up slice draft`);
    }
    const beforeText = readText(briefFile);
    const block = buildFollowUpBlock({
      change: attempt.change,
      taskId: attempt.taskId,
      attemptId: attempt.id,
      text: followUpText,
      unmet: unmetClean,
    });
    const afterText = `${beforeText}${beforeText.endsWith('\n') || beforeText === '' ? '' : '\n'}${block}`;
    followUpBlock = {
      text: followUpText,
      unmet: unmetClean,
      blockDigest: sha256(block),
      briefDigestBefore: sha256(beforeText),
      briefDigestAfter: sha256(afterText),
    };
    writeText(briefFile, afterText);
  }

  const at = new Date().toISOString();
  const record = {
    schemaVersion: PO_ACCEPTANCE_SCHEMA_VERSION,
    attemptId: attempt.id,
    verdict: verdictValue,
    by: byId,
    note: typeof note === 'string' ? note.trim() : '',
    at,
    unmet: unmetClean,
    demoDigest: digestOf(demoRecord),
    sourceRevision: demoRecord.sourceRevision,
    sliceId: item.slice?.id ?? null,
    sliceOutcome: item.slice?.outcome ?? null,
    acceptanceCriteria: Array.isArray(item.acceptanceCriteria)
      ? item.acceptanceCriteria.filter((entry) => typeof entry === 'string')
      : [],
    ...(followUpBlock ? { followUpBlock } : {}),
  };
  record.verdictDigest = digestOf(record);

  attempt.evidence = attempt.evidence && typeof attempt.evidence === 'object' ? attempt.evidence : {};
  attempt.evidence.poAcceptance = [...poVerdicts(attempt), record];
  if (verdictValue === 'REJECT_OUTCOME') {
    attempt.state = 'rejected';
    attempt.history = [...(Array.isArray(attempt.history) ? attempt.history : []), { at, state: 'rejected', outcomeRejection: true }];
  }
  attempt.updatedAt = at;
  writeText(attemptPath(project, attemptId), `${JSON.stringify(attempt, null, 2)}\n`);
  ledger(project, 'outcome-verdict', { attemptId: attempt.id, verdict: verdictValue });
  appendControlEvent(project, {
    type: 'outcome.verdict',
    time: at,
    attemptId: attempt.id,
    change: attempt.change,
    task: attempt.taskId,
    verdict: verdictValue,
    by: byId,
    revision: record.sourceRevision,
  });
  return { attempt, record };
}

/**
 * Record the human PO's acceptance of the latest PO verdict. The human identity
 * must differ from the implementer, the PO agent who judged, and the
 * `product-owner` agent identity; under policy version 2 it must be the
 * verified principal.
 */
export function recordHumanAcceptance(project, attemptId, {
  by,
  note = '',
  principalProvider,
  principalSubject,
} = {}) {
  if (halted(project)) throw haltError();
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Unknown attempt: ${attemptId}`);
  const byId = assertIdentity(by, '--by');
  const latest = latestPoVerdict(attempt);
  if (!latest || !isVerdictRecord(latest)) {
    throw new ClassifiedError(
      'outcome-verdict-missing',
      `no current PO outcome verdict is recorded for attempt ${attemptId}; record one with: ${acceptOutcomeCommand(attemptId)}`,
    );
  }
  if (latest.verdict === 'REJECT_OUTCOME') {
    throw new ClassifiedError(
      'outcome-rejected',
      `the latest PO verdict for attempt ${attemptId} is REJECT_OUTCOME; the work returns to the implementer and cannot be human-accepted`,
    );
  }
  if (byId.toLowerCase() === 'product-owner') {
    throw new ClassifiedError('identity-conflict', 'PO agent identity ("product-owner") cannot accept its own verdict as the human PO');
  }
  if (attempt.implementerId && byId === attempt.implementerId) {
    throw new ClassifiedError('identity-conflict', 'human PO identity (--by) must differ from the implementer');
  }
  if (byId === latest.by) {
    throw new ClassifiedError('identity-conflict', 'human PO identity (--by) must differ from the PO agent who recorded the verdict');
  }

  const policyVersion = readPolicyVersion(project);
  let principal = null;
  if (policyVersion >= 2) {
    principal = confirmPrincipal(project, { provider: principalProvider, subject: principalSubject });
    if (principal.subject !== byId) {
      throw new ClassifiedError('identity-conflict', 'verified principal subject must equal --by');
    }
  }

  const at = new Date().toISOString();
  const record = {
    schemaVersion: PO_ACCEPTANCE_SCHEMA_VERSION,
    attemptId: attempt.id,
    by: byId,
    note: typeof note === 'string' ? note.trim() : '',
    at,
    verdict: latest.verdict,
    verdictDigest: latest.verdictDigest,
    policyVersion,
    ...(principal ? { principal } : {}),
  };
  attempt.evidence = attempt.evidence && typeof attempt.evidence === 'object' ? attempt.evidence : {};
  attempt.evidence.humanAcceptance = [...humanAcceptances(attempt), record];
  attempt.updatedAt = at;
  writeText(attemptPath(project, attemptId), `${JSON.stringify(attempt, null, 2)}\n`);
  ledger(project, 'outcome-human-accepted', { attemptId: attempt.id, verdict: latest.verdict });
  appendControlEvent(project, {
    type: 'outcome.humanAccepted',
    time: at,
    attemptId: attempt.id,
    change: attempt.change,
    task: attempt.taskId,
    verdict: latest.verdict,
    by: byId,
    revision: latest.sourceRevision,
  });
  return { attempt, record };
}
