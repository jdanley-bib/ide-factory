import { ClassifiedError } from './blocked-error.mjs';
import { spawnSync } from 'node:child_process';

export const CHECKPOINT_TRIGGERS = new Set(['request', 'pause']);

const FINGERPRINT_KEYS = ['action', 'role', 'taskId', 'attemptId', 'attemptState', 'workItemStatus'];

function gitOutput(project, args) {
  try {
    const result = spawnSync('git', args, {
      cwd: project,
      encoding: 'utf8',
      shell: false,
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (result.status !== 0) return null;
    const text = String(result.stdout || '').trim();
    return text.length > 0 ? text : null;
  } catch {
    return null;
  }
}

function copyFingerprint(fingerprint) {
  if (!fingerprint || typeof fingerprint !== 'object') return null;
  const copy = {};
  for (const key of FINGERPRINT_KEYS) {
    if (typeof fingerprint[key] === 'string') copy[key] = fingerprint[key];
  }
  return Object.keys(copy).length > 0 ? copy : null;
}

/**
 * The checkpoint of a run session: ids, role, counters, and the git branch and commit.
 * It never holds notes, check output, file contents, or environment values.
 *
 * @param {string} project
 * @param {object} session
 * @param {{ trigger: 'request'|'pause', fingerprint?: object|null, agentSteps?: number, now?: Date }} options
 */
export function buildCheckpoint(project, session, {
  trigger,
  fingerprint = session.lastRequestFingerprint,
  agentSteps = session.agentSteps,
  now = new Date(),
} = {}) {
  if (!CHECKPOINT_TRIGGERS.has(trigger)) throw new ClassifiedError('unexpected-failure', `unknown checkpoint trigger: ${trigger}`);
  const copy = copyFingerprint(fingerprint);
  const branch = gitOutput(project, ['rev-parse', '--abbrev-ref', 'HEAD']);
  const commit = gitOutput(project, ['rev-parse', 'HEAD']);
  return {
    writtenAt: now.toISOString(),
    trigger,
    change: session.change,
    taskId: copy?.taskId ?? null,
    attemptId: copy?.attemptId ?? null,
    attemptState: copy?.attemptState ?? null,
    role: copy?.role ?? null,
    fingerprint: copy,
    agentSteps,
    completedTasks: session.completedTasks,
    failureCount: session.failureCount,
    ...(branch ? { branch } : {}),
    ...(commit ? { commit } : {}),
  };
}

function stringOrNull(value) {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function countOrZero(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

/**
 * Read a stored checkpoint back through the same allowlist. An unreadable checkpoint is
 * dropped rather than failing the session, because a checkpoint is a hint (design D9).
 *
 * @param {unknown} value
 * @returns {object|null}
 */
export function normalizeCheckpoint(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!CHECKPOINT_TRIGGERS.has(value.trigger)) return null;
  if (typeof value.writtenAt !== 'string' || typeof value.change !== 'string') return null;
  return {
    writtenAt: value.writtenAt,
    trigger: value.trigger,
    change: value.change,
    taskId: stringOrNull(value.taskId),
    attemptId: stringOrNull(value.attemptId),
    attemptState: stringOrNull(value.attemptState),
    role: stringOrNull(value.role),
    fingerprint: copyFingerprint(value.fingerprint),
    agentSteps: countOrZero(value.agentSteps),
    completedTasks: countOrZero(value.completedTasks),
    failureCount: countOrZero(value.failureCount),
    ...(stringOrNull(value.branch) ? { branch: value.branch } : {}),
    ...(stringOrNull(value.commit) ? { commit: value.commit } : {}),
  };
}

/** Plain-language difference between a checkpoint request and the live request, or null. */
export function describeDrift(checkpoint, liveFingerprint) {
  const before = checkpoint?.fingerprint;
  if (!before || !liveFingerprint) return null;
  const changed = FINGERPRINT_KEYS.filter((key) => before[key] !== liveFingerprint[key]);
  if (changed.length === 0) return null;
  const label = (fp) => `${fp.taskId ?? '?'} ${fp.attemptState ?? '?'} (${fp.role ?? '?'})`;
  return `${label(before)} -> ${label(liveFingerprint)}`;
}
