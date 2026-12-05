import fs from 'node:fs';
import { registerCommand, resolveRequirements } from './required-checks.mjs';
import { listWorkItems, workItemsDir } from './work.mjs';

const UNMAPPED_PREFIX = 'unmapped-kind:';

/**
 * Blocking and advisory check rows for the open work items. A blocking row is a required kind
 * with no registered command. An advisory row is an inferred kind with none. Other requirement
 * problems come back as `problems`. Reads only.
 *
 * @param {string} project
 * @param {string} [change]
 */
export function checkReport(project, change) {
  const report = { blocking: [], advisory: [], problems: [] };
  if (!fs.existsSync(workItemsDir(project))) return report;
  for (const item of listWorkItems(project, change)) {
    if (item.status === 'done') continue;
    const resolved = resolveRequirements(project, item);
    for (const problem of resolved.problems) {
      if (problem.id.startsWith(UNMAPPED_PREFIX)) {
        const kind = problem.id.slice(UNMAPPED_PREFIX.length);
        report.blocking.push({
          change: item.change,
          task: item.id,
          kind,
          command: registerCommand(kind),
          message: problem.message,
        });
      } else {
        report.problems.push({ change: item.change, task: item.id, message: problem.message });
      }
    }
    for (const entry of resolved.advisory) {
      report.advisory.push({
        change: item.change,
        task: item.id,
        kind: entry.kind,
        reason: entry.reason,
        command: registerCommand(entry.kind),
      });
    }
  }
  return report;
}

/** `sync-tasks` stderr lines: one warning per distinct problem and one advisory line per kind set. */
export function syncCheckLines(project, change) {
  const report = checkReport(project, change);
  const byMessage = new Map();
  for (const row of [...report.blocking, ...report.problems]) {
    if (!byMessage.has(row.message)) byMessage.set(row.message, []);
    byMessage.get(row.message).push(row.task);
  }
  const lines = [...byMessage].map(([message, ids]) => `warning: requirement problem for ${ids.join(', ')}: ${message}`);
  const byKinds = new Map();
  for (const row of report.advisory) {
    const key = `${row.change}\0${row.task}`;
    if (!byKinds.has(key)) byKinds.set(key, { task: row.task, kinds: [] });
    byKinds.get(key).kinds.push(row.kind);
  }
  const grouped = new Map();
  for (const { task, kinds } of byKinds.values()) {
    const key = kinds.join(', ');
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(task);
  }
  for (const [kinds, ids] of grouped) {
    lines.push(`advisory checks for ${ids.join(', ')}: ${kinds} (inferred from the task text, no registered command; not enforced)`);
  }
  return lines;
}
