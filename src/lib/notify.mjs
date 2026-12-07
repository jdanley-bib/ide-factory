import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { appendControlEvent, readControlEvents } from './event-log.mjs';
import { readText } from './layout.mjs';

export const NOTIFY_TRIGGERS = ['blocked', 'reminder'];
export const HOOK_KINDS = ['command', 'webhook'];
export const NOTIFY_FAILURE_CODES = ['timeout', 'exit-nonzero', 'spawn-failed', 'http-error', 'url-env-missing', 'url-refused'];
export const MAX_HOOKS = 8;
export const DEFAULT_REMINDER_WINDOW_MINUTES = 120;
export const DEFAULT_TIMEOUT_SECONDS = 5;
export const PAYLOAD_SCHEMA_VERSION = 1;

const HOOK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HOOK_FIELDS = { command: ['id', 'kind', 'on', 'argv'], webhook: ['id', 'kind', 'on', 'urlEnv'] };
const NOTIFY_FIELDS = ['hooks', 'reminderWindowMinutes', 'timeoutSeconds'];
const PLACEHOLDERS = ['change', 'task', 'invariant', 'command', 'event'];
const SENDER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'notify-webhook-sender.mjs');
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function integerIn(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

/** Problems with one hook, each phrased for doctor. An empty list means the hook is usable. */
export function hookErrors(hook, index = 0) {
  const label = isPlainObject(hook) && typeof hook.id === 'string' ? `hook ${hook.id}` : `hook #${index + 1}`;
  if (!isPlainObject(hook)) return [`config.json notify ${label} must be an object`];
  const errors = [];
  if (typeof hook.id !== 'string' || !HOOK_ID.test(hook.id)) {
    errors.push(`config.json notify ${label} id must be 1 to 32 characters from letters, digits, ".", "_", and "-"`);
  }
  if (!HOOK_KINDS.includes(hook.kind)) {
    errors.push(`config.json notify ${label} kind must be one of ${HOOK_KINDS.join(', ')}`);
    return errors;
  }
  if (Object.hasOwn(hook, 'url')) {
    errors.push(`config.json notify ${label} must not hold a url; name an environment variable in urlEnv`);
  }
  for (const key of Object.keys(hook)) {
    if (key !== 'url' && !HOOK_FIELDS[hook.kind].includes(key)) errors.push(`config.json notify ${label} has unknown field ${key}`);
  }
  if (hook.on !== undefined && (!Array.isArray(hook.on) || hook.on.length === 0 || hook.on.some((entry) => !NOTIFY_TRIGGERS.includes(entry)))) {
    errors.push(`config.json notify ${label} on must list one or more of ${NOTIFY_TRIGGERS.join(', ')}`);
  }
  if (hook.kind === 'command') {
    if (!Array.isArray(hook.argv) || hook.argv.length === 0 || hook.argv.some((part) => typeof part !== 'string' || part.length === 0)) {
      errors.push(`config.json notify ${label} argv must be a non-empty array of non-empty strings`);
    }
  } else if (typeof hook.urlEnv !== 'string' || !ENV_NAME.test(hook.urlEnv)) {
    errors.push(`config.json notify ${label} urlEnv must name an environment variable`);
  }
  return errors;
}

/** Problems with a whole `notify` setting. Absent settings have none. */
export function notifyConfigErrors(notify) {
  if (notify === undefined) return [];
  if (!isPlainObject(notify)) return ['config.json notify must be an object'];
  const errors = [];
  for (const key of Object.keys(notify)) {
    if (!NOTIFY_FIELDS.includes(key)) errors.push(`config.json notify has unknown field ${key}`);
  }
  if (notify.reminderWindowMinutes !== undefined && !integerIn(notify.reminderWindowMinutes, 5, 1440)) {
    errors.push('config.json notify reminderWindowMinutes must be an integer from 5 to 1440');
  }
  if (notify.timeoutSeconds !== undefined && !integerIn(notify.timeoutSeconds, 1, 60)) {
    errors.push('config.json notify timeoutSeconds must be an integer from 1 to 60');
  }
  if (notify.hooks === undefined) return errors;
  if (!Array.isArray(notify.hooks)) {
    errors.push('config.json notify hooks must be an array');
    return errors;
  }
  if (notify.hooks.length > MAX_HOOKS) errors.push(`config.json notify hooks holds at most ${MAX_HOOKS} hooks`);
  const seen = new Set();
  notify.hooks.forEach((hook, index) => {
    errors.push(...hookErrors(hook, index));
    if (isPlainObject(hook) && typeof hook.id === 'string') {
      if (seen.has(hook.id)) errors.push(`config.json notify hook ${hook.id} is listed more than once`);
      seen.add(hook.id);
    }
  });
  return errors;
}

/**
 * The usable settings. An unreadable file, a missing `notify`, or an invalid hook yields no hook
 * for that entry; doctor reports the problem. Reading never throws.
 *
 * @returns {{ hooks: object[], reminderWindowMinutes: number, timeoutSeconds: number }}
 */
export function readNotifyConfig(project) {
  const empty = { hooks: [], reminderWindowMinutes: DEFAULT_REMINDER_WINDOW_MINUTES, timeoutSeconds: DEFAULT_TIMEOUT_SECONDS };
  let notify;
  try {
    const file = path.join(project, '.factory', 'config.json');
    if (!fs.existsSync(file)) return empty;
    notify = JSON.parse(readText(file)).notify;
  } catch {
    return empty;
  }
  if (!isPlainObject(notify)) return empty;
  const seen = new Set();
  const hooks = [];
  for (const hook of Array.isArray(notify.hooks) ? notify.hooks.slice(0, MAX_HOOKS) : []) {
    if (hookErrors(hook).length > 0 || seen.has(hook.id)) continue;
    seen.add(hook.id);
    hooks.push({ ...hook, on: hook.on ? [...hook.on] : [...NOTIFY_TRIGGERS] });
  }
  return {
    hooks,
    reminderWindowMinutes: integerIn(notify.reminderWindowMinutes, 5, 1440) ? notify.reminderWindowMinutes : DEFAULT_REMINDER_WINDOW_MINUTES,
    timeoutSeconds: integerIn(notify.timeoutSeconds, 1, 60) ? notify.timeoutSeconds : DEFAULT_TIMEOUT_SECONDS,
  };
}

/**
 * The payload a hook receives. Only these fields are ever copied, so no note, finding, message,
 * path, or evidence can reach a hook.
 */
export function buildPayload(fields) {
  const payload = { schemaVersion: PAYLOAD_SCHEMA_VERSION };
  for (const key of ['event', 'time', 'change', 'task', 'attemptId', 'invariant', 'actor', 'level', 'command', 'approvalId', 'action', 'expiry', 'minutesLeft']) {
    if (fields[key] !== undefined && fields[key] !== null) payload[key] = fields[key];
  }
  return payload;
}

function substitute(part, payload) {
  let text = part;
  for (const name of PLACEHOLDERS) text = text.split(`{${name}}`).join(String(payload[name] ?? ''));
  return text;
}

function runCommandHook(project, hook, payload, timeoutMs) {
  const argv = hook.argv.map((part) => substitute(part, payload));
  const result = spawnSync(argv[0], argv.slice(1), {
    cwd: project,
    input: JSON.stringify(payload),
    timeout: timeoutMs,
    shell: false,
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
  });
  if (result.error) return { ok: false, code: result.error.code === 'ETIMEDOUT' ? 'timeout' : 'spawn-failed' };
  if (result.signal) return { ok: false, code: 'timeout' };
  return result.status === 0 ? { ok: true } : { ok: false, code: 'exit-nonzero' };
}

function webhookUrl(hook, env) {
  const value = env[hook.urlEnv];
  if (typeof value !== 'string' || value.length === 0) return { code: 'url-env-missing' };
  let url;
  try {
    url = new URL(value);
  } catch {
    return { code: 'url-refused' };
  }
  if (url.protocol === 'https:') return { url: url.href };
  if (url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)) return { url: url.href };
  return { code: 'url-refused' };
}

