import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { reflectRun } from '../src/lib/reflection.mjs';
import { cleanup, tempProject } from './helpers.mjs';
import {
  allReflectionText,
  appendEvents,
  recurringStops,
  reflectionFiles,
  seed,
  stop,
} from './reflection-fixtures.mjs';
import { writeEventLog } from './insights-fixtures.mjs';

const SECRET = 'sk-live-REFLECTION-SECRET-123456';

test('two runs over the same records give identical files', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    reflectRun(dir);
    const first = reflectionFiles(dir);
    const second = reflectRun(dir);
    assert.deepEqual(reflectionFiles(dir), first);
    assert.deepEqual(second.written, []);
    assert.equal(Object.keys(first).length, 1);
  } finally {
    cleanup(dir);
  }
});

test('a file is the same bytes in two projects with the same pattern', () => {
  const one = tempProject();
  const two = tempProject();
  try {
    seed(one, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change: 'alpha' }) });
    seed(two, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change: 'beta' }) });
    reflectRun(one);
    reflectRun(two);
    assert.deepEqual(reflectionFiles(one), reflectionFiles(two));
  } finally {
    cleanup(one);
    cleanup(two);
  }
});

test('pruned records do not lower a stored count', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3', '1.4']) });
    reflectRun(dir);
    const before = reflectionFiles(dir);
    writeEventLog(dir, recurringStops('vacuous-red', ['1.1']));
    const [finding] = reflectRun(dir).findings;
    assert.deepEqual(finding.counts, { occurrences: 4, tasks: 4 });
    assert.equal(finding.status, 'warranted');
    fs.rmSync(path.join(dir, '.factory/observability'), { recursive: true });
    assert.deepEqual(reflectRun(dir).findings, []);
    assert.deepEqual(reflectionFiles(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('counts grow with new records', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    reflectRun(dir);
    appendEvents(dir, [stop({ day: 9, code: 'vacuous-red', task: '1.4' })]);
    const [finding] = reflectRun(dir).findings;
    assert.deepEqual(finding.counts, { occurrences: 4, tasks: 4 });
    assert.equal(finding.lastSeen, '2026-11-11');
  } finally {
    cleanup(dir);
  }
});

test('a declined finding stays declined as evidence arrives', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    const [made] = reflectRun(dir).findings;
    const file = path.join(dir, '.factory/reflections', `${made.fingerprint}.json`);
    fs.writeFileSync(file, `${JSON.stringify({ ...made, status: 'declined' }, null, 2)}\n`);
    appendEvents(dir, [stop({ day: 9, code: 'vacuous-red', task: '1.4' })]);
    const [after] = reflectRun(dir).findings;
    assert.equal(after.status, 'declined');
    assert.equal(after.counts.occurrences, 4);
  } finally {
    cleanup(dir);
  }
});

test('a secret-like note and a change name appear in no file', () => {
  const dir = tempProject();
  try {
    const events = recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change: 'acme-payroll-rewrite' })
      .map((event) => ({ ...event, note: SECRET, reason: SECRET, resolution: SECRET }));
    seed(dir, { events });
    reflectRun(dir);
    const text = allReflectionText(dir);
    assert.ok(text.length > 0);
    assert.equal(text.includes(SECRET), false);
    assert.equal(text.includes('acme-payroll-rewrite'), false);
    assert.equal(/"(change|task|taskId|attemptId)"/.test(text), false);
  } finally {
    cleanup(dir);
  }
});
