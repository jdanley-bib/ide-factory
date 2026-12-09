import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertChangeName,
  changeDir,
  readWorkItemSnapshot,
  requireBoardConfig,
  runAzOperation,
  showWorkItem,
  storyTags,
  toMcpOperations,
  workItemUrl,
} from './board.mjs';
import { BlockedError, ClassifiedError, haltError } from './blocked-error.mjs';
import { buildBlockedReport, recordStop, resolveTriageApprovalStop } from './blocked-states.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { readBoardConfig, readTriageConfig } from './integration-config.mjs';
import { readJsonFile } from './json-input-file.mjs';
import { halted, readText, writeText } from './layout.mjs';
import { createPlan, mcpOrgName } from './mcp-plan.mjs';
import { confirmPrincipal, readPolicyVersion } from './principal.mjs';

export const TRIAGE_SCHEMA_VERSION = 1;
export const TRIAGE_PACKET_SCHEMA_VERSION = 1;
export const TRIAGE_STATES = Object.freeze([
  'investigating',
  'awaiting-human-approval',
  'approved-for-implement',
  'closed-no-fix',
  'needs-reinvestigation',
]);

const CONFIDENCE_LEVELS = new Set(['high', 'medium', 'low']);
const CANDIDATE_KINDS = new Set(['commit', 'pr', 'work-item']);
const RECOMMENDATIONS = new Set(['fix', 'no-fix', 'needs-more-info']);
const SKIP_CLAIM_STATES = new Set(['investigating', 'approved-for-implement', 'closed-no-fix']);
const RESUME_CLAIM_STATES = new Set(['awaiting-human-approval', 'needs-reinvestigation']);

export function triageRecordPath(project, change) {
  return path.join(project, '.factory', 'triage', `${change}.json`);
}

function triageRecordRelative(change) {
  return `.factory/triage/${change}.json`;
}

export function readTriageRecord(project, change) {
  const file = triageRecordPath(project, change);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readText(file));
    if (!parsed || parsed.change !== change) return null;
    return { claims: [], ...parsed };
  } catch {
    return null;
  }
}

export function listTriageRecords(project) {
  const dir = path.join(project, '.factory', 'triage');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue;
    const record = readTriageRecord(project, name.slice(0, -5));
    if (record) out.push(record);
  }
  return out;
}

function writeTriageRecord(project, record) {
  writeText(triageRecordPath(project, record.change), `${JSON.stringify(record, null, 2)}\n`);
}

