import { ClassifiedError } from './blocked-error.mjs';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { attemptsRoot } from './attempt.mjs';
import { noteStop } from './blocked-states.mjs';
import { buildCheckpoint, normalizeCheckpoint } from './run-checkpoint.mjs';
import { appendControlEvent } from './event-log.mjs';
import { ledger, factoryPath } from './layout.mjs';
import { runtimeTool } from './tools.mjs';
import { listWorkItems } from './work.mjs';

const SUPPORTED_SCHEMA_VERSION = 1;

const RUN_SESSION_STATUSES = new Set(['open', 'paused', 'abandoned', 'closed']);

const REQUIRED_BUDGET_KEYS = [
  'maxAgentSteps',
  'maxTasks',
  'maxWallClockMs',
  'maxFailures',
];

/** Built-in positive defaults when config keys are absent (design.md). */
export const BUILTIN_RUN_BUDGETS = {
  maxAgentSteps: 20,
  maxTasks: 50,
  maxWallClockMs: 14_400_000,
  maxFailures: 5,
  changeMaxAgentSteps: 200,
  changeMaxFailures: 25,
};

/** Budget stops: a budget was consumed. Stay closed until a bounded `--new-run`. */
export const BUDGET_STOP_REASONS = new Set([
  'max-agent-steps',
  'max-tasks',
  'max-failures',
  'retry-cap',
]);

/**
 * Stop reasons written before `paused` existed. A closed session with one of these resumes
 * in place without `--new-run`, like a pause.
 */
export const LEGACY_PAUSE_STOP_REASONS = new Set(['wall-clock']);

/** Configured spend ceilings: stay closed until a human opens a new session. */
export const SPEND_STOP_REASONS = new Set(['max-tokens', 'max-cost']);

/** Condition stops: describe project state, so every run re-evaluates them. */
export const CONDITION_STOP_REASONS = new Set([
  'vacuous-red',
  'unchanged-state',
  'loop-detected',
  'host-usage-unavailable',
  'invalid-budget',
]);

/** Stop reasons that keep a closed session closed without a condition check (design.md D1). */
export const STICKY_STOP_REASONS = new Set([
  ...BUDGET_STOP_REASONS,
  ...SPEND_STOP_REASONS,
  'invalid-session',
]);

export const DEFAULT_MAX_NEW_RUNS_PER_DAY = 3;
export const DEFAULT_MAX_NEW_RUNS = DEFAULT_MAX_NEW_RUNS_PER_DAY;
const MIN_MAX_NEW_RUNS = 1;
const MAX_MAX_NEW_RUNS = 20;

export const DEFAULT_IDLE_ABANDON_MS = 7_200_000;
const MIN_IDLE_ABANDON_MS = 60_000;
const MAX_IDLE_ABANDON_MS = 604_800_000;

/** How long an open session may see no attempt state change before the next run abandons it. */
export function resolveIdleAbandonMs(config = {}) {
  const raw = config.run?.idleAbandonAfterMs;
  if (Number.isInteger(raw) && raw >= MIN_IDLE_ABANDON_MS && raw <= MAX_IDLE_ABANDON_MS) return raw;
  return DEFAULT_IDLE_ABANDON_MS;
}

export function resolveMaxNewRunsPerDay(config = {}) {
  const hasNew = config.run?.maxNewRunsPerDay !== undefined;
  const raw = hasNew ? config.run.maxNewRunsPerDay : config.run?.maxNewRuns;
  if (Number.isInteger(raw) && raw >= MIN_MAX_NEW_RUNS && raw <= MAX_MAX_NEW_RUNS) return raw;
  return DEFAULT_MAX_NEW_RUNS_PER_DAY;
}

export function resolveMaxNewRuns(config = {}) {
  return resolveMaxNewRunsPerDay(config);
}

export function maxNewRunsDeprecationNotice(config = {}) {
  if (config.run?.maxNewRuns === undefined) return null;
  return 'run.maxNewRuns is deprecated; use run.maxNewRunsPerDay instead.';
}

export class InvalidBudgetError extends Error {
  constructor(message = 'invalid-budget') {
    super(message);
    this.name = 'InvalidBudgetError';
    this.code = 'INVALID_BUDGET';
  }
}

/**
 * Validate a schema version 1 run-session object.
 * Rejects unsupported schema versions and missing required fields.
 *
 * @param {unknown} session
 * @returns {object}
 */
