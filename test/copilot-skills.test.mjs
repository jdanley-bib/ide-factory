import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderAdapters } from '../src/lib/adapters.mjs';
import { skillCover } from '../src/lib/tools.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };
const NEW_SKILLS = { 'factory-status': 'factory-coordinator', 'factory-plan': 'factory-openspec', 'factory-review': 'reviewer charter' };
const COMMAND_NAMES = ['factory-status', 'factory-intake', 'factory-discover', 'factory-requirements', 'factory-triage', 'factory-plan', 'factory-build', 'factory-run', 'factory-full', 'factory-review', 'factory-scrap', 'factory-setup', 'factory-product-draft'];

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('each new skill template directs the session and names no model launcher', () => {
  for (const [skill, target] of Object.entries(NEW_SKILLS)) {
    const text = read(repoRoot, `templates/skills/${skill}/SKILL.md`);
    assert.match(text, new RegExp(`name: ${skill}\\n`), skill);
    assert.ok(text.includes(target), `${skill} names ${target}`);
    assert.match(text, /The IDE session model does the work\./, skill);
    assert.match(text, /No model launcher is run\./, skill);
  }
});

test('each new skill exists in every directory in use for each selection', async () => {
  for (const tools of [['copilot'], ['grok-build', 'claude'], ['claude', 'cline'], ['grok-build', 'copilot', 'claude', 'cline']]) {
    const dir = tempProject();
    try {
      const result = await idefactory(dir, ['init', '--tools', tools.join(',')], NEUTRAL);
      assert.equal(result.code, 0, result.err + result.out);
      for (const skillDir of skillCover(tools)) {
        for (const skill of Object.keys(NEW_SKILLS)) {
          assert.ok(fs.existsSync(path.join(dir, skillDir, skill, 'SKILL.md')), `${skillDir}/${skill}`);
        }
      }
    } finally {
      cleanup(dir);
    }
  }
});

test('a Copilot-only install has a skill for every command name and no factory prompt files', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['init', '--tools', 'copilot'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    for (const name of COMMAND_NAMES) {
      assert.ok(fs.existsSync(path.join(dir, '.agents/skills', name, 'SKILL.md')), name);
    }
    assert.equal(fs.existsSync(path.join(dir, '.github/prompts')), false);
  } finally {
    cleanup(dir);
  }
});

test('the rendering for copilot has no prompt files and the legacy rendering keeps them', () => {
  const dir = tempProject();
  try {
    const prompts = (entries) => entries.filter((entry) => /^\.github\/prompts\/factory-.*\.prompt\.md$/.test(entry.path));
    assert.equal(prompts(renderAdapters(dir, { selection: ['copilot'] })).length, 0);
    assert.equal(prompts(renderAdapters(dir, { selection: ['grok-build', 'copilot', 'claude', 'cline'] })).length, 0);
    assert.deepEqual(
      prompts(renderAdapters(dir, { selection: undefined })).map((entry) => entry.name).sort(),
      [...COMMAND_NAMES].sort(),
    );
  } finally {
    cleanup(dir);
  }
});

test('selecting copilot retires unmodified factory prompt files and never touches opsx prompts', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'claude'], NEUTRAL)).code, 0);
    fs.writeFileSync(path.join(dir, '.factory/config.json'), `${JSON.stringify(
      Object.fromEntries(Object.entries(JSON.parse(read(dir, '.factory/config.json'))).filter(([key]) => key !== 'tools')),
      null,
      2,
    )}\n`);
    assert.equal((await idefactory(dir, ['upgrade'], NEUTRAL)).code, 0);
    const factoryPrompt = '.github/prompts/factory-status.prompt.md';
    const editedPrompt = '.github/prompts/factory-plan.prompt.md';
    const opsx = '.github/prompts/opsx-propose.prompt.md';
    assert.ok(fs.existsSync(path.join(dir, factoryPrompt)));
    fs.appendFileSync(path.join(dir, editedPrompt), '\nTeam edit.\n');
    fs.writeFileSync(path.join(dir, opsx), 'OpenSpec prompt.\n');

    const result = await idefactory(dir, ['tools', 'set', 'copilot'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.equal(fs.existsSync(path.join(dir, factoryPrompt)), false);
    assert.match(read(dir, editedPrompt), /Team edit\./);
    assert.equal(read(dir, opsx), 'OpenSpec prompt.\n');
  } finally {
    cleanup(dir);
  }
});
