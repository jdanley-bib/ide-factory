import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { idefactory, tempProject, cleanup } from './helpers.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const readme = readFileSync(join(repoRoot, 'README.md'), 'utf8');

function upgradeSection() {
  const start = readme.indexOf('## Upgrading adapters');
  assert.ok(start >= 0, 'README must have an Upgrading adapters section');
  const next = readme.indexOf('\n## ', start + 1);
  return readme.slice(start, next >= 0 ? next : undefined);
}

const TERMS = [
  '.factory/adapters.json',
  'templates/adapter-history.json',
  'exit',
  'code 3',
  '--dry-run',
  '--json',
  '--replace',
  '--force',
  'adapters pin',
  'adapters unpin',
  '.factory/extensions/skills/',
  '.factory/extensions/commands/',
  '.factory/extensions/rules/factory.md',
  '.factory/upgrade/',
  'Project extensions',
  ...['current', 'create', 'update', 'modified', 'preserved', 'pinned', 'malformed', 'orphan'].map(
    (status) => `\`${status}\``,
  ),
];

test('README documents the adapter manifest, report, flags, extensions, and migration', () => {
  const section = upgradeSection();
  for (const term of TERMS) assert.ok(section.includes(term), `README is missing: ${term}`);
  assert.match(section, /migrate an install made by an earlier release/);
});

test('README names verify status, the one-time re-run note, and the run-state reuse rule', () => {
  assert.match(readme, /\| `idefactory verify status` \|/);
  assert.match(readme, /idefactory verify status <attemptId>/);
  assert.match(readme, /re-run verify/);
  assert.match(readme, /only factory run-state/);
});

test('README command table and --help list the upgrade flags and adapters pin', async () => {
  assert.match(readme, /\| `idefactory upgrade` \|[^\n]*--dry-run[^\n]*--replace/);
  assert.match(readme, /\| `idefactory adapters pin <path>` \|/);
  assert.doesNotMatch(readme, /Refresh factory-owned skills, commands, rules, and workflows/);
  const dir = tempProject();
  try {
    const help = await idefactory(dir, ['--help']);
    const text = help.out + help.err;
    for (const flag of ['--dry-run', '--json', '--replace', '--force', 'adapters pin', 'unpin']) {
      assert.ok(text.includes(flag), `--help is missing: ${flag}`);
    }
  } finally {
    cleanup(dir);
  }
});

function section(heading) {
  const start = readme.indexOf(heading);
  assert.ok(start >= 0, `README must have ${heading}`);
  const next = readme.indexOf('\n## ', start + 1);
  return readme.slice(start, next >= 0 ? next : undefined);
}

test('README documents tool selection, the shared skill directory, retirement, and the legacy state', () => {
  const text = section('## Choosing tools');
  for (const term of [
    '`grok-build`', '`copilot`', '`claude`', '`cline`',
    '`cursor` is an alias of `grok-build`',
    '--tools', 'IDEFACTORY_TOOLS', '`tools` array in `.factory/config.json`',
    'tool-neutral core', '.agents/skills', 'smallest set of directories',
    'idefactory tools list', 'idefactory tools add', 'idefactory tools remove', 'idefactory tools set',
    '--dry-run', '--json', 'only an unmodified, unpinned file is deleted',
    'only the marked factory section is removed',
    'Legacy projects', 'no `tools` array', 'warns that the layout is legacy',
    'idefactory tools set', '.github/prompts/factory-*.prompt.md',
  ]) assert.ok(text.includes(term), `README is missing: ${term}`);
  assert.match(readme, /\| `idefactory tools list` \/ `add` \/ `remove` \/ `set` \|/);
});

test('README no longer lists every adapter directory as installed by default', () => {
  assert.doesNotMatch(readme, /It creates `\.factory\/` and the Grok Build, Copilot, Claude, and Cline adapters/);
  assert.match(readme, /adapters for the tools you select/);
});

test('tools help lists the four tools commands', async () => {
  const dir = tempProject();
  try {
    const help = await idefactory(dir, ['tools', '--help']);
    const text = help.out + help.err;
    for (const word of ['list', 'add', 'remove', 'set']) assert.ok(text.includes(word), `tools help is missing: ${word}`);
  } finally {
    cleanup(dir);
  }
});
