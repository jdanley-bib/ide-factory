import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { digest } from './insights-fixtures.mjs';
import { recurringStops, reflectionFiles, seed } from './reflection-fixtures.mjs';

async function warrantedProject() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change: 'acme-payroll-rewrite' }) });
  return dir;
}

test('init does not create the reflections directory', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'reflections')), false);
  } finally {
    cleanup(dir);
  }
});

test('reflect run with no friction writes nothing and says so', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const result = await idefactory(dir, ['reflect', 'run']);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /No findings/);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'reflections')), false);
    const json = JSON.parse((await idefactory(dir, ['reflect', 'run', '--json'])).out);
    assert.deepEqual(json.findings, []);
  } finally {
    cleanup(dir);
  }
});

test('reflect run writes a finding, prints it, and reports it as JSON', async () => {
  const dir = await warrantedProject();
  try {
    const result = await idefactory(dir, ['reflect', 'run']);
    assert.equal(result.code, 0, result.err);
    assert.match(result.out, /warranted recurring-stop \(vacuous-red\) occurrences=3 tasks=3/);
    const files = Object.keys(reflectionFiles(dir));
    assert.equal(files.length, 1);
    const json = JSON.parse((await idefactory(dir, ['reflect', 'run', '--json'])).out);
    assert.equal(json.findings[0].status, 'warranted');
    assert.deepEqual(json.written, []);
    assert.deepEqual(json.warranted, []);
  } finally {
    cleanup(dir);
  }
});

test('reflect list prints each finding and reports JSON', async () => {
  const dir = await warrantedProject();
  try {
    assert.match((await idefactory(dir, ['reflect', 'list'])).out, /No findings/);
    await idefactory(dir, ['reflect', 'run']);
    const listed = await idefactory(dir, ['reflect', 'list']);
    assert.match(listed.out, /warranted recurring-stop \(vacuous-red\)/);
    const json = JSON.parse((await idefactory(dir, ['reflect', 'list', '--json'])).out);
    assert.equal(json.findings.length, 1);
    assert.deepEqual(json.findings[0].problems, []);
  } finally {
    cleanup(dir);
  }
});

test('reflect list and reflect preview leave the project directory unchanged', async () => {
  const dir = await warrantedProject();
  try {
    await idefactory(dir, ['reflect', 'run']);
    const [fingerprint] = Object.keys(reflectionFiles(dir)).map((name) => name.replace('.json', ''));
    const before = digest(dir);
    for (const args of [['list'], ['list', '--json'], ['preview', fingerprint], ['preview', fingerprint, '--json']]) {
      const result = await idefactory(dir, ['reflect', ...args]);
      assert.equal(result.code, 0, `${args.join(' ')}: ${result.err}`);
    }
    assert.equal(digest(dir), before);
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'orchestration', 'writer.lease')), false);
  } finally {
    cleanup(dir);
  }
});

test('reflect preview prints the issue body and refuses an unknown or malformed fingerprint', async () => {
  const dir = await warrantedProject();
  try {
    await idefactory(dir, ['reflect', 'run']);
    const [fingerprint] = Object.keys(reflectionFiles(dir)).map((name) => name.replace('.json', ''));
    const preview = await idefactory(dir, ['reflect', 'preview', fingerprint]);
    assert.equal(preview.code, 0, preview.err);
    assert.match(preview.out, /Detector: `recurring-stop`/);
    assert.match(preview.out, new RegExp(`<!-- idefactory-reflection:${fingerprint} -->`));
    const json = JSON.parse((await idefactory(dir, ['reflect', 'preview', fingerprint, '--json'])).out);
    assert.equal(`${json.body}\n`, preview.out);
    assert.equal((await idefactory(dir, ['reflect', 'preview', '0123456789abcdef'])).code, 1);
    assert.equal((await idefactory(dir, ['reflect', 'preview', '../../etc/passwd'])).code, 1);
    assert.equal((await idefactory(dir, ['reflect', 'preview'])).code, 1);
  } finally {
    cleanup(dir);
  }
});

test('reflect decline sets the status and run keeps it', async () => {
  const dir = await warrantedProject();
  try {
    await idefactory(dir, ['reflect', 'run']);
    const [fingerprint] = Object.keys(reflectionFiles(dir)).map((name) => name.replace('.json', ''));
    const declined = await idefactory(dir, ['reflect', 'decline', fingerprint]);
    assert.equal(declined.code, 0, declined.err);
    assert.match((await idefactory(dir, ['reflect', 'list'])).out, /declined recurring-stop/);
    assert.match((await idefactory(dir, ['reflect', 'decline', fingerprint])).out, /already declined/);
    await idefactory(dir, ['reflect', 'run']);
    assert.match((await idefactory(dir, ['reflect', 'list'])).out, /declined recurring-stop/);
    assert.equal((await idefactory(dir, ['reflect', 'decline', 'ffffffffffffffff'])).code, 1);
  } finally {
    cleanup(dir);
  }
});

test('an unknown reflect subcommand prints usage and exits non-zero', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const result = await idefactory(dir, ['reflect', 'frobnicate']);
    assert.equal(result.code, 1);
    assert.match(result.err, /Usage: idefactory reflect/);
  } finally {
    cleanup(dir);
  }
});

test('reflection.warranted carries codes and counts only, once per transition', async () => {
  const dir = await warrantedProject();
  try {
    await idefactory(dir, ['reflect', 'run']);
    await idefactory(dir, ['reflect', 'run']);
    const events = readControlEvents(dir).filter((event) => event.type === 'reflection.warranted');
    assert.equal(events.length, 1);
    const [event] = events;
    assert.deepEqual(Object.keys(event).sort(), ['code', 'detector', 'fingerprint', 'time', 'type']);
    assert.equal(event.detector, 'recurring-stop');
    assert.equal(event.code, 'vacuous-red');
    const { time: _time, ...withoutTime } = event;
    assert.equal(/acme-payroll-rewrite|1\.[123]/.test(JSON.stringify(withoutTime)), false);
  } finally {
    cleanup(dir);
  }
});

test('an event written with extra text fields keeps only the allowlisted ones', async () => {
  const { appendControlEvent } = await import('../src/lib/event-log.mjs');
  const dir = tempProject();
  try {
    appendControlEvent(dir, {
      type: 'reflection.warranted',
      time: '2026-11-02T00:00:00.000Z',
      fingerprint: '0123456789abcdef',
      detector: 'recurring-stop',
      issue: 12,
      body: 'SECRET BODY',
      title: 'SECRET TITLE',
      note: 'SECRET NOTE',
    });
    const [event] = readControlEvents(dir);
    assert.deepEqual(Object.keys(event).sort(), ['detector', 'fingerprint', 'issue', 'time', 'type']);
  } finally {
    cleanup(dir);
  }
});
