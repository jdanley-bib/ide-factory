import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { updateWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

async function projectWithChange(name, lines) {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test']);
  addChange(dir, name, lines);
  return dir;
}

function addChange(dir, name, lines) {
  fs.mkdirSync(path.join(dir, 'openspec/changes', name), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes', name, 'tasks.md'), `${lines.join('\n')}\n`);
}

async function sync(dir, name) {
  const result = await idefactory(dir, ['sync-tasks', name]);
  assert.equal(result.code, 0, result.err + result.out);
}

test('next builds no packet for a todo item whose dependency is unfinished', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First', '- [ ] 1.2 Second']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'in_progress' });
    const result = await idefactory(dir, ['next', '--change', 'demo', '--json']);
    assert.equal(result.code, 0, result.err + result.out);
    const doc = JSON.parse(result.out);
    assert.equal(doc.empty, true);
    assert.equal(doc.ok, false);
    assert.equal(doc.blocked.invariant.code, 'no-ready-work');
    assert.deepEqual(doc.waiting, [{ change: 'demo', task: '1.2', waitingOn: ['1.1'] }]);
    assert.doesNotMatch(result.out, /Work item: demo\/1\.2/);
  } finally {
    cleanup(dir);
  }
});

test('next names what waits in its text and keeps the existing empty line', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First', '- [ ] 1.2 Second', '- [ ] 1.3 Third']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'in_progress' });
    const result = await idefactory(dir, ['next', '--change', 'demo']);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /No ready To Do work item/);
    assert.match(result.out, /2 To Do items wait on unfinished dependencies/);
    assert.match(result.out, /1\.2 waits on 1\.1/);
  } finally {
    cleanup(dir);
  }
});

test('the waiting list shows at most three items', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 A', '- [ ] 1.2 B', '- [ ] 1.3 C', '- [ ] 1.4 D', '- [ ] 1.5 E']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'in_progress' });
    const text = await idefactory(dir, ['next', '--change', 'demo']);
    assert.match(text.out, /4 To Do items wait/);
    assert.match(text.out, /1\.4 waits/);
    assert.doesNotMatch(text.out, /1\.5 waits/);
    const doc = JSON.parse((await idefactory(dir, ['next', '--change', 'demo', '--json'])).out);
    assert.equal(doc.waiting.length, 4);
  } finally {
    cleanup(dir);
  }
});

test('next chooses a later ready item over an earlier waiting one', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First', '- [ ] 1.2 Second', '- [ ] 1.3 Third']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { dependencies: ['1.3'] });
    updateWorkItem(dir, 'demo', '1.3', { dependencies: [] });
    const result = await idefactory(dir, ['next', '--change', 'demo']);
    assert.match(result.out, /Work item: demo\/1\.3/);
  } finally {
    cleanup(dir);
  }
});

test('a missing dependency id is named as what the item waits on', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { dependencies: ['9.9'] });
    const doc = JSON.parse((await idefactory(dir, ['next', '--change', 'demo', '--json'])).out);
    assert.equal(doc.empty, true);
    assert.deepEqual(doc.waiting, [{ change: 'demo', task: '1.1', waitingOn: ['9.9'] }]);
  } finally {
    cleanup(dir);
  }
});

test('next without a change skips a waiting item in another change', async () => {
  const dir = await projectWithChange('alpha', ['- [ ] 1.1 First', '- [ ] 1.2 Second']);
  try {
    addChange(dir, 'beta', ['- [ ] 1.1 Beta first']);
    await sync(dir, 'alpha');
    await sync(dir, 'beta');
    updateWorkItem(dir, 'alpha', '1.1', { status: 'in_progress' });
    const result = await idefactory(dir, ['next']);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /Work item: beta\/1\.1/);
    assert.doesNotMatch(result.out, /Work item: alpha\/1\.2/);
  } finally {
    cleanup(dir);
  }
});

test('next without a change builds no packet when every todo item waits', async () => {
  const dir = await projectWithChange('alpha', ['- [ ] 1.1 First', '- [ ] 1.2 Second']);
  try {
    await sync(dir, 'alpha');
    updateWorkItem(dir, 'alpha', '1.1', { status: 'in_progress' });
    const doc = JSON.parse((await idefactory(dir, ['next', '--json'])).out);
    assert.equal(doc.empty, true);
    assert.equal(doc.waiting.length, 1);
  } finally {
    cleanup(dir);
  }
});

test('a held item is not selected and is not listed as waiting', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'blocked', hold: { kind: 'deferred' } });
    const doc = JSON.parse((await idefactory(dir, ['next', '--change', 'demo', '--json'])).out);
    assert.equal(doc.empty, true);
    assert.deepEqual(doc.waiting, []);
    const plain = await idefactory(dir, ['next', '--change', 'demo']);
    assert.doesNotMatch(plain.out, /wait/);
  } finally {
    cleanup(dir);
  }
});

test('next and run agree that nothing is ready', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First', '- [ ] 1.2 Second']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'blocked' });
    updateWorkItem(dir, 'demo', '1.2', { dependencies: ['1.1'] });
    const doc = JSON.parse((await idefactory(dir, ['next', '--change', 'demo', '--json'])).out);
    assert.equal(doc.empty, true);
    const run = await idefactory(dir, ['run', '--change', 'demo', '--json']);
    assert.notEqual(run.code, 0);
    assert.equal(JSON.parse(run.out).blocked.invariant.code, 'no-ready-work');
    assert.doesNotMatch(run.out, /Work item: demo\/1\.2/);
  } finally {
    cleanup(dir);
  }
});

test('an empty next writes no ledger entry and HALT still stops it', async () => {
  const dir = await projectWithChange('demo', ['- [ ] 1.1 First', '- [ ] 1.2 Second']);
  try {
    await sync(dir, 'demo');
    updateWorkItem(dir, 'demo', '1.1', { status: 'in_progress' });
    const ledgerFile = path.join(dir, '.factory', 'ledger.jsonl');
    const before = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8') : '';
    await idefactory(dir, ['next', '--change', 'demo']);
    const after = fs.existsSync(ledgerFile) ? fs.readFileSync(ledgerFile, 'utf8') : '';
    assert.equal(after, before);
    fs.writeFileSync(path.join(dir, 'HALT'), 'stop\n');
    const halted = await idefactory(dir, ['next', '--change', 'demo']);
    assert.notEqual(halted.code, 0);
  } finally {
    cleanup(dir);
  }
});
