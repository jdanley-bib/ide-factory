import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { readWorkItemSnapshot } from '../src/lib/board.mjs';
import { decodeJsonBytes, readJsonFile } from '../src/lib/json-input-file.mjs';
import { createPlan } from '../src/lib/mcp-plan.mjs';
import { readThreadsFile } from '../src/lib/pull-request.mjs';
import { readDecisions } from '../src/lib/reconcile.mjs';
import { readAttestationFile } from '../src/lib/verification-evidence.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const UTF16LE_BOM = Buffer.from([0xff, 0xfe]);

const ENCODINGS = [
  ['plain UTF-8', (text) => Buffer.from(text, 'utf8')],
  ['UTF-8 with a byte-order mark', (text) => Buffer.concat([UTF8_BOM, Buffer.from(text, 'utf8')])],
  ['UTF-16LE with a byte-order mark', (text) => Buffer.concat([UTF16LE_BOM, Buffer.from(text, 'utf16le')])],
];

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-json-input-'));
after(() => fs.rmSync(scratch, { recursive: true, force: true }));

function write(name, value, encode) {
  const file = path.join(scratch, name);
  fs.writeFileSync(file, encode(JSON.stringify(value, null, 2)));
  return file;
}

const SNAPSHOT = { id: 7, fields: { 'System.State': 'Ready', 'System.Title': 'Café menu' } };
const THREADS = { value: [{ id: 7, comments: [{ id: 1, content: 'Please rename', commentType: 'text' }] }] };
const DECISIONS = { 'demo--1.1': 'drop' };
const ATTESTATION = { keyId: 'k1', kind: 'unit', note: 'naïve' };

const READERS = [
  ['--snapshot', SNAPSHOT, (file) => readWorkItemSnapshot(file)],
  ['--threads-file', THREADS, (file) => readThreadsFile({}, file, 1)],
  ['--decisions-file', DECISIONS, (file) => readDecisions(file)],
  ['verify import --file', ATTESTATION, (file) => readAttestationFile(file)],
];

for (const [flag, value, read] of READERS) {
  const expected = read(write(`plain-${flag.replace(/\W/g, '')}.json`, value, ENCODINGS[0][1]));
  for (const [label, encode] of ENCODINGS) {
    test(`${flag} reads a file that is ${label}`, () => {
      const file = write(`${label.replace(/\W/g, '')}-${flag.replace(/\W/g, '')}.json`, value, encode);
      const before = fs.readFileSync(file);
      assert.deepEqual(read(file), expected);
      assert.deepEqual(fs.readFileSync(file), before, 'the file is left as it was');
    });
  }
}

for (const [label, encode] of ENCODINGS) {
  test(`mcp ack --result-file reads a file that is ${label}`, async () => {
    const dir = tempProject();
    try {
      assert.equal((await idefactory(dir, ['init'])).code, 0);
      const plan = createPlan(dir, {
        kind: 'board-comment',
        change: 'demo',
        operations: [{
          tool: 'wit_work_item_comment_write',
          arguments: { action: 'add', orgName: 'contoso', project: 'Shop', workItemId: 7, comment: 'hello' },
        }],
        effects: { writes: [{ path: '.factory/boards/demo.json', json: { change: 'demo' } }] },
      });
      const file = write(`ack-${label.replace(/\W/g, '')}.json`, {}, encode);
      const acked = await idefactory(dir, ['mcp', 'ack', plan.id, '--result-file', file]);
      assert.equal(acked.code, 0, acked.err + acked.out);
      assert.equal(fs.existsSync(file), true);
    } finally {
      cleanup(dir);
    }
  });
}

test('a relative path resolves from the given working directory and the file is left alone', () => {
  const file = write('relative.json', { ok: true }, ENCODINGS[2][1]);
  const before = fs.readFileSync(file);
  assert.deepEqual(readJsonFile(path.basename(file), { cwd: scratch }), { ok: true });
  assert.deepEqual(fs.readFileSync(file), before);
});

test('a relative path resolves from the process working directory by default', () => {
  const file = write('relative-default.json', { ok: 1 }, ENCODINGS[1][1]);
  assert.deepEqual(readJsonFile(path.relative(process.cwd(), file)), { ok: 1 });
});

test('decoding keeps text that is not a byte-order mark', () => {
  assert.equal(decodeJsonBytes(Buffer.from('{"a":"\u00e9"}', 'utf8')), '{"a":"\u00e9"}');
  assert.equal(decodeJsonBytes(Buffer.from('{"a":"é"}', 'utf8')), '{"a":"é"}');
  assert.equal(decodeJsonBytes(Buffer.alloc(0)), '');
});

test('a missing file and invalid JSON throw the underlying error for the caller to word', () => {
  assert.throws(() => readJsonFile(path.join(scratch, 'absent.json')), { code: 'ENOENT' });
  const bad = path.join(scratch, 'bad.json');
  fs.writeFileSync(bad, '{not json');
  assert.throws(() => readJsonFile(bad), SyntaxError);
});

test('the attempts documentation names every JSON file flag and the accepted encodings', () => {
  const attemptsDoc = fs.readFileSync(new URL('../docs/attempts-evidence-and-recovery.md', import.meta.url), 'utf8');
  const start = attemptsDoc.indexOf('Every flag that names a JSON file reads it the same way');
  assert.ok(start > 0, 'the section exists');
  const section = attemptsDoc.slice(start, attemptsDoc.indexOf('\n\n', start));
  for (const flag of ['--evidence-file', '--result-file', '--argv-file', '--decisions-file', '--snapshot', '--threads-file', '--file']) {
    assert.ok(section.includes(`\`${flag}\``), flag);
  }
  assert.match(section, /UTF-16LE with a byte-order mark/);
  assert.match(section, /--evidence`, `--result`, and `--argv-json`/);
});
