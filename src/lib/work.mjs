import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { writeText, factoryPath } from './layout.mjs';

const STATUSES = new Set(['todo', 'in_progress', 'done', 'blocked', 'parked']);

export function workRoot(project) {
  return factoryPath(project, 'work');
}

export function workItemsDir(project) {
  return factoryPath(project, 'work', 'items');
}

export function workIndexPath(project) {
  return factoryPath(project, 'work', 'index.json');
}

export function itemPath(project, change, id) {
  return path.join(workItemsDir(project), `${change}--${id}.json`);
}

export function ensureWorkDirs(project) {
  fs.mkdirSync(workItemsDir(project), { recursive: true });
  const indexPath = workIndexPath(project);
  if (!fs.existsSync(indexPath)) {
    writeText(indexPath, JSON.stringify({ version: 1, items: [] }, null, 2));
  }
}

export function listWorkItems(project, change) {
  ensureWorkDirs(project);
  const dir = workItemsDir(project);
  if (!fs.existsSync(dir)) return [];
  const prefix = change ? `${change}--` : '';
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json') && (!change || name.startsWith(prefix)))
    .map((name) => readWorkItemFile(path.join(dir, name)))
    .filter(Boolean)
    .sort(compareWorkItems);
}

/** Dotted OpenSpec task ids (1.2, 10.1) sort numerically, not lexicographically. */
export function compareTaskIds(a, b) {
  const left = String(a ?? '').split('.');
  const right = String(b ?? '').split('.');
  const len = Math.max(left.length, right.length);
  for (let i = 0; i < len; i += 1) {
    const lPart = left[i] ?? '';
    const rPart = right[i] ?? '';
    const lNum = Number(lPart);
    const rNum = Number(rPart);
    const lIsNum = lPart !== '' && Number.isFinite(lNum);
    const rIsNum = rPart !== '' && Number.isFinite(rNum);
    if (lIsNum && rIsNum) {
      if (lNum !== rNum) return lNum - rNum;
      continue;
    }
    const cmp = lPart.localeCompare(rPart, undefined, { numeric: true });
    if (cmp !== 0) return cmp;
  }
  return 0;
}

function compareWorkItems(a, b) {
  const changeCmp = String(a.change ?? '').localeCompare(String(b.change ?? ''));
  if (changeCmp !== 0) return changeCmp;
  return compareTaskIds(a.id, b.id);
}

export function getWorkItem(project, change, id) {
  const file = itemPath(project, change, id);
  if (!fs.existsSync(file)) return null;
  return readWorkItemFile(file);
}

export function upsertWorkItem(project, item) {
  ensureWorkDirs(project);
  if (!item?.change || !item?.id) throw new ClassifiedError('unexpected-failure', 'Work item requires change and id');
  const status = normalizeStatus(item.status || 'todo');
  const next = {
    ...item,
    status,
    dependencies: Array.isArray(item.dependencies) ? item.dependencies : [],
    acceptanceCriteria: Array.isArray(item.acceptanceCriteria) ? item.acceptanceCriteria : [],
    factory: item.factory || {},
    updatedAt: new Date().toISOString(),
  };
  writeText(itemPath(project, next.change, next.id), JSON.stringify(next, null, 2));
  refreshIndex(project);
  return next;
}

export function updateWorkItem(project, change, id, patch) {
  const current = getWorkItem(project, change, id);
  if (!current) throw new ClassifiedError('work-item-not-found', `Work item not found: ${change}/${id}`);
  return upsertWorkItem(project, { ...current, ...patch, change, id });
}

/**
 * A held item is a work item a reconciliation deferred or dropped. It is stored as blocked with a
 * hold marker, so builds that predate holds also treat it as not ready.
 */
export function isHeld(item) {
  const kind = item?.hold?.kind;
  return kind === 'deferred' || kind === 'dropped';
}

