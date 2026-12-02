import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptRecord, writeRecord } from './insights-fixtures.mjs';
import { fakeGh } from './gh-helpers.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { recurringStops, seed } from './reflection-fixtures.mjs';

const SECRETS = {
  reviewNote: 'sk-live-REVIEW-NOTE-7f3a91',
  approvalNote: 'sk-live-APPROVAL-NOTE-2b8c44',
  exceptionReason: 'sk-live-EXCEPTION-REASON-91d0e5',
  checkLog: 'sk-live-CHECK-LOG-5e6a02',
  changeName: 'acme-payroll-secret-rewrite',
  environment: 'sk-live-ENVIRONMENT-VALUE-c3d417',
};

function walk(root) {
  const files = [];
  const visit = (current) => {
    for (const name of fs.readdirSync(current)) {
      if (name === '.git') continue;
      const full = path.join(current, name);
      if (fs.statSync(full).isDirectory()) visit(full);
      else files.push(full);
    }
  };
  if (fs.existsSync(root)) visit(root);
  return files;
}

function plantSecrets(dir) {
  const change = SECRETS.changeName;
  const events = recurringStops('vacuous-red', ['1.1', '1.2', '1.3'], { change })
    .map((event) => ({ ...event, note: SECRETS.reviewNote, reason: SECRETS.exceptionReason, resolution: SECRETS.approvalNote }));
  const attempts = [
    attemptRecord({
      id: 'attempt-leak-1',
      change,
      taskId: '1.1',
      steps: [['planned', 0], ['assigned', 0], ['implementing', 1], ['awaiting-review', 30], ['rejected', 40]],
      review: { verdict: 'REJECT', note: SECRETS.reviewNote, reviewer: 'reviewer' },
    }),
  ];
  seed(dir, { events, attempts });
  writeRecord(dir, '.factory/approvals/gate-accept-1-1.json', { id: 'gate-accept-1-1', change, note: SECRETS.approvalNote });
  writeRecord(dir, '.factory/red-exceptions/exception-1.json', { change, reason: SECRETS.exceptionReason });
  writeRecord(dir, '.factory/verification/logs/unit-1.log', `FAIL ${SECRETS.checkLog}\n`);
  writeRecord(dir, `openspec/changes/${change}/tasks.md`, '- [ ] 1.1 Work\n');
}

function leaks(text) {
  return Object.entries(SECRETS).filter(([, value]) => text.includes(value)).map(([name]) => name);
}

test('no note, reason, log, change name, or environment value reaches any output, finding, event, or issue', async () => {
  const dir = tempProject();
  const gh = fakeGh();
  const env = { ...gh.env, IDEFACTORY_SECRET_TOKEN: SECRETS.environment, API_KEY: SECRETS.environment };
  try {
    assert.equal((await idefactory(dir, ['init', '--share-reflections'], env)).code, 0);
    plantSecrets(dir);

    const outputs = [];
    const record = (result) => outputs.push(result.out, result.err);
    const run = await idefactory(dir, ['reflect', 'run'], env);
    assert.equal(run.code, 0, run.err);
    record(run);
    record(await idefactory(dir, ['reflect', 'run', '--json'], env));
    record(await idefactory(dir, ['reflect', 'list'], env));
    record(await idefactory(dir, ['reflect', 'list', '--json'], env));

    const names = fs.readdirSync(path.join(dir, '.factory/reflections'));
    assert.ok(names.length > 0);
    for (const name of names) {
      const fingerprint = name.replace('.json', '');
      record(await idefactory(dir, ['reflect', 'preview', fingerprint], env));
      record(await idefactory(dir, ['reflect', 'preview', fingerprint, '--json'], env));
    }
    record(await idefactory(dir, ['reflect', 'submit', '--dry-run'], env));
    record(await idefactory(dir, ['reflect', 'submit', '--dry-run', '--json'], env));
    assert.deepEqual(leaks(outputs.join('\n')), []);

    const submit = await idefactory(dir, ['reflect', 'submit'], env);
    assert.equal(submit.code, 0, submit.err);
    assert.ok(gh.issues().length > 0);
    assert.deepEqual(leaks(`${submit.out}\n${submit.err}\n${JSON.stringify(gh.issues())}\n${JSON.stringify(gh.calls())}`), []);

    const written = [
      ...walk(path.join(dir, '.factory/reflections')),
      path.join(dir, '.factory/observability/events.jsonl'),
    ];
    for (const file of written) {
      const text = fs.readFileSync(file, 'utf8');
      const reflectionEvents = file.endsWith('events.jsonl')
        ? text.split('\n').filter((line) => /"type":"reflection\./.test(line)).join('\n')
        : text;
      assert.deepEqual(leaks(reflectionEvents), [], file);
    }
  } finally {
    gh.dispose();
    cleanup(dir);
  }
});
