import fs from 'node:fs';
import path from 'node:path';
import { readText, factoryPath } from './layout.mjs';
import { listAllExceptions } from './red-exceptions.mjs';
import { listAllMethods } from './red-method.mjs';
import { runsDir } from './run-session.mjs';
import { isHeld, listReadyItems, listWorkItems } from './work.mjs';

const WORK_STATUSES = ['todo', 'in_progress', 'done', 'blocked', 'parked'];

/**
 * Read-only status document. Callers must not persist this object.
 * @param {string} project
 * @returns {object}
 */
export function buildStatusDocument(project) {
  const workCounts = emptyCounts();
  const parkedItems = [];
  const sliceCoverage = { total: 0, withSlice: 0, withDemo: 0, withoutDemo: 0 };
  for (const item of listWorkItems(project)) {
    if (workCounts[item.status] !== undefined) workCounts[item.status] += 1;
    if (!isHeld(item)) {
      sliceCoverage.total += 1;
      const hasSlice = Boolean(item.slice && typeof item.slice === 'object' && Object.keys(item.slice).length > 0);
      const hasDemo = Boolean(item.slice?.demo && String(item.slice.demo).trim().length > 0);
      if (hasSlice) sliceCoverage.withSlice += 1;
      if (hasDemo) sliceCoverage.withDemo += 1;
      else sliceCoverage.withoutDemo += 1;
    }
    if (item.status === 'parked') {
      parkedItems.push({
        change: item.change,
        task: item.id,
        reasonCode: item.parked?.reasonCode || 'human-decision',
        unparkConditionKind: item.parked?.unparkCondition?.kind || 'human-decision',
        parkedAt: item.parked?.parkedAt || null,
      });
    }
  }
  const readyQueue = listReadyItems(project).map((item) => ({
    change: item.change,
    task: item.id,
    priority: typeof item.slice?.priority === 'number' && Number.isFinite(item.slice.priority) ? item.slice.priority : null,
    hasDemo: Boolean(item.slice?.demo && String(item.slice.demo).trim().length > 0),
    riskTier: typeof item.slice?.riskTier === 'string' && item.slice.riskTier.length > 0 ? item.slice.riskTier : null,
  }));

  const attemptCounts = {};
  const attemptsDir = factoryPath(project, 'attempts');
  if (fs.existsSync(attemptsDir)) {
    for (const name of fs.readdirSync(attemptsDir)) {
      if (!name.endsWith('.json')) continue;
      const attempt = readJson(path.join(attemptsDir, name));
      if (!attempt || typeof attempt.state !== 'string') continue;
      attemptCounts[attempt.state] = (attemptCounts[attempt.state] || 0) + 1;
    }
  }

  const stopReasons = {};
  let openRuns = 0;
  const runs = runsDir(project);
  if (fs.existsSync(runs)) {
    for (const name of fs.readdirSync(runs)) {
      if (!name.endsWith('.json')) continue;
      const session = readJson(path.join(runs, name));
      if (!session) continue;
      if (session.status === 'open') openRuns += 1;
      if (typeof session.stopReason === 'string' && session.stopReason.length > 0) {
        stopReasons[session.stopReason] = (stopReasons[session.stopReason] || 0) + 1;
      }
    }
  }

  const approvals = { schema1: 0, schema2: 0 };
  const approvalsDir = path.join(project, '.factory', 'approvals');
  if (fs.existsSync(approvalsDir)) {
    for (const name of fs.readdirSync(approvalsDir)) {
      if (!name.endsWith('.json') || name.endsWith('.revoked.json')) continue;
      const record = readJson(path.join(approvalsDir, name));
      if (!record) continue;
      if (record.schemaVersion === 3) approvals.schema3 = (approvals.schema3 || 0) + 1;
      else if (record.schemaVersion === 2) approvals.schema2 += 1;
      else approvals.schema1 += 1;
    }
  }

  const activePath = factoryPath(project, 'active-change.json');
  const active = fs.existsSync(activePath) ? readJson(activePath) : null;

  return {
    schemaVersion: 1,
    halt: fs.existsSync(path.join(project, 'HALT')),
    activeChange: active?.change || null,
    workCounts,
    parkedItems,
    sliceCoverage,
    readyQueue,
    redExceptions: listAllExceptions(project),
    redMethods: listAllMethods(project),
    metrics: {
      attempts: attemptCounts,
      openRuns,
      stopReasons,
      approvals,
    },
  };
}

function emptyCounts() {
  return Object.fromEntries(WORK_STATUSES.map((status) => [status, 0]));
}

function readJson(file) {
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}