export function validateRunSession(session) {
  if (!session || typeof session !== 'object' || Array.isArray(session)) {
    throw new ClassifiedError('invalid-session', 'run session must be an object');
  }
  if (session.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    throw new ClassifiedError('invalid-session', `unsupported run session schema version: ${session.schemaVersion}`);
  }

  requireString(session, 'runId');
  requireString(session, 'change');
  requireString(session, 'startedAt');

  if (!RUN_SESSION_STATUSES.has(session.status)) {
    throw new ClassifiedError('invalid-session', 'run session status must be "open", "paused", "abandoned", or "closed"');
  }

  const budgets = session.budgets;
  if (!budgets || typeof budgets !== 'object' || Array.isArray(budgets)) {
    throw new ClassifiedError('invalid-session', 'run session requires budgets object');
  }
  for (const key of REQUIRED_BUDGET_KEYS) {
    if (key === 'maxTasks' && budgets[key] === null) continue;
    if (!Number.isInteger(budgets[key]) || budgets[key] <= 0) {
      throw new ClassifiedError('invalid-session', `run session budgets.${key} must be a positive integer`);
    }
  }
  for (const key of ['changeMaxAgentSteps', 'changeMaxFailures']) {
    if (budgets[key] !== undefined && (!Number.isInteger(budgets[key]) || budgets[key] <= 0)) {
      throw new ClassifiedError('invalid-session', `run session budgets.${key} must be a positive integer`);
    }
  }

  requireNonNegativeInteger(session, 'agentSteps');
  requireNonNegativeInteger(session, 'completedTasks');
  requireNonNegativeInteger(session, 'failureCount');

  if (!('lastRequestFingerprint' in session)) {
    throw new ClassifiedError('invalid-session', 'run session requires lastRequestFingerprint');
  }
  if (!('stopReason' in session)) {
    throw new ClassifiedError('invalid-session', 'run session requires stopReason');
  }
  const clearedStops = Array.isArray(session.clearedStops) ? session.clearedStops : [];

  return {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    runId: session.runId,
    change: session.change,
    status: session.status,
    startedAt: session.startedAt,
    lastObservedAt: session.lastObservedAt ?? null,
    budgets: {
      maxAgentSteps: budgets.maxAgentSteps,
      maxTasks: budgets.maxTasks,
      maxWallClockMs: budgets.maxWallClockMs,
      maxFailures: budgets.maxFailures,
      ...(budgets.changeMaxAgentSteps !== undefined ? { changeMaxAgentSteps: budgets.changeMaxAgentSteps } : {}),
      ...(budgets.changeMaxFailures !== undefined ? { changeMaxFailures: budgets.changeMaxFailures } : {}),
      ...(budgets.maxTokens !== undefined ? { maxTokens: budgets.maxTokens } : {}),
      ...(budgets.maxCost !== undefined ? { maxCost: budgets.maxCost } : {}),
    },
    ...(session.itemBudgets && typeof session.itemBudgets === 'object' && !Array.isArray(session.itemBudgets)
      ? { itemBudgets: normalizeItemBudgets(session.itemBudgets) }
      : {}),
    agentSteps: session.agentSteps,
    completedTasks: session.completedTasks,
    failureCount: session.failureCount,
    baselineDoneIds: Array.isArray(session.baselineDoneIds) ? [...session.baselineDoneIds] : [],
    baselineFailureIds: Array.isArray(session.baselineFailureIds)
      ? [...session.baselineFailureIds]
      : [],
    countedFailureIds: Array.isArray(session.countedFailureIds)
      ? [...session.countedFailureIds]
      : [],
    lastRequestFingerprint: session.lastRequestFingerprint ?? null,
    stopReason: session.stopReason ?? null,
    clearedStops: clearedStops.map((entry) => ({ ...entry })),
    pendingStopCheck: session.pendingStopCheck ?? null,
    ...(session.stopContext ? { stopContext: session.stopContext } : {}),
    ...(session.testBaseline ? { testBaseline: session.testBaseline } : {}),
    ...(typeof session.tool === 'string' ? { tool: session.tool } : {}),
    ...(session.hostTokens !== undefined ? { hostTokens: session.hostTokens } : {}),
    ...(session.hostCost !== undefined ? { hostCost: session.hostCost } : {}),
    ...optionalLifecycleFields(session),
  };
}

function optionalLifecycleFields(session) {
  const checkpoint = normalizeCheckpoint(session.checkpoint);
  const recoveryRungsTried = session.recoveryRungsTried && typeof session.recoveryRungsTried === 'object' && !Array.isArray(session.recoveryRungsTried)
    ? session.recoveryRungsTried
    : null;
  return {
    ...(checkpoint ? { checkpoint } : {}),
    ...(recoveryRungsTried ? { recoveryRungsTried } : {}),
    ...(Number.isInteger(session.resumeCount) && session.resumeCount >= 0 ? { resumeCount: session.resumeCount } : {}),
    ...(typeof session.segmentStartedAt === 'string' && session.segmentStartedAt ? { segmentStartedAt: session.segmentStartedAt } : {}),
    ...(typeof session.resumedFrom === 'string' && session.resumedFrom ? { resumedFrom: session.resumedFrom } : {}),
    ...(session.openedBy === 'resume' ? { openedBy: 'resume' } : {}),
    ...(typeof session.pauseCause === 'string' && session.pauseCause ? { pauseCause: session.pauseCause } : {}),
    ...(typeof session.abandonedAt === 'string' && session.abandonedAt ? { abandonedAt: session.abandonedAt } : {}),
    ...(typeof session.successorRunId === 'string' && session.successorRunId ? { successorRunId: session.successorRunId } : {}),
  };
}

/**
 * Read and validate a run-session file. On parse or schema failure the file
 * bytes are left unchanged and no replacement file is written.
 *
 * @param {string} filePath
 * @returns {object}
 */
export function readRunSession(filePath) {
  const bytes = fs.readFileSync(filePath);
  let parsed;
  try {
    parsed = JSON.parse(bytes.toString('utf8'));
  } catch (err) {
    throw new ClassifiedError('invalid-session', `invalid run session JSON: ${err.message}`);
  }
  return validateRunSession(parsed);
}

export function runsDir(project) {
  return factoryPath(project, 'orchestration', 'runs');
}

export function runSessionPath(project, runId) {
  return path.join(runsDir(project), `${runId}.json`);
}

/**
 * Persist a validated session via temp file + rename.
 *
 * @param {string} project
 * @param {object} session
 * @returns {object}
 */
