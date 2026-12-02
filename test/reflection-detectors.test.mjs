import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DETECTORS, computeCandidates, fingerprintFor, meetsBar, reflectRun } from '../src/lib/reflection.mjs';
import { cleanup, tempProject } from './helpers.mjs';
import {
  closedSession,
  commandError,
  failedFinalize,
  heavyAttempt,
  newRun,
  recurringStops,
  seed,
  stop,
} from './reflection-fixtures.mjs';

function find(dir, detector, key) {
  const { findings } = reflectRun(dir);
  return findings.find((finding) => finding.detector === detector && (key === undefined || (finding.code ?? finding.command) === key));
}

test('the detector table names the seven mechanisms', () => {
  assert.deepEqual(DETECTORS.map((row) => row.id), [
    'recurring-stop', 'redundant-intervention', 'unrecorded-stop', 'new-run-churn',
    'retry-heavy-attempts', 'finalize-failures', 'unclassified-failure',
  ]);
  for (const row of DETECTORS) {
    assert.ok(row.title && row.explanation && row.check, row.id);
    assert.ok(row.bar.occurrences >= 1 && row.bar.distinct >= 1, row.id);
  }
});

test('recurring-stop fires at its bar and stays observing below it', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    seed(below, { events: recurringStops('vacuous-red', ['1.1', '1.2']) });
    assert.equal(find(below, 'recurring-stop', 'vacuous-red').status, 'observing');
    seed(at, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    const finding = find(at, 'recurring-stop', 'vacuous-red');
    assert.equal(finding.status, 'warranted');
    assert.deepEqual(finding.counts, { occurrences: 3, tasks: 3 });
    assert.equal(finding.rate, 1);
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('recurring-stop needs distinct tasks, not repeats on one task', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: ['1.1', '1.1', '1.1', '1.1'].map((task, index) => stop({ day: index, code: 'vacuous-red', task })) });
    const finding = find(dir, 'recurring-stop', 'vacuous-red');
    assert.equal(finding.status, 'observing');
    assert.deepEqual(finding.counts, { occurrences: 4, tasks: 1 });
  } finally {
    cleanup(dir);
  }
});

test('recurring-stop leaves the hand-off codes out', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: recurringStops('needs-agent', ['1.1', '1.2', '1.3']) });
    assert.equal(reflectRun(dir).findings.length, 0);
  } finally {
    cleanup(dir);
  }
});

test('redundant-intervention fires on repeated avoidable human stops', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    const redundant = (task, day) => stop({ day, code: 'red-missing', task, agentActionable: true });
    seed(below, { events: [redundant('1.1', 0)] });
    assert.equal(find(below, 'redundant-intervention', 'red-missing').status, 'observing');
    seed(at, { events: [redundant('1.1', 0), redundant('1.2', 1)] });
    assert.equal(find(at, 'redundant-intervention', 'red-missing').status, 'warranted');
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('unrecorded-stop fires on closed sessions whose stop left no event', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    seed(below, { sessions: [closedSession({ runId: 'r1', day: 0 })] });
    assert.equal(find(below, 'unrecorded-stop', 'approval-missing').status, 'observing');
    seed(at, { sessions: [closedSession({ runId: 'r1', day: 0 }), closedSession({ runId: 'r2', day: 1 })] });
    const finding = find(at, 'unrecorded-stop', 'approval-missing');
    assert.equal(finding.status, 'warranted');
    assert.deepEqual(finding.counts, { occurrences: 2, days: 2 });
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('new-run-churn fires on repeated new runs across days', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    seed(below, { events: [newRun({ day: 0 }), newRun({ day: 1 })] });
    assert.equal(find(below, 'new-run-churn').status, 'observing');
    seed(at, { events: [newRun({ day: 0 }), newRun({ day: 0 }), newRun({ day: 1 })] });
    assert.equal(find(at, 'new-run-churn').status, 'warranted');
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('retry-heavy-attempts fires on attempts with several verification runs', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    seed(below, { attempts: [heavyAttempt({ id: 'a1', taskId: '1.1' }), heavyAttempt({ id: 'a2', taskId: '1.2' }), heavyAttempt({ id: 'a3', taskId: '1.3', runs: 2 })] });
    assert.equal(find(below, 'retry-heavy-attempts').status, 'observing');
    seed(at, { attempts: [heavyAttempt({ id: 'a1', taskId: '1.1' }), heavyAttempt({ id: 'a2', taskId: '1.2' }), heavyAttempt({ id: 'a3', taskId: '1.3' })] });
    const finding = find(at, 'retry-heavy-attempts');
    assert.equal(finding.status, 'warranted');
    assert.equal(finding.rate, 1);
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('finalize-failures fires on failed finalizations of distinct tasks', () => {
  const below = tempProject();
  const at = tempProject();
  try {
    seed(below, { attempts: [failedFinalize({ id: 'a1', taskId: '1.1' })] });
    assert.equal(find(below, 'finalize-failures').status, 'observing');
    seed(at, { attempts: [failedFinalize({ id: 'a1', taskId: '1.1' }), failedFinalize({ id: 'a2', taskId: '1.2', day: 1 })] });
    assert.equal(find(at, 'finalize-failures').status, 'warranted');
  } finally {
    cleanup(below);
    cleanup(at);
  }
});

test('two projects with the same pattern share a fingerprint', () => {
  const one = tempProject();
  const two = tempProject();
  try {
    seed(one, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change: 'alpha' }) });
    seed(two, { events: recurringStops('vacuous-red', ['7.1', '7.2', '7.3', '7.4'], { change: 'beta' }) });
    const a = find(one, 'recurring-stop', 'vacuous-red');
    const b = find(two, 'recurring-stop', 'vacuous-red');
    assert.equal(a.fingerprint, b.fingerprint);
    assert.equal(a.fingerprint, fingerprintFor('recurring-stop', 'vacuous-red'));
    assert.notEqual(a.fingerprint, fingerprintFor('recurring-stop', 'red-missing'));
    assert.notEqual(a.fingerprint, fingerprintFor('redundant-intervention', 'vacuous-red'));
  } finally {
    cleanup(one);
    cleanup(two);
  }
});

test('an empty project has no candidates', () => {
  const dir = tempProject();
  try {
    assert.deepEqual(computeCandidates(dir), []);
    assert.equal(meetsBar(DETECTORS[0], { occurrences: 3, tasks: 3 }), true);
    assert.equal(meetsBar(DETECTORS[0], { occurrences: 3, tasks: 2 }), false);
  } finally {
    cleanup(dir);
  }
});

test('unclassified-failure counts per command, so the bar is read from the insights counts', () => {
  const dir = tempProject();
  try {
    seed(dir, { events: [commandError({ day: 0, command: 'attempt transition' })] });
    assert.equal(find(dir, 'unclassified-failure', 'attempt transition').counts.occurrences, 1);
  } finally {
    cleanup(dir);
  }
});
