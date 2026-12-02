import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { digest, manifestPath, readManifest } from '../src/lib/adapters.mjs';
import {
  TOOL_IDS,
  parseToolList,
  resolveSelection,
  resolveToolIds,
  runtimeTool,
  skillCover,
  toolFor,
} from '../src/lib/tools.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };

function hashTree(dir) {
  const out = [];
  const walk = (rel) => {
    for (const name of fs.readdirSync(path.join(dir, rel)).sort()) {
      const next = rel ? `${rel}/${name}` : name;
      if (fs.statSync(path.join(dir, next)).isDirectory()) walk(next);
      else out.push(`${next} ${digest(fs.readFileSync(path.join(dir, next), 'utf8'))}`);
    }
  };
  walk('');
  return out.filter((line) => !line.startsWith('.factory/ledger.jsonl'));
}

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('every registry id resolves and the cursor alias means grok-build', () => {
  assert.deepEqual(TOOL_IDS, ['grok-build', 'copilot', 'claude', 'cline']);
  for (const id of TOOL_IDS) assert.equal(toolFor(id).id, id);
  assert.equal(toolFor('cursor').id, 'grok-build');
  assert.deepEqual(resolveToolIds(['cursor', 'grok-build']), ['grok-build']);
});

test('an unknown tool id is refused and names the valid ids', () => {
  assert.throws(() => resolveToolIds(['windsurf']), /unknown tool id: windsurf\. Valid ids: grok-build, copilot, claude, cline/);
  assert.deepEqual(parseToolList('none'), []);
  assert.deepEqual(parseToolList(''), []);
});

test('the skill cover is the smallest set that every selected tool reads', () => {
  assert.deepEqual(skillCover(['grok-build']), ['.agents/skills']);
  assert.deepEqual(skillCover(['grok-build', 'copilot']), ['.agents/skills']);
  assert.deepEqual(skillCover(['claude']), ['.claude/skills']);
  assert.deepEqual(skillCover(['grok-build', 'copilot', 'claude', 'cline']), [
    '.agents/skills',
    '.claude/skills',
    '.cline/skills',
  ]);
  assert.deepEqual(skillCover([]), ['.agents/skills']);
});

test('selection precedence is flag, environment, interactive answer, host tool, then neutral core', () => {
  assert.deepEqual(resolveSelection({ flag: 'claude', env: { IDEFACTORY_TOOLS: 'cline' } }), {
    tools: ['claude'],
    source: 'flag',
  });
  assert.deepEqual(resolveSelection({ env: { IDEFACTORY_TOOLS: 'cline' }, interactive: true, ask: () => ['claude'] }), {
    tools: ['cline'],
    source: 'environment',
  });
  assert.deepEqual(resolveSelection({ env: {}, interactive: true, ask: () => ['claude'] }), {
    tools: ['claude'],
    source: 'interactive',
  });
  assert.deepEqual(resolveSelection({ env: { CURSOR_AGENT: '1' } }), { tools: ['grok-build'], source: 'host' });
  assert.deepEqual(resolveSelection({ env: {} }), { tools: [], source: 'neutral-core' });
});

test('the runtime label reports the override, the detected host, or unknown', () => {
  assert.equal(runtimeTool({ IDEFACTORY_TOOL: 'copilot' }).label, 'copilot');
  assert.equal(runtimeTool({ CURSOR_AGENT: '1' }).label, 'grok-build');
  assert.equal(runtimeTool({}).label, 'unknown');
  const bad = runtimeTool({ IDEFACTORY_TOOL: 'nope' });
  assert.equal(bad.label, 'unknown');
  assert.equal(bad.invalid, 'nope');
});

test('a neutral-core init writes only the shared skills and the AGENTS.md section', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['init'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /Tools: none \(neutral core\)/);
    assert.match(result.out, /idefactory tools add <tool>/);
    assert.equal(JSON.parse(read(dir, '.factory/config.json')).tools.length, 0);
    assert.ok(fs.existsSync(path.join(dir, '.agents/skills/factory-coordinator/SKILL.md')));
    assert.match(read(dir, 'AGENTS.md'), /idefactory:start/);
    for (const rel of ['.cursor', '.claude', '.cline', '.github/agents']) {
      assert.equal(fs.existsSync(path.join(dir, rel)), false, rel);
    }
  } finally {
    cleanup(dir);
  }
});

