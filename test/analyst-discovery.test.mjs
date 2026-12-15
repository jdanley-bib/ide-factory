import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('init installs analyst role, 9-role team.md, routing.md, and factory-discover across adapters', async () => {
  const dir = tempProject();
  try {
    const res = await idefactory(dir, ['init', '--tools', 'grok-build,claude,copilot,cline'], NEUTRAL);
    assert.equal(res.code, 0, res.err + res.out);

    const charter = read(dir, '.factory/agents/analyst/charter.md');
    const history = read(dir, '.factory/agents/analyst/history.md');
    assert.match(charter, /ASSUMPTION/);
    assert.match(charter, /Problem evidence/);
    assert.match(charter, /\*\*Users\*\*/);
    assert.match(charter, /\*\*Assumptions\*\*/);
    assert.match(charter, /at most 3/);
    assert.match(charter, /one question at a time/);
    assert.match(charter, /no network calls/);
    assert.match(charter, /web or market research/);
    assert.match(charter, /template:unfilled/);
    assert.match(charter, /not evidence/);
    assert.match(charter, /Refuse if asked to approve your own/);
    assert.match(charter, /do not implement product code/i);
    assert.match(charter, /PRD/);
    assert.match(history, /# History/);

    const team = read(dir, '.factory/team.md');
    assert.match(team, /\| Analyst \| analyst \| active \|/);

    const routing = read(dir, '.factory/routing.md');
    assert.match(routing, /Discovery brief \| Analyst \| Lead \| Human PO/);

    for (const rel of [
      '.agents/skills/factory-discover/SKILL.md',
      '.claude/skills/factory-discover/SKILL.md',
      '.cline/skills/factory-discover/SKILL.md',
      '.cursor/commands/factory-discover.md',
      '.claude/commands/factory-discover.md',
      '.cline/workflows/factory-discover.md',
    ]) {
      assert.ok(fs.existsSync(path.join(dir, rel)), `missing ${rel}`);
    }

    const skill = read(dir, '.agents/skills/factory-discover/SKILL.md');
    assert.match(skill, /discovery-brief\.md/);
    assert.match(skill, /ASSUMPTION/);
    assert.match(skill, /no network/i);
    assert.match(skill, /one question at a time/);
    assert.match(skill, /at most 3/);
    assert.match(skill, /Refuse self-approval/);
  } finally {
    cleanup(dir);
  }
});

test('upgrade preserves existing roster files and warns when analyst is missing', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build'], NEUTRAL)).code, 0);
    fs.rmSync(path.join(dir, '.factory/agents/analyst'), { recursive: true, force: true });
    const customTeam = '# Team\n\nCustom roster.\n';
    fs.writeFileSync(path.join(dir, '.factory/team.md'), customTeam);

    const up = await idefactory(dir, ['upgrade'], NEUTRAL);
    assert.equal(up.code, 0, up.err + up.out);
    assert.equal(read(dir, '.factory/team.md'), customTeam);
    assert.equal(fs.existsSync(path.join(dir, '.factory/agents/analyst/charter.md')), false);
    assert.match(up.out, /Warning:.*missing role\(s\): analyst.*--force-roster/i);
  } finally {
    cleanup(dir);
  }
});

test('personas.md documents the human part in discovery and the Analyst agent', () => {
  const personas = read(repoRoot, '.factory/product/personas.md');
  assert.match(personas, /Analyst Agent \(`analyst`\)/);
  assert.match(personas, /discovery-brief\.md/);
});