function sha256(text) {
  return `sha256:${createHash('sha256').update(text).digest('hex')}`;
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function assertStringArray(value, label, { allowEmpty = false } = {}) {
  if (!Array.isArray(value)) {
    throw new ClassifiedError('triage-packet-invalid', `triage packet ${label} must be an array of non-empty strings`);
  }
  if (!allowEmpty && value.length === 0) {
    throw new ClassifiedError('triage-packet-invalid', `triage packet ${label} must contain at least one entry`);
  }
  for (const item of value) {
    if (!isNonEmptyString(item)) {
      throw new ClassifiedError('triage-packet-invalid', `triage packet ${label} entries must be non-empty strings`);
    }
  }
  return value.map((item) => item.trim());
}

/**
 * Validate a structured triage packet against schema version 1.
 * Fails closed with `triage-packet-invalid`.
 */
export function validateTriagePacket(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet must be a JSON object');
  }
  if (raw.schemaVersion !== TRIAGE_PACKET_SCHEMA_VERSION) {
    throw new ClassifiedError('triage-packet-invalid', `triage packet schemaVersion must be ${TRIAGE_PACKET_SCHEMA_VERSION}`);
  }
  if (!raw.rca || typeof raw.rca !== 'object' || Array.isArray(raw.rca)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet rca must be an object with proven, assumed, and suspected arrays');
  }
  const rca = {
    proven: assertStringArray(raw.rca.proven, 'rca.proven', { allowEmpty: true }),
    assumed: assertStringArray(raw.rca.assumed, 'rca.assumed', { allowEmpty: true }),
    suspected: assertStringArray(raw.rca.suspected, 'rca.suspected', { allowEmpty: true }),
  };
  if (rca.proven.length + rca.assumed.length + rca.suspected.length === 0) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet rca must have at least one proven, assumed, or suspected finding');
  }

  if (!raw.repro || typeof raw.repro !== 'object' || Array.isArray(raw.repro)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet repro must be an object with steps and whyNaiveReproMisses');
  }
  const steps = assertStringArray(raw.repro.steps, 'repro.steps');
  if (!isNonEmptyString(raw.repro.whyNaiveReproMisses)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet repro.whyNaiveReproMisses must be a non-empty string');
  }
  const repro = { steps, whyNaiveReproMisses: raw.repro.whyNaiveReproMisses.trim() };

  if (!Array.isArray(raw.introducingCandidates)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet introducingCandidates must be an array');
  }
  const introducingCandidates = raw.introducingCandidates.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ClassifiedError('triage-packet-invalid', `introducingCandidates[${index}] must be an object`);
    }
    if (!CANDIDATE_KINDS.has(entry.kind)) {
      throw new ClassifiedError('triage-packet-invalid', `introducingCandidates[${index}].kind must be commit, pr, or work-item`);
    }
    if (!isNonEmptyString(entry.ref)) {
      throw new ClassifiedError('triage-packet-invalid', `introducingCandidates[${index}].ref must be a non-empty string`);
    }
    if (!CONFIDENCE_LEVELS.has(entry.confidence)) {
      throw new ClassifiedError('triage-packet-invalid', `introducingCandidates[${index}].confidence must be high, medium, or low`);
    }
    if (!isNonEmptyString(entry.evidence)) {
      throw new ClassifiedError('triage-packet-invalid', `introducingCandidates[${index}].evidence must be a non-empty string`);
    }
    return {
      kind: entry.kind,
      ref: entry.ref.trim(),
      confidence: entry.confidence,
      evidence: entry.evidence.trim(),
    };
  });

  if (!raw.recommendation || typeof raw.recommendation !== 'object' || Array.isArray(raw.recommendation)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet recommendation must be an object');
  }
  if (!RECOMMENDATIONS.has(raw.recommendation.decision)) {
    throw new ClassifiedError('triage-packet-invalid', 'recommendation.decision must be fix, no-fix, or needs-more-info');
  }
  if (!isNonEmptyString(raw.recommendation.rationale)) {
    throw new ClassifiedError('triage-packet-invalid', 'recommendation.rationale must be a non-empty string');
  }
  if (!Array.isArray(raw.recommendation.fixScopeOptions)) {
    throw new ClassifiedError('triage-packet-invalid', 'recommendation.fixScopeOptions must be an array');
  }
  const fixScopeOptions = raw.recommendation.fixScopeOptions.map((opt, index) => {
    if (!opt || typeof opt !== 'object' || Array.isArray(opt)) {
      throw new ClassifiedError('triage-packet-invalid', `recommendation.fixScopeOptions[${index}] must be an object`);
    }
    if (!isNonEmptyString(opt.id) || !isNonEmptyString(opt.summary) || !isNonEmptyString(opt.blastRadius)) {
      throw new ClassifiedError('triage-packet-invalid', `recommendation.fixScopeOptions[${index}] requires non-empty id, summary, and blastRadius`);
    }
    if (typeof opt.minimal !== 'boolean') {
      throw new ClassifiedError('triage-packet-invalid', `recommendation.fixScopeOptions[${index}].minimal must be a boolean`);
    }
    const risks = opt.risks === undefined
      ? []
      : assertStringArray(opt.risks, `recommendation.fixScopeOptions[${index}].risks`, { allowEmpty: true });
    return {
      id: opt.id.trim(),
      summary: opt.summary.trim(),
      minimal: opt.minimal,
      blastRadius: opt.blastRadius.trim(),
      ...(risks.length ? { risks } : {}),
    };
  });
  if (raw.recommendation.decision === 'fix') {
    if (fixScopeOptions.length === 0) {
      throw new ClassifiedError('triage-packet-invalid', 'recommendation.fixScopeOptions must be non-empty when decision is fix');
    }
    if (!fixScopeOptions.some((opt) => opt.minimal === true)) {
      throw new ClassifiedError('triage-packet-invalid', 'recommendation.fixScopeOptions must include at least one minimal option when decision is fix');
    }
  }
  const preferredOptionId = isNonEmptyString(raw.recommendation.preferredOptionId)
    ? raw.recommendation.preferredOptionId.trim()
    : undefined;
  if (preferredOptionId && !fixScopeOptions.some((opt) => opt.id === preferredOptionId)) {
    throw new ClassifiedError('triage-packet-invalid', `recommendation.preferredOptionId "${preferredOptionId}" does not match any fixScopeOptions id`);
  }
  const recommendation = {
    decision: raw.recommendation.decision,
    rationale: raw.recommendation.rationale.trim(),
    ...(preferredOptionId ? { preferredOptionId } : {}),
    fixScopeOptions,
  };

  if (!Array.isArray(raw.openQuestions)) {
    throw new ClassifiedError('triage-packet-invalid', 'triage packet openQuestions must be an array');
  }
  const openQuestions = raw.openQuestions.map((item, index) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !isNonEmptyString(item.question)) {
      throw new ClassifiedError('triage-packet-invalid', `openQuestions[${index}] must be an object with a non-empty question`);
    }
    return {
      question: item.question.trim(),
      ...(isNonEmptyString(item.defaultAnswer) ? { defaultAnswer: item.defaultAnswer.trim() } : {}),
    };
  });

  const outOfScope = assertStringArray(raw.outOfScope, 'outOfScope');

  return {
    schemaVersion: TRIAGE_PACKET_SCHEMA_VERSION,
    rca,
    repro,
    introducingCandidates,
    recommendation,
    openQuestions,
    outOfScope,
  };
}

