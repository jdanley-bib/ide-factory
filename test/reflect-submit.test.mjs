import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { bodyMarker } from '../src/lib/reflection.mjs';
import { fakeGh } from './gh-helpers.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { recurringStops, reflectionFiles, seed } from './reflection-fixtures.mjs';

const CODES = ['vacuous-red', 'red-missing', 'checks-unmet', 'evidence-stale', 'completion-unmet'];
const DAY_MS = 24 * 60 * 60 * 1000;

async function project(codes = CODES.slice(0, 1)) {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init', '--share-reflections'])).code, 0);
  seed(dir, { events: codes.flatMap((code) => recurringStops(code, ['1.1', '1.2', '1.3'])) });
  const run = await idefactory(dir, ['reflect', 'run']);
  assert.equal(run.code, 0, run.err);
  return dir;
}

function fingerprints(dir) {
  return Object.keys(reflectionFiles(dir)).map((name) => name.replace('.json', ''));
}

function findingOf(dir, fingerprint) {
  return JSON.parse(fs.readFileSync(path.join(dir, '.factory/reflections', `${fingerprint}.json`), 'utf8'));
}

function setShare(dir, value) {
  const file = path.join(dir, '.factory/config.json');
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (value === undefined) delete config.reflection;
  else config.reflection = { share: value };
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
}

async function submit(dir, gh, args = [], env = {}) {
  return idefactory(dir, ['reflect', 'submit', ...args], { ...gh.env, ...env });
}

