import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fingerprintFor, reflectRun } from '../src/lib/reflection.mjs';
import { cleanup, tempProject } from './helpers.mjs';
import { commandError, seed } from './reflection-fixtures.mjs';

function failures(command, days) {
  return days.map((day) => commandError({ day, command }));
}

function unclassified(dir) {
  return reflectRun(dir).findings.filter((finding) => finding.detector === 'unclassified-failure');
}

test('four failures on three days are observing', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: failures('attempt transition', [0, 1, 2, 2]) });
    const [finding] = unclassified(dir);
    assert.equal(finding.status, 'observing');
    assert.deepEqual(finding.counts, { occurrences: 4, days: 3 });
  } finally {
    cleanup(dir);
  }
});

test('five failures on two days are observing', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: failures('attempt transition', [0, 0, 0, 1, 1]) });
    const [finding] = unclassified(dir);
    assert.equal(finding.status, 'observing');
    assert.deepEqual(finding.counts, { occurrences: 5, days: 2 });
  } finally {
    cleanup(dir);
  }
});

test('five failures on three days are warranted and keyed by the command', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: failures('attempt transition', [0, 0, 1, 2, 2]) });
    const [finding] = unclassified(dir);
    assert.equal(finding.status, 'warranted');
    assert.equal(finding.command, 'attempt transition');
    assert.equal(finding.code, undefined);
    assert.equal(finding.fingerprint, fingerprintFor('unclassified-failure', 'attempt transition'));
    assert.deepEqual(finding.counts, { occurrences: 5, days: 3 });
    assert.equal(finding.firstSeen, '2026-11-02');
    assert.equal(finding.lastSeen, '2026-11-04');
  } finally {
    cleanup(dir);
  }
});

test('two commands give two findings', () => {
  const dir = tempProject();
  try {
    seed(dir, {
      events: [
        ...failures('attempt transition', [0, 1, 2, 3, 4]),
        ...failures('verify run', [0, 1, 2, 3, 4]),
      ],
    });
    const found = unclassified(dir);
    assert.deepEqual(found.map((finding) => finding.command), ['attempt transition', 'verify run']);
    assert.notEqual(found[0].fingerprint, found[1].fingerprint);
    assert.ok(found.every((finding) => finding.status === 'warranted'));
  } finally {
    cleanup(dir);
  }
});

test('the same pattern in two projects gives one fingerprint', () => {
  const one = tempProject();
  const two = tempProject();
  try {
    seed(one, { events: failures('attempt transition', [0, 1, 2, 3, 4]) });
    seed(two, { events: failures('attempt transition', [10, 11, 12, 13, 14, 15]) });
    assert.equal(unclassified(one)[0].fingerprint, unclassified(two)[0].fingerprint);
  } finally {
    cleanup(one);
    cleanup(two);
  }
});

test('a command name that is not a registered command key is not reported', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: failures('/home/someone/private-script', [0, 1, 2, 3, 4]) });
    assert.deepEqual(unclassified(dir), []);
  } finally {
    cleanup(dir);
  }
});

test('classified events do not inflate historical counts or distinct days', () => {
  const dir = tempProject();
  try {
    const historical = failures('attempt transition', [0, 0, 1]);
    delete historical[0].code;
    const classified = failures('attempt transition', [2, 3, 4]).map((event) => ({ ...event, code: 'illegal-transition' }));
    seed(dir, { events: [...historical, ...classified] });
    const [finding] = unclassified(dir);
    assert.equal(finding.status, 'observing');
    assert.deepEqual(finding.counts, { occurrences: 3, days: 2 });
  } finally {
    cleanup(dir);
  }
});

test('classified-only failures do not produce unclassified findings', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: failures('attempt transition', [0, 1, 2, 3, 4]).map((event) => ({ ...event, code: 'illegal-transition' })) });
    assert.deepEqual(unclassified(dir), []);
  } finally {
    cleanup(dir);
  }
});
