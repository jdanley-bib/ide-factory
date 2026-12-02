import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';
import { extractSection } from './guidance-sections.mjs';

const SKILLS = ['factory-run', 'factory-cloud', 'factory-governance', 'factory-coordinator'];
const SKILL_DIRS = ['.agents/skills', '.claude/skills', '.cline/skills', '.cursor/skills', '.github/skills'];
const TARGET = 'github:jdanley-bib/ide-factory';

function template(skill) {
  return fs.readFileSync(path.join(repoRoot, 'templates/skills', skill, 'SKILL.md'), 'utf8');
}

export function driftedCopies(root, dirs, skills = SKILLS) {
  const drifted = [];
  for (const skill of skills) {
    const expected = extractSection(template(skill), '## Reflection');
    for (const dir of dirs) {
      const file = path.join(root, dir, skill, 'SKILL.md');
      const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
      if (extractSection(text, '## Reflection') !== expected || expected === null) drifted.push(`${dir}/${skill}`);
    }
  }
  return drifted;
}

test('the factory-run skill tells the agent to run reflect run when the run stops', () => {
  const section = extractSection(template('factory-run'), '## Reflection');
  assert.match(section, /When the run stops, run `idefactory reflect run`/);
  assert.match(section, /only in a local session, never in a cloud run/);
  assert.match(section, new RegExp(`idefactory authorize --action share-report --target ${TARGET}`));
});

test('the factory-cloud skill names reflect run and says never to run reflect submit', () => {
  const section = extractSection(template('factory-cloud'), '## Reflection');
  assert.match(section, /`idefactory reflect run`/);
  assert.match(section, /Never run `idefactory reflect submit` in a cloud run/);
});

test('the factory-governance skill says the agent does not turn sharing on and gates submit on authorize', () => {
  const section = extractSection(template('factory-governance'), '## Reflection');
  assert.match(section, /does not run `idefactory reflect share on`/);
  assert.match(section, /`idefactory reflect submit` is allowed only when that reports `authorized: true`/);
  assert.match(section, /idefactory authorize --action share-report/);
  assert.match(section, /sharing-off/);
});

test('the factory-coordinator skill carries the same rules', () => {
  const section = extractSection(template('factory-coordinator'), '## Reflection');
  assert.match(section, /`idefactory reflect run`/);
  assert.match(section, /never in a cloud run/);
  assert.match(section, /Do not run `idefactory reflect share on` for yourself/);
});

test('every skill copy in this repository carries the template wording', () => {
  assert.deepEqual(driftedCopies(repoRoot, SKILL_DIRS), []);
  for (const skill of SKILLS) {
    for (const dir of SKILL_DIRS) {
      assert.equal(fs.readFileSync(path.join(repoRoot, dir, skill, 'SKILL.md'), 'utf8'), template(skill), `${dir}/${skill}`);
    }
  }
});

test('a copy that differs from the template is reported', () => {
  const dir = tempProject();
  try {
    for (const skillDir of SKILL_DIRS) {
      for (const skill of SKILLS) {
        const file = path.join(dir, skillDir, skill, 'SKILL.md');
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, template(skill));
      }
    }
    assert.deepEqual(driftedCopies(dir, SKILL_DIRS), []);
    const edited = path.join(dir, '.claude/skills/factory-cloud/SKILL.md');
    fs.writeFileSync(edited, fs.readFileSync(edited, 'utf8').replace('Never run `idefactory reflect submit`', 'Run `idefactory reflect submit`'));
    assert.deepEqual(driftedCopies(dir, SKILL_DIRS), ['.claude/skills/factory-cloud']);
  } finally {
    cleanup(dir);
  }
});

test('init installs the reflection guidance into every skill directory in use', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const installed = SKILL_DIRS.filter((d) => fs.existsSync(path.join(dir, d, 'factory-run', 'SKILL.md')));
    assert.ok(installed.includes('.agents/skills'));
    assert.deepEqual(driftedCopies(dir, installed), []);
  } finally {
    cleanup(dir);
  }
});
