import { ClassifiedError } from './blocked-error.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { isGitWorktree, isRunStateSegments, ledger, localStoreRoot } from './layout.mjs';

const MOVED_ROOTS = [
  ['attempts'],
  ['observability'],
  ['orchestration'],
  ['blocked'],
  ['ledger.jsonl'],
  ['active-change.json'],
  ['work', 'index.json'],
  ['work', 'items'],
  ['work', 'pending'],
  ['identity', 'now.md'],
];
const GIT_BATCH = 200;

function git(project, args) {
  const result = spawnSync('git', args, { cwd: project, encoding: 'utf8', shell: false });
  if (result.status !== 0) {
    throw new ClassifiedError('external-tool-failed', `git ${args[0]} failed: ${(result.stderr || result.stdout || '').trim()}`);
  }
  return result.stdout;
}

function trackedUnderFactory(project) {
  return new Set(git(project, ['ls-files', '-z', '--', '.factory']).split('\0').filter(Boolean));
}

function walk(dir, segments, out) {
  let stat;
  try {
    stat = fs.lstatSync(dir);
  } catch {
    return;
  }
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(dir).sort()) walk(path.join(dir, name), [...segments, name], out);
    return;
  }
  if (stat.isFile()) out.push(segments);
}

function isLeaseOrPlaceholder(segments) {
  if (segments[0] === 'orchestration' && segments[1] === 'writer.lease') return true;
  if (segments[0] === 'orchestration' && segments[1]?.startsWith('writer.lease.')) return true;
  return segments[segments.length - 1] === '.gitkeep';
}

function readLocation(project) {
  try {
    return JSON.parse(fs.readFileSync(path.join(project, '.factory', 'config.json'), 'utf8'))?.state?.location;
  } catch {
    return undefined;
  }
}

/**
 * Work out what `upgrade --state local` would do, without writing anything. Throws when the
 * project is not a git worktree or when the store already holds a different copy of a record.
 */
export function planStateMove(project) {
  if (!isGitWorktree(project)) {
    throw new ClassifiedError('git-worktree-required',
      `upgrade --state local needs a git worktree, and ${project} is not one. The run-state store lives in the git common directory.`,
    );
  }
  if (!fs.existsSync(path.join(project, '.factory', 'team.md'))) {
    throw new ClassifiedError('factory-not-initialized', 'No .factory/ team state. Run idefactory init first.');
  }
  const store = path.join(path.resolve(project, git(project, ['rev-parse', '--git-common-dir']).trim()), 'idefactory');
  const tracked = trackedUnderFactory(project);
  const found = [];
  for (const root of MOVED_ROOTS) walk(path.join(project, '.factory', ...root), root, found);
  const moves = [];
  const conflicts = [];
  for (const segments of found) {
    if (!isRunStateSegments(segments) || isLeaseOrPlaceholder(segments)) continue;
    const rel = `.factory/${segments.join('/')}`;
    const from = path.join(project, rel);
    const to = path.join(store, ...segments);
    const bytes = fs.readFileSync(from);
    const existing = fs.existsSync(to) ? fs.readFileSync(to) : null;
    if (existing && !existing.equals(bytes)) conflicts.push(rel);
    moves.push({ rel, from, to, tracked: tracked.has(rel), present: existing !== null });
  }
  if (conflicts.length > 0) {
    throw new ClassifiedError('state-migration-conflict',
      `The local store ${store} already holds a different copy of: ${conflicts.join(', ')}. Nothing was moved; resolve the difference first.`,
    );
  }
  return {
    store,
    moves,
    locationRecorded: readLocation(project) === 'local',
    trackedCount: moves.filter((move) => move.tracked).length,
  };
}

export function describeStateMove(plan) {
  const lines = [`Run state moves to ${plan.store}`];
  if (plan.moves.length === 0) lines.push('No run-state files are in the worktree.');
  for (const move of plan.moves) {
    lines.push(`  move ${move.rel}${move.tracked ? ' (tracked: removal is staged)' : ''}`);
  }
  lines.push(
    `${plan.moves.length} file(s) to move, ${plan.trackedCount} tracked. Nothing is committed.`,
  );
  if (!plan.locationRecorded) lines.push('Record state.location as local in .factory/config.json.');
  return lines;
}

/**
 * Apply a plan from `planStateMove`: copy each file byte for byte, check the copy, stage the
 * removal of tracked files, delete the worktree copy, and record `state.location`. Commits nothing.
 */
export function applyStateMove(project, plan) {
  for (const move of plan.moves) {
    const bytes = fs.readFileSync(move.from);
    if (!move.present) {
      fs.mkdirSync(path.dirname(move.to), { recursive: true });
      fs.writeFileSync(move.to, bytes);
    }
    if (!fs.readFileSync(move.to).equals(bytes)) {
      throw new ClassifiedError('state-migration-conflict', `Copy of ${move.rel} to ${move.to} differs from the original; stopped before removing anything.`);
    }
  }
  const trackedPaths = plan.moves.filter((move) => move.tracked).map((move) => move.rel);
  for (let i = 0; i < trackedPaths.length; i += GIT_BATCH) {
    git(project, ['rm', '--cached', '-q', '--', ...trackedPaths.slice(i, i + GIT_BATCH)]);
  }
  for (const move of plan.moves) fs.rmSync(move.from, { force: true });
  const configPath = path.join(project, '.factory', 'config.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  config.state = { ...(config.state || {}), location: 'local' };
  fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  localStoreRoot(project);
  ledger(project, 'upgrade-state', { moved: plan.moves.length, tracked: trackedPaths.length });
  return { moved: plan.moves.length, tracked: trackedPaths.length };
}
