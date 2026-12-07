import { ClassifiedError } from './blocked-error.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { buildAutonomyReport } from './autonomy.mjs';
import { BLOCKED_CODES, HANDOFF_CODES } from './blocked-states.mjs';
import { appendControlEvent } from './event-log.mjs';
import { buildInsights, describeAttempt, isUnclassifiedFailure, loadInsightRecords, toolLabelOf } from './insights.mjs';
import { packageRoot } from './layout.mjs';
import { TOOL_IDS } from './tools.mjs';
import { registeredCommandKeys } from './writer-lease.mjs';

export const REFLECTION_SCHEMA_VERSION = 1;
export const STATUSES = ['observing', 'warranted', 'declined'];
export const SUBMISSION_KINDS = ['created', 'commented', 'linked'];
export const TOOL_LABELS = [...TOOL_IDS, 'unknown'];
export const HEAVY_VERIFICATION_RUNS = 3;
export const BODY_MARKER_PREFIX = 'idefactory-reflection:';

const FINGERPRINT = /^[0-9a-f]{16}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]{1,32})?$/;
const FINDING_KEYS = [
  'schemaVersion',
  'fingerprint',
  'detector',
  'code',
  'command',
  'status',
  'counts',
  'rate',
  'firstSeen',
  'lastSeen',
  'version',
  'tools',
  'submission',
];

function isRecord(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}

function dayOf(value) {
  const at = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  return Number.isNaN(at) ? null : new Date(at).toISOString().slice(0, 10);
}

function dayOfMs(value) {
  return Number.isFinite(value) ? new Date(value).toISOString().slice(0, 10) : null;
}

function itemOf(change, task) {
  return `${change ?? '-'}/${task ?? '-'}`;
}

