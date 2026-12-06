import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function configFile(dir) {
  return path.join(dir, '.factory', 'config.json');
}

function readConfig(dir) {
  return JSON.parse(fs.readFileSync(configFile(dir), 'utf8'));
}

function asker(answers) {
  const questions = [];
  return {
    questions,
    ask: async (question) => {
      questions.push(question);
      return answers.shift() ?? '';
    },
  };
}

test('a non-interactive init of a new project leaves sharing undecided and prints the notice with a sample', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['init']);
    assert.equal(result.code, 0, result.err);
    assert.equal(readConfig(dir).reflection.share, 'undecided');
    assert.match(result.out, /Reflection sharing is undecided for this project/);
    assert.match(result.out, /GitHub account of whoever runs idefactory reflect submit/);
    assert.match(result.out, /Sample report body:/);
    assert.match(result.out, /Detector: `recurring-stop`/);
    assert.match(result.out, /idefactory reflect share on/);
    assert.match(result.out, /idefactory reflect share off/);
  } finally {
    cleanup(dir);
  }
});

test('--no-share-reflections writes off and --share-reflections writes on', async () => {
  const off = tempProject();
  const on = tempProject();
  try {
    const declined = await idefactory(off, ['init', '--no-share-reflections']);
    assert.equal(declined.code, 0, declined.err);
    assert.equal(readConfig(off).reflection.share, 'off');
    assert.match(declined.out, /Reflection sharing is off for this project/);
    assert.match(declined.out, /idefactory reflect share on/);
    assert.equal((await idefactory(on, ['init', '--share-reflections'])).code, 0);
    assert.equal(readConfig(on).reflection.share, 'on');
  } finally {
    cleanup(off);
    cleanup(on);
  }
});

test('both share flags together are refused before anything is written', async () => {
  const dir = tempProject();
  try {
    const result = await idefactory(dir, ['init', '--share-reflections', '--no-share-reflections']);
    assert.equal(result.code, 1);
    assert.match(result.err, /cannot be used together/);
    assert.equal(fs.existsSync(configFile(dir)), false);
  } finally {
    cleanup(dir);
  }
});

test('an interactive init asks with no as the default', async () => {
  const yes = tempProject();
  const no = tempProject();
  try {
    const defaulted = asker(['']);
    assert.equal((await idefactory(yes, ['init'], {}, { isTTY: true, ask: defaulted.ask })).code, 0);
    assert.equal(defaulted.questions.length, 1);
    assert.match(defaulted.questions[0], /\[y\/N\]/);
    assert.equal(readConfig(yes).reflection.share, 'off');
    const declined = asker(['n']);
    assert.equal((await idefactory(no, ['init'], {}, { isTTY: true, ask: declined.ask })).code, 0);
    assert.equal(readConfig(no).reflection.share, 'off');
    const optedIn = tempProject();
    const accepted = asker(['y']);
    try {
      assert.equal((await idefactory(optedIn, ['init'], {}, { isTTY: true, ask: accepted.ask })).code, 0);
      assert.equal(readConfig(optedIn).reflection.share, 'on');
      assert.equal(accepted.questions.length, 1);
    } finally {
      cleanup(optedIn);
    }
  } finally {
    cleanup(yes);
    cleanup(no);
  }
});

test('an interactive init with a flag does not ask', async () => {
  const dir = tempProject();
  try {
    const asked = asker(['n']);
    assert.equal((await idefactory(dir, ['init', '--share-reflections'], {}, { isTTY: true, ask: asked.ask })).code, 0);
    assert.deepEqual(asked.questions, []);
    assert.equal(readConfig(dir).reflection.share, 'on');
  } finally {
    cleanup(dir);
  }
});

test('init leaves an existing config.json byte for byte unchanged and does not ask', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const config = readConfig(dir);
    delete config.reflection;
    fs.writeFileSync(configFile(dir), `${JSON.stringify(config)}\n`);
    const before = fs.readFileSync(configFile(dir), 'utf8');
    const asked = asker(['y']);
    for (const args of [['init'], ['init', '--no-share-reflections'], ['init', '--share-reflections']]) {
      const result = await idefactory(dir, args, {}, { isTTY: true, ask: asked.ask });
      assert.equal(result.code, 0, result.err);
      assert.equal(fs.readFileSync(configFile(dir), 'utf8'), before, args.join(' '));
      assert.match(result.out, /Reflection sharing is undecided for this project/);
      assert.match(result.out, /Sample report body:/);
    }
    assert.deepEqual(asked.questions, []);
  } finally {
    cleanup(dir);
  }
});

