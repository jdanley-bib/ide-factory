import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath, getAttempt } from '../src/lib/attempt.mjs';
import {
  MAX_DEMO_FILE_BYTES,
  MAX_DEMO_TOTAL_BYTES,
  demoStatus,
  recordDemo,
  renderDemoStatusText,
} from '../src/lib/demo-evidence.mjs';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { factoryPath } from '../src/lib/layout.mjs';
import { isFactoryRunStatePath } from '../src/lib/verification-evidence.mjs';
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
  return result.stdout.trim();
}

/** Init git if needed and commit the full worktree so HEAD is clean. */
function ensureCleanGitCommit(dir, message = 'checkpoint') {
  if (!fs.existsSync(path.join(dir, '.git'))) {
    git(dir, ['init']);
    git(dir, ['config', 'user.email', 'test@example.com']);
    git(dir, ['config', 'user.name', 'idefactory-test']);
  }
  git(dir, ['add', '-A']);
  const porcelain = spawnSync('git', ['status', '--porcelain'], {
    cwd: dir,
    encoding: 'utf8',
    shell: false,
  });
  assert.equal(porcelain.status, 0, porcelain.stderr || porcelain.stdout);
  if (porcelain.stdout.trim().length > 0) {
    const tree = git(dir, ['write-tree']);
    let parent = '';
    try { parent = git(dir, ['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
    git(dir, ['update-ref', 'HEAD', git(dir, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message])]);
  }
  return git(dir, ['rev-parse', 'HEAD']);
}

function sha256Digest(bytes) {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

function registryForExit(code) {
  return {
    schemaVersion: 1,
    checks: {
      unit: {
        argv: [process.execPath, '-e', `process.exit(${code})`],
        cwdPolicy: 'project',
        timeoutMs: 30_000,
        artifacts: [],
      },
    },
  };
}

async function seedAttempt(dir) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  fs.writeFileSync(
    path.join(dir, '.factory/checks.json'),
    `${JSON.stringify(registryForExit(0), null, 2)}\n`,
  );
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'openspec/changes/demo/tasks.md'),
    [
      '- [ ] 1.1 Add parser',
      '  - Operators can export status',
      '  - Exports are redacted',
      '  factory:',
      '    kind: general',
      '    checks: [unit]',
      '    verificationProfile: frontend-low',
      '    roles: [engineer, reviewer, scribe]',
      '',
    ].join('\n'),
  );
  const synced = await idefactory(dir, ['sync-tasks', 'demo']);
  assert.equal(synced.code, 0, synced.err + synced.out);
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err + started.out);
  return JSON.parse(started.out);
}

const SCRIPT = '# Demo\n1. Run the export.\n2. Check the output.\n';
const ARTIFACT = 'export complete, row count 42\n';

function writeDemoInputs(dir, { script = SCRIPT, artifact = ARTIFACT } = {}) {
  fs.writeFileSync(path.join(dir, 'demo-script.md'), script);
  fs.writeFileSync(path.join(dir, 'export-log.txt'), artifact);
  return { script: 'demo-script.md', artifacts: ['export-log.txt'] };
}

function storedDemoFiles(dir, attemptId) {
  const demoDir = factoryPath(dir, 'demo', attemptId);
  if (!fs.existsSync(demoDir)) return [];
  return fs.readdirSync(demoDir).sort();
}

function treeSnapshot(dir) {
  const snapshot = {};
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.name === '.git') continue;
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, rel);
      else snapshot[rel] = sha256Digest(fs.readFileSync(full));
    }
  };
  walk(dir, '');
  return snapshot;
}

