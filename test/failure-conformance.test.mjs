import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function assertConformant(label, result, documented, json) {
  assert.notEqual(result.code, 0, label);
  if (json) {
    const report = JSON.parse(result.out).blocked;
    assert.ok(report, `${label}: missing report`);
    const code = report.invariant?.code;
    assert.ok(code && code !== 'unclassified' && documented.has(code), `${label}: undocumented code ${code}`);
    assert.ok(report.actor && report.retry, `${label}: missing actor or retry`);
    assert.ok(report.recovery && (report.recovery.supported
      ? report.recovery.options.some((option) => option.supported && option.command)
      : report.recovery.message), `${label}: missing recovery`);
    return code;
  }
  const text = `${result.out}\n${result.err}`;
  const code = text.match(/^Code: ([^\s]+)$/m)?.[1];
  assert.ok(code && code !== 'unclassified' && documented.has(code), `${label}: undocumented code ${code}`);
  assert.match(text, /^Actor: .+/m, `${label}: missing actor`);
  assert.match(text, /^Retry: .+/m, `${label}: missing retry`);
  assert.match(text, /^Next: .+/m, `${label}: missing recovery`);
  return code;
}

test('representative non-zero outcomes match documented codes and recovery', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    const help = await idefactory(dir, ['help', 'failures', '--json']);
    const documented = new Set(JSON.parse(help.out).codes.map((row) => row.code));
    fs.writeFileSync(path.join(dir, 'AGENTS.md'), '<!-- idefactory:start -->\nmalformed\n');
    const cases = [
      ['unknown command', ['not-a-command'], 'invalid-usage'],
      ['unknown help', ['help', 'not-a-command'], 'invalid-usage'],
      ['missing argument', ['attempt', 'preflight'], 'invalid-usage'],
      ['invalid evidence', ['attempt', 'preflight', 'missing', 'accepted', '--evidence', '{bad'], 'invalid-evidence-input'],
      ['missing attempt', ['attempt', 'transition', 'missing', 'accepted', '--evidence', '{}'], 'attempt-not-found'],
      ['adapter conflict', ['upgrade', '--dry-run'], 'adapter-conflicts'],
    ];
    for (const [label, args, expected] of cases) {
      const text = await idefactory(dir, args);
      const json = await idefactory(dir, [...args, '--json']);
      assert.equal(assertConformant(label, text, documented, false), expected);
      assert.equal(assertConformant(label, json, documented, true), expected);
      assert.equal(json.code, text.code, label);
    }
    assert.throws(
      () => assertConformant('injected', { code: 1, out: '', err: 'Code: unclassified\n' }, documented, false),
      /injected: undocumented code/,
    );
    assert.throws(
      () => assertConformant('injected', { code: 1, out: '', err: 'Code: invalid-usage\nActor: human\nRetry: never\n' }, documented, false),
      /injected: missing recovery/,
    );
  } finally {
    cleanup(dir);
  }
});
