import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { completeWorkItem } from '../src/lib/complete.mjs';
import {
  defaultStateLocation,
  factoryPath,
  localStoreRoot,
  resolveProjectRel,
  stateLocation,
} from '../src/lib/layout.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const LOCAL = { IDEFACTORY_STATE: 'local' };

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
  return result.stdout.trim();
}

function gitInit(dir) {
  git(dir, ['init']);
  git(dir, ['config', 'user.email', 'test@example.com']);
  git(dir, ['config', 'user.name', 'idefactory-test']);
}

function commitAll(dir, message) {
  git(dir, ['add', '-A']);
  const tree = git(dir, ['write-tree']);
  let parent = '';
  try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
  git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message])]);
  return git(dir, ['rev-parse', 'HEAD']);
}

function setLocation(dir, location) {
  const file = path.join(dir, '.factory', 'config.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const config = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  if (location === undefined) delete config.state;
  else config.state = { location };
  fs.writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
}

const MOVED = [
  ['attempts'],
  ['attempts', 'a-1.json'],
  ['observability', 'events.jsonl'],
  ['orchestration', 'runs', 'r-1.json'],
  ['orchestration', 'finalizations', 'a-1.json'],
  ['orchestration', 'writer.lease'],
  ['blocked', 'demo--1.1.json'],
  ['ledger.jsonl'],
  ['active-change.json'],
  ['identity', 'now.md'],
  ['work', 'index.json'],
  ['work', 'items', 'demo--1.1.json'],
  ['work', 'pending', 'demo.renumber.json'],
];

const TRACKED = [
  ['approvals', 'x.md'],
  ['exceptions', 'x.json'],
  ['decisions.md'],
  ['work', 'reconciliations', 'r.json'],
  ['agents', 'engineer', 'history.md'],
  ['agents', 'engineer', 'charter.md'],
  ['methods', 'm.json'],
  ['config.json'],
  ['checks.json'],
  ['profiles.json'],
  ['team.md'],
  ['routing.md'],
  ['identity', 'wisdom.md'],
  ['boards', 'demo.json'],
  ['pull-requests', 'demo.json'],
  ['mcp', 'p.json'],
  ['reflections', 'r.md'],
  ['work', 'repairs', 'r.json'],
];

test('a local project in git resolves every moved path to the common-directory store', () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    setLocation(dir, 'local');
    const store = path.join(path.resolve(dir, '.git'), 'idefactory');
    assert.equal(stateLocation(dir), 'local');
    assert.equal(localStoreRoot(dir), store);
    for (const segments of MOVED) {
      assert.equal(factoryPath(dir, ...segments), path.join(store, ...segments), segments.join('/'));
    }
  } finally {
    cleanup(dir);
  }
});

test('a path in the stays-tracked set never resolves to the store', () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    setLocation(dir, 'local');
    for (const segments of TRACKED) {
      assert.equal(
        factoryPath(dir, ...segments),
        path.join(dir, '.factory', ...segments),
        segments.join('/'),
      );
    }
  } finally {
    cleanup(dir);
  }
});

test('a project location keeps every path under .factory', () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    setLocation(dir, 'project');
    assert.equal(stateLocation(dir), 'project');
    for (const segments of [...MOVED, ...TRACKED]) {
      assert.equal(factoryPath(dir, ...segments), path.join(dir, '.factory', ...segments));
    }
  } finally {
    cleanup(dir);
  }
});

test('absent config or an absent state key means project', () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    assert.equal(stateLocation(dir), 'project');
    assert.equal(factoryPath(dir, 'attempts', 'a.json'), path.join(dir, '.factory', 'attempts', 'a.json'));
    setLocation(dir, undefined);
    assert.equal(stateLocation(dir), 'project');
    fs.writeFileSync(path.join(dir, '.factory', 'config.json'), '{not json');
    assert.equal(stateLocation(dir), 'project');
  } finally {
    cleanup(dir);
  }
});

test('a local project outside git throws and never falls back to .factory', () => {
  const dir = tempProject();
  try {
    setLocation(dir, 'local');
    assert.throws(() => factoryPath(dir, 'attempts'), /not a git worktree/);
    assert.equal(factoryPath(dir, 'decisions.md'), path.join(dir, '.factory', 'decisions.md'));
  } finally {
    cleanup(dir);
  }
});