test('demo record binds script and artifact digests to the clean HEAD and stores by reference', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    const head = ensureCleanGitCommit(dir);

    const { record } = recordDemo(dir, attempt.id, inputs);
    assert.equal(record.schemaVersion, 1);
    assert.equal(record.attemptId, attempt.id);
    assert.equal(record.sourceRevision, head);
    assert.equal(record.script.digest, sha256Digest(Buffer.from(SCRIPT)));
    assert.deepEqual(record.artifacts.map((a) => a.digest), [sha256Digest(Buffer.from(ARTIFACT))]);
    assert.equal(record.script.sizeBytes, Buffer.byteLength(SCRIPT));
    assert.match(record.script.storedPath, new RegExp(`^\\.factory/demo/${attempt.id}/[0-9a-f]{64}-demo-script\\.md$`));

    const stored = getAttempt(dir, attempt.id);
    assert.equal(stored.evidence.demo.length, 1);
    const attemptText = fs.readFileSync(attemptPath(dir, attempt.id), 'utf8');
    assert.ok(!attemptText.includes('row count 42'), 'artifact bytes are not embedded in the attempt file');

    const demoDir = factoryPath(dir, 'demo', attempt.id);
    assert.equal(fs.readFileSync(path.join(demoDir, path.basename(record.script.storedPath)), 'utf8'), SCRIPT);
    assert.equal(fs.readFileSync(path.join(demoDir, path.basename(record.artifacts[0].storedPath)), 'utf8'), ARTIFACT);

    const events = readControlEvents(dir).filter((event) => event.type === 'demo.recorded');
    assert.equal(events.length, 1);
    assert.equal(events[0].attemptId, attempt.id);
    assert.equal(events[0].revision, head);
    assert.ok(!JSON.stringify(events).includes('row count 42'));

    // A second recording at a newer HEAD appends and leaves the first record untouched.
    fs.writeFileSync(path.join(dir, 'export-log.txt'), 'export complete, row count 43\n');
    const head2 = ensureCleanGitCommit(dir, 'artifact v2');
    const second = recordDemo(dir, attempt.id, { script: './demo-script.md', artifacts: ['./export-log.txt'] }).record;
    const after = getAttempt(dir, attempt.id);
    assert.equal(after.evidence.demo.length, 2);
    assert.deepEqual(after.evidence.demo[0], record);
    assert.equal(after.evidence.demo[1].sourceRevision, head2);
    assert.equal(second.artifacts[0].digest, sha256Digest(Buffer.from('export complete, row count 43\n')));
  } finally {
    cleanup(dir);
  }
});

test('demo record refuses a dirty worktree, untracked inputs, missing files, and unknown attempts', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    ensureCleanGitCommit(dir);

    fs.appendFileSync(path.join(dir, 'export-log.txt'), 'dirty\n');
    assert.throws(
      () => recordDemo(dir, attempt.id, inputs),
      (error) => error.classification === 'demo-source-unbound' && error.message.includes('export-log.txt'),
    );
    git(dir, ['checkout', '--', 'export-log.txt']);

    fs.writeFileSync(path.join(dir, 'untracked-shot.png'), 'png-bytes');
    assert.throws(
      () => recordDemo(dir, attempt.id, { script: inputs.script, artifacts: ['untracked-shot.png'] }),
      (error) => error.classification === 'demo-source-unbound' && error.message.includes('untracked-shot.png'),
    );
    fs.rmSync(path.join(dir, 'untracked-shot.png'));

    assert.throws(
      () => recordDemo(dir, attempt.id, { script: inputs.script, artifacts: ['nope.txt'] }),
      (error) => error.classification === 'demo-artifact-invalid',
    );
    assert.throws(
      () => recordDemo(dir, attempt.id, { script: inputs.script, artifacts: ['../escape.txt'] }),
      (error) => error.classification === 'demo-artifact-invalid',
    );
    assert.throws(
      () => recordDemo(dir, 'missing-attempt', inputs),
      (error) => error.classification === 'attempt-not-found',
    );
    assert.equal(getAttempt(dir, attempt.id).evidence.demo, undefined);
    assert.deepEqual(storedDemoFiles(dir, attempt.id), []);
  } finally {
    cleanup(dir);
  }
});

