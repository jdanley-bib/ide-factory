import fs, { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../src/lib/run.mjs';
import { computePlanSnapshot, planApprovalPath } from '../src/lib/plan-review.mjs';
import { resolveRequirements } from '../src/lib/required-checks.mjs';
import { listWorkItems } from '../src/lib/work.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export const repoRoot = path.resolve(here, '..');
export const fakeBacklog = path.join(repoRoot, 'support/fake-backlog.mjs');

export function tempProject() {
  return mkdtempSync(path.join(tmpdir(), 'idefactory-'));
}

export function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true });
}

/**
 * Map every required check kind that the registry lacks, so fixtures that only exercise the
 * attempt lifecycle are not refused by the requirement preflight. Existing entries are kept.
 */
export function mapMissingCheckKinds(dir, change) {
  const missing = new Set();
  for (const item of listWorkItems(dir, change)) {
    const resolved = resolveRequirements(dir, item);
    for (const problem of resolved.problems) {
      if (problem.id.startsWith('unmapped-kind:')) missing.add(problem.id.slice('unmapped-kind:'.length));
    }
    for (const entry of resolved.advisory) missing.add(entry.kind);
  }
  if (missing.size === 0) return;
  const file = path.join(dir, '.factory', 'checks.json');
  let registry = { schemaVersion: 1, checks: {} };
  if (fs.existsSync(file)) {
    try {
      registry = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return;
    }
  }
  registry.checks = registry.checks && typeof registry.checks === 'object' ? registry.checks : {};
  for (const kind of missing) {
    registry.checks[kind] = {
      argv: [process.execPath, '-e', 'process.exit(0)'],
      cwdPolicy: 'project',
      timeoutMs: 30_000,
      artifacts: [],
    };
  }
  fs.writeFileSync(file, `${JSON.stringify(registry, null, 2)}\n`);
}

export async function idefactory(dir, args, extraEnv = {}, io = {}) {
  let out = '';
  let err = '';
  if (
    !io.rawPlanGate
    && (args[0] === 'sync-tasks' || args[0] === 'next' || args[0] === 'run')
    && !args.includes('--plan')
    && fs.existsSync(path.join(dir, '.factory', 'tiers.json'))
    && !fs.existsSync(path.join(dir, '.factory', 'HALT'))
  ) {
    const changesDir = path.join(dir, 'openspec', 'changes');
    const targets = [];
    if (args[0] === 'sync-tasks' && args[1] && !args[1].startsWith('-')) {
      targets.push(args[1]);
    } else if (fs.existsSync(changesDir)) {
      for (const entry of fs.readdirSync(changesDir, { withFileTypes: true })) {
        if (entry.isDirectory() && entry.name !== 'archive') targets.push(entry.name);
      }
    }
    for (const changeName of targets) {
      if (!fs.existsSync(path.join(changesDir, changeName, 'tasks.md'))) continue;
      try {
        const snap = computePlanSnapshot(dir, changeName);
        const file = planApprovalPath(dir, changeName);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `${JSON.stringify({
          schemaVersion: 1,
          change: changeName,
          approver: 'test-po',
          note: 'test fixture auto-approval',
          approvedAt: new Date().toISOString(),
          policyVersion: 1,
          planDigest: snap.planDigest,
          valueBriefDigest: snap.valueBriefDigest,
          tasksDigest: snap.tasksDigest,
          briefSections: snap.briefSections,
          taskSnapshots: snap.taskSnapshots,
        }, null, 2)}\n`);
      } catch {
        // Let the command itself surface any invalid config or change error.
      }
    }
  }
  const code = await run([...args, '--path', dir], {
    cwd: dir,
    env: { ...process.env, ...extraEnv },
    isTTY: io.isTTY ?? false,
    ask: io.ask,
    stdout: { write(chunk) { out += chunk; return true; } },
    stderr: { write(chunk) { err += chunk; return true; } },
  });
  if (code === 0 && args[0] === 'sync-tasks' && args[1] && !io.rawRegistry) mapMissingCheckKinds(dir, args[1]);
  // Mirror the plan-gate auto-approval above: fixtures that exercise completion
  // for other reasons should not need PO verdicts. Tests of the outcome gate
  // itself pass { rawOutcomeGate: true } to init so the scaffolded defaults
  // (outcomeAcceptance true for T1-T3) stand.
  // Mirror the outcome-gate strip below for the definition-of-done gate:
  // the scaffolded template declares items for T1-T3, which would refuse
  // completion in fixtures that exercise other behavior. Tests of the
  // definition-of-done gate itself pass { rawDefinitionOfDone: true }.
  if (code === 0 && args[0] === 'init' && !io.rawDefinitionOfDone) {
    const doneFile = path.join(dir, '.factory/definition-of-done.json');
    if (fs.existsSync(doneFile)) {
      try {
        const done = JSON.parse(fs.readFileSync(doneFile, 'utf8'));
        if (done && typeof done === 'object' && done.tiers && typeof done.tiers === 'object') {
          let changed = false;
          for (const entry of Object.values(done.tiers)) {
            if (entry && typeof entry === 'object' && Array.isArray(entry.items) && entry.items.length > 0) {
              entry.items = [];
              changed = true;
            }
          }
          if (changed) fs.writeFileSync(doneFile, `${JSON.stringify(done, null, 2)}\n`);
        }
      } catch {
        // Let later commands surface any malformed definition-of-done file themselves.
      }
    }
  }
  if (code === 0 && args[0] === 'init' && !io.rawOutcomeGate) {
    const tiersFile = path.join(dir, '.factory/tiers.json');
    if (fs.existsSync(tiersFile)) {
      try {
        const tiers = JSON.parse(fs.readFileSync(tiersFile, 'utf8'));
        if (tiers && typeof tiers === 'object' && tiers.tiers && typeof tiers.tiers === 'object') {
          let changed = false;
          for (const entry of Object.values(tiers.tiers)) {
            if (entry && typeof entry === 'object' && entry.outcomeAcceptance !== false) {
              entry.outcomeAcceptance = false;
              changed = true;
            }
          }
          if (changed) fs.writeFileSync(tiersFile, `${JSON.stringify(tiers, null, 2)}\n`);
        }
      } catch {
        // Let later commands surface any malformed tiers file themselves.
      }
    }
  }
  return { code, out, err };
}
