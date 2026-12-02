import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  DEFAULT_IDLE_GAP_MINUTES,
  measureSpan,
  nearestRank,
  readIdleGap,
  summarize,
} from '../src/lib/insights.mjs';
import { cleanup, tempProject } from './helpers.mjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const LIMIT = 30 * MINUTE;

test('an overnight gap counts as elapsed time and not as active time', () => {
  const result = measureSpan({ points: [0, 5 * MINUTE, 5 * MINUTE + 11 * HOUR, 11 * HOUR + 10 * MINUTE], limitMs: LIMIT });
  assert.equal(result.elapsedMs, 11 * HOUR + 10 * MINUTE);
  assert.equal(result.activeMs, 10 * MINUTE);
  assert.equal(result.skew, false);
});

test('a gap at the limit still counts and one past it does not', () => {
  assert.equal(measureSpan({ points: [0, LIMIT], limitMs: LIMIT }).activeMs, LIMIT);
  assert.equal(measureSpan({ points: [0, LIMIT + 1], limitMs: LIMIT }).activeMs, 0);
});

test('a verification run of 40 minutes counts in full', () => {
  const runStart = 2 * HOUR;
  const runEnd = runStart + 40 * MINUTE;
  const result = measureSpan({
    points: [0, runStart, runEnd, runEnd + MINUTE],
    runs: [[runStart, runEnd]],
    limitMs: LIMIT,
  });
  assert.equal(result.activeMs, 40 * MINUTE + MINUTE);
  assert.equal(result.elapsedMs, 2 * HOUR + 41 * MINUTE);
});

test('overlapping verification runs are not counted twice', () => {
  const result = measureSpan({
    points: [0, HOUR, HOUR + 40 * MINUTE, HOUR + 50 * MINUTE],
    runs: [[0, HOUR + 40 * MINUTE], [HOUR, HOUR + 50 * MINUTE]],
    limitMs: LIMIT,
  });
  assert.equal(result.activeMs, HOUR + 50 * MINUTE);
});

test('a configured limit changes what counts as idle', () => {
  const points = [0, 45 * MINUTE];
  assert.equal(measureSpan({ points, limitMs: LIMIT }).activeMs, 0);
  assert.equal(measureSpan({ points, limitMs: 60 * MINUTE }).activeMs, 45 * MINUTE);
});

test('a span restricted to one state ignores timestamps outside it', () => {
  const result = measureSpan({
    points: [0, 10 * MINUTE, 20 * MINUTE, 3 * HOUR],
    limitMs: LIMIT,
    from: 10 * MINUTE,
    to: 20 * MINUTE,
  });
  assert.equal(result.elapsedMs, 10 * MINUTE);
  assert.equal(result.activeMs, 10 * MINUTE);
});

test('a clock-skew pair measures zero and is flagged', () => {
  const result = measureSpan({ points: [HOUR, 0], limitMs: LIMIT, from: HOUR, to: 0 });
  assert.deepEqual(result, { elapsedMs: 0, activeMs: 0, skew: true });
});

test('no timestamps measure zero', () => {
  assert.deepEqual(measureSpan({ points: [], limitMs: LIMIT }), { elapsedMs: 0, activeMs: 0, skew: false });
});

test('the idle-gap limit defaults to 30 minutes and reads insights.idleGapMinutes', () => {
  const dir = tempProject();
  try {
    assert.deepEqual(readIdleGap(dir), { minutes: DEFAULT_IDLE_GAP_MINUTES, source: 'default' });
    assert.equal(DEFAULT_IDLE_GAP_MINUTES, 30);
    const file = path.join(dir, '.factory/config.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ insights: { idleGapMinutes: 10 } }));
    assert.deepEqual(readIdleGap(dir), { minutes: 10, source: 'config' });
    fs.writeFileSync(file, JSON.stringify({ insights: { idleGapMinutes: -5 } }));
    assert.deepEqual(readIdleGap(dir), { minutes: 30, source: 'invalid-config' });
    fs.writeFileSync(file, '{ not json');
    assert.deepEqual(readIdleGap(dir), { minutes: 30, source: 'default' });
  } finally {
    cleanup(dir);
  }
});

const SAMPLE_TABLE = [
  { size: 0, median: null, p90: null },
  { size: 1, median: 1, p90: null },
  { size: 4, median: 2, p90: null },
  { size: 5, median: 3, p90: 5 },
  { size: 10, median: 5, p90: 9 },
];

for (const row of SAMPLE_TABLE) {
  test(`median and 90th percentile for ${row.size} samples`, () => {
    const values = Array.from({ length: row.size }, (_, index) => index + 1).reverse();
    assert.deepEqual(summarize(values), { n: row.size, median: row.median, p90: row.p90 });
  });
}

test('nearest rank does not mutate its input', () => {
  const values = [3, 1, 2];
  assert.equal(nearestRank(values, 100), 3);
  assert.deepEqual(values, [3, 1, 2]);
});