test('demo record refuses a seeded secret, stores nothing, and never echoes the secret', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const seededSecret = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    const inputs = writeDemoInputs(dir, { artifact: `token ${seededSecret} leaked\n` });
    ensureCleanGitCommit(dir);
    const beforeFiles = storedDemoFiles(dir, attempt.id);

    let thrown;
    try {
      recordDemo(dir, attempt.id, inputs);
    } catch (error) {
      thrown = error;
    }
    assert.ok(thrown, 'recording must refuse');
    assert.equal(thrown.classification, 'demo-secret-detected');
    assert.match(thrown.message, /export-log\.txt/);
    assert.match(thrown.message, /aws-access-key/);
    assert.ok(!thrown.message.includes(seededSecret));

    assert.equal(getAttempt(dir, attempt.id).evidence.demo, undefined);
    assert.deepEqual(storedDemoFiles(dir, attempt.id), beforeFiles);
    const attemptText = fs.readFileSync(attemptPath(dir, attempt.id), 'utf8');
    assert.ok(!attemptText.includes(seededSecret));
    assert.ok(!JSON.stringify(readControlEvents(dir)).includes(seededSecret));
  } finally {
    cleanup(dir);
  }
});

test('demo record enforces per-file and combined size limits before storing', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    fs.writeFileSync(path.join(dir, 'demo-script.md'), SCRIPT);
    fs.writeFileSync(path.join(dir, 'big.bin'), Buffer.alloc(MAX_DEMO_FILE_BYTES + 1));
    ensureCleanGitCommit(dir);

    assert.throws(
      () => recordDemo(dir, attempt.id, { script: 'demo-script.md', artifacts: ['big.bin'] }),
      (error) => error.classification === 'demo-artifact-too-large',
    );
    fs.rmSync(path.join(dir, 'big.bin'));

    const chunk = Buffer.alloc(9 * 1024 * 1024);
    const artifacts = [];
    for (const name of ['part-a.bin', 'part-b.bin', 'part-c.bin']) {
      fs.writeFileSync(path.join(dir, name), chunk);
      artifacts.push(name);
    }
    ensureCleanGitCommit(dir, 'big parts');
    assert.throws(
      () => recordDemo(dir, attempt.id, { script: 'demo-script.md', artifacts }),
      (error) => error.classification === 'demo-artifact-too-large' && error.message.includes('combined'),
    );
    assert.ok(MAX_DEMO_TOTAL_BYTES < 27 * 1024 * 1024);
    assert.equal(getAttempt(dir, attempt.id).evidence.demo, undefined);
    assert.deepEqual(storedDemoFiles(dir, attempt.id), []);
  } finally {
    cleanup(dir);
  }
});

test('demo status reports missing, then valid coverage, and writes nothing', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    ensureCleanGitCommit(dir);

    const missing = demoStatus(dir, attempt.id);
    assert.equal(missing.schemaVersion, 1);
    assert.equal(missing.state, 'missing');
    assert.deepEqual(missing.criteria.map((c) => [c.index, c.state]), [[0, 'missing'], [1, 'missing']]);
    assert.deepEqual(missing.criteria.map((c) => c.text), ['Operators can export status', 'Exports are redacted']);

    const { record } = recordDemo(dir, attempt.id, inputs);
    const attemptBefore = fs.readFileSync(attemptPath(dir, attempt.id), 'utf8');
    const treeBefore = treeSnapshot(dir);
    const valid = demoStatus(dir, attempt.id);
    assert.equal(valid.state, 'valid', valid.reason);
    assert.equal(valid.sourceRevision, record.sourceRevision);
    assert.deepEqual(valid.script, record.script);
    assert.deepEqual(valid.artifacts, record.artifacts);
    assert.deepEqual(valid.criteria.map((c) => c.state), ['covered', 'covered']);
    assert.deepEqual(valid.criteria[0].artifactDigests, record.artifacts.map((a) => a.digest));
    assert.match(renderDemoStatusText(valid), /state: valid/);
    assert.match(renderDemoStatusText(valid), /criterion 1: covered/);
    assert.equal(fs.readFileSync(attemptPath(dir, attempt.id), 'utf8'), attemptBefore);
    assert.deepEqual(treeSnapshot(dir), treeBefore);
  } finally {
    cleanup(dir);
  }
});