export function describeHold(item) {
  if (!isHeld(item)) return '';
  const record = item.hold.decisionRecord ? ` by reconciliation ${item.hold.decisionRecord}` : '';
  return `${item.hold.kind}${record}`;
}

export function removeWorkItemFile(project, change, id) {
  const file = itemPath(project, change, id);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  refreshIndex(project);
}

export function isReady(project, item, allItems) {
  if (!item || isHeld(item) || normalizeStatus(item.status) !== 'todo') return false;
  const deps = item.dependencies || [];
  if (!deps.length) return true;
  const siblings = allItems || listWorkItems(project, item.change);
  return deps.every((depId) => {
    const dep = siblings.find((entry) => entry.id === depId);
    return dep && !isHeld(dep) && normalizeStatus(dep.status) === 'done';
  });
}

export function unfinishedDependentsMap(items) {
  const counts = new Map();
  for (const item of items) {
    if (isHeld(item) || normalizeStatus(item.status) === 'done') continue;
    for (const depId of item.dependencies || []) {
      const key = `${item.change}::${depId}`;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  return counts;
}

export function compareReadyItems(a, b, dependentCounts) {
  const aPriority = a?.slice?.priority;
  const bPriority = b?.slice?.priority;
  const aHas = typeof aPriority === 'number' && Number.isFinite(aPriority);
  const bHas = typeof bPriority === 'number' && Number.isFinite(bPriority);
  if (aHas && !bHas) return -1;
  if (!aHas && bHas) return 1;
  if (aHas && bHas && aPriority !== bPriority) return bPriority - aPriority;

  const aDeps = dependentCounts?.get(`${a.change}::${a.id}`) ?? 0;
  const bDeps = dependentCounts?.get(`${b.change}::${b.id}`) ?? 0;
  if (aDeps !== bDeps) return bDeps - aDeps;

  return compareWorkItems(a, b);
}

export function listReadyItems(project, change) {
  const items = listWorkItems(project, change);
  const byChange = new Map();
  for (const item of items) {
    if (!byChange.has(item.change)) byChange.set(item.change, []);
    byChange.get(item.change).push(item);
  }
  const dependentCounts = unfinishedDependentsMap(items);
  return items
    .filter((item) => isReady(project, item, byChange.get(item.change)))
    .sort((a, b) => compareReadyItems(a, b, dependentCounts));
}

export function selectReady(project, change) {
  return listReadyItems(project, change)[0] || null;
}

/** Dependency ids of an item that are missing, held, or not done. */
function unfinishedDependencies(item, siblings) {
  return (item.dependencies || []).filter((depId) => {
    const dep = siblings.find((entry) => entry.id === depId);
    return !dep || isHeld(dep) || normalizeStatus(dep.status) !== 'done';
  });
}

/**
 * Highest-priority ready item across changes, using the same ordering as selectReady.
 */
export function selectReadyAcrossChanges(project) {
  return listReadyItems(project)[0] || null;
}

/**
 * To Do items that are not held but wait on a dependency that is missing, held, or not done,
 * for one change or for every change.
 */
export function waitingItems(project, change) {
  const items = listWorkItems(project, change);
  const byChange = new Map();
  for (const item of items) {
    if (!byChange.has(item.change)) byChange.set(item.change, []);
    byChange.get(item.change).push(item);
  }
  const waiting = [];
  for (const item of items) {
    if (isHeld(item) || normalizeStatus(item.status) !== 'todo') continue;
    const waitingOn = unfinishedDependencies(item, byChange.get(item.change));
    if (waitingOn.length) waiting.push({ change: item.change, task: item.id, waitingOn });
  }
  return waiting;
}

export function isParked(item) {
  return normalizeStatus(item?.status) === 'parked';
}

export function listParkedWorkItems(project, change) {
  return listWorkItems(project, change).filter((item) => isParked(item));
}

export function parkWorkItem(project, change, id, {
  reasonCode = 'human-decision',
  question = '',
  unparkCondition = { kind: 'human-decision' },
  runId = null,
  now = new Date(),
} = {}) {
  const current = getWorkItem(project, change, id);
  if (!current) throw new ClassifiedError('work-item-not-found', `Work item not found: ${change}/${id}`);
  const parked = {
    reasonCode,
    question: String(question || ''),
    unparkCondition: normalizeUnparkCondition(unparkCondition),
    parkedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
    runId: runId || null,
  };
  return upsertWorkItem(project, { ...current, status: 'parked', parked, change, id });
}

export function unparkWorkItem(project, change, id, { reason = '', resolvedBy = 'live-state', now = new Date() } = {}) {
  const current = getWorkItem(project, change, id);
  if (!current) throw new ClassifiedError('work-item-not-found', `Work item not found: ${change}/${id}`);
  const next = { ...current, status: 'todo', change, id };
  delete next.parked;
  next.lastUnparked = {
    at: (now instanceof Date ? now : new Date(now)).toISOString(),
    resolvedBy,
    reason: String(reason || ''),
  };
  return upsertWorkItem(project, next);
}

function normalizeUnparkCondition(cond) {
  if (!cond || typeof cond !== 'object') return { kind: 'human-decision' };
  const kind = ['human-decision', 'approval', 'dependency-change'].includes(cond.kind)
    ? cond.kind
    : 'human-decision';
  const normalized = { kind };
  if (cond.ref) normalized.ref = String(cond.ref);
  if (Array.isArray(cond.deps)) normalized.deps = cond.deps.map(String);
  return normalized;
}

export function isUnparkConditionMet(project, item, allItems, { isApproved, hasLockout } = {}) {
  if (!isParked(item)) return { met: false, resolution: null };
  const cond = item.parked?.unparkCondition || { kind: 'human-decision' };
  if (cond.kind === 'dependency-change') {
    const deps = Array.isArray(cond.deps) && cond.deps.length ? cond.deps : (item.dependencies || []);
    const siblings = allItems || listWorkItems(project, item.change);
    const allDone = deps.length > 0 && deps.every((depId) => {
      const dep = siblings.find((entry) => entry.id === depId);
      return dep && !isHeld(dep) && normalizeStatus(dep.status) === 'done';
    });
    return allDone ? { met: true, resolution: 'dependency-completed' } : { met: false, resolution: null };
  }
  if (cond.kind === 'approval') {
    if (typeof isApproved === 'function' && isApproved(item, cond)) {
      return { met: true, resolution: 'approval-recorded' };
    }
    return { met: false, resolution: null };
  }
  if (cond.kind === 'human-decision') {
    if (cond.ref === 'lockout' && typeof hasLockout === 'function' && !hasLockout(project)) {
      return { met: true, resolution: 'lockout-resolved' };
    }
    return { met: false, resolution: null };
  }
  return { met: false, resolution: null };
}

export function workCounts(project, change) {
  const items = listWorkItems(project, change);
  const counts = { todo: 0, in_progress: 0, done: 0, blocked: 0, parked: 0 };
  for (const item of items) {
    const status = normalizeStatus(item.status);
    if (counts[status] !== undefined) counts[status] += 1;
  }
  return counts;
}

export function refreshIndex(project) {
  const items = listWorkItems(project);
  writeText(
    workIndexPath(project),
    JSON.stringify({
      version: 1,
      updatedAt: new Date().toISOString(),
      items: items.map((item) => ({ change: item.change, id: item.id, status: item.status })),
    }, null, 2),
  );
}

function readWorkItemFile(file) {
  try {
    const item = JSON.parse(fs.readFileSync(file, 'utf8'));
    item.status = normalizeStatus(item.status);
    return item;
  } catch {
    return null;
  }
}

function normalizeStatus(status) {
  const value = String(status || 'todo').toLowerCase().replace(/\s+/g, '_');
  if (value === 'to_do') return 'todo';
  if (!STATUSES.has(value)) return 'todo';
  return value;
}
