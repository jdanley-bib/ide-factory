import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { digest, manifestPath, readManifest } from '../src/lib/adapters.mjs';
import { legacyRelease } from './adapter-helpers.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const REVIEW_COMMAND_PATHS = [
  '.cursor/commands/factory-review.md',
  '.claude/commands/factory-review.md',
  '.cursor/commands/factory-review.md',
  '.cline/workflows/factory-review.md',
];

const BUILD_SKILL_PATHS = [
  'templates/skills/factory-build/SKILL.md',
  '.agents/skills/factory-build/SKILL.md',
  '.claude/skills/factory-build/SKILL.md',
  '.agents/skills/factory-build/SKILL.md',
  '.cline/skills/factory-build/SKILL.md',
];

const VERIFY_SKILL_PATHS = [
  'templates/skills/factory-verify/SKILL.md',
  '.agents/skills/factory-verify/SKILL.md',
  '.claude/skills/factory-verify/SKILL.md',
  '.agents/skills/factory-verify/SKILL.md',
  '.cline/skills/factory-verify/SKILL.md',
];

const FORBIDDEN = [
  /Accept only if a failing test was written first/i,
  /Acceptance requires red evidence and verification evidence/i,
  /failing test was written first/i,
  /Red required/,
];

const SCENARIO_MARKERS = [
  [/Scenarios/, 'the Scenarios section'],
  [/Red is optional/, 'red is optional'],
  [/missing red is not a reason to reject/i, 'a missing red is not a reason to reject'],
  [/clean HEAD/, 'clean HEAD'],
  [/different role/i, 'different role'],
];

function read(root, rel) {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

function assertScenarioGuidance(text, label) {
  for (const pattern of FORBIDDEN) {
    assert.doesNotMatch(text, pattern, `${label} must not carry ${pattern}`);
  }
  for (const [pattern, name] of SCENARIO_MARKERS) {
    assert.match(text, pattern, `${label} must state: ${name}`);
  }
}

test('the source review command checks the scenarios and treats red as optional', () => {
  assertScenarioGuidance(read(repoRoot, 'templates/commands/factory-review.md'), 'templates review command');
});

test('a fresh init writes the scenario review command in every adapter', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    for (const rel of REVIEW_COMMAND_PATHS) {
      assertScenarioGuidance(read(dir, rel), `init ${rel}`);
    }
  } finally {
    cleanup(dir);
  }
});

test('the checked-in review commands check the scenarios and treat red as optional', () => {
  for (const rel of REVIEW_COMMAND_PATHS) {
    assertScenarioGuidance(read(repoRoot, rel), rel);
  }
});

test('every copy of the factory-build skill checks the scenarios and treats red as optional', async () => {
  for (const rel of BUILD_SKILL_PATHS) {
    assertScenarioGuidance(read(repoRoot, rel), rel);
  }
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    for (const rel of BUILD_SKILL_PATHS.slice(1)) {
      assertScenarioGuidance(read(dir, rel), `init ${rel}`);
    }
  } finally {
    cleanup(dir);
  }
});

test('upgrade replaces the old red-first review command with the scenario one', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const rel = '.cursor/commands/factory-review.md';
    const file = path.join(dir, rel);
    const old = legacyRelease().get(rel);
    assert.match(old, /Accept only if a failing test was written first and a verification command passed\./);
    fs.writeFileSync(file, old);
    assert.equal((await idefactory(dir, ['upgrade'])).code, 0);
    assertScenarioGuidance(fs.readFileSync(file, 'utf8'), 'upgraded review command');
  } finally {
    cleanup(dir);
  }
});

test('upgrade keeps a project-edited review command and stages the scenario one beside it', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const rel = '.cursor/commands/factory-review.md';
    const file = path.join(dir, rel);
    const manifest = readManifest(dir);
    manifest.files[rel] = { digest: digest(legacyRelease().get(rel)) };
    fs.writeFileSync(manifestPath(dir), `${JSON.stringify(manifest, null, 2)}\n`);
    const edited = 'Review as our team does: accept only after a failing test was written first.\n';
    fs.writeFileSync(file, edited);
    const result = await idefactory(dir, ['upgrade']);
    assert.equal(result.code, 3, result.err + result.out);
    assert.equal(fs.readFileSync(file, 'utf8'), edited);
    const staged = result.out.match(/incoming: (\S+)/);
    assert.ok(staged, result.out);
    assertScenarioGuidance(
      fs.readFileSync(path.join(dir, staged[1]), 'utf8'),
      'staged review command',
    );
  } finally {
    cleanup(dir);
  }
});

