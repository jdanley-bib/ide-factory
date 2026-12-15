import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SKILL_DIRS } from '../src/lib/adapters.mjs';
import { STOP_RULES_INSTALLED, STOP_RULES_TEMPLATE, renderGuidanceBlock } from '../scripts/build-guidance.mjs';
import { repoRoot } from './helpers.mjs';

const BLOCK_SKILLS = ['factory-run', 'factory-coordinator', 'factory-governance', 'factory-openspec', 'factory-status', 'factory-plan', 'factory-review'];
const RULES = ['.cursor/rules/factory.mdc', '.cline/rules/factory.md', '.github/agents/factory.agent.md'];

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

const blockCopies = [
  ...RULES,
  ...BLOCK_SKILLS.map((skill) => `templates/skills/${skill}/SKILL.md`),
  ...SKILL_DIRS.flatMap((dir) => BLOCK_SKILLS.map((skill) => `${dir}/${skill}/SKILL.md`)),
];

test('the rendered block gives the bounded recovery and the route for an old unclassified stop', () => {
  const block = renderGuidanceBlock();
  assert.match(block, /`invalid-evidence-input`: the transition was refused before the attempt changed/);
  assert.match(block, /idefactory attempt preflight <attemptId> <state> --evidence-file <file> --json/);
  assert.match(block, /temporary directory outside the project/);
  assert.match(block, /A repeat is never an approval/);
  assert.match(block, /An `unclassified` stop of `attempt transition` whose attempt state did not change: run the same preflight/);
});

test('the recovery text does not tell an agent to approve, reset, or repair', () => {
  const block = renderGuidanceBlock();
  const line = block.split('\n').find((text) => text.includes('`invalid-evidence-input`:'));
  assert.ok(line);
  assert.doesNotMatch(line, /idefactory approve|--new-run|idefactory resume|attempt reopen/);
});

test('the generated stop-rules reference carries the recovery text and every target copy links to it', () => {
  for (const rel of [STOP_RULES_TEMPLATE, STOP_RULES_INSTALLED]) {
    const text = read(rel);
    assert.ok(text.includes('`invalid-evidence-input`: the transition was refused'), rel);
    assert.ok(text.includes('idefactory attempt preflight'), rel);
  }
  for (const rel of blockCopies) {
    const text = read(rel);
    assert.ok(text.includes(STOP_RULES_INSTALLED), rel);
  }
});

test('the build and review skills name the preflight in every copy', () => {
  for (const skill of ['factory-build', 'factory-review']) {
    for (const rel of [`templates/skills/${skill}/SKILL.md`, ...SKILL_DIRS.map((dir) => `${dir}/${skill}/SKILL.md`)]) {
      assert.match(read(rel), /idefactory attempt preflight <attemptId>/, rel);
    }
  }
});

test('the attempts documentation names the code, the preflight, and the evidence file route', () => {
  const attemptsDoc = read('docs/attempts-evidence-and-recovery.md');
  assert.match(attemptsDoc, /`invalid-evidence-input`/);
  assert.match(attemptsDoc, /idefactory attempt preflight <attemptId> <state>/);
  assert.match(attemptsDoc, /Recovering from a refused transition/);
  assert.match(attemptsDoc, /never an approval/);
});