test('a new non-interactive init leaves submit undecided until a person opts in', async () => {
  const dir = tempProject();
  const gh = fakeGh();
  try {
    const initialized = await idefactory(dir, ['init']);
    assert.equal(initialized.code, 0, initialized.err);
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.factory', 'config.json'), 'utf8')).reflection.share, 'undecided');
    const result = await idefactory(dir, ['reflect', 'submit'], gh.env);
    assert.match(result.out, /reason: sharing-undecided/);
    assert.match(result.out, /idefactory reflect share on/);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('with sharing off nothing is sent and every finding stays warranted', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    setShare(dir, 'off');
    const before = reflectionFiles(dir);
    const result = await submit(dir, gh);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /reason: sharing-off/);
    assert.deepEqual(gh.calls(), []);
    assert.deepEqual(reflectionFiles(dir), before);
    const json = JSON.parse((await submit(dir, gh, ['--json'])).out);
    assert.equal(json.ok, false);
    assert.equal(json.reason, 'sharing-off');
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('with sharing undecided nothing is sent and the output names the command that turns it on', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    setShare(dir, undefined);
    const [fingerprint] = fingerprints(dir);
    const preview = JSON.parse((await idefactory(dir, ['reflect', 'preview', fingerprint, '--json'])).out);
    const before = reflectionFiles(dir);
    const result = await submit(dir, gh);
    const refusal = result.out.indexOf('reason: sharing-undecided');
    assert.ok(result.out.indexOf(preview.title) >= 0 && result.out.indexOf(preview.title) < refusal);
    assert.ok(result.out.indexOf(preview.body) >= 0 && result.out.indexOf(preview.body) < refusal);
    assert.match(result.out, /reason: sharing-undecided/);
    assert.match(result.out, /idefactory reflect share on/);
    assert.deepEqual(reflectionFiles(dir), before);
    assert.deepEqual(gh.calls(), []);
    const json = JSON.parse((await submit(dir, gh, ['--json'])).out);
    assert.deepEqual(json.previews, [{ fingerprint, title: preview.title, body: preview.body }]);
    assert.equal(json.reason, 'sharing-undecided');
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('the kill switch stops a submit that the setting would allow', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const result = await submit(dir, gh, [], { IDEFACTORY_REFLECTION_SHARE: '0' });
    assert.match(result.out, /reason: sharing-off/);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('submit creates one issue whose body is the previewed body and records the issue', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const [fingerprint] = fingerprints(dir);
    const preview = JSON.parse((await idefactory(dir, ['reflect', 'preview', fingerprint, '--json'])).out);
    const result = await submit(dir, gh);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /created issue #1/);
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].body, preview.body);
    assert.equal(gh.issues()[0].title, preview.title);
    assert.deepEqual(
      findingOf(dir, fingerprint).submission,
      { issue: 1, kind: 'created', at: findingOf(dir, fingerprint).submission.at, occurrences: 3 },
    );
    assert.equal(findingOf(dir, fingerprint).status, 'warranted');
    assert.ok(gh.calls().every((call) => call.args.includes('--body-file') || call.args[0] === 'auth' || call.args[1] === 'list'));
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('a second submit within seven days sends nothing more', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    assert.equal((await submit(dir, gh)).code, 0);
    const calls = gh.calls().length;
    const again = await submit(dir, gh);
    assert.equal(again.code, 0, again.err);
    assert.match(again.out, /skipped .*: (recent-comment|unchanged) \(issue #1\)/);
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].comments.length, 0);
    assert.equal(gh.calls().slice(calls).some((call) => call.args[1] === 'create' || call.args[1] === 'comment'), false);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('an existing issue older than seven days gets one comment and no new issue', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const [fingerprint] = fingerprints(dir);
    const number = gh.seed({ body: `old\n${bodyMarker(fingerprint)}`, createdAt: new Date(Date.now() - 10 * DAY_MS).toISOString() });
    const result = await submit(dir, gh);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, new RegExp(`commented on issue #${number}`));
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].comments.length, 1);
    assert.match(gh.issues()[0].comments[0].body, /Updated counts for this pattern/);
    assert.match(gh.issues()[0].comments[0].body, /Occurrences: 3/);
    assert.equal(findingOf(dir, fingerprint).submission.kind, 'commented');
    assert.equal(findingOf(dir, fingerprint).submission.issue, number);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('a comment from two days ago means nothing is added, and the issue number is recorded', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const [fingerprint] = fingerprints(dir);
    const number = gh.seed({
      body: bodyMarker(fingerprint),
      createdAt: new Date(Date.now() - 30 * DAY_MS).toISOString(),
      comments: [{ createdAt: new Date(Date.now() - 2 * DAY_MS).toISOString() }],
    });
    const result = await submit(dir, gh);
    assert.match(result.out, /skipped .*: recent-comment/);
    assert.equal(gh.issues()[0].comments.length, 1);
    assert.deepEqual(findingOf(dir, fingerprint).submission, { issue: number, kind: 'linked', at: null, occurrences: null });
    assert.equal(gh.calls().some((call) => call.args[1] === 'create' || call.args[1] === 'comment'), false);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('a closed issue is commented on and never reopened or duplicated', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const [fingerprint] = fingerprints(dir);
    const number = gh.seed({ body: bodyMarker(fingerprint), state: 'CLOSED', createdAt: new Date(Date.now() - 20 * DAY_MS).toISOString() });
    const result = await submit(dir, gh);
    assert.match(result.out, new RegExp(`commented on issue #${number}`));
    assert.equal(gh.issues().length, 1);
    assert.equal(gh.issues()[0].state, 'CLOSED');
    assert.equal(gh.calls().some((call) => call.args[1] === 'reopen' || call.args[1] === 'edit'), false);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('five warranted findings create three issues and leave two for the next submit', async () => {
  const dir = await project(CODES);
  const gh = fakeGh();
  try {
    assert.equal(fingerprints(dir).length, 5);
    const first = await submit(dir, gh);
    assert.equal(first.code, 0, first.err);
    assert.equal(gh.issues().length, 3);
    assert.equal((first.out.match(/created issue/g) || []).length, 3);
    assert.equal((first.out.match(/skipped .*rate-limited/g) || []).length, 2);
    const unsent = fingerprints(dir).filter((fingerprint) => findingOf(dir, fingerprint).submission === null);
    assert.equal(unsent.length, 2);
    assert.ok(unsent.every((fingerprint) => findingOf(dir, fingerprint).status === 'warranted'));
    const second = await submit(dir, gh);
    assert.equal(second.code, 0, second.err);
    assert.equal(gh.issues().length, 5);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('with no credentials the submit stops and leaves every finding unchanged', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    gh.signOut();
    const before = reflectionFiles(dir);
    const result = await submit(dir, gh);
    assert.equal(result.code, 1);
    assert.match(result.out, /reason: credentials-unavailable/);
    assert.deepEqual(reflectionFiles(dir), before);
    assert.equal(gh.issues().length, 0);
    const missing = await idefactory(dir, ['reflect', 'submit'], { IDEFACTORY_GH: path.join(os.tmpdir(), 'no-such-gh-binary') });
    assert.equal(missing.code, 1);
    assert.match(missing.out, /reason: credentials-unavailable/);
    assert.deepEqual(reflectionFiles(dir), before);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('a test run with no IDEFACTORY_GH refuses to run any gh, even one on PATH', async () => {
  const dir = await project();
  const shimDir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-shim-'));
  try {
    const sentinel = path.join(shimDir, 'ran');
    fs.writeFileSync(path.join(shimDir, 'gh'), `#!/bin/sh\ntouch ${sentinel}\nexit 0\n`, { mode: 0o755 });
    const before = reflectionFiles(dir);
    const result = await idefactory(dir, ['reflect', 'submit'], { IDEFACTORY_GH: '', PATH: `${shimDir}:${process.env.PATH}` });
    assert.equal(result.code, 1);
    assert.match(result.out, /reason: credentials-unavailable/);
    assert.equal(fs.existsSync(sentinel), false);
    assert.deepEqual(reflectionFiles(dir), before);
  } finally {
    fs.rmSync(shimDir, { recursive: true, force: true });
    cleanup(dir);
  }
});

test('a declined or observing finding is not submitted, and no warranted finding sends nothing', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    const [fingerprint] = fingerprints(dir);
    assert.equal((await idefactory(dir, ['reflect', 'decline', fingerprint])).code, 0);
    const result = await submit(dir, gh);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /No warranted findings/);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('a gh failure after the first issue stops with gh-error and keeps what was recorded', async () => {
  const dir = await project(CODES.slice(0, 2));
  const gh = fakeGh();
  try {
    const failing = path.join(os.tmpdir(), `failing-gh-${process.pid}.mjs`);
    fs.writeFileSync(failing, [
      "import { spawnSync } from 'node:child_process';",
      "import fs from 'node:fs';",
      `const real = ${JSON.stringify(gh.env.IDEFACTORY_GH)};`,
      "const args = process.argv.slice(2);",
      "const input = args.includes('-') ? fs.readFileSync(0, 'utf8') : undefined;",
      "const counter = process.env.FAIL_COUNTER;",
      "const seen = fs.existsSync(counter) ? Number(fs.readFileSync(counter, 'utf8')) : 0;",
      "if (args[1] === 'create') { fs.writeFileSync(counter, String(seen + 1)); if (seen >= 1) { process.stderr.write('boom'); process.exit(1); } }",
      "const result = spawnSync(process.execPath, [real, ...args], { input, encoding: 'utf8' });",
      "process.stdout.write(result.stdout); process.stderr.write(result.stderr); process.exit(result.status);",
      '',
    ].join('\n'));
    const counter = path.join(os.tmpdir(), `failing-gh-count-${process.pid}`);
    const result = await idefactory(dir, ['reflect', 'submit'], { ...gh.env, IDEFACTORY_GH: failing, FAIL_COUNTER: counter });
    fs.rmSync(failing, { force: true });
    fs.rmSync(counter, { force: true });
    assert.equal(result.code, 1);
    assert.match(result.out, /reason: gh-error/);
    assert.match(result.out, /created issue #1/);
    assert.equal(gh.issues().length, 1);
    const sent = fingerprints(dir).filter((fingerprint) => findingOf(dir, fingerprint).submission !== null);
    assert.equal(sent.length, 1);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('dry-run prints each planned action and calls nothing', async () => {
  const dir = await project(CODES.slice(0, 2));
  const gh = fakeGh();
  try {
    const before = reflectionFiles(dir);
    const eventsBefore = readControlEvents(dir).length;
    const result = await submit(dir, gh, ['--dry-run']);
    assert.equal(result.code, 0, result.err);
    assert.equal((result.out.match(/^would /gm) || []).length, 2);
    assert.match(result.out, /Dry run: nothing was sent or written/);
    assert.deepEqual(gh.calls(), []);
    assert.deepEqual(reflectionFiles(dir), before);
    assert.equal(readControlEvents(dir).length, eventsBefore);
    const json = JSON.parse((await submit(dir, gh, ['--dry-run', '--json'])).out);
    assert.equal(json.dryRun, true);
    assert.equal(json.plans.length, 2);
    assert.deepEqual(gh.calls(), []);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'orchestration', 'writer.lease')), false);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('dry-run with five warranted findings plans three creations and defers two', async () => {
  const dir = await project(CODES);
  const gh = fakeGh();
  try {
    const result = await submit(dir, gh, ['--dry-run']);
    assert.equal((result.out.match(/would create an issue/g) || []).length, 3);
    assert.equal((result.out.match(/would wait for a later submit/g) || []).length, 2);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('dry-run still stops when consent is missing', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    setShare(dir, 'off');
    const result = await submit(dir, gh, ['--dry-run']);
    assert.match(result.out, /reason: sharing-off/);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});

test('reflection.submitted carries the issue number and kind, with no body or text', async () => {
  const dir = await project();
  const gh = fakeGh();
  try {
    assert.equal((await submit(dir, gh)).code, 0);
    const events = readControlEvents(dir).filter((event) => event.type === 'reflection.submitted');
    assert.equal(events.length, 1);
    const [event] = events;
    assert.deepEqual(Object.keys(event).sort(), ['code', 'detector', 'fingerprint', 'issue', 'kind', 'time', 'type']);
    assert.equal(event.issue, 1);
    assert.equal(event.kind, 'created');
    assert.equal(JSON.stringify(event).includes('Recurring stop'), false);
    assert.equal(Object.hasOwn(event, 'body') || Object.hasOwn(event, 'title') || Object.hasOwn(event, 'text'), false);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});
