import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { validateFinding } from '../src/lib/reflection.mjs';
import { fakeGh } from './gh-helpers.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { recurringStops, reflectionFiles, seed } from './reflection-fixtures.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

function readFinding(dir, name) {
  return JSON.parse(fs.readFileSync(path.join(dir, '.factory/reflections', name), 'utf8'));
}

test('records become a warranted finding, a valid previewed body, one issue, and then no repeat', async () => {
  const dir = tempProject();
  const gh = fakeGh();
  try {
    assert.equal((await idefactory(dir, ['init', '--share-reflections'])).code, 0);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.factory/config.json'), 'utf8')).reflection.share, 'on');
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });

    const run = await idefactory(dir, ['reflect', 'run']);
    assert.equal(run.code, 0, run.err);
    const files = Object.keys(reflectionFiles(dir));
    assert.equal(files.length, 1);
    const finding = readFinding(dir, files[0]);
    assert.equal(finding.status, 'warranted');
    assert.deepEqual(validateFinding(finding), []);

    const preview = JSON.parse((await idefactory(dir, ['reflect', 'preview', finding.fingerprint, '--json'])).out);
    assert.match(preview.body, new RegExp(`<!-- idefactory-reflection:${finding.fingerprint} -->\\s*$`));
    assert.equal(gh.calls().length, 0);

    const first = await idefactory(dir, ['reflect', 'submit'], gh.env);
    assert.equal(first.code, 0, first.err);
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].body, preview.body);
    const afterFirst = gh.calls().length;

    const second = await idefactory(dir, ['reflect', 'submit'], gh.env);
    assert.equal(second.code, 0, second.err);
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].comments.length, 0);
    assert.ok(gh.calls().slice(afterFirst).every((call) => !call.args.includes('--body-file')));

    const record = readFinding(dir, files[0]).submission;
    assert.equal(record.issue, 1);
    assert.ok(Date.now() - Date.parse(record.at) < DAY_MS);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('after sharing is turned off nothing reaches gh, not even an authentication check', async () => {
  const dir = tempProject();
  const gh = fakeGh();
  try {
    assert.equal((await idefactory(dir, ['init', '--no-share-reflections'])).code, 0);
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    assert.equal((await idefactory(dir, ['reflect', 'run'])).code, 0);

    const off = await idefactory(dir, ['reflect', 'share', 'off'], gh.env);
    assert.equal(off.code, 0, off.err);
    const submit = await idefactory(dir, ['reflect', 'submit'], gh.env);
    assert.match(submit.out, /sharing-off/);
    const dry = await idefactory(dir, ['reflect', 'submit', '--dry-run'], gh.env);
    assert.match(dry.out, /sharing-off/);
    assert.deepEqual(gh.calls(), []);
    assert.deepEqual(gh.issues(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});
