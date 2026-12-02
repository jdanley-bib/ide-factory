import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { PortError, createIssuePort } from '../src/lib/issue-port.mjs';
import { bodyMarker } from '../src/lib/reflection.mjs';
import { fakeGh } from './gh-helpers.mjs';

const FINGERPRINT = '0123456789abcdef';

function portOver(gh) {
  return createIssuePort({ ...process.env, ...gh.env });
}

test('the port creates an issue on the one repository and returns its number', () => {
  const gh = fakeGh();
  try {
    const port = portOver(gh);
    const { number } = port.create({ title: 'Factory reflection: Recurring stop (vacuous-red)', body: `body\n${bodyMarker(FINGERPRINT)}` });
    assert.equal(number, 1);
    const [call] = gh.calls();
    assert.deepEqual(call.args.slice(0, 2), ['issue', 'create']);
    assert.ok(call.args.includes('jdanley-bib/ide-factory'));
    assert.equal(call.args.includes('body'), false);
    assert.equal(gh.issues()[0].body.includes(bodyMarker(FINGERPRINT)), true);
  } finally {
    gh.dispose();
  }
});

test('the port finds an issue by its fingerprint marker, open or closed, and ignores look-alikes', () => {
  const gh = fakeGh();
  try {
    gh.seed({ body: `mentions ${FINGERPRINT} in prose` });
    const closed = gh.seed({ body: `x\n${bodyMarker(FINGERPRINT)}`, state: 'CLOSED', createdAt: '2026-01-01T00:00:00.000Z', comments: [{ createdAt: '2026-01-02T00:00:00.000Z' }, { createdAt: '2026-01-05T00:00:00.000Z' }] });
    const port = portOver(gh);
    const found = port.find(FINGERPRINT);
    assert.equal(found.number, closed);
    assert.equal(found.state, 'closed');
    assert.equal(found.lastCommentAt, '2026-01-05T00:00:00.000Z');
    assert.equal(found.createdAt, '2026-01-01T00:00:00.000Z');
    assert.equal(port.find('fedcba9876543210'), null);
    const search = gh.calls().find((call) => call.args[1] === 'list');
    assert.ok(search.args.includes('all'));
  } finally {
    gh.dispose();
  }
});

test('the port comments on an issue and views one by number', () => {
  const gh = fakeGh();
  try {
    const number = gh.seed({ body: bodyMarker(FINGERPRINT) });
    const port = portOver(gh);
    port.comment(number, 'Updated counts');
    assert.equal(gh.issues()[0].comments[0].body, 'Updated counts');
    assert.equal(port.view(number).number, number);
    assert.equal(port.view(99), null);
  } finally {
    gh.dispose();
  }
});

test('authenticated reports a signed-out gh as false', () => {
  const gh = fakeGh();
  try {
    const port = portOver(gh);
    assert.equal(port.authenticated(), true);
    gh.signOut();
    assert.equal(port.authenticated(), false);
  } finally {
    gh.dispose();
  }
});

test('a missing binary is credentials-unavailable', () => {
  const port = createIssuePort({ IDEFACTORY_GH: path.join(os.tmpdir(), 'no-such-gh-binary') });
  assert.throws(() => port.authenticated(), (error) => error instanceof PortError && error.code === 'credentials-unavailable');
});

test('a test run with no IDEFACTORY_GH refuses to build a port, so no test can run the real gh', () => {
  assert.ok(process.env.NODE_TEST_CONTEXT, 'this suite runs under the node test runner');
  for (const env of [{}, { IDEFACTORY_GH: '' }, { ...process.env, IDEFACTORY_GH: '' }]) {
    assert.throws(() => createIssuePort(env), (error) => error instanceof PortError && error.code === 'credentials-unavailable' && /refusing to run gh/.test(error.message));
  }
});

test('the refusal holds even when a gh on PATH would run', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-path-'));
  const sentinel = path.join(dir, 'ran');
  try {
    const shim = path.join(dir, 'gh');
    fs.writeFileSync(shim, `#!/bin/sh\ntouch ${sentinel}\nexit 0\n`, { mode: 0o755 });
    assert.throws(() => createIssuePort({ PATH: `${dir}:${process.env.PATH}` }), PortError);
    assert.equal(fs.existsSync(sentinel), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
