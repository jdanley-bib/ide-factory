import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

async function initialized() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  return dir;
}

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('checks add registers a new kind and changes nothing else', async () => {
  const dir = await initialized();
  try {
    const registryBefore = JSON.parse(read(dir, '.factory/checks.json'));
    const configBefore = read(dir, '.factory/config.json');
    const result = await idefactory(dir, ['checks', 'add', 'sast', '--argv', 'semgrep', '--argv', 'scan']);
    assert.equal(result.code, 0, result.err + result.out);
    const registry = JSON.parse(read(dir, '.factory/checks.json'));
    assert.deepEqual(registry.checks.sast, {
      argv: ['semgrep', 'scan'],
      cwdPolicy: 'project',
      timeoutMs: 120000,
      artifacts: [],
    });
    const { sast, ...others } = registry.checks;
    assert.deepEqual(others, registryBefore.checks);
    assert.equal(read(dir, '.factory/config.json'), configBefore);
  } finally {
    cleanup(dir);
  }
});

test('checks add accepts argv from a file or inline JSON', async () => {
  const dir = await initialized();
  try {
    const file = path.join(dir, 'argv.json');
    fs.writeFileSync(file, JSON.stringify(['npm', 'run', 'audit']));
    assert.equal((await idefactory(dir, ['checks', 'add', 'dependency-audit', '--argv-file', file])).code, 0);
    assert.equal((await idefactory(dir, ['checks', 'add', 'secret-scan', '--argv-json', '["gitleaks","detect"]'])).code, 0);
    const registry = JSON.parse(read(dir, '.factory/checks.json'));
    assert.deepEqual(registry.checks['dependency-audit'].argv, ['npm', 'run', 'audit']);
    assert.deepEqual(registry.checks['secret-scan'].argv, ['gitleaks', 'detect']);
  } finally {
    cleanup(dir);
  }
});

test('checks add does not replace an existing entry', async () => {
  const dir = await initialized();
  try {
    const first = await idefactory(dir, ['checks', 'add', 'unit', '--argv', 'npm', '--argv', 'test']);
    assert.equal(first.code, 0, first.err);
    const before = read(dir, '.factory/checks.json');
    const again = await idefactory(dir, ['checks', 'add', 'unit', '--argv', 'make', '--argv', 'check']);
    assert.notEqual(again.code, 0);
    assert.match(again.err, /already registered/);
    assert.equal(read(dir, '.factory/checks.json'), before);
  } finally {
    cleanup(dir);
  }
});

test('checks add refuses a shell command string and writes nothing', async () => {
  const dir = await initialized();
  try {
    const before = read(dir, '.factory/checks.json');
    const result = await idefactory(dir, ['checks', 'add', 'sast', '--argv', 'semgrep scan']);
    assert.notEqual(result.code, 0);
    assert.match(result.err, /shell command string/);
    assert.equal(read(dir, '.factory/checks.json'), before);
  } finally {
    cleanup(dir);
  }
});

test('checks add without a kind or argv prints the usage', async () => {
  const dir = await initialized();
  try {
    const noKind = await idefactory(dir, ['checks', 'add']);
    assert.notEqual(noKind.code, 0);
    assert.match(noKind.err, /Usage: idefactory checks add/);
    const noArgv = await idefactory(dir, ['checks', 'add', 'sast']);
    assert.notEqual(noArgv.code, 0);
    assert.match(noArgv.err, /Usage: idefactory checks add/);
  } finally {
    cleanup(dir);
  }
});
