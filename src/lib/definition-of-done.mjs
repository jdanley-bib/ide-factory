import fs from 'node:fs';
import path from 'node:path';
import { attemptPath, getAttempt } from './attempt.mjs';
import { ClassifiedError, haltError } from './blocked-error.mjs';
import { appendControlEvent } from './event-log.mjs';
import { assertIdentity } from './identity.mjs';
import { halted, ledger, readText, writeText } from './layout.mjs';
import {
  acceptHumanCommand,
  acceptOutcomeCommand,
  evaluateOutcomeAcceptanceRecords,
} from './po-acceptance.mjs';
import { TIER_ORDER, normalizeTier, resolveEffectiveTier } from './risk-tiers.mjs';
import { getWorkItem } from './work.mjs';

export const DEFINITION_OF_DONE_SCHEMA_VERSION = 1;

export const DERIVED_SOURCES = Object.freeze(['po-acceptance', 'path', 'change-archived']);
export const ITEM_KINDS = Object.freeze(['manual', 'derived']);
export const ITEM_WHEN = Object.freeze(['complete', 'after-complete']);

const FILE_LABEL = '.factory/definition-of-done.json';

export function definitionOfDonePath(project) {
  return path.join(project, '.factory', 'definition-of-done.json');
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSafeProjectRelativePath(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  if (path.isAbsolute(value) || value.startsWith('/') || value.startsWith('\\')) return false;
  if (/^[A-Za-z]:[\\/]/.test(value)) return false;
  return value.split(/[\\/]/).every((segment) => segment !== '..');
}

/**
 * Load and validate `.factory/definition-of-done.json`, mirroring
 * `readTiersConfig`: an absent file is not an error (no items are declared),
 * a present but invalid file fails closed with an error naming the file and,
 * where applicable, the tier and item.
 */
export function readDefinitionOfDoneConfig(project) {
  const file = definitionOfDonePath(project);
  if (!fs.existsSync(file)) return { exists: false, config: null, error: null };
  let parsed;
  try {
    parsed = JSON.parse(readText(file));
  } catch {
    return { exists: true, config: null, error: `invalid JSON in ${FILE_LABEL}` };
  }
  if (!isPlainObject(parsed)) {
    return { exists: true, config: null, error: `${FILE_LABEL} must be a JSON object` };
  }
  if (parsed.schemaVersion !== DEFINITION_OF_DONE_SCHEMA_VERSION) {
    return {
      exists: true,
      config: null,
      error: `unsupported schemaVersion ${JSON.stringify(parsed.schemaVersion ?? null)} in ${FILE_LABEL} (expected ${DEFINITION_OF_DONE_SCHEMA_VERSION})`,
    };
  }
  if (!isPlainObject(parsed.tiers)) {
    return { exists: true, config: null, error: `${FILE_LABEL} must define a tiers object` };
  }
  const tiers = {};
  for (const [tierId, entry] of Object.entries(parsed.tiers)) {
    if (!TIER_ORDER.includes(tierId)) {
      return { exists: true, config: null, error: `unknown tier id "${tierId}" in ${FILE_LABEL}` };
    }
    if (!isPlainObject(entry)) {
      return { exists: true, config: null, error: `tier "${tierId}" in ${FILE_LABEL} must be an object` };
    }
    if (!Array.isArray(entry.items)) {
      return { exists: true, config: null, error: `tier "${tierId}" in ${FILE_LABEL} must define an items array` };
    }
    const seen = new Set();
    const items = [];
    for (const raw of entry.items) {
      if (!isPlainObject(raw)) {
        return { exists: true, config: null, error: `tier "${tierId}" in ${FILE_LABEL} must define items as objects` };
      }
      const id = typeof raw.id === 'string' ? raw.id.trim() : '';
      if (!id) {
        return { exists: true, config: null, error: `tier "${tierId}" in ${FILE_LABEL} must define items with a non-empty id` };
      }
      if (seen.has(id)) {
        return { exists: true, config: null, error: `duplicate definition-of-done item "${id}" for tier "${tierId}" in ${FILE_LABEL}` };
      }
      seen.add(id);
      if (!ITEM_KINDS.includes(raw.kind)) {
        return {
          exists: true,
          config: null,
          error: `item "${id}" for tier "${tierId}" in ${FILE_LABEL} must define kind "manual" or "derived"`,
        };
      }
      const when = raw.when === undefined ? 'complete' : raw.when;
      if (!ITEM_WHEN.includes(when)) {
        return {
          exists: true,
          config: null,
          error: `item "${id}" for tier "${tierId}" in ${FILE_LABEL} has unknown when ${JSON.stringify(raw.when)} (expected "complete" or "after-complete")`,
        };
      }
      if (raw.path !== undefined && !isSafeProjectRelativePath(raw.path)) {
        return {
          exists: true,
          config: null,
          error: `item "${id}" for tier "${tierId}" in ${FILE_LABEL} must define a project-relative path with no ".." segment`,
        };
      }
      let source;
      if (raw.kind === 'derived') {
        if (!DERIVED_SOURCES.includes(raw.source)) {
          return {
            exists: true,
            config: null,
            error: `item "${id}" for tier "${tierId}" in ${FILE_LABEL} has unknown derived source ${JSON.stringify(raw.source ?? null)} (expected one of ${DERIVED_SOURCES.join(', ')})`,
          };
        }
        source = raw.source;
        if (source === 'path' && (typeof raw.path !== 'string' || !raw.path.trim())) {
          return {
            exists: true,
            config: null,
            error: `item "${id}" for tier "${tierId}" in ${FILE_LABEL} must define a project-relative path for source "path"`,
          };
        }
      } else if (typeof raw.source === 'string' && raw.source) {
        source = raw.source;
      }
      items.push({
        id,
        kind: raw.kind,
        ...(source ? { source } : {}),
        ...(typeof raw.path === 'string' && raw.path.trim() ? { path: raw.path } : {}),
        when,
      });
    }
    tiers[tierId] = { items };
  }
  return { exists: true, config: { schemaVersion: DEFINITION_OF_DONE_SCHEMA_VERSION, tiers }, error: null };
}

/**
 * The tier whose declared items judge a work item. `resolveEffectiveTier`
 * returns no tier of its own when `.factory/tiers.json` is absent, so fall
 * back to the item's declared tier and finally to the `T1` classifier default.
 */
export function resolveDoneTier(project, item) {
  const effective = resolveEffectiveTier(project, item).effectiveTier;
  if (effective) return effective;
  return normalizeTier(item?.factory?.tier)
    || normalizeTier(item?.factory?.slice?.riskTier)
    || 'T1';
}

export function itemsForTier(config, tierId) {
  if (!config) return [];
  const entry = config.tiers?.[tierId];
  return Array.isArray(entry?.items) ? entry.items : [];
}

export function confirmations(attempt) {
  return Array.isArray(attempt?.evidence?.definitionOfDone) ? attempt.evidence.definitionOfDone : [];
}

export function isChangeArchived(project, change) {
  if (!change) return false;
  const archiveDir = path.join(project, 'openspec', 'changes', 'archive');
  if (!fs.existsSync(archiveDir)) return false;
  return fs.readdirSync(archiveDir, { withFileTypes: true }).some(
    (entry) => entry.isDirectory() && (entry.name === change || entry.name.endsWith(`-${change}`)),
  );
}

function manualHint(attempt, entry) {
  const attemptId = attempt?.id ?? '<attemptId>';
  return `record it with: idefactory confirm-done ${attemptId} --item ${entry.id} --by <id> --value "<text>"`;
}

function derivedHint(project, workItem, attempt, entry, change) {
  const attemptId = attempt?.id ?? '<attemptId>';
  if (entry.source === 'path') {
    return `the declared path ${entry.path} must exist in the project`;
  }
  if (entry.source === 'change-archived') {
    const changeId = workItem?.change ?? change ?? attempt?.change ?? '<change>';
    return `archive the change under openspec/changes/archive/ (idefactory archive ${changeId} after review requirements are satisfied)`;
  }
  return `record the PO verdict with: ${acceptOutcomeCommand(attemptId)}`;
}

function checkItem(project, workItem, attempt, entry, change) {
  if (entry.kind === 'manual') {
    const satisfied = Boolean(attempt)
      && confirmations(attempt).some((record) => record && record.item === entry.id);
    return { satisfied, hint: manualHint(attempt, entry) };
  }
  if (entry.source === 'path') {
    const satisfied = typeof entry.path === 'string'
      && fs.existsSync(path.join(project, entry.path));
    return { satisfied, hint: derivedHint(project, workItem, attempt, entry, change) };
  }
  if (entry.source === 'change-archived') {
    const satisfied = isChangeArchived(project, workItem?.change ?? change ?? attempt?.change);
    return { satisfied, hint: derivedHint(project, workItem, attempt, entry, change) };
  }
  // source: po-acceptance — the same record reads and staleness as the
  // outcome gate, without its tier-enabled check.
  if (!attempt || !workItem) {
    return { satisfied: false, hint: derivedHint(project, workItem, attempt, entry, change) };
  }
  const outcome = evaluateOutcomeAcceptanceRecords(project, workItem, attempt);
  if (outcome.satisfied) return { satisfied: true, hint: '' };
  if (outcome.state === 'human-missing') {
    return { satisfied: false, hint: `record the human PO acceptance with: ${acceptHumanCommand(attempt.id)}` };
  }
  if (outcome.state === 'stale') {
    return {
      satisfied: false,
      hint: `re-record the demo and re-judge the outcome with: ${acceptOutcomeCommand(attempt.id)}`,
    };
  }
  return { satisfied: false, hint: derivedHint(project, workItem, attempt, entry, change) };
}

/**
 * Evaluate every declared item for a work item's effective tier against the
 * attempt and repo state. Returns the full missing list; `allowed` is false
 * only when a `complete`-time item is missing, so `after-complete` items
 * never block completion. Throws classified when the config is invalid.
 */
export function evaluateDefinitionOfDone(project, { item, change, attempt } = {}) {
  const loaded = readDefinitionOfDoneConfig(project);
  if (loaded.error) {
    throw new ClassifiedError('definition-of-done-invalid', loaded.error);
  }
  if (!loaded.exists) {
    return { exists: false, tier: null, allowed: true, missing: [] };
  }
  const workItem = item ?? (attempt ? getWorkItem(project, attempt.change, attempt.taskId) : null);
  const tier = resolveDoneTier(project, workItem);
  const missing = [];
  for (const entry of itemsForTier(loaded.config, tier)) {
    const { satisfied, hint } = checkItem(project, workItem, attempt, entry, change ?? workItem?.change);
    if (!satisfied) missing.push({ ...entry, hint });
  }
  return {
    exists: true,
    tier,
    allowed: !missing.some((entry) => entry.when === 'complete'),
    missing,
  };
}

/**
 * Append a manual-item confirmation to the attempt. Refuses — writing
 * nothing — an undeclared item, a derived item, a missing value, or the
 * implementer's own identity.
 */
export function recordConfirmation(project, attemptId, {
  item,
  by,
  value,
  note = '',
} = {}) {
  if (halted(project)) throw haltError();
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Unknown attempt: ${attemptId}`);
  const byId = assertIdentity(by, '--by');
  if (attempt.implementerId && byId === attempt.implementerId) {
    throw new ClassifiedError('identity-conflict', 'confirmer identity (--by) must differ from the implementer');
  }
  const valueText = typeof value === 'string' ? value.trim() : '';
  if (!valueText) {
    throw new ClassifiedError(
      'done-confirmation-invalid',
      '--value "<text>" is required: record what was recorded (for example the metric name and baseline, flag name, tracker reference, or release-note path)',
    );
  }
  const itemId = typeof item === 'string' ? item.trim() : '';
  if (!itemId) {
    throw new ClassifiedError(
      'done-confirmation-invalid',
      '--item <id> is required and must name a manual definition-of-done item declared for the tier',
    );
  }
  const loaded = readDefinitionOfDoneConfig(project);
  if (loaded.error) {
    throw new ClassifiedError('definition-of-done-invalid', loaded.error);
  }
  const workItem = getWorkItem(project, attempt.change, attempt.taskId);
  if (!workItem) {
    throw new ClassifiedError('work-item-not-found', `Work item not found: ${attempt.change}/${attempt.taskId}`);
  }
  const tier = resolveDoneTier(project, workItem);
  const items = loaded.exists ? itemsForTier(loaded.config, tier) : [];
  const entry = items.find((candidate) => candidate.id === itemId);
  if (!entry) {
    const declared = items.map((candidate) => candidate.id).join(', ') || 'none';
    throw new ClassifiedError(
      'done-item-unknown',
      loaded.exists
        ? `definition-of-done item "${itemId}" is not declared for tier ${tier} (declared items: ${declared}); declare it in ${FILE_LABEL} first`
        : `${FILE_LABEL} is absent, so no definition-of-done items are declared; declare "${itemId}" there first`,
    );
  }
  if (entry.kind === 'derived') {
    throw new ClassifiedError(
      'done-item-derived',
      `definition-of-done item "${itemId}" for tier ${tier} is derived (${entry.source}); derived items are evaluated by the CLI and cannot be confirmed manually`,
    );
  }
  const at = new Date().toISOString();
  const noteText = typeof note === 'string' ? note.trim() : '';
  const record = {
    item: itemId,
    by: byId,
    value: valueText,
    ...(noteText ? { note: noteText } : {}),
    time: at,
  };
  attempt.evidence = attempt.evidence && typeof attempt.evidence === 'object' ? attempt.evidence : {};
  attempt.evidence.definitionOfDone = [...confirmations(attempt), record];
  attempt.updatedAt = at;
  writeText(attemptPath(project, attemptId), `${JSON.stringify(attempt, null, 2)}\n`);
  ledger(project, 'done-confirmed', { attemptId: attempt.id, item: itemId, by: byId });
  appendControlEvent(project, {
    type: 'done.confirmed',
    time: at,
    attemptId: attempt.id,
    change: attempt.change,
    task: attempt.taskId,
    item: itemId,
    by: byId,
  });
  return { attempt, record };
}