export function writeRunSession(project, session) {
  const validated = validateRunSession(session);
  const dir = runsDir(project);
  fs.mkdirSync(dir, { recursive: true });
  const target = runSessionPath(project, validated.runId);
  const tmp = path.join(dir, `.${validated.runId}.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmp, `${JSON.stringify(validated, null, 2)}\n`);
  fs.renameSync(tmp, target);
  return validated;
}

/**
 * Latest session for a change by greatest startedAt, or null.
 *
 * @param {string} project
 * @param {string} change
 * @returns {object|null}
 */
export function closeLatestRunSession(project, change, stopReason, extra = {}, stop = {}) {
  const existing = latestRunSession(project, change);
  if (!existing) return null;
  const closed = writeRunSession(project, {
    ...existing,
    ...extra,
    status: 'closed',
    stopReason,
    pendingStopCheck: null,
    lastObservedAt: new Date().toISOString(),
  });
  noteStop(project, { stopReason, change, attemptId: stop.attemptId });
  return closed;
}

/** Session files on disk for a change. The new-run cap counts those not opened by a resume. */
export function sessionFilesFor(project, change) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => readRunSession(path.join(dir, name)))
    .filter((session) => session.change === change);
}

/**
 * Why `--new-run` must not open a session now, or null when it may.
 * Spend ceilings are refused outright. Otherwise session files for the change
 * must number at most `run.maxNewRuns`.
 *
 * @param {string} project
 * @param {string} change
 * @param {object|null} existing latest session for the change
 * @param {object} [config]
 * @returns {{ stopReason: string, text: string }|null}
 */
export function newRunRefusal(project, change, existing, config = {}, { now = new Date() } = {}) {
  if (!existing) return null;
  if (existing.status === 'closed' && SPEND_STOP_REASONS.has(existing.stopReason)) {
    return {
      stopReason: existing.stopReason,
      text: `Run stopped (${existing.stopReason}) for ${change}. --new-run is refused after a spend ceiling; a human must decide.\n`,
    };
  }
  const cap = resolveMaxNewRunsPerDay(config);
  const today = now.toISOString().slice(0, 10);
  const files = sessionFilesFor(project, change)
    .filter((session) => session.openedBy !== 'resume' && typeof session.startedAt === 'string' && session.startedAt.slice(0, 10) === today)
    .length;
  if (files > cap) {
    return {
      stopReason: 'new-run-cap',
      text: `Run stopped (new-run-cap) for ${change}: ${files} session files today reach run.maxNewRunsPerDay ${cap}. A human must raise the cap or decide what happens next.\n`,
    };
  }
  return null;
}

export function latestRunSession(project, change) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return null;
  let latest = null;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const session = readRunSession(path.join(dir, name));
    if (session.change !== change) continue;
    if (!latest || session.startedAt > latest.startedAt) latest = session;
  }
  return latest;
}

/**
 * Resolve budgets for a new session: CLI/config, then built-in positive defaults.
 * Does not invent token/cost ceilings.
 *
 * @param {object} config
 * @param {{ maxTasks?: number|string, maxAgentSteps?: number|string }} [flags]
 * @returns {object}
 */
/**
 * On resume, CLI flags may tighten stored budgets but never raise them.
 *
 * @param {object} storedBudgets
 * @param {{ maxTasks?: number|string, maxAgentSteps?: number|string }} [flags]
 * @param {object} [config]
 * @returns {object}
 */
export function mergeResumeBudgets(storedBudgets, { maxTasks, maxAgentSteps } = {}, config = {}) {
  const merged = { ...storedBudgets };
  if (maxAgentSteps !== undefined && maxAgentSteps !== '') {
    const requested = resolveCliBudget(
      maxAgentSteps,
      undefined,
      merged.maxAgentSteps,
      'max-agent-steps',
    );
    merged.maxAgentSteps = Math.min(merged.maxAgentSteps, requested);
  }
  if (maxTasks !== undefined && maxTasks !== '') {
    const requested = resolveMaxTasksBudget(maxTasks, undefined, merged.maxTasks ?? BUILTIN_RUN_BUDGETS.maxTasks);
    if (requested !== null) {
      merged.maxTasks = merged.maxTasks === null ? requested : Math.min(merged.maxTasks, requested);
    }
  }
  return merged;
}

export function resolveNewSessionBudgets(config = {}, {
  maxTasks,
  maxAgentSteps,
  maxTokens,
  maxCost,
} = {}) {
  const run = config.run || {};
  const resolvedMaxAgentSteps = resolveCliBudget(
    maxAgentSteps,
    run.defaultMaxAgentSteps,
    BUILTIN_RUN_BUDGETS.maxAgentSteps,
    'max-agent-steps',
  );
  const resolvedMaxFailures = resolveRequiredBudget(
    undefined,
    run.defaultMaxFailures,
    BUILTIN_RUN_BUDGETS.maxFailures,
    'maxFailures',
  );
  const budgets = {
    maxAgentSteps: resolvedMaxAgentSteps,
    maxTasks: resolveMaxTasksBudget(
      maxTasks,
      run.defaultMaxTasks,
      BUILTIN_RUN_BUDGETS.maxTasks,
    ),
    maxWallClockMs: resolveRequiredBudget(
      undefined,
      run.defaultMaxWallClockMs,
      BUILTIN_RUN_BUDGETS.maxWallClockMs,
      'maxWallClockMs',
    ),
    maxFailures: resolvedMaxFailures,
    changeMaxAgentSteps: resolveRequiredBudget(
      undefined,
      run.changeMaxAgentSteps,
      maxAgentSteps !== undefined && maxAgentSteps !== ''
        ? resolvedMaxAgentSteps
        : Math.max(BUILTIN_RUN_BUDGETS.changeMaxAgentSteps, resolvedMaxAgentSteps * 10),
      'changeMaxAgentSteps',
    ),
    changeMaxFailures: resolveRequiredBudget(
      undefined,
      run.changeMaxFailures,
      Math.max(BUILTIN_RUN_BUDGETS.changeMaxFailures, resolvedMaxFailures * 5),
      'changeMaxFailures',
    ),
  };
  const tokenCeiling = resolveOptionalTokenCeiling(maxTokens, run.maxTokens, 'max-tokens');
  const costCeiling = resolveOptionalCostCeiling(maxCost, run.maxCost, 'max-cost');
  if (tokenCeiling !== undefined) budgets.maxTokens = tokenCeiling;
  if (costCeiling !== undefined) budgets.maxCost = costCeiling;
  return budgets;
}

/**
 * Parse host usage only when the invocation exposes it via CLI or env.
 *
 * @param {string|number|boolean|undefined} flagValue
 * @param {string|undefined} envValue
 * @param {{ label: string, integer?: boolean }} options
 * @returns {number|undefined}
 */
export function parseExposedHostMetric(flagValue, envValue, { label, integer = false } = {}) {
  const hasFlag = flagValue !== undefined && flagValue !== '' && flagValue !== true;
  const hasEnv = envValue != null && String(envValue).length > 0;
  if (!hasFlag && !hasEnv) return undefined;
  const raw = hasFlag ? flagValue : envValue;
  if (raw === true || raw === false) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a non-negative ${integer ? 'integer' : 'number'}`);
  }
  const n = Number(raw);
  if (integer) {
    if (!Number.isInteger(n) || n < 0) {
      throw new InvalidBudgetError(`invalid-budget: ${label} must be a non-negative integer`);
    }
  } else if (!Number.isFinite(n) || n < 0) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a non-negative number`);
  }
  return n;
}

/**
 * Compare configured token/cost ceilings with exposed host metrics.
 *
 * @param {object} session
 * @param {{ hostTokens?: number, hostCost?: number }} hostUsage
 * @returns {{ code: number, stopReason: string, patch?: object }|null}
 */
export function checkHostUsageBudgets(session, { hostTokens, hostCost } = {}) {
  const { budgets } = session;
  if (budgets.maxTokens !== undefined) {
    if (hostTokens === undefined) {
      return { code: 1, stopReason: 'host-usage-unavailable' };
    }
    if (hostTokens >= budgets.maxTokens) {
      return { code: 0, stopReason: 'max-tokens', patch: { hostTokens } };
    }
  }
  if (budgets.maxCost !== undefined) {
    if (hostCost === undefined) {
      return { code: 1, stopReason: 'host-usage-unavailable' };
    }
    if (hostCost >= budgets.maxCost) {
      return { code: 0, stopReason: 'max-cost', patch: { hostCost } };
    }
  }
  return null;
}

/**
 * Best-effort parse of `.factory/ledger.jsonl`. Read failures yield [].
 *
 * @param {string} project
 * @returns {object[]}
 */
export function readLedgerEvents(project) {
  const file = factoryPath(project, 'ledger.jsonl');
  if (!fs.existsSync(file)) return [];
  try {
    const text = fs.readFileSync(file, 'utf8');
    const events = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        events.push(JSON.parse(line));
      } catch {
        // Skip malformed lines; ledger is observational.
      }
    }
    return events;
  } catch {
    return [];
  }
}

/**
 * Run ids with `run-session-opened` for the change, no `run-session-closed`,
 * and no session file on disk.
 *
 * @param {string} project
 * @param {string} change
 * @returns {string[]}
 */
export function unmatchedOpenRunIds(project, change) {
  const opened = new Set();
  const closed = new Set();
  for (const event of readLedgerEvents(project)) {
    if (!event || typeof event.runId !== 'string' || !event.runId) continue;
    if (event.event === 'run-session-closed') {
      closed.add(event.runId);
      continue;
    }
    if (event.event === 'run-session-opened' && event.change === change) {
      opened.add(event.runId);
    }
  }
  const unmatched = [];
  for (const runId of opened) {
    if (closed.has(runId)) continue;
    if (!fs.existsSync(runSessionPath(project, runId))) unmatched.push(runId);
  }
  return unmatched;
}

/**
 * Highest `agentSteps` recorded in ledger `run-agent-step` lines for a run id.
 *
 * @param {string} project
 * @param {string} runId
 * @returns {number}
 */
export function ledgerAgentStepHighWater(project, runId) {
  let high = 0;
  for (const event of readLedgerEvents(project)) {
    if (event?.event !== 'run-agent-step' || event.runId !== runId) continue;
    const n = Number(event.agentSteps);
    if (Number.isInteger(n) && n > high) high = n;
  }
  return high;
}

/**
 * Done work-item ids for a change (stable sort).
 *
 * @param {string} project
 * @param {string} change
 * @returns {string[]}
 */
export function doneWorkItemIds(project, change) {
  return listWorkItems(project, change)
    .filter((item) => item.status === 'done')
    .map((item) => item.id)
    .sort();
}

/**
 * Count work items that became done after session creation (not in baseline).
 *
 * @param {string} project
 * @param {object} session
 * @returns {number}
 */
export function countCompletedTasksDuringSession(project, session) {
  const baseline = new Set(session.baselineDoneIds || []);
  return doneWorkItemIds(project, session.change)
    .filter((id) => !baseline.has(id))
    .length;
}

/**
 * Persist refreshed completedTasks from current done ids minus baselineDoneIds.
 *
 * @param {string} project
 * @param {object} session
 * @param {{ now?: Date }} [options]
 * @returns {object}
 */
export function refreshCompletedTasks(project, session, { now = new Date() } = {}) {
  const completedTasks = countCompletedTasksDuringSession(project, session);
  if (completedTasks === session.completedTasks) {
    return session;
  }
  return writeRunSession(project, {
    ...session,
    completedTasks,
    lastObservedAt: now.toISOString(),
  });
}

/**
 * Stable id for a verification record when counting tool failures.
 *
 * @param {string} attemptId
 * @param {object} record
 * @returns {string}
 */
export function failureRecordId(attemptId, record) {
  if (record?.id) return String(record.id);
  const digest = record?.commandDigest ?? '';
  const startedAt = record?.startedAt ?? '';
  return `${attemptId}:${startedAt}:${digest}`;
}

function isCountableVerificationFailure(record) {
  if (!record || typeof record !== 'object') return false;
  return record.timedOut === true || record.passed === false;
}

function recordMatchesRed(record, red) {
  if (!red || !record) return false;
  if (red.id && record.id && red.id === record.id) return true;
  return red.attemptId === record.attemptId
    && red.startedAt === record.startedAt
    && red.commandDigest === record.commandDigest;
}

/**
 * Distinct timed-out or non-passing verification record ids for a change,
 * excluding records stored as red evidence.
 *
 * @param {string} project
 * @param {string} change
 * @returns {string[]}
 */
export function collectFailureRecordIds(project, change) {
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return [];
  const ids = new Set();
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
    } catch {
      continue;
    }
    if (attempt.change !== change) continue;
    const red = attempt.evidence?.red;
    for (const record of attempt.evidence?.verification || []) {
      if (!isCountableVerificationFailure(record)) continue;
      if (recordMatchesRed(record, red)) continue;
      ids.add(failureRecordId(attempt.id, record));
    }
  }
  return [...ids].sort();
}

/**
 * Persist failureCount and countedFailureIds from verification records.
 *
 * @param {string} project
 * @param {object} session
 * @param {{ now?: Date }} [options]
 * @returns {object}
 */
export function refreshFailures(project, session, { now = new Date() } = {}) {
  const baseline = new Set(session.baselineFailureIds || []);
  const allIds = collectFailureRecordIds(project, session.change);
  const counted = new Set(session.countedFailureIds || []);
  let changed = false;
  for (const id of allIds) {
    if (baseline.has(id)) continue;
    if (!counted.has(id)) {
      counted.add(id);
      changed = true;
    }
  }
  const failureCount = counted.size;
  if (!changed && failureCount === session.failureCount) {
    return session;
  }
  return writeRunSession(project, {
    ...session,
    failureCount,
    countedFailureIds: [...counted].sort(),
    lastObservedAt: now.toISOString(),
  });
}

/**
 * Create a new open session file for the change.
 * Captures baselineDoneIds from work already done so they are not charged.
 * Appends best-effort `run-session-opened` to the ledger (non-blocking).
 *
 * @param {string} project
 * @param {{ change: string, budgets: object, now?: Date }} options
 * @returns {object}
 */
export function createRunSession(project, { change, budgets, now = new Date(), env = process.env } = {}) {
  if (!change) throw new ClassifiedError('invalid-usage', 'createRunSession requires change');
  const startedAt = now.toISOString();
  const baselineDoneIds = doneWorkItemIds(project, change);
  const baselineFailureIds = collectFailureRecordIds(project, change);
  const session = writeRunSession(project, {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    runId: randomUUID(),
    change,
    tool: runtimeTool(env).label,
    status: 'open',
    startedAt,
    lastObservedAt: startedAt,
    budgets,
    agentSteps: 0,
    completedTasks: 0,
    failureCount: 0,
    baselineDoneIds,
    baselineFailureIds,
    countedFailureIds: [],
    lastRequestFingerprint: null,
    stopReason: null,
    clearedStops: [],
    pendingStopCheck: null,
  });
  // Best-effort: ledger() swallows write errors and must not block the run.
  ledger(project, 'run-session-opened', { change, runId: session.runId });
  return session;
}

/**
 * Resume the latest session for a change, or create one when none exists.
 * Resume preserves run id and counters; budgets are only applied on create.
 * A paused session, or a closed legacy `wall-clock` one, reopens in place with a new working
 * segment and a cleared request fingerprint. An open session with no attempt state change for
 * `run.idleAbandonAfterMs`, or an abandoned one with no successor, gets a successor session.
 * `transition` is filled with what happened so the caller can report it.
 * A closed condition stop is re-evaluated through `condition(session)`; when it
 * no longer holds the same session reopens and the cleared stop is recorded.
 * Ledger tripwire: unmatched opened ids with no file refuse create; ledger
 * agent-step high-water above the file refuses resume (file left unchanged).
 *
 * @param {string} project
 * @param {{ change: string, budgets: object, now?: Date, newRun?: boolean, resumeFlags?: object, config?: object, condition?: (session: object) => { holds: boolean, resolution?: string } }} options
 * @returns {object}
 */
export function openOrResumeRunSession(project, {
  change,
  budgets,
  now = new Date(),
  newRun = false,
  resumeFlags = {},
  config = {},
  env = process.env,
  condition = () => ({ holds: false, resolution: 'state-changed' }),
  transition = {},
} = {}) {
  if (!change) throw new ClassifiedError('invalid-usage', 'openOrResumeRunSession requires change');
  const existing = latestRunSession(project, change);
  if (newRun && existing) {
    const created = createRunSession(project, { change, budgets, now, env });
    appendControlEvent(project, {
      type: 'run.new-run',
      time: created.startedAt,
      runId: created.runId,
      change,
      ...(existing.stopReason ? { stopReason: existing.stopReason } : {}),
    });
    return created;
  }
  let session = existing;
  let resumedFrom = null;
  if (session && (session.status === 'paused' || isLegacyPause(session))) {
    resumedFrom = session;
    session = { ...session, ...resumedFields(session, now) };
  } else if (session && (session.status === 'abandoned' || (session.status === 'open' && isIdle(project, session, now, config)))) {
    assertLedgerWithinSession(project, session);
    return openSuccessor(project, session, { now, resumeFlags, config, transition });
  }
  if (session && session.status === 'closed') {
    if (session.stopReason === 'unchanged-state') {
      session = writeRunSession(project, {
        ...session,
        status: 'open',
        stopReason: null,
        pendingStopCheck: 'unchanged-state',
        lastObservedAt: now.toISOString(),
      });
    } else if (CONDITION_STOP_REASONS.has(session.stopReason)) {
      const verdict = condition(session);
      if (verdict.holds) return session;
      session = reopenRunSession(project, session, { budgets, now, resolution: verdict.resolution });
    }
  }
  if (session) {
    if (session.status === 'closed' && STICKY_STOP_REASONS.has(session.stopReason)) {
      return session;
    }
    assertLedgerWithinSession(project, session);
    const mergedBudgets = mergeResumeBudgets(session.budgets, resumeFlags, config);
    const written = writeRunSession(project, {
      ...session,
      budgets: mergedBudgets,
      lastObservedAt: now.toISOString(),
    });
    if (resumedFrom) {
      transition.kind = 'resumed';
      transition.previousStatus = resumedFrom.status;
      transition.resumeCount = written.resumeCount;
      transition.checkpoint = written.checkpoint ?? null;
      appendControlEvent(project, {
        type: 'run.resumed',
        time: written.lastObservedAt,
        runId: written.runId,
        change: written.change,
        resumeCount: written.resumeCount,
        previousStatus: resumedFrom.status,
      });
    }
    return written;
  }
  const unmatched = unmatchedOpenRunIds(project, change);
  if (unmatched.length > 0) {
    throw new ClassifiedError('invalid-session',
      `invalid-session: ledger run-session-opened for ${unmatched[0]} has no session file and no close line`,
    );
  }
  return createRunSession(project, { change, budgets, now, env });
}

function assertLedgerWithinSession(project, session) {
  const highWater = ledgerAgentStepHighWater(project, session.runId);
  if (highWater > session.agentSteps) {
    throw new ClassifiedError('invalid-session',
      `invalid-session: ledger agent-step high-water ${highWater} exceeds session file agentSteps ${session.agentSteps}`,
    );
  }
}

function isLegacyPause(session) {
  return session.status === 'closed' && LEGACY_PAUSE_STOP_REASONS.has(session.stopReason);
}

/**
 * Fields that start a new working segment on a session that continues. The request fingerprint is
 * cleared so the first request after the resume is emitted again (design D12); the checkpoint
 * keeps the old one for the drift report.
 */
function resumedFields(session, now) {
  return {
    status: 'open',
    stopReason: null,
    pauseCause: undefined,
    pendingStopCheck: null,
    lastRequestFingerprint: null,
    segmentStartedAt: now.toISOString(),
    resumeCount: (session.resumeCount ?? 0) + 1,
    lastObservedAt: now.toISOString(),
  };
}

/** Newest attempt update for a change, in milliseconds, or 0 when it has no attempts. */
export function newestAttemptUpdateMs(project, change) {
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return 0;
  let newest = 0;
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
    } catch {
      continue;
    }
    if (attempt.change !== change) continue;
    const at = Date.parse(attempt.updatedAt || '');
    if (Number.isFinite(at) && at > newest) newest = at;
  }
  return newest;
}

/**
 * Activity is a recorded change to the attempt state of the change, with the start of the
 * current segment as a floor. A run call is not activity (design D5).
 */
export function lastActivityMs(project, session) {
  const floor = Date.parse(session.segmentStartedAt ?? session.startedAt);
  const attemptUpdate = newestAttemptUpdateMs(project, session.change);
  return Math.max(Number.isFinite(floor) ? floor : 0, attemptUpdate);
}

function isIdle(project, session, now, config) {
  return now.getTime() - lastActivityMs(project, session) > resolveIdleAbandonMs(config);
}

/**
 * Pause an open session for a time budget: status `paused`, stop reason `paused`, and a
 * `pause` checkpoint, with one `run.paused` event.
 */
export function pauseRunSession(project, session, { cause = 'wall-clock', now = new Date() } = {}) {
  const written = writeRunSession(project, {
    ...session,
    status: 'paused',
    stopReason: 'paused',
    pauseCause: cause,
    pendingStopCheck: null,
    lastObservedAt: now.toISOString(),
    checkpoint: buildCheckpoint(project, session, { trigger: 'pause', now }),
  });
  appendControlEvent(project, {
    type: 'run.paused',
    time: written.lastObservedAt,
    runId: written.runId,
    change: written.change,
    cause,
  });
  return written;
}

/**
 * Mark an idle (or already abandoned) session `abandoned`, keeping its file and checkpoint, and
 * open a successor that carries the counters. The old file is written first and names the
 * successor id, so an interrupted run leaves an abandoned latest session that the next run
 * finishes (design D6).
 */
function openSuccessor(project, session, { now, resumeFlags, config, transition }) {
  const idleMs = now.getTime() - lastActivityMs(project, session);
  const successorRunId = session.successorRunId ?? randomUUID();
  const abandoned = session.status === 'abandoned'
    ? session
    : writeRunSession(project, {
      ...session,
      status: 'abandoned',
      abandonedAt: now.toISOString(),
      successorRunId,
      pendingStopCheck: null,
      lastObservedAt: now.toISOString(),
    });
  const successor = writeRunSession(project, {
    ...abandoned,
    runId: successorRunId,
    status: 'open',
    startedAt: now.toISOString(),
    segmentStartedAt: now.toISOString(),
    lastObservedAt: now.toISOString(),
    budgets: mergeResumeBudgets(abandoned.budgets, resumeFlags, config),
    lastRequestFingerprint: null,
    stopReason: null,
    pendingStopCheck: null,
    pauseCause: undefined,
    abandonedAt: undefined,
    successorRunId: undefined,
    stopContext: undefined,
    resumeCount: (abandoned.resumeCount ?? 0) + 1,
    resumedFrom: abandoned.runId,
    openedBy: 'resume',
  });
  ledger(project, 'run-session-opened', { change: successor.change, runId: successor.runId, resumedFrom: abandoned.runId });
  appendControlEvent(project, {
    type: 'run.abandoned',
    time: successor.startedAt,
    runId: abandoned.runId,
    successorRunId: successor.runId,
    change: successor.change,
    idleMs,
  });
  transition.kind = 'abandoned';
  transition.previousStatus = 'abandoned';
  transition.resumeCount = successor.resumeCount;
  transition.checkpoint = successor.checkpoint ?? null;
  transition.abandonedRunId = abandoned.runId;
  return successor;
}

/**
 * Reopen a closed condition-stop session in place: same run id and counters,
 * current spend ceilings, and one `clearedStops` entry plus a `run.stop-cleared` event.
 */
export function reopenRunSession(project, session, { budgets, now = new Date(), resolution }) {
  const cleared = {
    stopReason: session.stopReason,
    clearedAt: now.toISOString(),
    resolution,
  };
  const reopenBudgets = { ...session.budgets };
  delete reopenBudgets.maxTokens;
  delete reopenBudgets.maxCost;
  if (budgets?.maxTokens !== undefined) reopenBudgets.maxTokens = budgets.maxTokens;
  if (budgets?.maxCost !== undefined) reopenBudgets.maxCost = budgets.maxCost;
  const written = writeRunSession(project, {
    ...session,
    status: 'open',
    stopReason: null,
    budgets: reopenBudgets,
    clearedStops: [...(session.clearedStops || []), cleared],
    lastObservedAt: now.toISOString(),
  });
  appendControlEvent(project, {
    type: 'run.stop-cleared',
    time: written.lastObservedAt,
    runId: written.runId,
    change: written.change,
    stopReason: cleared.stopReason,
    resolution,
  });
  return written;
}

function normalizeItemBudgets(raw) {
  const out = {};
  for (const [taskId, entry] of Object.entries(raw || {})) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    out[taskId] = {
      agentSteps: Number.isInteger(entry.agentSteps) && entry.agentSteps >= 0 ? entry.agentSteps : 0,
      failureCount: Number.isInteger(entry.failureCount) && entry.failureCount >= 0 ? entry.failureCount : 0,
      countedFailureIds: Array.isArray(entry.countedFailureIds) ? [...entry.countedFailureIds] : [],
      ...(typeof entry.startedAt === 'string' && entry.startedAt ? { startedAt: entry.startedAt } : {}),
      elapsedMs: Number.isFinite(entry.elapsedMs) && entry.elapsedMs >= 0 ? Math.round(entry.elapsedMs) : 0,
      stoppedReason: typeof entry.stoppedReason === 'string' && entry.stoppedReason ? entry.stoppedReason : null,
      ...(Array.isArray(entry.recentFingerprints) ? { recentFingerprints: entry.recentFingerprints.map((fp) => ({ ...fp })) } : {}),
    };
  }
  return out;
}

export function recordItemFingerprint(project, session, taskId, fingerprint, { maxEntries = 10, now = new Date() } = {}) {
  const nowIso = now.toISOString();
  const itemBudgets = { ...(session.itemBudgets || {}) };
  const current = itemBudgets[taskId] || {
    agentSteps: 0,
    failureCount: 0,
    countedFailureIds: [],
    startedAt: nowIso,
    elapsedMs: 0,
    stoppedReason: null,
  };
  const recent = [...(current.recentFingerprints || []), fingerprint].slice(-Math.max(maxEntries, 5));
  itemBudgets[taskId] = { ...current, recentFingerprints: recent };
  return writeRunSession(project, { ...session, itemBudgets, lastObservedAt: nowIso });
}

export function collectFailureRecordIdsByTask(project, change) {
  const root = attemptsRoot(project);
  const byTask = new Map();
  if (!fs.existsSync(root)) return byTask;
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    let attempt;
    try {
      attempt = JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
    } catch {
      continue;
    }
    if (attempt.change !== change || !attempt.taskId) continue;
    const red = attempt.evidence?.red;
    for (const record of attempt.evidence?.verification || []) {
      if (!isCountableVerificationFailure(record)) continue;
      if (recordMatchesRed(record, red)) continue;
      if (!byTask.has(attempt.taskId)) byTask.set(attempt.taskId, new Set());
      byTask.get(attempt.taskId).add(failureRecordId(attempt.id, record));
    }
  }
  return new Map([...byTask.entries()].map(([k, v]) => [k, [...v].sort()]));
}

export function ensureItemBudget(project, session, taskId, { now = new Date() } = {}) {
  const itemBudgets = { ...(session.itemBudgets || {}) };
  const existing = itemBudgets[taskId];
  const nowIso = now.toISOString();
  if (existing && existing.startedAt) {
    const startMs = Date.parse(existing.startedAt);
    const elapsedMs = Number.isFinite(startMs) ? Math.max(existing.elapsedMs || 0, Math.max(0, now.getTime() - startMs)) : (existing.elapsedMs || 0);
    if (elapsedMs === existing.elapsedMs) return session;
    itemBudgets[taskId] = { ...existing, elapsedMs };
    return writeRunSession(project, { ...session, itemBudgets, lastObservedAt: nowIso });
  }
  itemBudgets[taskId] = {
    agentSteps: existing?.agentSteps ?? 0,
    failureCount: existing?.failureCount ?? 0,
    countedFailureIds: existing?.countedFailureIds ? [...existing.countedFailureIds] : [],
    startedAt: nowIso,
    elapsedMs: existing?.elapsedMs ?? 0,
    stoppedReason: existing?.stoppedReason ?? null,
  };
  return writeRunSession(project, { ...session, itemBudgets, lastObservedAt: nowIso });
}

export function refreshItemFailures(project, session, taskId, { now = new Date() } = {}) {
  const baseline = new Set(session.baselineFailureIds || []);
  const byTask = collectFailureRecordIdsByTask(project, session.change);
  const taskIds = byTask.get(taskId) || [];
  const itemBudgets = { ...(session.itemBudgets || {}) };
  const current = itemBudgets[taskId] || {
    agentSteps: 0,
    failureCount: 0,
    countedFailureIds: [],
    startedAt: now.toISOString(),
    elapsedMs: 0,
    stoppedReason: null,
  };
  const counted = new Set(current.countedFailureIds || []);
  let changed = false;
  for (const id of taskIds) {
    if (baseline.has(id)) continue;
    if (!counted.has(id)) {
      counted.add(id);
      changed = true;
    }
  }
  if (!changed && counted.size === current.failureCount && itemBudgets[taskId]) {
    return session;
  }
  itemBudgets[taskId] = {
    ...current,
    failureCount: counted.size,
    countedFailureIds: [...counted].sort(),
  };
  return writeRunSession(project, {
    ...session,
    itemBudgets,
    lastObservedAt: now.toISOString(),
  });
}

export function recordItemAgentStep(project, session, taskId, fingerprint, { now = new Date() } = {}) {
  const nowIso = now.toISOString();
  const itemBudgets = { ...(session.itemBudgets || {}) };
  const current = itemBudgets[taskId] || {
    agentSteps: 0,
    failureCount: 0,
    countedFailureIds: [],
    startedAt: nowIso,
    elapsedMs: 0,
    stoppedReason: null,
  };
  const startMs = Date.parse(current.startedAt || nowIso);
  const elapsedMs = Number.isFinite(startMs) ? Math.max(current.elapsedMs || 0, Math.max(0, now.getTime() - startMs)) : (current.elapsedMs || 0);
  itemBudgets[taskId] = {
    ...current,
    agentSteps: current.agentSteps + 1,
    elapsedMs,
  };
  const nextSteps = session.agentSteps + 1;
  const candidate = {
    ...session,
    agentSteps: nextSteps,
    itemBudgets,
    lastRequestFingerprint: fingerprint,
    pendingStopCheck: null,
    lastObservedAt: nowIso,
  };
  const updated = writeRunSession(project, {
    ...candidate,
    checkpoint: buildCheckpoint(project, candidate, { trigger: 'request', now }),
  });
  ledger(project, 'run-agent-step', {
    change: session.change,
    runId: session.runId,
    taskId,
    agentSteps: nextSteps,
    itemAgentSteps: itemBudgets[taskId].agentSteps,
  });
  return updated;
}

export function markItemBudgetStopped(project, session, taskId, reason, { now = new Date() } = {}) {
  const nowIso = now.toISOString();
  const itemBudgets = { ...(session.itemBudgets || {}) };
  const current = itemBudgets[taskId] || {
    agentSteps: 0,
    failureCount: 0,
    countedFailureIds: [],
    startedAt: nowIso,
    elapsedMs: 0,
    stoppedReason: null,
  };
  const startMs = Date.parse(current.startedAt || nowIso);
  const elapsedMs = Number.isFinite(startMs) ? Math.max(current.elapsedMs || 0, Math.max(0, now.getTime() - startMs)) : (current.elapsedMs || 0);
  itemBudgets[taskId] = {
    ...current,
    elapsedMs,
    stoppedReason: reason,
  };
  return writeRunSession(project, {
    ...session,
    itemBudgets,
    lastObservedAt: nowIso,
  });
}

function resolveMaxTasksBudget(flagValue, configValue, fallback) {
  const raw = flagValue !== undefined && flagValue !== '' ? flagValue : configValue;
  if (raw === undefined || raw === '') return fallback;
  if (raw === null || raw === 'uncapped') return null;
  return resolveRequiredBudget(raw, undefined, fallback, 'max-tasks');
}

function resolveCliBudget(flagValue, configValue, fallback, label) {
  if (flagValue === undefined || flagValue === '') {
    return resolveRequiredBudget(undefined, configValue, fallback, label);
  }
  if (flagValue === true || flagValue === false) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive integer`);
  }
  return resolveRequiredBudget(flagValue, undefined, fallback, label);
}