export function renderTriagePacketMarkdown(change, packet) {
  const lines = [
    `# Triage Packet: ${change}`,
    '',
    '> Status: Awaiting human approval. Do not implement, claim Ready, or open a pull request until approved via `idefactory triage approve`.',
    '',
    '## Root Cause Analysis',
    '',
    '### Proven',
    ...(packet.rca.proven.length ? packet.rca.proven.map((x) => `- ${x}`) : ['- (none)']),
    '',
    '### Assumed',
    ...(packet.rca.assumed.length ? packet.rca.assumed.map((x) => `- ${x}`) : ['- (none)']),
    '',
    '### Suspected',
    ...(packet.rca.suspected.length ? packet.rca.suspected.map((x) => `- ${x}`) : ['- (none)']),
    '',
    '## Reproduction',
    '',
    ...packet.repro.steps.map((step, i) => `${i + 1}. ${step}`),
    '',
    `**Why naive repros miss it:** ${packet.repro.whyNaiveReproMisses}`,
    '',
    '## Likely Introducing Candidates',
    '',
    ...(packet.introducingCandidates.length
      ? packet.introducingCandidates.map(
        (c) => `- **${c.kind}** \`${c.ref}\` (confidence: \`${c.confidence}\`) — ${c.evidence}`,
      )
      : ['- (none identified)']),
    '',
    '## Recommendation & Fix Scope Options',
    '',
    `- **Decision:** \`${packet.recommendation.decision}\``,
    `- **Rationale:** ${packet.recommendation.rationale}`,
    ...(packet.recommendation.preferredOptionId
      ? [`- **Preferred option:** \`${packet.recommendation.preferredOptionId}\``]
      : []),
    '',
    ...(packet.recommendation.fixScopeOptions.length
      ? packet.recommendation.fixScopeOptions.map((opt) => [
        `### Option \`${opt.id}\`${opt.minimal ? ' (minimal)' : ''}`,
        `- **Summary:** ${opt.summary}`,
        `- **Blast radius:** ${opt.blastRadius}`,
        ...(opt.risks?.length ? [`- **Risks:** ${opt.risks.join('; ')}`] : []),
      ].join('\n'))
      : ['- (no fix scope options)']),
    '',
    '## Open Questions for Human',
    '',
    ...(packet.openQuestions.length
      ? packet.openQuestions.map((q) => `- ${q.question}${q.defaultAnswer ? ` (default: ${q.defaultAnswer})` : ''}`)
      : ['- (none)']),
    '',
    '## Explicit Out of Scope',
    '',
    ...packet.outOfScope.map((item) => `- ${item}`),
    '',
  ];
  return `${lines.join('\n')}`;
}

