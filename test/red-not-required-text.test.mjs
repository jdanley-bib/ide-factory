import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { repoRoot, cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, writeJson } from './factory-project.mjs';

const CHANGE = 'openspec/changes/demo';

const RED_REQUIRED = [
  /Red required for/,
  /failing test before production code/i,
  /propose a no-red method/i,
  /red-first/i,
];

function assertNoRedRequirement(text, label) {
  for (const pattern of RED_REQUIRED) assert.doesNotMatch(text, pattern, label);
}

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

async function seed(dir) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const configFile = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  config.governance.policyVersion = 1;
  fs.writeFileSync(configFile, JSON.stringify(config, null, 2));
  writeJson(dir, '.factory/checks.json', {
    schemaVersion: 1,
    checks: { unit: nodeCheck('process.exit(0)') },
  });
  write(dir, `${CHANGE}/proposal.md`, '# Change\n\n## Why\n\nThe parser must accept the setting without a red test first.\n\n## What Changes\n\n- scenario-driven build\n');
  write(dir, `${CHANGE}/specs/parser/spec.md`, [
    '## ADDED Requirements',
    '',
    '### Requirement: Parser accepts the setting',
    'The parser SHALL accept the setting.',
    '',
    '#### Scenario: Setting accepted',
    '- **WHEN** the setting is present',
    '- **THEN** the parser accepts it',
    '',
  ].join('\n'));
  write(dir, `${CHANGE}/tasks.md`, [
    '- [ ] 1.1 Tune the parser setting',
    '  factory:',
    '    kind: general',
    '    dependencies: []',
    '    taskType: code',
    '    checks: [unit]',
    '    verificationProfile: cli',
    '    roles: [engineer, reviewer, scribe]',
    '    specs: [parser]',
    '',
  ].join('\n'));
  const synced = await idefactory(dir, ['sync-tasks', 'demo'], {}, { rawRegistry: true });
  assert.equal(synced.code, 0, synced.err + synced.out);
  commitAll(dir);
}

async function startAttempt(dir) {
  const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
  assert.equal(started.code, 0, started.err + started.out);
  const { id } = JSON.parse(started.out);
  const moved = await idefactory(dir, [
    'attempt', 'transition', id, 'implementing', '--evidence', JSON.stringify({ implementerId: 'engineer-1' }),
  ]);
  assert.equal(moved.code, 0, moved.err + moved.out);
  return id;
}

function shippedTemplates(dir = path.join(repoRoot, 'templates')) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return shippedTemplates(file);
    return /\.(md|mdc)$/.test(entry.name) ? [file] : [];
  });
}

test('the packets for the engineer and the reviewer state no red requirement and keep the red command', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    for (const role of ['engineer', 'reviewer']) {
      const packet = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), role);
      assertNoRedRequirement(packet, `${role} packet`);
      assert.match(packet, /verify run --red/, `${role} packet keeps the optional red command`);
      assert.match(packet, /Scenarios \(/, `${role} packet carries the Scenarios section`);
    }
  } finally {
    cleanup(dir);
  }
});

test('the implementing run request, status, verify status, and requirements text state no red requirement', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    const attemptId = await startAttempt(dir);
    const run = await idefactory(dir, ['run', '--change', 'demo']);
    assertNoRedRequirement(run.out, 'run request');
    const status = await idefactory(dir, ['status']);
    assertNoRedRequirement(status.out, 'status');
    const verifyText = await idefactory(dir, ['verify', 'status', attemptId]);
    assertNoRedRequirement(verifyText.out, 'verify status');
    const requirements = await idefactory(dir, ['requirements', 'demo', '1.1']);
    assertNoRedRequirement(requirements.out, 'requirements');
    assert.match(requirements.out, /Red may be recorded for: unit/);
  } finally {
    cleanup(dir);
  }
});

test('every shipped template states no red requirement and still names the red commands', () => {
  const files = shippedTemplates();
  assert.ok(files.length > 20, `found ${files.length} templates`);
  const red = files.filter((file) => /verify run .*--red|red waive|red invalidate/.test(fs.readFileSync(file, 'utf8')));
  assert.ok(red.length > 0, 'a shipped template still names a red command');
  for (const file of files) {
    assertNoRedRequirement(fs.readFileSync(file, 'utf8'), path.relative(repoRoot, file));
  }
});
