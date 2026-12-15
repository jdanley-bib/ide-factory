import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { repoRoot } from './helpers.mjs';

const TOOL_ROOTS = ['.cursor', '.claude', '.agents', '.github', '.cline'];

function governanceCopies() {
  return ['templates/skills/factory-governance/SKILL.md', ...TOOL_ROOTS.map((root) => `${root}/skills/factory-governance/SKILL.md`)];
}

test('the gates documentation and every governance skill copy document notify, the recipes, and the scheduled reminder', () => {
  for (const rel of ['docs/gates-tiers-and-done.md', ...governanceCopies()]) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.match(text, /"notify"/, `${rel} shows the notify setting`);
    assert.match(text, /notify-send/, `${rel} has a desktop recipe`);
    assert.match(text, /osascript/, `${rel} has a macOS recipe`);
    assert.match(text, /BurntToast/, `${rel} has a Windows recipe`);
    assert.match(text, /IDEFACTORY_TEAMS_WEBHOOK/, `${rel} has a Teams recipe that keeps the URL in an environment variable`);
    assert.match(text, /idefactory approvals pending --notify/, `${rel} names the scheduled command`);
    assert.match(text, /cron/, `${rel} names a scheduler`);
  }
});