test('demo status is stale after a product change, valid after a run-state-only commit', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    ensureCleanGitCommit(dir);
    recordDemo(dir, attempt.id, inputs);
    assert.equal(demoStatus(dir, attempt.id).state, 'valid');

    git(dir, ['commit', '--allow-empty', '-m', 'run-state only']);
    assert.equal(demoStatus(dir, attempt.id).state, 'valid');

    fs.appendFileSync(path.join(dir, 'demo-script.md'), 'changed after demo\n');
    ensureCleanGitCommit(dir, 'product change');
    const stale = demoStatus(dir, attempt.id);
    assert.equal(stale.state, 'stale');
    assert.match(stale.reason, /demo-script\.md/);
    assert.deepEqual(stale.criteria.map((c) => c.state), ['missing', 'missing']);
  } finally {
    cleanup(dir);
  }
});

test('demo status detects tampered storage, malformed records, and escaping stored paths', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    ensureCleanGitCommit(dir);
    const { record } = recordDemo(dir, attempt.id, inputs);

    const demoDir = factoryPath(dir, 'demo', attempt.id);
    const artifactFile = path.join(demoDir, path.basename(record.artifacts[0].storedPath));
    fs.writeFileSync(artifactFile, 'tampered bytes\n');
    let status = demoStatus(dir, attempt.id);
    assert.equal(status.state, 'stale');
    assert.match(status.reason, /digest mismatch/);
    assert.match(status.reason, /export-log/);
    fs.writeFileSync(artifactFile, ARTIFACT);
    assert.equal(demoStatus(dir, attempt.id).state, 'valid');

    const stored = getAttempt(dir, attempt.id);
    stored.evidence.demo.push({ bogus: true });
    fs.writeFileSync(attemptPath(dir, attempt.id), `${JSON.stringify(stored, null, 2)}\n`);
    status = demoStatus(dir, attempt.id);
    assert.equal(status.state, 'stale');
    assert.match(status.reason, /malformed or untrusted/);

    stored.evidence.demo = [record];
    stored.evidence.demo[0].artifacts = [{ ...record.artifacts[0], storedPath: '.factory/attempts/escape.json' }];
    fs.writeFileSync(attemptPath(dir, attempt.id), `${JSON.stringify(stored, null, 2)}\n`);
    status = demoStatus(dir, attempt.id);
    assert.equal(status.state, 'stale');
    assert.match(status.reason, /escapes demo storage/);
  } finally {
    cleanup(dir);
  }
});

test('demo status fails closed outside a git repository', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const artifactBytes = Buffer.from('stored artifact\n');
    const digest = sha256Digest(artifactBytes);
    const name = `${digest.slice('sha256:'.length)}-shot.txt`;
    const demoDir = factoryPath(dir, 'demo', 'att-crafted');
    fs.mkdirSync(demoDir, { recursive: true });
    fs.writeFileSync(path.join(demoDir, name), artifactBytes);
    fs.writeFileSync(path.join(demoDir, `script-${name}`), artifactBytes);
    const record = {
      schemaVersion: 1,
      attemptId: 'att-crafted',
      recordedAt: new Date().toISOString(),
      sourceRevision: 'a'.repeat(40),
      script: { storedPath: `.factory/demo/att-crafted/script-${name}`, digest, sizeBytes: artifactBytes.length },
      artifacts: [{ storedPath: `.factory/demo/att-crafted/${name}`, digest, sizeBytes: artifactBytes.length }],
    };
    const attemptsDir = factoryPath(dir, 'attempts');
    fs.mkdirSync(attemptsDir, { recursive: true });
    fs.writeFileSync(
      path.join(attemptsDir, 'att-crafted.json'),
      `${JSON.stringify({ id: 'att-crafted', change: 'demo', taskId: '1.1', evidence: { demo: [record] } }, null, 2)}\n`,
    );
    const status = demoStatus(dir, 'att-crafted');
    assert.equal(status.state, 'stale');
    assert.match(status.reason, /git could not verify/);
  } finally {
    cleanup(dir);
  }
});

