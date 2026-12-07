import fs from 'node:fs';
import path from 'node:path';
import { getAttempt } from './attempt.mjs';
import { buildBlockedReport, stopStillOpen } from './blocked-states.mjs';
import { readControlEvents } from './event-log.mjs';
import { readText } from './layout.mjs';
import { resolvingCommand } from './notify.mjs';
import { standingMaxMs, validateScopedApproval } from './risk-gates.mjs';
import { getWorkItem } from './work.mjs';

export const PENDING_SCHEMA_VERSION = 1;

function waitingStops(project, nowMs) {
  const last = new Map();
  for (const event of readControlEvents(project)) {
    if (event.type !== 'blocked.recorded' && event.type !== 'blocked.resolved') continue;
    last.set(`${event.change || ''}\n${event.task || ''}`, event);
  }
  const rows = [];
  for (const event of last.values()) {
    if (event.type !== 'blocked.recorded' || event.level !== 'human') continue;
    const stop = {
      change: event.change,
      task: event.task,
      invariant: event.invariant,
      attemptId: event.attemptId,
      attemptState: event.attemptState,
    };
    if (!stopStillOpen(project, stop)) continue;
    const recordedAt = Date.parse(event.time);
    const attempt = event.attemptId ? getAttempt(project, event.attemptId) : null;
    const report = buildBlockedReport(project, {
      code: event.invariant,
      change: event.change,
      task: event.task,
      attemptId: event.attemptId,
      action: attempt?.state === 'accepted' ? 'complete' : 'accept',
    });
    rows.push({
      kind: event.invariant === 'approval-missing' ? 'approval' : 'decision',
      change: event.change ?? null,
      task: event.task ?? null,
      invariant: event.invariant,
      attemptId: event.attemptId ?? null,
      recordedAt: event.time,
      ageSeconds: Number.isFinite(recordedAt) ? Math.max(0, Math.floor((nowMs - recordedAt) / 1000)) : null,
      command: resolvingCommand(report),
    });
  }
  return rows.sort((a, b) => String(a.recordedAt).localeCompare(String(b.recordedAt)));
}

function expiringApprovals(project, nowMs) {
  const dir = path.join(project, '.factory', 'approvals');
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).sort();
  const revoked = new Set(names.filter((name) => name.endsWith('.revoked.json')).map((name) => name.slice(0, -'.revoked.json'.length)));
  const maxStanding = standingMaxMs(project);
  const rows = [];
  for (const name of names) {
    if (!name.endsWith('.json') || name.endsWith('.revoked.json')) continue;
    const id = name.slice(0, -'.json'.length);
    if (revoked.has(id)) continue;
    let record;
    try {
      record = JSON.parse(readText(path.join(dir, name)));
      validateScopedApproval(record, { standingMaxMs: maxStanding });
    } catch {
      continue;
    }
    const issuedAt = Date.parse(record.issuance);
    const expiresAt = Date.parse(record.expiry);
    if (nowMs < issuedAt || nowMs >= expiresAt) continue;
    const standing = record.schemaVersion === 3;
    if (!standing) {
      const item = getWorkItem(project, record.change, record.task);
      if (!item || item.status === 'done') continue;
    }
    rows.push({
      id,
      change: record.change,
      task: standing ? null : record.task,
      action: record.action,
      approver: record.approver,
      issuance: record.issuance,
      expiry: record.expiry,
      standing,
      secondsLeft: Math.floor((expiresAt - nowMs) / 1000),
    });
  }
  return rows.sort((a, b) => a.secondsLeft - b.secondsLeft || a.id.localeCompare(b.id));
}

/**
 * What is waiting on a person now: stops with level `human` that live state still shows open,
 * and issued approvals that are unrevoked, unexpired, and still needed. Reads only.
 */
export function pendingApprovals(project, { now = Date.now() } = {}) {
  return {
    schemaVersion: PENDING_SCHEMA_VERSION,
    generatedAt: new Date(now).toISOString(),
    waiting: waitingStops(project, now),
    expiring: expiringApprovals(project, now),
  };
}

function duration(seconds) {
  if (seconds === null || seconds === undefined) return 'unknown time';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `${seconds}s`;
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours}h ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

export function renderApprovalsText(report) {
  if (report.waiting.length === 0 && report.expiring.length === 0) return 'Nothing is waiting on a person.';
  const lines = [];
  if (report.waiting.length > 0) {
    lines.push(`Waiting on a person (${report.waiting.length})`);
    for (const row of report.waiting) {
      const scope = [row.change, row.task].filter(Boolean).join('/') || 'project';
      lines.push(`  ${row.kind}: ${scope} ${row.invariant}, waiting ${duration(row.ageSeconds)}`);
      if (row.command) lines.push(`    resolve: ${row.command}`);
    }
  }
  if (report.expiring.length > 0) {
    lines.push(`Approvals in force (${report.expiring.length})`);
    for (const row of report.expiring) {
      const scope = [row.change, row.task].filter(Boolean).join('/');
      lines.push(`  ${row.id}: ${scope} ${row.action} by ${row.approver}, expires in ${duration(row.secondsLeft)}${row.standing ? ' (standing)' : ''}`);
    }
  }
  return lines.join('\n');
}
