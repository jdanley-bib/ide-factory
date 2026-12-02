import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { buildAutonomyReport } from '../src/lib/autonomy.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';
import { digest } from './insights-fixtures.mjs';

const FIXTURE = path.join(repoRoot, 'test/fixtures/insights/project');

function copyFixture() {
  const dir = tempProject();
  fs.cpSync(FIXTURE, dir, { recursive: true });
  return dir;
}

test('the report over the recorded-shape fixture is byte-identical on two runs and across copies', async () => {
  const first = copyFixture();
  const second = copyFixture();
  try {
    const before = digest(first);
    for (const args of [[], ['--json'], ['--by', 'week'], ['--by', 'change', '--json'], ['--by', 'tool']]) {
      const one = await idefactory(first, ['insights', ...args]);
      const two = await idefactory(first, ['insights', ...args]);
      const other = await idefactory(second, ['insights', ...args]);
      assert.equal(one.code, 0, one.err);
      assert.equal(one.out, two.out, args.join(' '));
      assert.equal(one.out, other.out, args.join(' '));
    }
    assert.equal(digest(first), before);
  } finally {
    cleanup(first);
    cleanup(second);
  }
});

test('the fixture report counts what the records hold', async () => {
  const dir = copyFixture();
  try {
    const report = JSON.parse((await idefactory(dir, ['insights', '--json'])).out);
    const [all] = report.groups;
    assert.deepEqual(report.coverage, {
      attempts: { read: 4, unreadable: 0, incomplete: 0 },
      events: { read: 9, unreadable: 0 },
      sessions: { read: 3, unreadable: 0 },
    });
    assert.equal(all.attempts.rejected, 1);
    assert.equal(all.attempts.finalized, 3);
    assert.ok(all.flow.states.some((row) => row.state === 'security-checking'));
    assert.equal(all.quality.reviewRejection.of >= 1, true);
    assert.equal(all.verification.runs, 9);
    assert.equal(all.friction.stopsByInvariant['approval-missing'], 1);
    assert.deepEqual(all.friction.unclassifiedFailuresByCommand, { 'attempt transition': 1 });
    assert.equal(all.cost.tokens.observable, false);
    const autonomy = buildAutonomyReport(dir, {});
    assert.deepEqual(all.friction.interventions.counts, autonomy.counts);
    const grouped = JSON.parse((await idefactory(dir, ['insights', '--by', 'tool', '--json'])).out);
    assert.deepEqual(grouped.groups.map((group) => group.key), ['unknown']);
  } finally {
    cleanup(dir);
  }
});
