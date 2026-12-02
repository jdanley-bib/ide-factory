import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { mapsFromSequence } from '../src/lib/setup.mjs';
import { readJson } from './factory-project.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const FILTER = ['dotnet', 'test', '--filter', 'Category=Unit | Category=Integration'];
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-argv-file-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

let counter = 0;
function argvFile(content) {
  counter += 1;
  const file = path.join(scratch, `argv-${counter}.json`);
  fs.writeFileSync(file, content);
  return file;
}

function utf16le(text) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);
}

async function initialized() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  return dir;
}

function setupArgs(...rest) {
  return ['setup', '--governance', 'lightweight', ...rest];
}

function registry(dir) {
  return fs.readFileSync(path.join(dir, '.factory/checks.json'), 'utf8');
}

test('an argv file is stored element for element', async () => {
  const dir = await initialized();
  try {
    const file = argvFile(JSON.stringify(FILTER));
    const result = await idefactory(dir, setupArgs('--map', 'unit', '--argv-file', file));
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(readJson(dir, '.factory/checks.json').checks.unit.argv, FILTER);
    assert.equal(fs.readFileSync(file, 'utf8'), JSON.stringify(FILTER), 'the file is left as it was');
  } finally {
    cleanup(dir);
  }
});

test('an argv file written by Windows PowerShell 5.1 is read', async () => {
  const dir = await initialized();
  try {
    const result = await idefactory(dir, setupArgs('--map', 'unit', '--argv-file', argvFile(utf16le(JSON.stringify(FILTER)))));
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(readJson(dir, '.factory/checks.json').checks.unit.argv, FILTER);
  } finally {
    cleanup(dir);
  }
});

test('a missing, empty, malformed, or wrongly shaped file is refused naming the file, and nothing is written', async () => {
  const cases = [
    ['missing', path.join(scratch, 'does-not-exist.json')],
    ['empty', argvFile('')],
    ['not JSON', argvFile('[dotnet, test]')],
    ['an object', argvFile('{"a":1}')],
    ['an empty array', argvFile('[]')],
    ['an empty element', argvFile('["a",""]')],
    ['a number element', argvFile('["a",1]')],
  ];
  for (const [label, file] of cases) {
    const dir = await initialized();
    try {
      const before = registry(dir);
      const result = await idefactory(dir, setupArgs('--map', 'unit', '--argv-file', file));
      assert.equal(result.code, 1, label);
      assert.ok(result.err.includes(file), `${label}: ${result.err}`);
      assert.match(result.err, /--argv-file/, label);
      assert.equal(registry(dir), before, label);
    } finally {
      cleanup(dir);
    }
  }
});

test('a one-element argv file with whitespace is refused as a shell string', async () => {
  const dir = await initialized();
  try {
    const before = registry(dir);
    const result = await idefactory(dir, setupArgs('--map', 'unit', '--argv-file', argvFile('["npm test"]')));
    assert.equal(result.code, 1);
    assert.match(result.err, /shell command string/);
    assert.equal(registry(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('--argv-file cannot be combined with --argv or --argv-json for one --map, in either order', () => {
  const file = argvFile('["b"]');
  const orders = [
    [{ key: 'argv', value: 'a' }, { key: 'argv-file', value: file }],
    [{ key: 'argv-file', value: file }, { key: 'argv', value: 'a' }],
    [{ key: 'argv-json', value: '["a"]' }, { key: 'argv-file', value: file }],
    [{ key: 'argv-file', value: file }, { key: 'argv-json', value: '["a"]' }],
    [{ key: 'argv-file', value: file }, { key: 'argv-file', value: file }],
  ];
  for (const order of orders) {
    assert.throws(
      () => mapsFromSequence([{ key: 'map', value: 'unit' }, ...order]),
      /cannot be combined|cannot follow/,
      order.map((token) => token.key).join(' then '),
    );
  }
});

test('--argv-file needs a preceding --map and a value', async () => {
  assert.throws(() => mapsFromSequence([{ key: 'argv-file', value: argvFile('["a"]') }]), /--argv-file requires a preceding --map/);
  const dir = await initialized();
  try {
    const before = registry(dir);
    const bare = await idefactory(dir, setupArgs('--map', 'unit', '--argv-file'));
    assert.equal(bare.code, 1);
    assert.match(bare.err, /--argv-file/);
    assert.equal(registry(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('the hint for a flag that lacks a value names the file form and prints no inline JSON command', async () => {
  const dir = await initialized();
  try {
    const bare = await idefactory(dir, setupArgs('--map', 'unit', '--argv', '--filter'));
    assert.equal(bare.code, 1);
    assert.match(bare.err, /--argv-file/);
    assert.match(bare.err, /--argv-json/);
    assert.match(bare.err, /--argv=/);
    assert.doesNotMatch(bare.err, /--argv-json\s+['"]?\[/);
  } finally {
    cleanup(dir);
  }
});

test('an unparseable --argv-json keeps the value and names --argv-file', async () => {
  const dir = await initialized();
  try {
    const before = registry(dir);
    const result = await idefactory(dir, setupArgs('--map', 'unit', '--argv-json', '[dotnet,test]'));
    assert.equal(result.code, 1);
    assert.ok(result.err.includes('[dotnet,test]'));
    assert.match(result.err, /--argv-file/);
    assert.equal(registry(dir), before);
  } finally {
    cleanup(dir);
  }
});
