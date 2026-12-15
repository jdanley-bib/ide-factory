import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const ALLOWED = [
  /\.cursor\//g,
  /"cursor"/g,
  /cursor is (?:an alias of )?grok-build/g,
  /`cursor` is an alias of `grok-build`/g,
  /`--tools cursor`/g,
];

function walk(dir) {
  return fs.readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    return fs.statSync(file).isDirectory() ? walk(file) : [file];
  });
}

/** Lines that say "Cursor" in any case outside the alias, a `.cursor/` path, or the OpenSpec tool id. */
export function disallowedCursorLines(text) {
  const out = [];
  text.split('\n').forEach((line, index) => {
    const rest = ALLOWED.reduce((value, pattern) => value.replace(pattern, ''), line);
    if (/cursor/i.test(rest)) out.push(`${index + 1}: ${line.trim().slice(0, 120)}`);
  });
  return out;
}

function offenders(root, files) {
  const found = [];
  for (const file of files) {
    for (const line of disallowedCursorLines(fs.readFileSync(file, 'utf8'))) {
      found.push(`${path.relative(root, file)}:${line}`);
    }
  }
  return found;
}

test('the checker allows only the alias, .cursor/ paths, and the tool id', () => {
  assert.deepEqual(disallowedCursorLines('See `.cursor/rules/factory.mdc` and "cursor": "inherit".\ncursor is grok-build.'), []);
  assert.equal(disallowedCursorLines('Open it in Cursor.').length, 1);
  assert.equal(disallowedCursorLines('the Cursor pull-request tool').length, 1);
});

test('shipped templates and the living documentation say Grok Build, not Cursor', () => {
  const templates = walk(path.join(repoRoot, 'templates')).filter((file) => !file.endsWith('adapter-history.json'));
  const livingDocs = [
    'README.md',
    'docs/install-and-tools.md',
    'docs/team-and-workflow.md',
    'docs/gates-tiers-and-done.md',
    'docs/attempts-evidence-and-recovery.md',
    'docs/commands.md',
    'docs/cloud-and-board.md',
  ].map((rel) => path.join(repoRoot, rel));
  assert.deepEqual(offenders(repoRoot, [...templates, ...livingDocs]), []);
});

test('generated output for every tool says Grok Build, not Cursor', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['init', '--tools', 'grok-build,copilot,claude,cline']);
    assert.equal(result.code, 0, result.err + result.out);
    const generated = walk(dir).filter((file) => !file.includes(`${path.sep}.git${path.sep}`));
    assert.ok(generated.some((file) => file.endsWith(path.join('.cursor', 'rules', 'factory.mdc'))));
    assert.deepEqual(offenders(dir, generated), []);
  } finally {
    cleanup(dir);
  }
});

test('help text says Grok Build, not Cursor', async () => {
  const dir = tempProject();
  try {
    const help = await idefactory(dir, ['help', '--json']);
    assert.equal(help.code, 0, help.err);
    assert.deepEqual(disallowedCursorLines(help.out), []);
    for (const command of ['init', 'upgrade', 'tools list', 'tools add']) {
      const one = await idefactory(dir, ['help', ...command.split(' ')]);
      assert.deepEqual(disallowedCursorLines(one.out), [], command);
    }
  } finally {
    cleanup(dir);
  }
});