test('a recorded selection is kept by a later init and by upgrade', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'claude'], NEUTRAL)).code, 0);
    const config = read(dir, '.factory/config.json');
    const again = await idefactory(dir, ['init'], { IDEFACTORY_TOOLS: 'cline', CURSOR_AGENT: '' });
    assert.equal(again.code, 0, again.err);
    assert.match(again.out, /existing selection kept/);
    assert.equal(read(dir, '.factory/config.json'), config);
    assert.equal((await idefactory(dir, ['upgrade'], NEUTRAL)).code, 0);
    assert.equal(read(dir, '.factory/config.json'), config);
    assert.equal(fs.existsSync(path.join(dir, '.cline')), false);
  } finally {
    cleanup(dir);
  }
});

test('tools add and remove with --dry-run change nothing on disk', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build'], NEUTRAL)).code, 0);
    const before = hashTree(dir);
    const added = await idefactory(dir, ['tools', 'add', 'copilot', '--dry-run'], NEUTRAL);
    assert.equal(added.code, 0, added.err);
    assert.match(added.out, /Dry run: nothing was written/);
    const removed = await idefactory(dir, ['tools', 'remove', 'grok-build', '--dry-run'], NEUTRAL);
    assert.equal(removed.code, 0, removed.err);
    assert.deepEqual(hashTree(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('tools remove retires an unmodified copy and removes only the factory section', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build,copilot'], NEUTRAL)).code, 0);
    const agent = '.github/agents/factory.agent.md';
    const instructions = '.github/copilot-instructions.md';
    fs.appendFileSync(path.join(dir, instructions), '\nTeam note.\n');
    const removed = await idefactory(dir, ['tools', 'remove', 'copilot'], NEUTRAL);
    assert.equal(removed.code, 0, removed.err + removed.out);
    assert.equal(fs.existsSync(path.join(dir, agent)), false);
    assert.match(removed.out, /retired {3}\.github\/agents\/factory\.agent\.md/);
    assert.match(read(dir, instructions), /Team note\./);
    assert.doesNotMatch(read(dir, instructions), /idefactory:start/);
    assert.match(removed.out, /section {3}\.github\/copilot-instructions\.md/);
    assert.equal(JSON.parse(read(dir, '.factory/config.json')).tools.includes('copilot'), false);
  } finally {
    cleanup(dir);
  }
});

test('a pinned copy survives tools remove', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build,copilot'], NEUTRAL)).code, 0);
    assert.equal((await idefactory(dir, ['adapters', 'pin', '.github/agents/factory.agent.md'], NEUTRAL)).code, 0);
    const removed = await idefactory(dir, ['tools', 'remove', 'copilot'], NEUTRAL);
    assert.equal(removed.code, 0, removed.err + removed.out);
    assert.ok(fs.existsSync(path.join(dir, '.github/agents/factory.agent.md')));
    assert.match(removed.out, /kept {6}\.github\/agents\/factory\.agent\.md: pinned/);
  } finally {
    cleanup(dir);
  }
});

test('a project factory section with project text keeps the text when the tool goes', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'claude'], NEUTRAL)).code, 0);
    fs.writeFileSync(path.join(dir, 'CLAUDE.md'), `# Project notes\n\n${read(dir, 'CLAUDE.md')}`);
    const result = await idefactory(dir, ['tools', 'set', 'grok-build'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    const text = read(dir, 'CLAUDE.md');
    assert.match(text, /# Project notes/);
    assert.doesNotMatch(text, /idefactory:start/);
  } finally {
    cleanup(dir);
  }
});

test('the manifest drops retired keys and keeps the others', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'claude,cline'], NEUTRAL)).code, 0);
    assert.equal((await idefactory(dir, ['tools', 'remove', 'cline'], NEUTRAL)).code, 0);
    const keys = Object.keys(readManifest(dir).files);
    assert.ok(keys.some((key) => key.startsWith('.claude/')));
    assert.equal(keys.some((key) => key.startsWith('.cline/')), false);
    assert.ok(fs.existsSync(manifestPath(dir)));
  } finally {
    cleanup(dir);
  }
});

test('upgrade lists a manifest entry the selection no longer renders and leaves it unchanged', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build,claude'], NEUTRAL)).code, 0);
    const config = JSON.parse(read(dir, '.factory/config.json'));
    fs.writeFileSync(path.join(dir, '.factory/config.json'), `${JSON.stringify({ ...config, tools: ['claude'] }, null, 2)}\n`);
    const stale = '.cursor/commands/factory-status.md';
    const before = read(dir, stale);
    const result = await idefactory(dir, ['upgrade'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /orphan\s+\.cursor\/commands\/factory-status\.md/);
    assert.equal(read(dir, stale), before);
  } finally {
    cleanup(dir);
  }
});
