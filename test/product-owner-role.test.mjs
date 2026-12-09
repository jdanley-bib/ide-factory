import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('init installs product-owner role, 8-role team.md, routing.md, and factory-intake across adapters', async () => {
  const dir = tempProject();
  try {
    const res = await idefactory(dir, ['init', '--tools', 'grok-build,claude,copilot,cline'], NEUTRAL);
    assert.equal(res.code, 0, res.err + res.out);

    const charter = read(dir, '.factory/agents/product-owner/charter.md');
    const history = read(dir, '.factory/agents/product-owner/history.md');
    assert.match(charter, /ASSUMPTION/);
    assert.match(charter, /outcome metric/i);
    assert.match(charter, /non-goals/i);
    assert.match(charter, /1 to 5/);
    assert.match(charter, /at most 3/);
    assert.match(charter, /Refuse if asked to approve your own/i);
    assert.match(charter, /do not implement product code/i);
    assert.match(history, /# History/);

    const team = read(dir, '.factory/team.md');
    assert.match(team, /\| Product Owner \| product-owner \|/);
    assert.match(team, /does not implement product code or approve its own brief/);

    const routing = read(dir, '.factory/routing.md');
    assert.match(routing, /Intake \/ value brief \| Product Owner \| Lead \| Human PO/);

    for (const rel of [
      '.agents/skills/factory-intake/SKILL.md',
      '.claude/skills/factory-intake/SKILL.md',
      '.cline/skills/factory-intake/SKILL.md',
      '.cursor/commands/factory-intake.md',
      '.claude/commands/factory-intake.md',
      '.cline/workflows/factory-intake.md',
    ]) {
      assert.ok(fs.existsSync(path.join(dir, rel)), `missing ${rel}`);
    }

    const skill = read(dir, '.agents/skills/factory-intake/SKILL.md');
    assert.match(skill, /value-brief\.md/);
    assert.match(skill, /ASSUMPTION/);
    assert.match(skill, /Refuse self-approval/i);
  } finally {
    cleanup(dir);
  }
});

test('upgrade preserves existing roster files and warns when product-owner is missing or roster differs', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build'], NEUTRAL)).code, 0);
    fs.rmSync(path.join(dir, '.factory/agents/product-owner'), { recursive: true, force: true });
    const customTeam = '# Team\n\nCustom roster.\n';
    fs.writeFileSync(path.join(dir, '.factory/team.md'), customTeam);

    const up = await idefactory(dir, ['upgrade'], NEUTRAL);
    assert.equal(up.code, 0, up.err + up.out);
    assert.equal(read(dir, '.factory/team.md'), customTeam);
    assert.equal(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')), false);
    assert.match(up.out, /Warning:.*missing role\(s\): product-owner.*--force-roster/i);
    assert.match(up.out, /Warning:.*differ from current templates:.*\.factory\/team\.md.*--force-roster/i);
  } finally {
    cleanup(dir);
  }
});

test('governance baseline rule 1 permits PO-drafted briefs and prohibits PO self-approval and silent scope expansion', () => {
  for (const rel of ['templates/factory/governance.md', '.factory/governance.md']) {
    const text = read(repoRoot, rel);
    assert.match(text, /1\. \*\*Human-owned scope\.\*\*/);
    assert.match(text, /Product Owner role may draft a `value-brief\.md`/);
    assert.match(text, /marking unevidenced claims as `ASSUMPTION`/);
    assert.match(text, /may not approve its own brief, expand scope silently, merge, or deploy\./);
  }
});

test('personas.md documents the human Product Owner and Product Owner agent boundary', () => {
  const personas = read(repoRoot, '.factory/product/personas.md');
  assert.match(personas, /Human Product \/ Tech Owner/);
  assert.match(personas, /Product Owner Agent \(`product-owner`\)/);
  assert.match(personas, /value-brief\.md/);
});
