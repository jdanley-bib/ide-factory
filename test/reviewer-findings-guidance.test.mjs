import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { repoRoot } from './helpers.mjs';

const ADAPTER_ROOTS = ['.cursor', '.claude', '.agents', '.github', '.cline'];

function copies() {
  const list = [
    'templates/factory/agents/reviewer/charter.md',
    'templates/factory/agents/security-reviewer/charter.md',
    'templates/factory/ceremonies.md',
    'templates/skills/factory-review/SKILL.md',
    'templates/commands/factory-review.md',
    '.factory/agents/reviewer/charter.md',
    '.factory/agents/security-reviewer/charter.md',
    '.factory/ceremonies.md',
  ];
  for (const root of ADAPTER_ROOTS) {
    list.push(`${root}/skills/factory-review/SKILL.md`);
  }
  list.push(
    '.cursor/commands/factory-review.md',
    '.claude/commands/factory-review.md',
    '.github/prompts/factory-review.prompt.md',
    '.cline/workflows/factory-review.md',
  );
  return list;
}

test('every shipped reviewer guidance copy records findings and never asks for a lockout on rejection', () => {
  for (const rel of copies()) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    const isCeremonies = rel.endsWith('ceremonies.md');
    assert.match(text, isCeremonies ? /records findings/ : /findings/, `${rel} names findings`);
    assert.doesNotMatch(text, /(?:ask for|run|request) (?:the )?`?idefactory lockout/i, `${rel} asks for a lockout`);
    assert.doesNotMatch(text, /idefactory lockout create/, `${rel} tells the reviewer to create a lockout`);
    assert.doesNotMatch(text, /Rejection writes a lockout/i, `${rel} says rejection writes a lockout`);
  }
});

test('the governance skill says when the factory writes a lockout and that a person can still create one', () => {
  for (const rel of ['templates/skills/factory-governance/SKILL.md', ...ADAPTER_ROOTS.map((root) => `${root}/skills/factory-governance/SKILL.md`)]) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    for (const cause of ['retry-cap', 'identity-conflict', 'untrusted-evidence']) {
      assert.match(text, new RegExp(cause), `${rel} names ${cause}`);
    }
    assert.match(text, /A person can still create one by hand/, rel);
  }
});