function groupBy(entries, keyOf) {
  const groups = new Map();
  for (const entry of entries) {
    const key = keyOf(entry);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  }
  return [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

function stopHits(ctx) {
  return ctx.records.events
    .filter((event) => event.type === 'blocked.recorded'
      && typeof event.invariant === 'string'
      && BLOCKED_CODES.includes(event.invariant)
      && !HANDOFF_CODES.has(event.invariant))
    .map((event) => ({
      code: event.invariant,
      item: itemOf(event.change, event.task),
      day: dayOf(event.time),
      tool: ctx.eventTool(event),
    }));
}

function collectRecurringStop(ctx) {
  const stops = stopHits(ctx);
  return groupBy(stops, (stop) => stop.code).map(([key, hits]) => ({
    key,
    hits,
    rate: round(hits.length / stops.length),
  }));
}

function collectRedundantIntervention(ctx) {
  const rows = ctx.autonomy.interventions
    .filter((row) => row.category === 'redundant' && BLOCKED_CODES.includes(row.invariant))
    .map((row) => ({
      code: row.invariant,
      item: itemOf(row.change, row.task),
      day: dayOf(row.time),
      tool: 'unknown',
    }));
  return groupBy(rows, (row) => row.code).map(([key, hits]) => ({ key, hits, rate: null }));
}

function collectUnrecordedStop(ctx) {
  const rows = ctx.autonomy.unrecordedStops
    .filter((row) => BLOCKED_CODES.includes(row.code))
    .map((row) => ({
      code: row.code,
      item: itemOf(row.change, null),
      day: dayOf(row.closedAt),
      tool: ctx.sessionTool.get(row.runId) ?? 'unknown',
    }));
  return groupBy(rows, (row) => row.code).map(([key, hits]) => ({ key, hits, rate: null }));
}

function collectNewRunChurn(ctx) {
  const hits = ctx.records.events
    .filter((event) => event.type === 'run.new-run')
    .map((event) => ({ item: itemOf(event.change, null), day: dayOf(event.time), tool: ctx.eventTool(event) }));
  return hits.length === 0 ? [] : [{ key: null, hits, rate: null }];
}

function collectRetryHeavyAttempts(ctx) {
  const described = ctx.records.attempts.map(describeAttempt);
  const withRuns = described.filter((attempt) => attempt.verification.length > 0);
  const hits = withRuns
    .filter((attempt) => attempt.verification.length >= HEAVY_VERIFICATION_RUNS)
    .map((attempt) => ({
      item: itemOf(attempt.change, attempt.taskId),
      day: dayOfMs(attempt.createdAt),
      tool: attempt.tool,
    }));
  return hits.length === 0 ? [] : [{ key: null, hits, rate: round(hits.length / withRuns.length) }];
}

function collectFinalizeFailures(ctx) {
  const described = ctx.records.attempts.map(describeAttempt);
  const hits = described.flatMap((attempt) => {
    const failed = attempt.history.find((entry) => entry.state === 'finalize-failed');
    if (!failed) return [];
    return [{ item: itemOf(attempt.change, attempt.taskId), day: dayOfMs(failed.at), tool: attempt.tool }];
  });
  return hits.length === 0 ? [] : [{ key: null, hits, rate: round(hits.length / described.length) }];
}

function collectUnclassifiedFailure(ctx) {
  const registered = new Set(registeredCommandKeys());
  const counts = ctx.insights.groups[0]?.friction.unclassifiedFailuresByCommand ?? {};
  return Object.entries(counts)
    .filter(([command]) => registered.has(command))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([command, occurrences]) => ({
      key: command,
      occurrences,
      hits: ctx.records.events
        .filter((event) => isUnclassifiedFailure(event) && event.command === command)
        .map((event) => ({ item: itemOf(null, null), day: dayOf(event.time), tool: ctx.eventTool(event) })),
      rate: null,
    }));
}

/**
 * The detector table. A row names the mechanism it watches, what it keys a finding on, its bar
 * (occurrences and distinct tasks, or distinct UTC days for records that name no task), and the
 * fixed text of its report. Nothing a project wrote can reach `title`, `explanation`, or `check`.
 */
export const DETECTORS = [
  {
    id: 'recurring-stop',
    discriminator: 'code',
    unit: 'tasks',
    bar: { occurrences: 3, distinct: 3 },
    title: 'Recurring stop',
    explanation: 'The same blocked-state code stopped work on several distinct tasks. A stop that repeats across tasks points at the factory step that raises it, or at the guidance that follows it.',
    check: 'Read the blocked-state entry for this code and confirm that its options let an agent recover without a person.',
    collect: collectRecurringStop,
  },
  {
    id: 'redundant-intervention',
    discriminator: 'code',
    unit: 'tasks',
    bar: { occurrences: 2, distinct: 2 },
    title: 'Redundant human intervention',
    explanation: 'A person was asked to act on a stop for which an agent option existed, on several distinct tasks. The factory should have taken the agent option itself.',
    check: 'Check that the stop for this code names its agent option first and that the run loop takes it.',
    collect: collectRedundantIntervention,
  },
  {
    id: 'unrecorded-stop',
    discriminator: 'code',
    unit: 'days',
    bar: { occurrences: 2, distinct: 2 },
    title: 'Stop with no recorded event',
    explanation: 'A run session closed on a stop that left no blocked-state event, on several distinct days. Without the event, the stop is invisible to the autonomy report.',
    check: 'Check that every path that closes a run session with this stop reason records the stop.',
    collect: collectUnrecordedStop,
  },
  {
    id: 'new-run-churn',
    discriminator: null,
    unit: 'days',
    bar: { occurrences: 3, distinct: 2 },
    title: 'Repeated new runs',
    explanation: 'New run sessions were opened repeatedly after a stop, on several distinct days. Work that keeps needing a fresh session suggests a budget or stop condition that is set too tight or is mis-reported.',
    check: 'Review the stop reasons that precede a new run and the default run budgets.',
    collect: collectNewRunChurn,
  },
  {
    id: 'retry-heavy-attempts',
    discriminator: null,
    unit: 'tasks',
    bar: { occurrences: 3, distinct: 2 },
    title: 'Attempts that need several verification runs',
    explanation: `Several attempts needed at least ${HEAVY_VERIFICATION_RUNS} verification runs each, on distinct tasks. The verification step may be reporting failures that its guidance does not help to resolve.`,
    check: 'Check what a failed verification run tells the agent to do next.',
    collect: collectRetryHeavyAttempts,
  },
  {
    id: 'finalize-failures',
    discriminator: null,
    unit: 'tasks',
    bar: { occurrences: 2, distinct: 2 },
    title: 'Finalize failures',
    explanation: 'Finalization failed for attempts on several distinct tasks. Finalization is a factory step that should either complete or recover.',
    check: 'Check the finalization journal and the recovery path that follows finalize-failed.',
    collect: collectFinalizeFailures,
  },
  {
    id: 'unclassified-failure',
    discriminator: 'command',
    unit: 'days',
    bar: { occurrences: 5, distinct: 3 },
    title: 'Failure with no blocked-state code',
    explanation: 'A command failed with an error that no blocked-state code covers, repeatedly and on several distinct days. The factory has a stop it cannot yet classify.',
    check: 'Classify the failures of this command in the blocked-state table, or make the command report them as a stop.',
    collect: collectUnclassifiedFailure,
  },
];

export function detectorRow(id) {
  return DETECTORS.find((row) => row.id === id) || null;
}

/** A hash of the detector id and its invariant code or command name, and of nothing else. */
export function fingerprintFor(detector, discriminator = null) {
  const seed = discriminator === null || discriminator === undefined ? detector : `${detector}:${discriminator}`;
  return createHash('sha256').update(seed).digest('hex').slice(0, 16);
}

export function isFingerprint(value) {
  return typeof value === 'string' && FINGERPRINT.test(value);
}

export function factoryVersion() {
  try {
    const version = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8')).version;
    return typeof version === 'string' && SEMVER.test(version) ? version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function reflectionsDir(project) {
  return path.join(project, '.factory', 'reflections');
}

export function findingPath(project, fingerprint) {
  return path.join(reflectionsDir(project), `${fingerprint}.json`);
}

function buildContext(project) {
  const records = loadInsightRecords(project);
  const autonomy = buildAutonomyReport(project);
  const insights = buildInsights(records);
  const attemptTool = new Map(records.attempts.map((attempt) => [attempt.id, toolLabelOf(attempt)]));
  const sessionTool = new Map(records.sessions.map((session) => [session.runId, toolLabelOf(session)]));
  const eventTool = (event) => attemptTool.get(event.attemptId) ?? sessionTool.get(event.runId) ?? 'unknown';
  return { records, autonomy, insights, eventTool, sessionTool };
}

/** What the records show now, one entry per pattern, before the stored findings are merged in. */
export function computeCandidates(project) {
  const ctx = buildContext(project);
  const candidates = [];
  for (const row of DETECTORS) {
    for (const group of row.collect(ctx)) {
      const days = group.hits.map((hit) => hit.day).filter(Boolean).sort();
      const distinct = row.unit === 'tasks'
        ? new Set(group.hits.map((hit) => hit.item)).size
        : new Set(days).size;
      candidates.push({
        detector: row.id,
        discriminator: group.key,
        counts: { occurrences: group.occurrences ?? group.hits.length, [row.unit]: distinct },
        rate: group.rate ?? null,
        firstSeen: days[0] ?? null,
        lastSeen: days[days.length - 1] ?? null,
        tools: [...new Set(group.hits.map((hit) => hit.tool))].sort(),
      });
    }
  }
  return candidates;
}

export function meetsBar(row, counts) {
  return counts.occurrences >= row.bar.occurrences && counts[row.unit] >= row.bar.distinct;
}

function validDay(value) {
  if (typeof value !== 'string' || !DAY.test(value)) return false;
  const at = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
}

function validSubmission(value) {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  const keys = Object.keys(value).sort().join(',');
  if (keys !== 'at,issue,kind,occurrences') return false;
  return Number.isSafeInteger(value.issue) && value.issue > 0
    && SUBMISSION_KINDS.includes(value.kind)
    && (value.at === null || (typeof value.at === 'string' && STAMP.test(value.at)))
    && (value.occurrences === null || (Number.isSafeInteger(value.occurrences) && value.occurrences >= 0));
}

/**
 * The problems with a finding's fields, by field name. Every field must come from its closed set
 * or format, so a finding edited by hand cannot carry text into a report. A value is never echoed.
 *
 * @returns {string[]}
 */
export function validateFinding(finding) {
  if (!isRecord(finding)) return ['finding'];
  const problems = [];
  if (Object.keys(finding).some((key) => !FINDING_KEYS.includes(key))) problems.push('unknown field');
  if (finding.schemaVersion !== REFLECTION_SCHEMA_VERSION) problems.push('schemaVersion');
  const row = typeof finding.detector === 'string' ? detectorRow(finding.detector) : null;
  if (!row) {
    problems.push('detector');
    return problems;
  }
  let discriminator = null;
  if (row.discriminator === 'code') {
    if (typeof finding.code === 'string' && BLOCKED_CODES.includes(finding.code)) discriminator = finding.code;
    else problems.push('code');
    if (finding.command !== undefined) problems.push('command');
  } else if (row.discriminator === 'command') {
    if (typeof finding.command === 'string' && registeredCommandKeys().includes(finding.command)) discriminator = finding.command;
    else problems.push('command');
    if (finding.code !== undefined) problems.push('code');
  } else {
    if (finding.code !== undefined) problems.push('code');
    if (finding.command !== undefined) problems.push('command');
  }
  if (!isFingerprint(finding.fingerprint) || finding.fingerprint !== fingerprintFor(row.id, discriminator)) problems.push('fingerprint');
  if (!STATUSES.includes(finding.status)) problems.push('status');
  const counts = finding.counts;
  if (!isRecord(counts)
    || Object.keys(counts).sort().join(',') !== ['occurrences', row.unit].sort().join(',')
    || ![counts.occurrences, counts[row.unit]].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    problems.push('counts');
  }
  if (finding.rate !== null && !(typeof finding.rate === 'number' && Number.isFinite(finding.rate) && finding.rate >= 0 && finding.rate <= 1)) {
    problems.push('rate');
  }
  for (const key of ['firstSeen', 'lastSeen']) {
    if (finding[key] !== null && !validDay(finding[key])) problems.push(key);
  }
  if (typeof finding.version !== 'string' || !SEMVER.test(finding.version)) problems.push('version');
  if (!Array.isArray(finding.tools)
    || finding.tools.length > TOOL_LABELS.length
    || new Set(finding.tools).size !== finding.tools.length
    || finding.tools.some((tool) => !TOOL_LABELS.includes(tool))) {
    problems.push('tools');
  }
  if (!validSubmission(finding.submission)) problems.push('submission');
  return problems;
}

function assembleFinding(row, discriminator, fields) {
  return {
    schemaVersion: REFLECTION_SCHEMA_VERSION,
    fingerprint: fingerprintFor(row.id, discriminator),
    detector: row.id,
    ...(row.discriminator === 'code' ? { code: discriminator } : {}),
    ...(row.discriminator === 'command' ? { command: discriminator } : {}),
    status: fields.status,
    counts: { occurrences: fields.counts.occurrences, [row.unit]: fields.counts[row.unit] },
    rate: fields.rate,
    firstSeen: fields.firstSeen,
    lastSeen: fields.lastSeen,
    version: fields.version,
    tools: fields.tools,
    submission: fields.submission,
  };
}

function readStored(project, fingerprint) {
  try {
    const parsed = JSON.parse(fs.readFileSync(findingPath(project, fingerprint), 'utf8'));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function earlier(a, b) {
  if (a === null) return b;
  if (b === null) return a;
  return a <= b ? a : b;
}

function later(a, b) {
  if (a === null) return b;
  if (b === null) return a;
  return a >= b ? a : b;
}

function mergeFinding(row, candidate, stored) {
  const count = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);
  const priorCounts = isRecord(stored?.counts) ? stored.counts : {};
  const counts = {
    occurrences: Math.max(candidate.counts.occurrences, count(priorCounts.occurrences)),
    [row.unit]: Math.max(candidate.counts[row.unit], count(priorCounts[row.unit])),
  };
  const priorDay = (key) => (validDay(stored?.[key]) ? stored[key] : null);
  const priorTools = Array.isArray(stored?.tools) ? stored.tools.filter((tool) => TOOL_LABELS.includes(tool)) : [];
  const declined = stored?.status === 'declined';
  return assembleFinding(row, candidate.discriminator, {
    status: declined ? 'declined' : meetsBar(row, counts) ? 'warranted' : 'observing',
    counts,
    rate: candidate.rate,
    firstSeen: earlier(candidate.firstSeen, priorDay('firstSeen')),
    lastSeen: later(candidate.lastSeen, priorDay('lastSeen')),
    version: factoryVersion(),
    tools: [...new Set([...candidate.tools, ...priorTools])].sort(),
    submission: validSubmission(stored?.submission ?? null) ? (stored?.submission ?? null) : null,
  });
}

export function serializeFinding(finding) {
  return `${JSON.stringify(finding, null, 2)}\n`;
}

/**
 * Recompute every finding from the records and merge in what is stored: counts never decrease, a
 * declined finding stays declined, and a finding whose pattern is gone is left as it was.
 * Writes only the files whose content changes and appends one event for each finding that
 * becomes warranted. It never launches a model and never asks for input.
 */
export function reflectRun(project, { now = new Date() } = {}) {
  const findings = [];
  const written = [];
  const warranted = [];
  for (const candidate of computeCandidates(project)) {
    const row = detectorRow(candidate.detector);
    const fingerprint = fingerprintFor(row.id, candidate.discriminator);
    const stored = readStored(project, fingerprint);
    const finding = mergeFinding(row, candidate, stored);
    const text = serializeFinding(finding);
    const file = findingPath(project, fingerprint);
    const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (current !== text) {
      fs.mkdirSync(reflectionsDir(project), { recursive: true });
      fs.writeFileSync(file, text);
      written.push(fingerprint);
    }
    if (finding.status === 'warranted' && stored?.status !== 'warranted') {
      warranted.push(fingerprint);
      appendControlEvent(project, {
        type: 'reflection.warranted',
        time: now.toISOString(),
        fingerprint,
        detector: finding.detector,
        ...(finding.code ? { code: finding.code } : {}),
        ...(finding.command ? { command: finding.command } : {}),
      });
    }
    findings.push(finding);
  }
  return { findings, written, warranted };
}

/** Every stored finding file in name order, each with its problems. Reads only. */
export function listFindings(project) {
  const dir = reflectionsDir(project);
  if (!fs.existsSync(dir)) return [];
  const rows = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json') || name.startsWith('.')) continue;
    const fingerprint = name.slice(0, -'.json'.length);
    let finding = null;
    try {
      finding = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    } catch {
      rows.push({ fingerprint, finding: null, problems: ['finding'] });
      continue;
    }
    const problems = validateFinding(finding);
    if (isRecord(finding) && finding.fingerprint !== fingerprint && !problems.includes('fingerprint')) problems.push('fingerprint');
    rows.push({ fingerprint, finding, problems });
  }
  return rows;
}

export function readFinding(project, fingerprint) {
  if (!isFingerprint(fingerprint)) throw new ClassifiedError('invalid-usage', 'A finding is named by its 16-character fingerprint. List them with: idefactory reflect list');
  const file = findingPath(project, fingerprint);
  if (!fs.existsSync(file)) throw new ClassifiedError('finding-not-found', `No finding ${fingerprint}. List them with: idefactory reflect list`);
  let finding;
  try {
    finding = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new ClassifiedError('finding-invalid', `Finding ${fingerprint} is not valid JSON`);
  }
  if (!isRecord(finding)) throw new ClassifiedError('finding-invalid', `Finding ${fingerprint} is not an object`);
  return finding;
}

export function writeFinding(project, finding) {
  fs.mkdirSync(reflectionsDir(project), { recursive: true });
  fs.writeFileSync(findingPath(project, finding.fingerprint), serializeFinding(finding));
}

/** Set a finding to `declined`. Returns false when it already was. */
export function declineFinding(project, fingerprint) {
  const finding = readFinding(project, fingerprint);
  if (finding.status === 'declined') return false;
  writeFinding(project, { ...finding, status: 'declined' });
  return true;
}

function numberText(value) {
  return String(value);
}

function discriminatorLine(finding) {
  if (finding.code !== undefined) return `- Invariant code: \`${finding.code}\``;
  if (finding.command !== undefined) return `- Command: \`${finding.command}\``;
  return null;
}

function factLines(finding, row) {
  const unitLabel = row.unit === 'tasks' ? 'Distinct tasks' : 'Distinct days';
  return [
    `- Detector: \`${finding.detector}\``,
    discriminatorLine(finding),
    `- Occurrences: ${numberText(finding.counts.occurrences)}`,
    `- ${unitLabel}: ${numberText(finding.counts[row.unit])}`,
    finding.rate === null ? null : `- Rate: ${numberText(finding.rate)}`,
    `- First seen: ${finding.firstSeen ?? 'unknown'}`,
    `- Last seen: ${finding.lastSeen ?? 'unknown'}`,
    `- Factory version: ${finding.version}`,
    `- Tools: ${finding.tools.length ? finding.tools.join(', ') : 'none'}`,
  ].filter((line) => line !== null);
}

export function bodyMarker(fingerprint) {
  return `<!-- ${BODY_MARKER_PREFIX}${fingerprint} -->`;
}

function checkedFinding(finding) {
  const problems = validateFinding(finding);
  if (problems.length > 0) {
    const error = new Error(`body-invalid: ${problems.join(', ')}`);
    error.code = 'body-invalid';
    error.problems = problems;
    throw error;
  }
  return detectorRow(finding.detector);
}

/**
 * The issue a finding becomes, from the fixed template. Only fields that pass the closed
 * vocabulary reach it; anything else throws `body-invalid`.
 */
export function buildIssue(finding) {
  const row = checkedFinding(finding);
  const target = finding.code ?? finding.command;
  const title = `Factory reflection: ${row.title}${target ? ` (${target})` : ''}`;
  const body = [
    `### Factory reflection: ${row.title}`,
    '',
    row.explanation,
    '',
    ...factLines(finding, row),
    '',
    `Recommended check: ${row.check}`,
    '',
    bodyMarker(finding.fingerprint),
  ].join('\n');
  return { title, body };
}

/** The comment that states a finding's new counts on an issue that already exists. */
export function buildComment(finding) {
  const row = checkedFinding(finding);
  const body = [
    'Updated counts for this pattern.',
    '',
    ...factLines(finding, row),
    '',
    bodyMarker(finding.fingerprint),
  ].join('\n');
  return { body };
}

/** A made-up finding for the notice at install and upgrade. It describes no project. */
export function sampleFinding() {
  return assembleFinding(detectorRow('recurring-stop'), 'vacuous-red', {
    status: 'warranted',
    counts: { occurrences: 4, tasks: 3 },
    rate: 0.25,
    firstSeen: '2026-01-05',
    lastSeen: '2026-01-19',
    version: factoryVersion(),
    tools: ['claude', 'grok-build'],
    submission: null,
  });
}

export function sampleBody() {
  return buildIssue(sampleFinding()).body;
}