test('a linked worktree shares the store of its clone', () => {
  const dir = tempProject();
  const linked = `${dir}-linked`;
  try {
    gitInit(dir);
    fs.writeFileSync(path.join(dir, 'a.txt'), 'a\n');
    commitAll(dir, 'seed');
    git(dir, ['worktree', 'add', '-b', 'second', linked]);
    setLocation(dir, 'local');
    setLocation(linked, 'local');
    // On Windows the temp dir may be an 8.3 short path while git reports the
    // long form for the linked worktree, and Node's realpath keeps the short
    // form, so compare directory identity instead of path strings.
    const linkedStore = localStoreRoot(linked);
    const mainStore = localStoreRoot(dir);
    fs.mkdirSync(linkedStore, { recursive: true });
    fs.mkdirSync(mainStore, { recursive: true });
    const identity = (p) => { const s = fs.statSync(p); return `${s.dev}:${s.ino}`; };
    assert.equal(identity(linkedStore), identity(mainStore));
  } finally {
    cleanup(linked);
    cleanup(dir);
  }
});

test('resolveProjectRel maps logical .factory paths and leaves product paths alone', () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    setLocation(dir, 'local');
    const store = localStoreRoot(dir);
    assert.equal(resolveProjectRel(dir, '.factory/attempts/a-1.json'), path.join(store, 'attempts', 'a-1.json'));
    assert.equal(resolveProjectRel(dir, '.factory/decisions.md'), path.join(dir, '.factory', 'decisions.md'));
    assert.equal(
      resolveProjectRel(dir, 'openspec/changes/demo/tasks.md'),
      path.join(dir, 'openspec/changes/demo/tasks.md'),
    );
  } finally {
    cleanup(dir);
  }
});

test('the default location is local in git and project elsewhere, and IDEFACTORY_STATE=project wins', () => {
  const inGit = tempProject();
  const plain = tempProject();
  try {
    gitInit(inGit);
    assert.equal(defaultStateLocation(inGit, {}), 'local');
    assert.equal(defaultStateLocation(inGit, { IDEFACTORY_STATE: 'project' }), 'project');
    assert.equal(defaultStateLocation(plain, {}), 'project');
    assert.equal(defaultStateLocation(plain, { IDEFACTORY_STATE: 'local' }), 'project');
  } finally {
    cleanup(inGit);
    cleanup(plain);
  }
});

test('init in a git project records local and leaves no moved path under .factory', async () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    const init = await idefactory(dir, ['init'], LOCAL);
    assert.equal(init.code, 0, init.err);
    const config = JSON.parse(fs.readFileSync(path.join(dir, '.factory', 'config.json'), 'utf8'));
    assert.deepEqual(config.state, { location: 'local' });
    for (const rel of ['attempts', 'orchestration', 'observability', 'blocked', 'ledger.jsonl', 'active-change.json']) {
      assert.equal(fs.existsSync(path.join(dir, '.factory', rel)), false, rel);
    }
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'work', 'index.json')), false);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'work', 'items')), false);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'identity', 'now.md')), false);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'identity', 'wisdom.md')), true);
    const store = localStoreRoot(dir);
    assert.equal(fs.existsSync(path.join(store, 'work', 'index.json')), true);
    assert.equal(fs.existsSync(path.join(store, 'work', 'items')), true);
    assert.equal(fs.existsSync(path.join(store, 'attempts')), true);
    assert.equal(fs.existsSync(path.join(store, 'orchestration')), true);
    assert.equal(fs.existsSync(path.join(store, 'identity', 'now.md')), true);
    assert.equal(fs.existsSync(path.join(store, 'ledger.jsonl')), true);
    commitAll(dir, 'init');
    assert.equal(git(dir, ['status', '--porcelain']), '');
  } finally {
    cleanup(dir);
  }
});

test('init outside git records project and keeps run state in the worktree', async () => {
  const dir = tempProject();
  try {
    const init = await idefactory(dir, ['init'], LOCAL);
    assert.equal(init.code, 0, init.err);
    const config = JSON.parse(fs.readFileSync(path.join(dir, '.factory', 'config.json'), 'utf8'));
    assert.deepEqual(config.state, { location: 'project' });
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'work', 'index.json')), true);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'attempts', '.gitkeep')), true);
  } finally {
    cleanup(dir);
  }
});

test('IDEFACTORY_STATE=project records project even inside git', async () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    const init = await idefactory(dir, ['init'], { IDEFACTORY_STATE: 'project' });
    assert.equal(init.code, 0, init.err);
    const config = JSON.parse(fs.readFileSync(path.join(dir, '.factory', 'config.json'), 'utf8'));
    assert.deepEqual(config.state, { location: 'project' });
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'work', 'index.json')), true);
  } finally {
    cleanup(dir);
  }
});

function writeChecks(dir, exitByKind) {
  const checks = {};
  for (const [kind, code] of Object.entries(exitByKind)) {
    checks[kind] = {
      argv: [process.execPath, '-e', `process.exit(${code})`],
      cwdPolicy: 'project',
      timeoutMs: 30_000,
      artifacts: [],
    };
  }
  fs.writeFileSync(
    path.join(dir, '.factory', 'checks.json'),
    `${JSON.stringify({ schemaVersion: 1, checks }, null, 2)}\n`,
  );
}

