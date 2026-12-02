import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  bodyMarker,
  buildComment,
  buildIssue,
  detectorRow,
  fingerprintFor,
  sampleFinding,
  validateFinding,
} from '../src/lib/reflection.mjs';
import { fakeGh } from './gh-helpers.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { recurringStops, reflectionFiles, seed } from './reflection-fixtures.mjs';

function unclassified() {
  return {
    ...sampleFinding(),
    fingerprint: fingerprintFor('unclassified-failure', 'attempt transition'),
    detector: 'unclassified-failure',
    code: undefined,
    command: 'attempt transition',
    counts: { occurrences: 5, days: 3 },
    rate: null,
    tools: ['unknown'],
  };
}

function clean(finding) {
  return JSON.parse(JSON.stringify(finding));
}

test('a recurring-stop finding gives a body whose every field is in its closed set', () => {
  const finding = clean(sampleFinding());
  assert.deepEqual(validateFinding(finding), []);
  const { title, body } = buildIssue(finding);
  assert.equal(title, 'Factory reflection: Recurring stop (vacuous-red)');
  assert.match(body, /- Detector: `recurring-stop`/);
  assert.match(body, /- Invariant code: `vacuous-red`/);
  assert.match(body, /- Occurrences: 4/);
  assert.match(body, /- Distinct tasks: 3/);
  assert.match(body, /- Rate: 0.25/);
  assert.match(body, /- First seen: 2026-01-05/);
  assert.match(body, /- Tools: claude, grok-build/);
  assert.ok(body.endsWith(bodyMarker(finding.fingerprint)));
  assert.equal(/[/\\@]|https?:/.test(body.replace(bodyMarker(finding.fingerprint), '')), false);
});

test('an unclassified-failure finding names a registered command key', () => {
  const finding = clean(unclassified());
  assert.deepEqual(validateFinding(finding), []);
  const { title, body } = buildIssue(finding);
  assert.match(title, /\(attempt transition\)/);
  assert.match(body, /- Command: `attempt transition`/);
  assert.match(body, /- Distinct days: 3/);
  assert.equal(buildComment(finding).body.includes('Updated counts'), true);
});

test('every detector row has a fixed title, explanation, and check with no placeholder', () => {
  for (const id of ['recurring-stop', 'redundant-intervention', 'unrecorded-stop', 'new-run-churn', 'retry-heavy-attempts', 'finalize-failures', 'unclassified-failure']) {
    const row = detectorRow(id);
    for (const text of [row.title, row.explanation, row.check]) assert.equal(/[{}$<>]|https?:|\//.test(text), false, id);
  }
});

const BAD_VALUES = {
  path: '/home/someone/work/acme-payroll',
  url: 'https://intranet.example.com/acme',
  email: 'someone@example.com',
  changeName: 'acme-payroll-rewrite',
  freeText: 'the password is hunter2, please fix',
};

for (const [label, value] of Object.entries(BAD_VALUES)) {
  test(`a ${label} in a field makes the body invalid`, () => {
    for (const field of ['code', 'version', 'firstSeen', 'detector']) {
      const finding = clean(sampleFinding());
      finding[field] = value;
      assert.notDeepEqual(validateFinding(finding), [], field);
      assert.throws(() => buildIssue(finding), (error) => error.code === 'body-invalid' && !String(error.message).includes(value));
    }
    const tools = clean(sampleFinding());
    tools.tools = [value];
    assert.ok(validateFinding(tools).includes('tools'));
    const command = clean(unclassified());
    command.command = value;
    assert.ok(validateFinding(command).includes('command'));
    const extra = clean(sampleFinding());
    extra.note = value;
    assert.ok(validateFinding(extra).includes('unknown field'));
    const submission = clean(sampleFinding());
    submission.submission = { issue: 1, kind: 'created', at: value, occurrences: 1 };
    assert.ok(validateFinding(submission).includes('submission'));
  });
}

test('counts, rates, fingerprints, and statuses outside their formats are invalid', () => {
  const cases = [
    ['counts', { occurrences: '4', tasks: 3 }],
    ['counts', { occurrences: 4, tasks: 3, extra: 1 }],
    ['counts', { occurrences: -1, tasks: 3 }],
    ['rate', 1.5],
    ['rate', 'high'],
    ['fingerprint', '0123456789abcdef'],
    ['status', 'sent'],
    ['version', '1.0'],
    ['firstSeen', '2026-13-45'],
    ['tools', ['claude', 'claude']],
  ];
  for (const [field, value] of cases) {
    const finding = clean(sampleFinding());
    finding[field] = value;
    assert.ok(validateFinding(finding).includes(field), `${field}=${JSON.stringify(value)}`);
  }
  assert.deepEqual(validateFinding(null), ['finding']);
  assert.deepEqual(validateFinding({ ...clean(sampleFinding()), detector: 'speed' }), ['detector']);
});

test('a code that is not a blocked-state code, and a command that is not a registered key, are invalid', () => {
  const stop = clean(sampleFinding());
  stop.code = 'acme-secret-code';
  assert.ok(validateFinding(stop).includes('code'));
  const command = clean(unclassified());
  command.command = 'frobnicate everything';
  assert.ok(validateFinding(command).includes('command'));
  const both = clean(sampleFinding());
  both.command = 'attempt transition';
  assert.ok(validateFinding(both).includes('command'));
});

test('a finding file edited to hold a path-like string is refused by preview and submit', async () => {
  const dir = tempProject();
  const gh = fakeGh();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    seed(dir, { events: recurringStops('vacuous-red', ['1.1', '1.2', '1.3']) });
    assert.equal((await idefactory(dir, ['reflect', 'run'])).code, 0);
    const [name] = Object.keys(reflectionFiles(dir));
    const file = path.join(dir, '.factory/reflections', name);
    const finding = JSON.parse(fs.readFileSync(file, 'utf8'));
    finding.version = '/etc/passwd';
    fs.writeFileSync(file, JSON.stringify(finding, null, 2));
    const preview = await idefactory(dir, ['reflect', 'preview', name.replace('.json', '')]);
    assert.equal(preview.code, 1);
    assert.match(preview.err, /body-invalid/);
    assert.equal(preview.err.includes('/etc/passwd'), false);
    const submit = await idefactory(dir, ['reflect', 'submit'], gh.env);
    assert.equal(submit.code, 1);
    assert.match(submit.out, /reason: body-invalid/);
    assert.equal(submit.out.includes('/etc/passwd'), false);
    assert.deepEqual(gh.calls(), []);
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});
