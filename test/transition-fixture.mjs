import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { attemptPath } from '../src/lib/attempt.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { idefactory, tempProject } from './helpers.mjs';

export const PASS_ARGV = [process.execPath, '-e', 'process.exit(0)'];

export function git(cwd, args) {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    shell: false,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'idefactory-test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'idefactory-test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    },
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}

/** A git project with one lightweight work item and a passing `unit` check. */
export async function transitionFixture({ checks = ['unit'] } = {}) {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const registry = { schemaVersion: 1, checks: {} };
  for (const kind of checks) {
    registry.checks[kind] = { argv: PASS_ARGV, cwdPolicy: 'project', timeoutMs: 30_000, artifacts: [] };
  }
  fs.writeFileSync(path.join(dir, '.factory/checks.json'), `${JSON.stringify(registry, null, 2)}\n`);
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
    '- [ ] 1.1 Add parser',
    '  factory:',
    '    taskType: lightweight',
    '    kind: general',
    `    checks: [${checks.join(', ')}]`,
    '    verificationProfile: frontend-low',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, '.factory/profiles.json'), `${JSON.stringify({ 'frontend-low': { checks } }, null, 2)}\n`);
  git(dir, ['init', '-q']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'idefactory-test']);
  fs.writeFileSync(path.join(dir, '.gitignore'), '.factory/attempts/*\n.factory/work/\n.factory/ledger.jsonl\n.factory/orchestration/*\n.factory/observability/*\n.factory/blocked/*\n');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src/app.txt'), 'v1\n');
  git(dir, ['add', '-A']);
  git(dir, ['commit', '-q', '-m', 'checkpoint']);
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err);
  return { dir, attemptId: JSON.parse(started.out).id };
}

export async function step(dir, args) {
  const result = await idefactory(dir, args);
  assert.equal(result.code, 0, `${args.join(' ')}: ${result.err}${result.out}`);
  return result;
}

/** Implementing, verifying, one passing `unit` run, and the handoff to awaiting-review. */
export async function toAwaitingReview(dir, attemptId, { kinds = ['unit'] } = {}) {
  await step(dir, ['attempt', 'transition', attemptId, 'implementing']);
  await step(dir, ['attempt', 'transition', attemptId, 'verifying']);
  for (const kind of kinds) await step(dir, ['verify', 'run', attemptId, '--check', kind]);
  await step(dir, ['attempt', 'transition', attemptId, 'awaiting-review']);
}

export function attemptBytes(dir, attemptId) {
  return fs.readFileSync(attemptPath(dir, attemptId), 'utf8');
}

/** A digest of every file under .factory, so a read-only command can be shown to change none. */
export function factoryTreeDigest(dir, { excludeEventLog = false } = {}) {
  const hash = createHash('sha256');
  const walk = (current) => {
    for (const name of fs.readdirSync(current).sort()) {
      const file = path.join(current, name);
      const stat = fs.statSync(file);
      if (stat.isDirectory()) walk(file);
      else if (!excludeEventLog || file !== path.join(dir, '.factory', 'observability', 'events.jsonl')) {
        hash.update(`${path.relative(dir, file)}\0`).update(fs.readFileSync(file));
      }
    }
  };
  walk(path.join(dir, '.factory'));
  return hash.digest('hex');
}

export function stopEvents(dir) {
  return readControlEvents(dir).filter((event) => event.type === 'blocked.recorded');
}

export function evidenceDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-evidence-'));
}

/** Write an evidence file outside the project, as the guidance tells an agent to. */
export function writeEvidenceFile(value, { bytes } = {}) {
  const dir = evidenceDir();
  const file = path.join(dir, 'evidence.json');
  fs.writeFileSync(file, bytes ?? `${JSON.stringify(value)}\n`);
  return { dir, file };
}

export async function transition(dir, attemptId, state, args = []) {
  const result = await idefactory(dir, ['attempt', 'transition', attemptId, state, ...args, '--json']);
  return { ...result, doc: result.out.trim().startsWith('{') ? JSON.parse(result.out) : null };
}

export async function preflight(dir, attemptId, state, args = []) {
  const result = await idefactory(dir, ['attempt', 'preflight', attemptId, state, ...args, '--json']);
  return { ...result, doc: result.out.trim().startsWith('{') ? JSON.parse(result.out) : null };
}