test('init --dry-run and --json write and print no notice', async () => {
  const dir = tempProject();
  try {
    const dry = await idefactory(dir, ['init', '--dry-run']);
    assert.equal(dry.code, 0, dry.err);
    assert.doesNotMatch(dry.out, /Sample report body/);
    assert.equal(fs.existsSync(configFile(dir)), false);
    const json = await idefactory(dir, ['init', '--json']);
    assert.equal(json.code, 0, json.err);
    assert.doesNotThrow(() => JSON.parse(json.out));
    assert.equal(readConfig(dir).reflection.share, 'undecided');
  } finally {
    cleanup(dir);
  }
});

async function undecidedProject() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const config = readConfig(dir);
  delete config.reflection;
  fs.writeFileSync(configFile(dir), `${JSON.stringify(config, null, 2)}\n`);
  return dir;
}

test('a non-interactive upgrade leaves an absent setting alone and prints the notice', async () => {
  const dir = await undecidedProject();
  try {
    const before = fs.readFileSync(configFile(dir), 'utf8');
    const result = await idefactory(dir, ['upgrade']);
    assert.equal(result.code, 0, result.err);
    assert.equal(fs.readFileSync(configFile(dir), 'utf8'), before);
    assert.match(result.out, /Reflection sharing is undecided for this project/);
    assert.match(result.out, /reflection.share: undecided/);
    assert.match(result.out, /idefactory reflect share on/);
    assert.match(result.out, /idefactory reflect share off/);
    const dry = await idefactory(dir, ['upgrade', '--dry-run'], {}, { isTTY: true, ask: asker(['y']).ask });
    assert.equal(fs.readFileSync(configFile(dir), 'utf8'), before);
    assert.match(dry.out, /undecided/);
  } finally {
    cleanup(dir);
  }
});

test('an interactive upgrade asks once, records no, and does not ask again', async () => {
  const dir = await undecidedProject();
  try {
    const asked = asker(['n']);
    const first = await idefactory(dir, ['upgrade'], {}, { isTTY: true, ask: asked.ask });
    assert.equal(first.code, 0, first.err);
    assert.equal(asked.questions.length, 1);
    assert.equal(readConfig(dir).reflection.share, 'off');
    assert.match(first.out, /reflection.share recorded: off/);
    const second = await idefactory(dir, ['upgrade'], {}, { isTTY: true, ask: asked.ask });
    assert.equal(second.code, 0, second.err);
    assert.equal(asked.questions.length, 1);
    assert.match(second.out, /reflection.share: off/);
    assert.equal(readConfig(dir).reflection.share, 'off');
  } finally {
    cleanup(dir);
  }
});

test('an interactive upgrade records yes, and a blank answer is no', async () => {
  const yes = await undecidedProject();
  const blank = await undecidedProject();
  try {
    await idefactory(yes, ['upgrade'], {}, { isTTY: true, ask: asker(['yes']).ask });
    assert.equal(readConfig(yes).reflection.share, 'on');
    await idefactory(blank, ['upgrade'], {}, { isTTY: true, ask: asker(['']).ask });
    assert.equal(readConfig(blank).reflection.share, 'off');
  } finally {
    cleanup(yes);
    cleanup(blank);
  }
});

test('an upgrade of a project that recorded on or off never asks', async () => {
  for (const value of ['on', 'off']) {
    const dir = tempProject();
    try {
      assert.equal((await idefactory(dir, ['init'])).code, 0);
      const config = readConfig(dir);
      config.reflection.share = value;
      fs.writeFileSync(configFile(dir), `${JSON.stringify(config, null, 2)}\n`);
      const before = fs.readFileSync(configFile(dir), 'utf8');
      const asked = asker(['n']);
      const result = await idefactory(dir, ['upgrade'], {}, { isTTY: true, ask: asked.ask });
      assert.equal(result.code, 0, result.err);
      assert.deepEqual(asked.questions, []);
      assert.equal(fs.readFileSync(configFile(dir), 'utf8'), before);
      assert.match(result.out, new RegExp(`reflection\\.share: ${value}`));
      assert.match(result.out, new RegExp(`Reflection sharing is ${value} for this project`));
    } finally {
      cleanup(dir);
    }
  }
});