function runWebhookHook(hook, payload, timeoutMs, env) {
  const target = webhookUrl(hook, env);
  if (target.code) return { ok: false, code: target.code };
  const result = spawnSync(process.execPath, [SENDER], {
    input: JSON.stringify(payload),
    timeout: timeoutMs,
    shell: false,
    stdio: ['pipe', 'ignore', 'ignore'],
    windowsHide: true,
    env: { PATH: env.PATH ?? '', IDEFACTORY_NOTIFY_URL: target.url, IDEFACTORY_NOTIFY_TIMEOUT_MS: String(timeoutMs) },
  });
  if (result.error) return { ok: false, code: result.error.code === 'ETIMEDOUT' ? 'timeout' : 'spawn-failed' };
  if (result.signal) return { ok: false, code: 'timeout' };
  return result.status === 0 ? { ok: true } : { ok: false, code: result.status === 4 ? 'timeout' : 'http-error' };
}

/** Run one hook and write one `notification.sent` or `notification.failed` event. Never throws. */
export function runHook(project, hook, payload, { trigger, timeoutSeconds = DEFAULT_TIMEOUT_SECONDS, env = process.env } = {}) {
  let outcome;
  try {
    const timeoutMs = timeoutSeconds * 1000;
    outcome = hook.kind === 'command' ? runCommandHook(project, hook, payload, timeoutMs) : runWebhookHook(hook, payload, timeoutMs, env);
  } catch {
    outcome = { ok: false, code: 'spawn-failed' };
  }
  appendControlEvent(project, {
    type: outcome.ok ? 'notification.sent' : 'notification.failed',
    time: new Date().toISOString(),
    hookId: hook.id,
    trigger,
    ...(payload.change ? { change: payload.change } : {}),
    ...(payload.task ? { task: payload.task } : {}),
    ...(payload.invariant ? { invariant: payload.invariant } : {}),
    ...(payload.approvalId ? { approvalId: payload.approvalId } : {}),
    ...(outcome.ok ? {} : { code: outcome.code }),
  });
  return outcome;
}