function isInsideProject(project, filePath) {
  const rel = path.relative(path.resolve(project), path.resolve(filePath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function commitTriageBoardWork(project, board, env, { kind, change, operations, record, events = [] }) {
  if (!board || operations.length === 0) {
    writeTriageRecord(project, record);
    for (const event of events) appendControlEvent(project, event);
    return { applied: true, record, plan: null };
  }
  if (board.transport === 'az') {
    for (const operation of operations) {
      runAzOperation(project, board, operation, env);
    }
    writeTriageRecord(project, record);
    for (const event of events) appendControlEvent(project, event);
    return { applied: true, record, plan: null };
  }
  const mcpOperations = operations.flatMap((operation) => toMcpOperations(board, operation));
  if (mcpOperations.length === 0) {
    writeTriageRecord(project, record);
    for (const event of events) appendControlEvent(project, event);
    return { applied: true, record, plan: null };
  }
  const plan = createPlan(project, {
    kind,
    change,
    operations: mcpOperations,
    effects: {
      writes: [{ path: triageRecordRelative(change), json: record }],
      events,
    },
  });
  return { applied: false, record, plan };
}

function loadTriageWorkItem(project, board, workItemId, { snapshot }, env) {
  if (board.transport === 'az') return showWorkItem(project, board, workItemId, env);
  if (!snapshot) {
    throw new ClassifiedError(
      'invalid-usage',
      `triage claim needs --snapshot <file> with the work item. Run wit_work_item with action get, id ${workItemId}, orgName ${mcpOrgName(board.organization)}, and save the result to a file.`,
    );
  }
  const item = readWorkItemSnapshot(snapshot);
  if (item.id !== undefined && Number(item.id) !== workItemId) {
    throw new ClassifiedError('board-snapshot-invalid', `snapshot is work item ${item.id}, not ${workItemId}`);
  }
  return item;
}

function newTriageRecord(change, extra = {}) {
  return {
    schemaVersion: TRIAGE_SCHEMA_VERSION,
    change,
    state: 'investigating',
    workItem: null,
    triagedBy: null,
    packetDigest: null,
    claims: [],
    approval: null,
    updatedAt: new Date().toISOString(),
    ...extra,
  };
}

/**
 * Cloud / automation entry point for a work item entering `board.states.triage`.
 */
export function triageClaim(project, changeArg, { workItem, revision, runUrl, snapshot } = {}, env = process.env) {
  const usage = 'Usage: idefactory triage claim [<change>] --work-item <id> [--snapshot <file>] [--revision N] [--run-url <url>] [--json]';
  const board = requireBoardConfig(project);
  const workItemId = Number(workItem);
  if (!Number.isInteger(workItemId) || workItemId <= 0) throw new ClassifiedError('invalid-usage', usage);

  const item = loadTriageWorkItem(project, board, workItemId, { snapshot }, env);
  const fields = item?.fields || {};
  const fieldChange = String(fields[board.changeField] || '').trim();
  const explicitChange = String(changeArg || '').trim();
  if (explicitChange && fieldChange && explicitChange !== fieldChange) {
    throw new ClassifiedError('board-snapshot-invalid', `work item ${workItemId} ${board.changeField} is "${fieldChange}", not ${explicitChange}`);
  }
  const name = assertChangeName(explicitChange || fieldChange || `triage-wi-${workItemId}`, usage);

  if (!storyTags(fields).includes(String(board.tag).toLowerCase())) {
    throw new ClassifiedError('board-snapshot-invalid', `work item ${workItemId} is missing the ${board.tag} tag`);
  }
  const currentRevision = Number(item?.rev ?? fields['System.Rev']);
  const claimedRevision = revision !== undefined && revision !== true && String(revision).trim() !== ''
    ? Number(revision)
    : currentRevision;
  if (!Number.isInteger(claimedRevision) || claimedRevision <= 0) {
    throw new ClassifiedError('board-snapshot-invalid', `work item ${workItemId} has no usable revision`);
  }
  if (board.transport !== 'az' && !(Number.isInteger(currentRevision) && currentRevision > 0)) {
    throw new ClassifiedError('board-snapshot-invalid', `work item ${workItemId} snapshot has no rev. Save the wit_work_item get result unchanged.`);
  }
  const testRevision = board.transport === 'az' ? undefined : currentRevision;

  let record = readTriageRecord(project, name);
  if (record?.workItem?.id && record.workItem.id !== workItemId) {
    throw new ClassifiedError('board-snapshot-invalid', `${name} is triaged as work item ${record.workItem.id}, not ${workItemId}`);
  }

  const result = (decision, reason, next = null, plan = null) => ({
    decision,
    reason,
    change: name,
    workItemId,
    revision: claimedRevision,
    next,
    plan,
  });

  if (fields['System.State'] !== board.states.triage) {
    return result('not-triage', `Work item state is "${fields['System.State'] || ''}", not "${board.states.triage}".`);
  }
  if (record?.claims.some((entry) => entry.revision === claimedRevision)) {
    return result('duplicate', `Revision ${claimedRevision} was already claimed for triage.`);
  }

  if (!record) {
    record = newTriageRecord(name, {
      workItem: { id: workItemId, url: workItemUrl(board, workItemId) },
    });
  } else if (!record.workItem) {
    record = { ...record, workItem: { id: workItemId, url: workItemUrl(board, workItemId) } };
  }

  const { boardWritePolicy } = readTriageConfig(project);
  const canTransition = boardWritePolicy === 'comment-and-transition' || boardWritePolicy === 'transition-only';
  const canComment = boardWritePolicy === 'comment-and-transition' || boardWritePolicy === 'comment-only';

  const priorState = record.state;
  const hasPriorClaim = record.claims.length > 0 || record.packetDigest !== null;
  let decision;
  let reason;
  let next = null;
  let nextState = priorState;
  const operations = [];

  if (halted(project)) {
    decision = 'halted';
    reason = 'HALT is present. A human must remove it with idefactory resume.';
    const note = `Factory triage did not begin ${name}: HALT is present. A human must remove it with idefactory resume.`;
    if (canTransition) {
      operations.push({
        op: 'update',
        id: workItemId,
        state: board.states.blocked,
        comment: canComment ? note : '',
        rev: testRevision,
      });
    } else if (canComment) {
      operations.push({ op: 'comment', id: workItemId, text: note });
    }
  } else if (hasPriorClaim && SKIP_CLAIM_STATES.has(priorState)) {
    decision = 'skip';
    reason = `Triage is already recorded in state "${priorState}" for ${name}.`;
  } else {
    const resume = RESUME_CLAIM_STATES.has(priorState);
    decision = resume ? 'resume' : 'start';
    reason = resume
      ? `Resuming triage for ${name} from state "${priorState}".`
      : 'First triage claim for this change.';
    nextState = 'investigating';
    next = `idefactory triage record ${name} --packet-file <file> --json`;
    const noteLines = [
      `Factory triage ${resume ? 'resumed' : 'claimed'} ${name} (read-only investigation).`,
      ...(runUrl ? [`Run: ${runUrl}`] : []),
    ];
    const updateFields = {};
    if (!fieldChange) updateFields[board.changeField] = name;
    if (runUrl) updateFields[board.runUrlField] = runUrl;
    if (canTransition) {
      operations.push({
        op: 'update',
        id: workItemId,
        state: board.states.triageInProgress,
        comment: canComment ? noteLines.join('\n') : '',
        fields: updateFields,
        rev: testRevision,
      });
    } else if (canComment) {
      operations.push({ op: 'comment', id: workItemId, text: noteLines.join('\n') });
    }
  }

  const now = new Date().toISOString();
  const nextRecord = {
    ...record,
    state: nextState,
    updatedAt: now,
    claims: [...record.claims, {
      revision: claimedRevision,
      decision,
      at: now,
      ...(runUrl ? { runUrl } : {}),
    }],
  };

  const work = commitTriageBoardWork(project, board, env, {
    kind: 'triage-claim',
    change: name,
    operations,
    record: nextRecord,
    events: [{
      type: 'triage.claimed',
      time: now,
      change: name,
      workItemId,
      revision: claimedRevision,
      decision,
      triageState: nextState,
    }],
  });
  return result(decision, reason, next, work.plan);
}

/**
 * Local or explicit start of a read-only triage session.
 */
export function triageStart(project, change, { workItem, triagedBy } = {}) {
  if (halted(project)) throw haltError();
  const usage = 'Usage: idefactory triage start <change> [--work-item <id>] [--triaged-by <id>] [--json]';
  const name = assertChangeName(change, usage);
  const existing = readTriageRecord(project, name);
  if (existing && (existing.state === 'approved-for-implement' || existing.state === 'closed-no-fix')) {
    throw new ClassifiedError(
      'triage-state-conflict',
      `Triage for ${name} is already finalized in state "${existing.state}".`,
      { change: name },
    );
  }
  const board = readBoardConfig(project);
  let workItemObj = existing?.workItem || null;
  if (workItem !== undefined && workItem !== '' && workItem !== false) {
    const id = Number(workItem);
    if (!Number.isInteger(id) || id <= 0) throw new ClassifiedError('invalid-usage', usage);
    workItemObj = { id, url: board ? workItemUrl(board, id) : null };
  }
  const now = new Date().toISOString();
  const record = existing
    ? {
      ...existing,
      state: 'investigating',
      workItem: workItemObj,
      triagedBy: triagedBy ? assertIdentity(triagedBy, '--triaged-by') : existing.triagedBy,
      updatedAt: now,
    }
    : newTriageRecord(name, {
      workItem: workItemObj,
      triagedBy: triagedBy ? assertIdentity(triagedBy, '--triaged-by') : null,
      updatedAt: now,
    });
  writeTriageRecord(project, record);
  appendControlEvent(project, {
    type: 'triage.started',
    time: now,
    change: name,
    ...(workItemObj?.id ? { workItemId: workItemObj.id } : {}),
    triageState: record.state,
  });
  return record;
}

/**
 * Validate and write the triage packet, transition to awaiting-human-approval,
 * record a human-level blocked stop, and optionally plan a board update.
 */
export function triageRecord(project, change, { packetFile, triagedBy } = {}, env = process.env) {
  if (halted(project)) throw haltError();
  const usage = 'Usage: idefactory triage record <change> --packet-file <file> [--triaged-by <id>] [--json]';
  const name = assertChangeName(change, usage);
  if (!isNonEmptyString(packetFile)) {
    throw new ClassifiedError('invalid-usage', usage);
  }
  const resolved = path.resolve(packetFile);
  if (isInsideProject(project, resolved)) {
    throw new ClassifiedError(
      'triage-packet-invalid',
      `--packet-file must point to a file outside the project worktree (got ${packetFile})`,
    );
  }
  let raw;
  try {
    raw = readJsonFile(resolved);
  } catch (error) {
    throw new ClassifiedError('triage-packet-invalid', `cannot read triage packet ${packetFile}: ${error.message}`);
  }
  const packet = validateTriagePacket(raw);

  const existing = readTriageRecord(project, name);
  if (existing && (existing.state === 'approved-for-implement' || existing.state === 'closed-no-fix')) {
    throw new ClassifiedError(
      'triage-state-conflict',
      `Triage for ${name} is already finalized in state "${existing.state}".`,
      { change: name },
    );
  }

  const agentId = triagedBy ? assertIdentity(triagedBy, '--triaged-by') : (existing?.triagedBy || null);
  const now = new Date().toISOString();
  const packetJson = `${JSON.stringify({ ...packet, change: name, recordedAt: now }, null, 2)}\n`;
  const packetDigest = sha256(packetJson);
  const packetPath = path.join(changeDir(project, name), 'triage-packet.json');
  const markdownPath = path.join(changeDir(project, name), 'triage-packet.md');

  writeText(packetPath, packetJson);
  writeText(markdownPath, renderTriagePacketMarkdown(name, packet));

  const nextRecord = {
    ...(existing || newTriageRecord(name)),
    state: 'awaiting-human-approval',
    triagedBy: agentId,
    packetDigest,
    recommendation: packet.recommendation.decision,
    recordedAt: now,
    updatedAt: now,
  };

  const board = readBoardConfig(project);
  const { boardWritePolicy } = readTriageConfig(project);
  const operations = [];
  if (board && nextRecord.workItem?.id && boardWritePolicy !== 'read-only') {
    const summaryNote = [
      `Triage packet recorded for ${name} (recommendation: ${packet.recommendation.decision}).`,
      `Awaiting human approval: idefactory triage approve ${name} --approver <id> --decision <fix|no-fix> --note "<why>"`,
    ].join('\n');
    const canTransition = boardWritePolicy === 'comment-and-transition' || boardWritePolicy === 'transition-only';
    const canComment = boardWritePolicy === 'comment-and-transition' || boardWritePolicy === 'comment-only';
    if (canTransition) {
      operations.push({
        op: 'update',
        id: nextRecord.workItem.id,
        state: board.states.triageWaiting,
        comment: canComment ? summaryNote : '',
      });
    } else if (canComment) {
      operations.push({ op: 'comment', id: nextRecord.workItem.id, text: summaryNote });
    }
  }

  const work = commitTriageBoardWork(project, board, env, {
    kind: 'triage-record',
    change: name,
    operations,
    record: nextRecord,
    events: [{
      type: 'triage.recorded',
      time: now,
      change: name,
      ...(nextRecord.workItem?.id ? { workItemId: nextRecord.workItem.id } : {}),
      triageState: nextRecord.state,
      packetDigest,
    }],
  });

  const blocked = buildBlockedReport(project, { code: 'triage-approval-required', change: name });
  recordStop(project, blocked);

  return {
    record: work.record,
    packetPath,
    markdownPath,
    blocked,
    plan: work.plan,
  };
}

function summarizeRecord(project, record) {
  const packetExists = fs.existsSync(path.join(changeDir(project, record.change), 'triage-packet.json'));
  return {
    change: record.change,
    state: record.state,
    workItemId: record.workItem?.id ?? null,
    packetRecorded: Boolean(record.packetDigest && packetExists),
    packetDigest: record.packetDigest || null,
    recommendation: record.recommendation || null,
    awaitingHumanApproval: record.state === 'awaiting-human-approval',
    claimsCount: Array.isArray(record.claims) ? record.claims.length : 0,
    updatedAt: record.updatedAt || null,
  };
}

/**
 * Strictly read-only triage status report (schemaVersion: 1).
 */
export function triageStatus(project, change) {
  if (change) {
    const name = assertChangeName(change, 'Usage: idefactory triage status [<change>] [--json]');
    const record = readTriageRecord(project, name);
    if (!record) {
      throw new ClassifiedError('triage-record-missing', `No triage record for ${name}.`, { change: name });
    }
    return {
      schemaVersion: TRIAGE_SCHEMA_VERSION,
      ...summarizeRecord(project, record),
    };
  }
  const records = listTriageRecords(project).map((record) => summarizeRecord(project, record));
  return {
    schemaVersion: TRIAGE_SCHEMA_VERSION,
    count: records.length,
    items: records,
  };
}

function appendDecisionLine(project, line) {
  const file = path.join(project, '.factory', 'decisions.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, '# Decisions\n\n');
  fs.appendFileSync(file, `${line}\n`);
}

function verifyHumanApprover(project, record, { approver, principalProvider, principalSubject }) {
  const approverId = assertIdentity(approver, '--approver');
  if (record.triagedBy && approverId === record.triagedBy) {
    throw new ClassifiedError('identity-conflict', 'triage approver must differ from the triaging agent');
  }
  let principal = null;
  if (readPolicyVersion(project) >= 2) {
    principal = confirmPrincipal(project, { provider: principalProvider, subject: principalSubject });
    if (principal.subject !== approverId) {
      throw new ClassifiedError('identity-conflict', 'verified principal subject must equal --approver');
    }
  }
  return { approverId, principal };
}

/**
 * Human gate: approve a triaged defect for implementation (`fix`) or close it (`no-fix`).
 */
export function triageApprove(project, change, { approver, decision, note, scope, principalProvider, principalSubject } = {}) {
  if (halted(project)) throw haltError();
  const usage = 'Usage: idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>" [--scope <option-id>] [--principal-provider <id> --principal-subject <id>] [--json]';
  const name = assertChangeName(change, usage);
  if (decision !== 'fix' && decision !== 'no-fix') {
    throw new ClassifiedError('invalid-usage', `${usage}\n--decision must be fix or no-fix`);
  }
  if (!isNonEmptyString(note)) {
    throw new ClassifiedError('invalid-usage', `${usage}\n--note is required`);
  }
  const record = readTriageRecord(project, name);
  if (!record) {
    throw new ClassifiedError('triage-record-missing', `No triage record for ${name}.`, { change: name });
  }
  if (record.state !== 'awaiting-human-approval') {
    throw new ClassifiedError(
      'triage-state-conflict',
      `Triage for ${name} is in state "${record.state}", not "awaiting-human-approval".`,
      { change: name },
    );
  }
  const { approverId, principal } = verifyHumanApprover(project, record, {
    approver,
    principalProvider,
    principalSubject,
  });

  const now = new Date().toISOString();
  const nextState = decision === 'fix' ? 'approved-for-implement' : 'closed-no-fix';
  const nextRecord = {
    ...record,
    state: nextState,
    approval: {
      approver: approverId,
      decision,
      ...(isNonEmptyString(scope) ? { scope: scope.trim() } : {}),
      note: note.trim(),
      at: now,
      ...(principal ? { principal } : {}),
    },
    updatedAt: now,
  };
  writeTriageRecord(project, nextRecord);
  appendDecisionLine(
    project,
    `- ${now} — triage approved (${decision}) for \`${name}\` by \`${approverId}\`${isNonEmptyString(scope) ? ` [scope: ${scope.trim()}]` : ''}: ${note.trim()}`,
  );
  appendControlEvent(project, {
    type: 'triage.approved',
    time: now,
    change: name,
    decision,
    by: approverId,
    triageState: nextState,
  });
  resolveTriageApprovalStop(project, name);

  const next = decision === 'fix'
    ? `Finalize openspec/changes/${name}/tasks.md, then run idefactory sync-tasks ${name} (or move story to Ready for factory-cloud).`
    : `Closed as no-fix. No implementation run will be started for ${name}.`;
  return { record: nextRecord, next };
}

/**
 * Human gate: reject a triage packet and return the change for reinvestigation.
 */
export function triageReject(project, change, { approver, note, principalProvider, principalSubject } = {}) {
  if (halted(project)) throw haltError();
  const usage = 'Usage: idefactory triage reject <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]';
  const name = assertChangeName(change, usage);
  if (!isNonEmptyString(note)) {
    throw new ClassifiedError('invalid-usage', `${usage}\n--note is required`);
  }
  const record = readTriageRecord(project, name);
  if (!record) {
    throw new ClassifiedError('triage-record-missing', `No triage record for ${name}.`, { change: name });
  }
  if (record.state !== 'awaiting-human-approval' && record.state !== 'investigating') {
    throw new ClassifiedError(
      'triage-state-conflict',
      `Triage for ${name} is in state "${record.state}" and cannot be rejected.`,
      { change: name },
    );
  }
  const { approverId, principal } = verifyHumanApprover(project, record, {
    approver,
    principalProvider,
    principalSubject,
  });

  const now = new Date().toISOString();
  const nextRecord = {
    ...record,
    state: 'needs-reinvestigation',
    rejection: {
      approver: approverId,
      note: note.trim(),
      at: now,
      ...(principal ? { principal } : {}),
    },
    updatedAt: now,
  };
  writeTriageRecord(project, nextRecord);
  appendDecisionLine(
    project,
    `- ${now} — triage rejected for \`${name}\` by \`${approverId}\`: ${note.trim()}`,
  );
  appendControlEvent(project, {
    type: 'triage.rejected',
    time: now,
    change: name,
    by: approverId,
    triageState: nextRecord.state,
  });
  return { record: nextRecord };
}

/**
 * Guard called by `board claim`, `sync-tasks`, and `run`.
 * Greenfield changes with no triage record are always allowed.
 */
export function assertTriageAllowsImplement(project, change) {
  const record = readTriageRecord(project, change);
  if (!record) return { allowed: true, state: null };
  if (record.state === 'approved-for-implement') return { allowed: true, state: record.state };
  if (record.state === 'closed-no-fix') {
    return {
      allowed: false,
      code: 'triage-state-conflict',
      state: record.state,
      message: `Triage for ${change} was closed as no-fix; implementation is not permitted.`,
    };
  }
  return {
    allowed: false,
    code: 'triage-approval-required',
    state: record.state,
    message: `Triage for ${change} is in state "${record.state}" and requires human approval before implementation.`,
  };
}