test('stored demo files are factory run-state and do not dirty the next clean-HEAD check', async () => {
  const dir = tempProject();
  try {
    assert.equal(isFactoryRunStatePath('.factory/demo/att-1/abc-shot.png', dir), true);
    const attempt = await seedAttempt(dir);
    const inputs = writeDemoInputs(dir);
    ensureCleanGitCommit(dir);
    recordDemo(dir, attempt.id, inputs);

    const verified = await idefactory(dir, ['verify', 'run', attempt.id, '--check', 'unit']);
    assert.equal(verified.code, 0, verified.err + verified.out);
    const stored = getAttempt(dir, attempt.id);
    const record = stored.evidence.verification.at(-1);
    assert.equal(record.passed, true);
    assert.equal(record.worktreeClean, true);

    // Committing only the stored demo bytes keeps both records valid at the new HEAD.
    git(dir, ['add', '-f', '.factory/demo']);
    git(dir, ['commit', '-m', 'demo bytes only']);
    assert.equal(demoStatus(dir, attempt.id).state, 'valid');
    const status = await idefactory(dir, ['verify', 'status', attempt.id, '--json']);
    assert.equal(status.code, 0, status.err);
    const unitEntry = JSON.parse(status.out).checks.find((entry) => entry.kind === 'unit');
    assert.equal(unitEntry.state, 'valid');
  } finally {
    cleanup(dir);
  }
});

test('demo commands round-trip through the CLI and refuse under HALT', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    writeDemoInputs(dir);
    ensureCleanGitCommit(dir);

    const recorded = await idefactory(dir, [
      'demo', 'record', attempt.id,
      '--script', 'demo-script.md',
      '--artifact', 'export-log.txt',
    ]);
    assert.equal(recorded.code, 0, recorded.err + recorded.out);
    const doc = JSON.parse(recorded.out);
    assert.equal(doc.attemptId, attempt.id);
    assert.equal(doc.record.artifacts.length, 1);

    const json = await idefactory(dir, ['demo', 'status', attempt.id, '--json']);
    assert.equal(json.code, 0, json.err);
    assert.equal(JSON.parse(json.out).state, 'valid');

    const text = await idefactory(dir, ['demo', 'status', attempt.id]);
    assert.equal(text.code, 0, text.err);
    assert.match(text.out, /state: valid/);
    assert.match(text.out, /criterion 2: covered/);

    const unknownSub = await idefactory(dir, ['demo']);
    assert.equal(unknownSub.code, 1);
    assert.match(`${unknownSub.out}${unknownSub.err}`, /Code: invalid-usage/);

    const missingAttempt = await idefactory(dir, ['demo', 'status', 'missing-attempt']);
    assert.equal(missingAttempt.code, 1);
    assert.match(`${missingAttempt.out}${missingAttempt.err}`, /Code: attempt-not-found/);

    fs.writeFileSync(path.join(dir, 'HALT'), '');
    const haltedRecord = await idefactory(dir, [
      'demo', 'record', attempt.id,
      '--script', 'demo-script.md',
      '--artifact', 'export-log.txt',
    ]);
    assert.equal(haltedRecord.code, 1);
    assert.match(`${haltedRecord.out}${haltedRecord.err}`, /HALT/);
    const haltedStatus = await idefactory(dir, ['demo', 'status', attempt.id, '--json']);
    assert.equal(haltedStatus.code, 0, haltedStatus.err);
    fs.rmSync(path.join(dir, 'HALT'));
    assert.equal(demoStatus(dir, attempt.id).state, 'valid');
  } finally {
    cleanup(dir);
  }
});