async function ok(dir, args) {
  const result = await idefactory(dir, args);
  assert.equal(result.code, 0, `${args.join(' ')}: ${result.err}${result.out}`);
  return result;
}

test('a local-location run records two checks at one HEAD with no state commit and completes clean', async () => {
  const dir = tempProject();
  try {
    gitInit(dir);
    assert.equal((await idefactory(dir, ['init'], LOCAL)).code, 0);
    const configPath = path.join(dir, '.factory', 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.governance.policyVersion = 1;
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'openspec/changes/demo/tasks.md'),
      [
        '- [ ] 1.1 Add parser',
        '  factory:',
        '    kind: general',
        '    checks: [unit, lint]',
        '    verificationProfile: cli',
        '    roles: [engineer, reviewer, scribe]',
        '',
      ].join('\n'),
    );
    commitAll(dir, 'product seed');
    await ok(dir, ['sync-tasks', 'demo']);
    const started = await ok(dir, ['attempt', 'start', 'demo', '1.1']);
    const attempt = JSON.parse(started.out);

    writeChecks(dir, { unit: 1, lint: 0 });
    await ok(dir, ['verify', 'run', attempt.id, '--check', 'unit', '--red']);
    await ok(dir, ['attempt', 'transition', attempt.id, 'implementing', '--evidence', JSON.stringify({ implementerId: 'engineer-1' })]);
    await ok(dir, ['attempt', 'transition', attempt.id, 'red-confirmed', '--evidence', '{}']);

    writeChecks(dir, { unit: 0, lint: 0 });
    const head = commitAll(dir, 'product change');

    await ok(dir, ['verify', 'run', attempt.id, '--check', 'unit']);
    await ok(dir, ['verify', 'run', attempt.id, '--check', 'lint']);
    assert.equal(git(dir, ['rev-parse', 'HEAD']), head, 'no commit was needed between the checks');
    assert.equal(git(dir, ['status', '--porcelain']), '', 'recording checks leaves the worktree clean');
    const stored = JSON.parse(
      fs.readFileSync(path.join(localStoreRoot(dir), 'attempts', `${attempt.id}.json`), 'utf8'),
    );
    const recorded = stored.evidence.verification.filter((record) => record.passed && record.sourceRevision === head);
    assert.deepEqual(recorded.map((record) => record.kind).sort(), ['lint', 'unit']);
    await ok(dir, ['attempt', 'transition', attempt.id, 'verifying', '--evidence', '{}']);
    await ok(dir, ['attempt', 'transition', attempt.id, 'awaiting-review', '--evidence', '{}']);
    await ok(dir, ['attempt', 'transition', attempt.id, 'accepted', '--evidence', JSON.stringify({ reviewerId: 'reviewer-1', verdict: 'ACCEPT', outcome: 'met', proportionality: 'fine', outcome: 'met', proportionality: 'fine' })]);

    const attemptFile = path.join(localStoreRoot(dir), 'attempts', `${attempt.id}.json`);
    const withLint = fs.readFileSync(attemptFile, 'utf8');
    const trimmed = JSON.parse(withLint);
    trimmed.evidence.verification = trimmed.evidence.verification.filter((record) => record.kind !== 'lint');
    fs.writeFileSync(attemptFile, `${JSON.stringify(trimmed, null, 2)}\n`);
    assert.throws(
      () => completeWorkItem(dir, 'demo', '1.1', attempt.id, {}),
      (error) => error.name === 'BlockedError' && /lint/.test(error.message) && !/unit/.test(error.message),
    );
    assert.equal(getWorkItem(dir, 'demo', '1.1').status, 'in_progress');
    assert.equal(git(dir, ['status', '--porcelain']), '', 'a refused complete leaves the worktree clean');

    fs.writeFileSync(attemptFile, withLint);
    assert.equal(git(dir, ['rev-parse', 'HEAD']), head);

    const result = completeWorkItem(dir, 'demo', '1.1', attempt.id, {});
    assert.equal(result.item.status, 'done');
    const dirty = git(dir, ['status', '--porcelain', '--untracked-files=all'])
      .split('\n')
      .filter(Boolean)
      .map((line) => line.replace(/^\s*\S+\s+/, ''))
      .sort();
    assert.deepEqual(dirty, ['.factory/agents/scribe/history.md', 'openspec/changes/demo/tasks.md']);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'attempts')), false);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'work', 'items')), false);
    assert.equal(fs.existsSync(path.join(localStoreRoot(dir), 'attempts', `${attempt.id}.json`)), true);
  } finally {
    cleanup(dir);
  }
});