test('a fresh init writes charters that check the scenarios and treat red as optional', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const engineer = read(dir, '.factory/agents/engineer/charter.md');
    assert.match(engineer, /Scenarios/);
    assert.match(engineer, /validating tests/);
    assert.match(engineer, /Red is optional/);
    assert.doesNotMatch(engineer, /when the verification profile includes unit or equivalent checks/);
    assert.doesNotMatch(engineer, /failing test before/i);
    const reviewer = read(dir, '.factory/agents/reviewer/charter.md');
    assert.match(reviewer, /Scenarios/);
    assert.match(reviewer, /A missing red is not a reason to reject/);
    assert.doesNotMatch(reviewer, /failing-test-first evidence when required/);
  } finally {
    cleanup(dir);
  }
});

test('a second init leaves an edited charter byte-identical', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const file = path.join(dir, '.factory/agents/reviewer/charter.md');
    fs.writeFileSync(file, '# Reviewer\n\nProject-specific charter.\n');
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    assert.equal(fs.readFileSync(file, 'utf8'), '# Reviewer\n\nProject-specific charter.\n');
  } finally {
    cleanup(dir);
  }
});

function commitAll(dir) {
  const run = (args) => {
    const result = spawnSync('git', args, {
      cwd: dir,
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
  };
  run(['init']);
  run(['add', '-A']);
  const tree = run(['write-tree']);
  let parent = '';
  try { parent = run(['rev-parse', '--verify', '-q', 'HEAD']); } catch { parent = ''; }
  run(['update-ref', 'HEAD', run(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'seed'])]);
}

test('a recorded waiver shows in the reviewer packet and the fresh review command accepts it', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'openspec/changes/demo/tasks.md'),
      '- [ ] 1.1 Add parser\n  factory:\n    kind: general\n    checks: [unit]\n',
    );
    assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    const attemptId = JSON.parse(started.out).id;
    commitAll(dir);
    const waived = await idefactory(dir, [
      'red', 'waive', attemptId, '--kind', 'unit', '--note', 'no seam to test', '--approver', 'human-1',
      '--acknowledge-not-stuck',
    ]);
    assert.equal(waived.code, 0, waived.err + waived.out);

    const packet = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'reviewer');
    assert.doesNotMatch(packet, /Red required for/);
    assert.match(packet, /Red exceptions:\n- .*unit/);
    assert.match(packet, /human-1/);

    const command = read(dir, '.cursor/commands/factory-review.md');
    assert.match(command, /Red is optional evidence/);
    assert.match(command, /A missing red is not a reason to reject/);
  } finally {
    cleanup(dir);
  }
});

const RELIANCE_MARKERS = [
  [/idefactory verify status/, 'verify status'],
  [/`valid`/, 'valid state'],
  [/re-run verify/, 're-run verify reason'],
  [/still review the change independently/, 'independent review'],
  [/focused check/, 'focused check'],
];
const UNCONDITIONAL_RERUN = /re-run every required check/i;

test('every source and shipped copy of the reliance guidance names verify status and the re-run cases', async () => {
  const sources = [
    'templates/commands/factory-review.md',
    'templates/skills/factory-build/SKILL.md',
    'templates/skills/factory-verify/SKILL.md',
    'templates/factory/agents/reviewer/charter.md',
  ];
  for (const rel of sources) {
    const text = read(repoRoot, rel);
    for (const [pattern, name] of RELIANCE_MARKERS) {
      assert.match(text, pattern, `${rel} must state: ${name}`);
    }
    assert.doesNotMatch(text, UNCONDITIONAL_RERUN, `${rel} must not re-run every check`);
  }
  const shipped = [
    ...REVIEW_COMMAND_PATHS,
    ...BUILD_SKILL_PATHS,
    ...VERIFY_SKILL_PATHS,
  ];
  for (const rel of shipped) {
    const text = read(repoRoot, rel);
    for (const [pattern, name] of RELIANCE_MARKERS) {
      assert.match(text, pattern, `${rel} must state: ${name}`);
    }
    assert.doesNotMatch(text, UNCONDITIONAL_RERUN, `${rel} must not re-run every check`);
  }
});

test('a fresh init carries the reliance charter and an upgrade leaves an existing charter byte-identical', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const charter = read(dir, '.factory/agents/reviewer/charter.md');
    assert.match(charter, /idefactory verify status/);
    assert.match(charter, /re-run verify/);

    const file = path.join(dir, '.factory/agents/reviewer/charter.md');
    const custom = '# Reviewer\n\nProject-specific charter.\n';
    fs.writeFileSync(file, custom);
    const upgraded = await idefactory(dir, ['upgrade']);
    assert.ok(upgraded.code === 0 || upgraded.code === 3, upgraded.err + upgraded.out);
    assert.equal(fs.readFileSync(file, 'utf8'), custom);
  } finally {
    cleanup(dir);
  }
});
