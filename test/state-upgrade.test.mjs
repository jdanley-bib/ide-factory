import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { localStoreRoot, stateLocation } from '../src/lib/layout.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function git(cwd, args) {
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
  return result.stdout;
}

function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else out.push(path.relative(root, full).split(path.sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

const MOVED_PREFIXES = [
  'attempts/', 'observability/', 'orchestration/', 'blocked/', 'work/items/', 'work/pending/',
];
const MOVED_FILES = ['ledger.jsonl', 'active-change.json', 'work/index.json', 'identity/now.md'];

function isMoved(rel) {
  if (rel.endsWith('.gitkeep')) return false;
  return MOVED_FILES.includes(rel) || MOVED_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

async function legacyProject() {
  const dir = tempProject();
  git(dir, ['init']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'idefactory-test']);
  assert.equal((await idefactory(dir, ['init'], { IDEFACTORY_STATE: 'project' })).code, 0);
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), '- [ ] 1.1 Item\n- [ ] 1.2 Item\n');
  assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
  assert.equal((await idefactory(dir, ['attempt', 'start', 'demo', '1.1'])).code, 0);
  git(dir, ['add', '-A', '-f']);
  git(dir, ['commit', '-m', 'legacy project with tracked run state']);
  return dir;
}

function trackedMoved(dir) {
  return git(dir, ['ls-files', '.factory'])
    .split('\n')
    .filter(Boolean)
    .map((rel) => rel.slice('.factory/'.length))
    .filter(isMoved)
    .sort();
}

test('upgrade --state local --dry-run lists the moves and changes nothing', async () => {
  const dir = await legacyProject();
  try {
    const tracked = trackedMoved(dir);
    assert.ok(tracked.length > 3, tracked.join(', '));
    const statusBefore = git(dir, ['status', '--porcelain']);
    const indexBefore = git(dir, ['ls-files', '-s']);
    const result = await idefactory(dir, ['upgrade', '--state', 'local', '--dry-run']);
    assert.equal(result.code, 0, result.err);
    for (const rel of tracked) assert.match(result.out, new RegExp(`move \\.factory/${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.match(result.out, /Dry run: nothing was written/);
    assert.equal(git(dir, ['status', '--porcelain']), statusBefore);
    assert.equal(git(dir, ['ls-files', '-s']), indexBefore);
    assert.equal(stateLocation(dir), 'project');
    assert.equal(fs.existsSync(path.join(dir, '.git', 'idefactory')), false);
  } finally {
    cleanup(dir);
  }
});

test('upgrade --state local moves tracked records byte for byte and stages their removal', async () => {
  const dir = await legacyProject();
  try {
    const tracked = trackedMoved(dir);
    const originals = new Map(tracked.map((rel) => [rel, fs.readFileSync(path.join(dir, '.factory', rel))]));
    const head = git(dir, ['rev-parse', 'HEAD']);

    const result = await idefactory(dir, ['upgrade', '--state', 'local']);
    assert.equal(result.code, 0, result.err + result.out);
    const planAt = result.out.indexOf(`move .factory/${tracked[0]}`);
    const movedAt = result.out.indexOf('Moved ');
    assert.ok(planAt >= 0 && movedAt > planAt, 'the plan is printed before the move is reported');

    const store = localStoreRoot(dir);
    const inStore = listFiles(store).filter((rel) => isMoved(rel) && originals.has(rel));
    assert.equal(inStore.length, tracked.length, 'the store holds as many records as were tracked');
    for (const rel of tracked) {
      const moved = fs.readFileSync(path.join(store, rel));
      const appendOnly = rel === 'ledger.jsonl' || rel.startsWith('observability/');
      const same = appendOnly
        ? moved.subarray(0, originals.get(rel).length).equals(originals.get(rel))
        : originals.get(rel).equals(moved);
      assert.ok(same, `${rel} is identical (append-only logs may only grow)`);
      assert.equal(fs.existsSync(path.join(dir, '.factory', rel)), false, `${rel} left the worktree`);
    }

    assert.equal(git(dir, ['rev-parse', 'HEAD']), head, 'nothing was committed');
    const staged = git(dir, ['diff', '--cached', '--name-status'])
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('\t'));
    const stagedRemoved = staged.filter(([code]) => code === 'D').map(([, rel]) => rel.slice('.factory/'.length)).sort();
    assert.deepEqual(stagedRemoved, tracked);
    assert.equal(stateLocation(dir), 'local');

    const status = await idefactory(dir, ['status']);
    assert.equal(status.code, 0, status.err);
    const second = await idefactory(dir, ['attempt', 'start', 'demo', '1.2']);
    assert.equal(second.code, 0, second.err);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'attempts', `${JSON.parse(second.out).id}.json`)), false);
  } finally {
    cleanup(dir);
  }
});

test('upgrade --state local refuses a store that holds a different copy', async () => {
  const dir = await legacyProject();
  try {
    const tracked = trackedMoved(dir);
    const store = path.join(dir, '.git', 'idefactory');
    fs.mkdirSync(path.join(store, path.dirname(tracked[0])), { recursive: true });
    fs.writeFileSync(path.join(store, tracked[0]), 'different\n');
    const before = git(dir, ['status', '--porcelain', '--', ':!.factory/observability']);
    const result = await idefactory(dir, ['upgrade', '--state', 'local']);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /different copy/);
    assert.equal(git(dir, ['status', '--porcelain', '--', ':!.factory/observability']), before);
    assert.equal(fs.readFileSync(path.join(store, tracked[0]), 'utf8'), 'different\n');
    assert.equal(stateLocation(dir), 'project');
  } finally {
    cleanup(dir);
  }
});

test('upgrade --state local refuses outside git and changes nothing', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const record = (files) => files.filter((rel) => !rel.startsWith('.factory/observability/'));
    const before = record(listFiles(dir));
    const result = await idefactory(dir, ['upgrade', '--state', 'local']);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /git worktree/);
    assert.deepEqual(record(listFiles(dir)), before);
    assert.equal(stateLocation(dir), 'project');
  } finally {
    cleanup(dir);
  }
});

test('idefactory help upgrade lists the --state flag', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['help', 'upgrade']);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /--state/);
    assert.match(result.out, /idefactory upgrade --state local --dry-run/);
  } finally {
    cleanup(dir);
  }
});