test('demo CLI refusals print documented classified codes', async () => {
  const dir = tempProject();
  try {
    const attempt = await seedAttempt(dir);
    const seededSecret = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
    writeDemoInputs(dir, { artifact: `token ${seededSecret} leaked\n` });
    ensureCleanGitCommit(dir);

    const secretRun = await idefactory(dir, [
      'demo', 'record', attempt.id,
      '--script', 'demo-script.md',
      '--artifact', 'export-log.txt',
    ]);
    assert.equal(secretRun.code, 1);
    assert.match(`${secretRun.out}\n${secretRun.err}`, /^Code: demo-secret-detected$/m);
    assert.ok(!`${secretRun.out}${secretRun.err}`.includes(seededSecret));

    fs.writeFileSync(path.join(dir, 'export-log.txt'), ARTIFACT);
    ensureCleanGitCommit(dir, 'clean artifact');
    fs.appendFileSync(path.join(dir, 'export-log.txt'), 'dirty\n');
    const dirtyRun = await idefactory(dir, [
      'demo', 'record', attempt.id,
      '--script', 'demo-script.md',
      '--artifact', 'export-log.txt',
    ]);
    assert.equal(dirtyRun.code, 1);
    assert.match(`${dirtyRun.out}\n${dirtyRun.err}`, /^Code: demo-source-unbound$/m);

    const failures = await idefactory(dir, ['help', 'failures', '--json']);
    assert.equal(failures.code, 0, failures.err);
    const codes = new Map(JSON.parse(failures.out).codes.map((row) => [row.code, row.retry]));
    for (const code of ['demo-secret-detected', 'demo-artifact-invalid', 'demo-artifact-too-large', 'demo-source-unbound']) {
      assert.equal(codes.get(code), 'only-after-change', code);
    }
  } finally {
    cleanup(dir);
  }
});

test('scrap lists and removes demo evidence for the scrapped change attempts', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    assert.equal((await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test'])).code, 0);
    const changeDir = path.join(dir, 'openspec/changes/demochange');
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(path.join(changeDir, 'proposal.md'), '# demochange\n\n## Why\nDemo.\n');
    fs.writeFileSync(path.join(changeDir, 'tasks.md'), '# Tasks\n\n## 1. Work\n\n- [ ] 1.1 Implement feature\n');
    const attemptsDir = factoryPath(dir, 'attempts');
    fs.mkdirSync(attemptsDir, { recursive: true });
    fs.writeFileSync(
      path.join(attemptsDir, 'att-demochange-1.json'),
      `${JSON.stringify({ id: 'att-demochange-1', change: 'demochange', taskId: '1.1', state: 'implementing', history: [], evidence: { demo: [] } }, null, 2)}\n`,
    );
    const demoDir = factoryPath(dir, 'demo', 'att-demochange-1');
    fs.mkdirSync(demoDir, { recursive: true });
    fs.writeFileSync(path.join(demoDir, 'abc123-shot.png'), 'png-bytes');

    const dry = await idefactory(dir, ['scrap', 'demochange', '--dry-run', '--json']);
    assert.equal(dry.code, 0, dry.err + dry.out);
    const dryDoc = JSON.parse(dry.out);
    const demoEntry = dryDoc.remove.find((item) => item.category === 'demo-evidence');
    assert.ok(demoEntry, 'dry-run lists the demo evidence directory');
    assert.ok(fs.existsSync(demoDir), 'dry-run deletes nothing');

    const scrapped = await idefactory(dir, [
      'scrap', 'demochange', '--by', 'alice', '--reason', 'restart', '--confirm', '--json',
    ]);
    assert.equal(scrapped.code, 0, scrapped.err + scrapped.out);
    assert.ok(!fs.existsSync(demoDir), 'demo evidence directory removed');
    assert.ok(!fs.existsSync(path.join(attemptsDir, 'att-demochange-1.json')));
  } finally {
    cleanup(dir);
  }
});
