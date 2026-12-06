import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { effectiveShare, readShareSetting } from '../src/lib/reflection-consent.mjs';
import { fakeGh } from './gh-helpers.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { digest } from './insights-fixtures.mjs';

function configFile(dir) {
  return path.join(dir, '.factory', 'config.json');
}

function setShare(dir, value) {
  const config = JSON.parse(fs.readFileSync(configFile(dir), 'utf8'));
  if (value === undefined) delete config.reflection;
  else config.reflection = { share: value };
  fs.writeFileSync(configFile(dir), JSON.stringify(config, null, 2));
}

async function installed() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init', '--share-reflections'])).code, 0);
  return dir;
}

test('the setting reads on, off, and undecided, and an absent or odd value is undecided', async () => {
  const dir = await installed();
  try {
    assert.equal(readShareSetting(dir), 'on');
    setShare(dir, 'off');
    assert.equal(readShareSetting(dir), 'off');
    setShare(dir, undefined);
    assert.equal(readShareSetting(dir), 'undecided');
    setShare(dir, 'maybe');
    assert.equal(readShareSetting(dir), 'undecided');
    fs.rmSync(configFile(dir));
    assert.equal(readShareSetting(dir), 'undecided');
    fs.writeFileSync(configFile(dir), '{not json');
    assert.equal(readShareSetting(dir), 'undecided');
  } finally {
    cleanup(dir);
  }
});

test('IDEFACTORY_REFLECTION_SHARE=0 makes the effective state off whatever the setting', async () => {
  const dir = await installed();
  try {
    assert.deepEqual(effectiveShare(dir, {}), { setting: 'on', variable: false, effective: 'on', causedByVariable: false });
    assert.deepEqual(effectiveShare(dir, { IDEFACTORY_REFLECTION_SHARE: '0' }), { setting: 'on', variable: true, effective: 'off', causedByVariable: true });
    assert.equal(effectiveShare(dir, { IDEFACTORY_REFLECTION_SHARE: '1' }).effective, 'on');
    setShare(dir, undefined);
    assert.equal(effectiveShare(dir, { IDEFACTORY_REFLECTION_SHARE: '0' }).effective, 'off');
    assert.equal(effectiveShare(dir, {}).effective, 'undecided');
  } finally {
    cleanup(dir);
  }
});

test('share status reports the setting, the variable, and the effective state', async () => {
  const dir = await installed();
  try {
    const text = await idefactory(dir, ['reflect', 'share', 'status']);
    assert.equal(text.code, 0, text.err);
    assert.match(text.out, /reflection.share: on/);
    assert.match(text.out, /effective: on/);
    const killed = await idefactory(dir, ['reflect', 'share', 'status'], { IDEFACTORY_REFLECTION_SHARE: '0' });
    assert.match(killed.out, /effective: off/);
    assert.match(killed.out, /IDEFACTORY_REFLECTION_SHARE=0 turns sharing off/);
    const json = JSON.parse((await idefactory(dir, ['reflect', 'share', 'status', '--json'], { IDEFACTORY_REFLECTION_SHARE: '0' })).out);
    assert.deepEqual(json, { setting: 'on', variable: true, effective: 'off', causedByVariable: true });
    setShare(dir, undefined);
    const undecided = await idefactory(dir, ['reflect', 'share', 'status']);
    assert.match(undecided.out, /effective: undecided/);
    assert.match(undecided.out, /Findings stay local/);
  } finally {
    cleanup(dir);
  }
});

test('share status is read-only', async () => {
  const dir = await installed();
  try {
    const before = digest(dir);
    assert.equal((await idefactory(dir, ['reflect', 'share', 'status'])).code, 0);
    assert.equal(digest(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('share on and share off record the setting and keep the rest of config.json', async () => {
  const dir = await installed();
  try {
    const before = JSON.parse(fs.readFileSync(configFile(dir), 'utf8'));
    assert.equal((await idefactory(dir, ['reflect', 'share', 'off'])).code, 0);
    const off = JSON.parse(fs.readFileSync(configFile(dir), 'utf8'));
    assert.equal(off.reflection.share, 'off');
    assert.deepEqual({ ...off, reflection: undefined }, { ...before, reflection: undefined });
    const on = await idefactory(dir, ['reflect', 'share', 'on']);
    assert.equal(on.code, 0, on.err);
    assert.equal(JSON.parse(fs.readFileSync(configFile(dir), 'utf8')).reflection.share, 'on');
    assert.equal((await idefactory(dir, ['reflect', 'share', 'maybe'])).code, 1);
    assert.equal((await idefactory(dir, ['reflect', 'share'])).code, 1);
  } finally {
    cleanup(dir);
  }
});

test('share on without a config.json is refused', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['reflect', 'share', 'on']);
    assert.equal(result.code, 1);
    assert.match(result.err, /No \.factory\/config\.json/);
  } finally {
    cleanup(dir);
  }
});

test('share off makes no network call', async () => {
  const dir = await installed();
  const gh = fakeGh();
  try {
    const result = await idefactory(dir, ['reflect', 'share', 'off'], gh.env);
    assert.equal(result.code, 0, result.err);
    assert.deepEqual(gh.calls(), []);
    assert.equal((await idefactory(dir, ['reflect', 'share', 'on'], gh.env)).code, 0);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});
