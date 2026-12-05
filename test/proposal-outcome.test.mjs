import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { repoRoot } from './helpers.mjs';

const CUTOFF = '2026-12-05';
const SECTION = /^## Outcome and cost\s*$/m;
const RULE = /^\s+- A proposal that adds a gate, check, or lockout states the observed friction or outcome it serves and the cost it adds, under a `## Outcome and cost` section\./m;

function createdDate(dir) {
  const file = path.join(dir, '.openspec.yaml');
  if (!fs.existsSync(file)) return null;
  const match = fs.readFileSync(file, 'utf8').match(/^created:\s*["']?(\d{4}-\d{2}-\d{2})["']?\s*$/m);
  return match ? match[1] : null;
}

function isActive(dir) {
  const tasks = path.join(dir, 'tasks.md');
  return fs.existsSync(tasks) && /^- \[ \] /m.test(fs.readFileSync(tasks, 'utf8'));
}

function needsOutcome(dir) {
  const created = createdDate(dir);
  return created === null || created >= CUTOFF;
}

/** Active changes that need the section and do not have it. */
function missingOutcomeSection(changesDir) {
  const missing = [];
  for (const entry of fs.readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive') continue;
    const dir = path.join(changesDir, entry.name);
    if (!fs.existsSync(path.join(dir, 'proposal.md')) || !isActive(dir) || !needsOutcome(dir)) continue;
    const proposal = fs.readFileSync(path.join(dir, 'proposal.md'), 'utf8');
    const match = proposal.match(/^## Outcome and cost\s*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
    const body = match ? match[1].trim() : '';
    const names = /\bno (gate|check|lockout)\b/i.test(body) || (/\b(outcome|friction)\b/i.test(body) && /\bcost\b/i.test(body));
    if (!SECTION.test(proposal) || !names) missing.push(entry.name);
  }
  return missing;
}

function fixtureChanges(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'proposal-outcome-'));
  for (const [name, { created, proposal, tasks = '- [ ] 1.1 Do it\n' }] of Object.entries(files)) {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { recursive: true });
    if (created !== undefined) fs.writeFileSync(path.join(dir, '.openspec.yaml'), `schema: spec-driven\ncreated: ${created}\n`);
    fs.writeFileSync(path.join(dir, 'proposal.md'), proposal);
    fs.writeFileSync(path.join(dir, 'tasks.md'), tasks);
  }
  return root;
}

const WITH_SECTION = '# Change\n\n## Why\n\nx\n\n## Outcome and cost\n\nFriction: reviewers missed a stop. Cost: one more check per proposal.\n';
const NO_GATE = '# Change\n\n## Outcome and cost\n\nThis change adds no gate, check, or lockout.\n';
const WITHOUT_SECTION = '# Change\n\n## Why\n\nx\n';

test('config.yaml carries the proposal rule that asks for an outcome and a cost', () => {
  const config = fs.readFileSync(path.join(repoRoot, 'openspec/config.yaml'), 'utf8');
  assert.match(config, RULE);
});

test('every active proposal created on or after the cutoff has the outcome and cost section', () => {
  assert.deepEqual(missingOutcomeSection(path.join(repoRoot, 'openspec/changes')), []);
});

test('a proposal created after the cutoff without the section is flagged', () => {
  const root = fixtureChanges({
    'missing-section': { created: '2026-12-05', proposal: WITHOUT_SECTION },
    'has-section': { created: '2026-12-06', proposal: WITH_SECTION },
    'no-gate-line': { created: '2026-12-07', proposal: NO_GATE },
  });
  try {
    assert.deepEqual(missingOutcomeSection(root), ['missing-section']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an unreadable created date needs the section, and an unparsable one counts as after the cutoff', () => {
  const root = fixtureChanges({
    'no-openspec-yaml': { created: undefined, proposal: WITHOUT_SECTION },
    'garbled-date': { created: 'soon', proposal: WITHOUT_SECTION },
    'no-openspec-yaml-with-section': { created: undefined, proposal: WITH_SECTION },
  });
  try {
    fs.writeFileSync(path.join(root, 'garbled-date', '.openspec.yaml'), 'created: soon\n');
    assert.deepEqual(missingOutcomeSection(root).sort(), ['garbled-date', 'no-openspec-yaml']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('proposals created before the cutoff are exempt', () => {
  const root = fixtureChanges({
    'old-change': { created: '2026-11-27', proposal: WITHOUT_SECTION },
  });
  try {
    assert.deepEqual(missingOutcomeSection(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('finished changes are not active and are not checked', () => {
  const root = fixtureChanges({
    'finished-change': { created: '2026-12-06', proposal: WITHOUT_SECTION, tasks: '- [x] 1.1 Done\n' },
  });
  try {
    assert.deepEqual(missingOutcomeSection(root), []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the open changes in this repository that predate the cutoff are unaffected', () => {
  const changes = path.join(repoRoot, 'openspec/changes');
  const older = fs.readdirSync(changes, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
    .map((entry) => path.join(changes, entry.name))
    .filter((dir) => createdDate(dir) !== null && createdDate(dir) < CUTOFF);
  assert.ok(older.length >= 10, `found ${older.length} older open changes`);
  for (const dir of older) assert.ok(!needsOutcome(dir), path.basename(dir));
});
