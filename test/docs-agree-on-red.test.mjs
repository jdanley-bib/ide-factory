import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderAdapters } from '../src/lib/adapters.mjs';
import { repoRoot } from './helpers.mjs';
import { findRedRequired } from './red-statements.mjs';

const governance = fs.readFileSync(path.join(repoRoot, 'templates/factory/governance.md'), 'utf8');
const LIVING_DOCS = [
  'README.md',
  'docs/install-and-tools.md',
  'docs/team-and-workflow.md',
  'docs/gates-tiers-and-done.md',
  'docs/attempts-evidence-and-recovery.md',
  'docs/commands.md',
  'docs/cloud-and-board.md',
];
const livingDocs = LIVING_DOCS.map((rel) => ({ rel, text: fs.readFileSync(path.join(repoRoot, rel), 'utf8') }));
const readme = livingDocs[0].text;

const OLD_STEP_5 = 'Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD, test checks have a recorded red failure, and the reviewer id differs from the implementer.';

function markdownUnder(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownUnder(file);
    return /\.(md|mdc)$/.test(entry.name) ? [file] : [];
  });
}

function ruleLine(number) {
  const line = governance.split('\n').find((text) => text.startsWith(`${number}. `));
  assert.ok(line, `governance rule ${number} exists`);
  return line;
}

test('governance rules 12 and 13 say red is optional and name no red as a requirement', () => {
  assert.match(ruleLine(12), /Red is optional evidence, and no transition, handoff, acceptance, or completion requires one\./);
  assert.match(ruleLine(13), /No transition, handoff, acceptance, or completion requires a failing test, a red record, a red exception, or a `no-red` method\./);
  assert.deepEqual(findRedRequired(governance), []);
});

test('governance rule 2 names the IDE session as the only model budget', () => {
  assert.equal(
    ruleLine(2),
    '2. **IDE models only.** The IDE session the human opened is the only model budget.',
  );
});

test('the hub completion step does not require a red and no living doc requires one', () => {
  const step5 = readme.split('\n').find((line) => line.includes('Completion fails closed'));
  assert.ok(step5, 'hub completion step is present');
  assert.deepEqual(findRedRequired(step5), []);
  for (const { rel, text } of livingDocs) {
    assert.deepEqual(findRedRequired(text), [], rel);
  }
});

test('the red check flags the old README step 5 sentence and passes optional wording', () => {
  assert.equal(findRedRequired(OLD_STEP_5).length, 1);
  assert.deepEqual(findRedRequired('A failing test is optional and never required.'), []);
  assert.deepEqual(
    findRedRequired('Red is optional evidence, and no transition, handoff, acceptance, or completion requires one.'),
    [],
  );
});

test('every shipped template and rendered adapter copy states no red requirement', () => {
  const templates = markdownUnder(path.join(repoRoot, 'templates'));
  assert.ok(templates.length > 20, `found ${templates.length} templates`);
  const offenders = [];
  for (const file of templates) {
    for (const hit of findRedRequired(fs.readFileSync(file, 'utf8'))) {
      offenders.push(`${path.relative(repoRoot, file)}:${hit.line}`);
    }
  }
  for (const entry of renderAdapters(repoRoot)) {
    if (typeof entry.content !== 'string') continue;
    for (const hit of findRedRequired(entry.content)) offenders.push(`${entry.path}:${hit.line}`);
  }
  assert.deepEqual(offenders, []);
});
