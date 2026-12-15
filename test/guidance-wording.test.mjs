import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { SKILL_DIRS } from '../src/lib/adapters.mjs';
import { repoRoot } from './helpers.mjs';

const RED_SKILLS = ['factory-build', 'factory-tdd', 'factory-verify'];
const ROUTINE_SKILLS = ['factory-run', 'factory-coordinator', 'factory-governance', 'factory-openspec'];
const RULES = ['.cursor/rules/factory.mdc', '.cline/rules/factory.md', '.github/agents/factory.agent.md'];
const TEMPLATE_RULES = ['templates/cursor/rules/factory.mdc', 'templates/cline/rules/factory.md', 'templates/copilot/factory.agent.md'];

function shippedCopies() {
  const skillCopies = SKILL_DIRS.flatMap((dir) => ROUTINE_SKILLS.map((skill) => `${dir}/${skill}/SKILL.md`));
  const redCopies = SKILL_DIRS.flatMap((dir) => RED_SKILLS.map((skill) => `${dir}/${skill}/SKILL.md`));
  return {
    templates: [...TEMPLATE_RULES, ...ROUTINE_SKILLS.map((s) => `templates/skills/${s}/SKILL.md`), ...RED_SKILLS.map((s) => `templates/skills/${s}/SKILL.md`)],
    installed: [...RULES, ...skillCopies, ...redCopies],
  };
}

function read(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8');
}

test('no shipped copy keeps the retired human-only sentences', () => {
  const retired = [/Only a human passes `--new-run`/, /Only the human may add that flag/, /ask the human first/i];
  const { templates, installed } = shippedCopies();
  for (const rel of [...templates, ...installed]) {
    for (const pattern of retired) assert.doesNotMatch(read(rel), pattern, rel);
  }
});

test('the routine block says condition stops clear without --new-run in every template', () => {
  for (const rel of TEMPLATE_RULES.concat(ROUTINE_SKILLS.map((s) => `templates/skills/${s}/SKILL.md`))) {
    const text = read(rel);
    const block = text.slice(text.indexOf('## Routine steps and external effects'));
    assert.match(block, /`vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`/, rel);
  }
});

test('each red skill says red is optional evidence and no step requires one', () => {
  const { templates, installed } = shippedCopies();
  for (const rel of [...templates, ...installed].filter((file) => RED_SKILLS.some((skill) => file.includes(`${skill}/`)))) {
    const text = read(rel);
    assert.match(text, /optional/i, rel);
    assert.doesNotMatch(text, /Red required for/, rel);
    assert.doesNotMatch(text, /failing test before production code/i, rel);
  }
});

test('a red skill that names a waiver keeps the warning and says the waiver replaces no verification', () => {
  const { templates, installed } = shippedCopies();
  for (const rel of [...templates, ...installed].filter((file) => RED_SKILLS.some((skill) => file.includes(`${skill}/`)))) {
    const text = read(rel);
    if (!text.includes('idefactory red waive')) continue;
    assert.match(text, /discouraged/i, rel);
    assert.match(text, /--acknowledge-not-stuck/, rel);
    assert.match(text, /does not replace passing verification/i, rel);
  }
});

test('the attempts documentation stop-rule prose names the retry classes and the authority levels', () => {
  const attemptsDoc = read('docs/attempts-evidence-and-recovery.md');
  const section = attemptsDoc.slice(attemptsDoc.indexOf('## Blocked states'), attemptsDoc.indexOf('## Autonomy report'));
  for (const word of ['safe', 'only-after-change', 'never', '`agent`', '`independent`', '`human`']) {
    assert.ok(section.includes(word), word);
  }
  assert.match(section, /authority table|## Blocked states and authority/);
});