/** The command a person runs to resolve a stop: the first usable option that a person owns. */
export function resolvingCommand(report) {
  const option = report?.recovery?.options?.find((entry) => entry.supported && entry.command && entry.actor === 'human');
  return option?.command ?? null;
}

/**
 * Run every hook that listens for `blocked` once for a newly recorded stop with level `human`.
 * Never throws and never changes the stop.
 */
export function notifyBlocked(project, report, time = new Date().toISOString(), env = process.env) {
  try {
    if (!report || report.level !== 'human') return [];
    const config = readNotifyConfig(project);
    const hooks = config.hooks.filter((hook) => hook.on.includes('blocked'));
    if (hooks.length === 0) return [];
    const payload = buildPayload({
      event: 'blocked',
      time,
      change: report.change,
      task: report.task,
      attemptId: report.attemptId,
      invariant: report.invariant?.code,
      actor: report.actor,
      level: report.level,
      command: resolvingCommand(report),
    });
    return hooks.map((hook) => ({ hook: hook.id, ...runHook(project, hook, payload, { trigger: 'blocked', timeoutSeconds: config.timeoutSeconds, env }) }));
  } catch {
    return [];
  }
}

function alreadyReminded(project) {
  const done = new Set();
  for (const event of readControlEvents(project)) {
    if ((event.type === 'notification.sent' || event.type === 'notification.failed') && event.trigger === 'reminder' && event.approvalId && event.hookId) {
      done.add(`${event.approvalId}\n${event.hookId}`);
    }
  }
  return done;
}

/**
 * Send one reminder per approval and hook for each expiring approval inside the window. An
 * approval and hook that already has a reminder event, sent or failed, is skipped.
 *
 * @param {string} project
 * @param {{ id: string, change: string, task?: string, action: string, expiry: string, standing: boolean, secondsLeft: number }[]} expiring
 */
export function notifyReminders(project, expiring, { now = Date.now(), env = process.env } = {}) {
  const config = readNotifyConfig(project);
  const hooks = config.hooks.filter((hook) => hook.on.includes('reminder'));
  const sent = [];
  if (hooks.length === 0) return sent;
  const done = alreadyReminded(project);
  const windowSeconds = config.reminderWindowMinutes * 60;
  for (const approval of expiring) {
    if (approval.standing || approval.secondsLeft > windowSeconds) continue;
    const payload = buildPayload({
      event: 'reminder',
      time: new Date(now).toISOString(),
      change: approval.change,
      task: approval.task,
      approvalId: approval.id,
      action: approval.action,
      expiry: approval.expiry,
      minutesLeft: Math.max(0, Math.floor(approval.secondsLeft / 60)),
      actor: 'human',
      level: 'human',
      command: `idefactory approve <id> --note "<why>" --change ${approval.change} --task ${approval.task} --action ${approval.action} --approver <id> --expiry <iso>`,
    });
    for (const hook of hooks) {
      const key = `${approval.id}\n${hook.id}`;
      if (done.has(key)) continue;
      done.add(key);
      sent.push({ hook: hook.id, approvalId: approval.id, ...runHook(project, hook, payload, { trigger: 'reminder', timeoutSeconds: config.timeoutSeconds, env }) });
    }
  }
  return sent;
}