function resolveRequiredBudget(explicit, configValue, fallback, label) {
  const raw = explicit !== undefined ? explicit : configValue;
  if (raw == null || raw === '') return fallback;
  if (raw === true || raw === false) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive integer`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive integer`);
  }
  return n;
}

function resolveOptionalTokenCeiling(flagValue, configValue, label) {
  const raw = flagValue !== undefined && flagValue !== '' ? flagValue : configValue;
  if (raw == null || raw === '') return undefined;
  if (raw === true || raw === false) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive integer`);
  }
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive integer`);
  }
  return n;
}

function resolveOptionalCostCeiling(flagValue, configValue, label) {
  const raw = flagValue !== undefined && flagValue !== '' ? flagValue : configValue;
  if (raw == null || raw === '') return undefined;
  if (raw === true || raw === false) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive number`);
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) {
    throw new InvalidBudgetError(`invalid-budget: ${label} must be a positive number`);
  }
  return n;
}

function requireString(session, key) {
  if (typeof session[key] !== 'string' || session[key].length === 0) {
    throw new ClassifiedError('invalid-session', `run session requires non-empty string ${key}`);
  }
}

function requireNonNegativeInteger(session, key) {
  if (!Number.isInteger(session[key]) || session[key] < 0) {
    throw new ClassifiedError('invalid-session', `run session requires non-negative integer ${key}`);
  }
}

function latestSessionForChange(project, change) {
  const dir = runsDir(project);
  if (!fs.existsSync(dir)) return null;
  let latest = null;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    let session;
    try {
      session = readRunSession(path.join(dir, name));
    } catch {
      continue;
    }
    if (session.change !== change) continue;
    if (!latest || session.startedAt > latest.startedAt) latest = session;
  }
  return latest;
}

export function readRecoveryRungsTried(project, change, taskId) {
  if (!project || !change || !taskId) return [];
  const session = latestSessionForChange(project, change);
  const list = session?.recoveryRungsTried?.[taskId];
  return Array.isArray(list) ? list.filter((x) => typeof x === 'string' && x.length > 0) : [];
}

export function recordRecoveryRung(project, { change, taskId, rungId }) {
  if (!change || !taskId || !rungId) {
    throw new ClassifiedError('invalid-usage', 'recordRecoveryRung requires change, taskId, and rungId');
  }
  const session = latestSessionForChange(project, change);
  if (!session) {
    throw new ClassifiedError('invalid-session', `no run session found for change ${change}`);
  }
  const map = session.recoveryRungsTried && typeof session.recoveryRungsTried === 'object'
    ? { ...session.recoveryRungsTried }
    : {};
  const prev = Array.isArray(map[taskId]) ? map[taskId].filter((x) => typeof x === 'string') : [];
  if (!prev.includes(rungId)) prev.push(rungId);
  map[taskId] = prev;
  writeRunSession(project, { ...session, recoveryRungsTried: map });
  return { runId: session.runId, change, taskId, rungId, rungsTried: prev };
}

export function clearRecoveryRungs(project, change, taskId) {
  if (!project || !change || !taskId) return false;
  const session = latestSessionForChange(project, change);
  if (!session?.recoveryRungsTried || !Object.hasOwn(session.recoveryRungsTried, taskId)) return false;
  const map = { ...session.recoveryRungsTried };
  delete map[taskId];
  writeRunSession(project, { ...session, recoveryRungsTried: map });
  return true;
}
