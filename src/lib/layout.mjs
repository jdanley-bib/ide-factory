import { ClassifiedError } from './blocked-error.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const packageRoot = path.resolve(here, '../..');
export const templatesRoot = path.join(packageRoot, 'templates');

export const ROLES = [
  'lead',
  'product-owner',
  'analyst',
  'product-manager',
  'architect',
  'engineer',
  'test-engineer',
  'security-reviewer',
  'reviewer',
  'scribe',
];

export const MARKER = '<!-- idefactory:owned -->';
export const SECTION_START = '<!-- idefactory:start -->';
export const SECTION_END = '<!-- idefactory:end -->';

export function projectDir(flags, rest, cwd, cmd) {
  if (flags.path) return path.resolve(cwd, flags.path);
  if (['init', 'upgrade', 'doctor', 'status', 'halt', 'resume'].includes(cmd) && rest[0]) {
    return path.resolve(cwd, rest[0]);
  }
  if (cmd === 'ci' && rest[0] === 'scaffold' && rest[1]) {
    return path.resolve(cwd, rest[1]);
  }
  return path.resolve(cwd);
}

export function halted(project) {
  return fs.existsSync(path.join(project, 'HALT'));
}

export function readText(file) {
  return fs.readFileSync(file, 'utf8');
}

export function writeText(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content.endsWith('\n') ? content : `${content}\n`);
}

export function writeIfMissing(file, content) {
  if (fs.existsSync(file)) return false;
  writeText(file, content);
  return true;
}

export function mergeMarked(existing, section) {
  const block = `${SECTION_START}\n${section.trim()}\n${SECTION_END}\n`;
  if (!existing || !existing.trim()) return block;
  const pattern = new RegExp(
    `${escapeRegExp(SECTION_START)}[\\s\\S]*?${escapeRegExp(SECTION_END)}\\n?`,
  );
  if (pattern.test(existing)) return existing.replace(pattern, block);
  return `${existing.replace(/\s*$/, '')}\n\n${block}`;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const MOVED_TOP_LEVEL = new Set([
  'demo',
  'attempts',
  'observability',
  'orchestration',
  'blocked',
  'ledger.jsonl',
  'active-change.json',
]);
const MOVED_WORK_ENTRIES = new Set(['index.json', 'items', 'pending']);

/**
 * True for the paths under `.factory/` that the tool writes during a run and that move to the
 * local store when `state.location` is `local`. Everything else stays in the worktree.
 *
 * @param {string[]} segments Path segments below `.factory/`.
 */
export function isRunStateSegments(segments) {
  const [first, second] = segments;
  if (MOVED_TOP_LEVEL.has(first)) return true;
  if (first === 'work') return MOVED_WORK_ENTRIES.has(second);
  if (first === 'identity') return second === 'now.md';
  return false;
}

export function isGitWorktree(project) {
  const result = spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: path.resolve(project),
    encoding: 'utf8',
    shell: false,
  });
  return result.status === 0 && Boolean((result.stdout || '').trim());
}

/**
 * The location a new project records: `IDEFACTORY_STATE` when it is `local` or `project`,
 * otherwise `local` inside a git worktree and `project` outside one.
 */
export function defaultStateLocation(project, env = process.env) {
  if (String(env.IDEFACTORY_STATE || '').trim() === 'project') return 'project';
  return isGitWorktree(project) ? 'local' : 'project';
}

export function stateLocation(project) {
  try {
    const config = JSON.parse(readText(path.join(project, '.factory', 'config.json')));
    return config?.state?.location === 'local' ? 'local' : 'project';
  } catch {
    return 'project';
  }
}

const storeRoots = new Map();

/**
 * The local run-state store: `idefactory/` in the git common directory, which every worktree of
 * one clone shares. Throws when the project is not a git worktree, so a local project never
 * falls back to `.factory/` without saying so.
 */
export function localStoreRoot(project) {
  const key = path.resolve(project);
  const known = storeRoots.get(key);
  if (known) return known;
  const result = spawnSync('git', ['rev-parse', '--git-common-dir'], {
    cwd: key,
    encoding: 'utf8',
    shell: false,
  });
  const out = result.status === 0 ? (result.stdout || '').trim() : '';
  if (!out) {
    throw new ClassifiedError('local-store-unavailable',
      `state.location is local in ${key}/.factory/config.json, but ${key} is not a git worktree, `
      + 'so the run-state store (idefactory/ in the git common directory) cannot be found.',
    );
  }
  const root = path.join(path.resolve(key, out), 'idefactory');
  storeRoots.set(key, root);
  return root;
}

/**
 * Absolute path of a file or directory below `.factory/`. A moved run-state path resolves to the
 * local store when the project's `state.location` is `local`; every other path stays in the worktree.
 */
export function factoryPath(project, ...segments) {
  const flat = segments.flatMap((part) => String(part).split(/[/\\]/).filter((piece) => piece.length > 0));
  if (flat.length > 0 && isRunStateSegments(flat) && stateLocation(project) === 'local') {
    return path.join(localStoreRoot(project), ...flat);
  }
  return path.join(project, '.factory', ...flat);
}

/**
 * Absolute path for a project-relative path, such as a finalization target. A `.factory/` path is
 * resolved with `factoryPath`; any other path is below the project root.
 */
export function resolveProjectRel(project, relPath) {
  const normalized = String(relPath).replace(/\\/g, '/').replace(/^\.\//, '');
  if (normalized === '.factory' || normalized.startsWith('.factory/')) {
    return factoryPath(project, normalized.slice('.factory/'.length));
  }
  return path.join(project, normalized);
}

export function ledger(project, event, data = {}) {
  try {
    if (!fs.existsSync(path.join(project, '.factory'))) return;
    const line = JSON.stringify({ at: new Date().toISOString(), event, ...data });
    const file = factoryPath(project, 'ledger.jsonl');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${line}\n`);
  } catch {
    // Observability must not block the command.
  }
}
