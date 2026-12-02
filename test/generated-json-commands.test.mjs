import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BLOCKED_TABLE } from '../src/lib/blocked-states.mjs';
import { COMMANDS, renderText } from '../src/lib/command-help.mjs';
import { createPlan, formatPlan } from '../src/lib/mcp-plan.mjs';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const INLINE_JSON = /--(?:evidence|result|argv-json)(?:=|\s+)['"{[]/;
const INLINE_FLAGS = [
  ['attempt transition', 'evidence', 'evidence-file'],
  ['attempt preflight', 'evidence', 'evidence-file'],
  ['mcp ack', 'result', 'result-file'],
  ['setup', 'argv-json', 'argv-file'],
];

function offending(label, text) {
  return text.split('\n').filter((line) => INLINE_JSON.test(line)).map((line) => `${label}: ${line.trim()}`);
}

async function project() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  return dir;
}

test('no command help passes inline JSON in an example or a note', () => {
  const found = COMMANDS.flatMap((entry) => offending(entry.path.join(' '), renderText(entry)));
  assert.deepEqual(found, []);
});

test('each inline JSON flag is described as discouraged beside its file flag, and is still listed', () => {
  for (const [command, inline, file] of INLINE_FLAGS) {
    const entry = COMMANDS.find((candidate) => candidate.path.join(' ') === command);
    const flags = entry.flags || entry.arguments.concat([]);
    const inlineFlag = flags.find((flag) => flag.name === inline);
    assert.ok(inlineFlag, `${command} lists --${inline}`);
    assert.ok(flags.some((flag) => flag.name === file), `${command} lists --${file}`);
    assert.match(inlineFlag.description, /Discouraged/, `${command} --${inline}`);
    assert.ok(inlineFlag.description.includes(`--${file}`), `${command} --${inline} names --${file}`);
  }
});

test('the work packet names only the evidence file form', async () => {
  const dir = await project();
  try {
    fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
      '- [ ] 1.1 Item',
      '  factory:',
      '    kind: general',
      '    dependencies: []',
      '    taskType: lightweight',
      '    roles: [engineer, reviewer, scribe]',
      '',
    ].join('\n'));
    assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
    const item = getWorkItem(dir, 'demo', '1.1');
    for (const role of ['engineer', 'reviewer']) {
      const packet = renderWorkPacket(dir, item, role);
      assert.deepEqual(offending(role, packet), []);
      assert.match(packet, /--evidence-file/);
      assert.doesNotMatch(packet, /--evidence(?!-file)/);
    }
  } finally {
    cleanup(dir);
  }
});

test('the plan acknowledgement uses --result-file and says what the file holds', async () => {
  const dir = await project();
  try {
    const plan = createPlan(dir, {
      kind: 'board-publish',
      change: 'demo',
      operations: [{
        tool: 'wit_work_item_write',
        arguments: { action: 'create', orgName: 'contoso', project: 'Shop', title: 'x' },
      }],
      effects: {
        writes: [{ path: '.factory/boards/demo.json', json: { change: 'demo', workItem: { id: null, url: null } } }],
        bind: [{ result: 'workItemId', write: 0, pointer: ['workItem', 'id'], urlPointer: ['workItem', 'url'], urlTemplate: 'https://example.test/{id}' }],
      },
    });
    const text = formatPlan(plan);
    assert.deepEqual(offending('plan', text), []);
    assert.ok(text.includes(`idefactory mcp ack ${plan.id} --result-file <file>`));
    assert.ok(text.includes('{"workItemId": <id>}'));
  } finally {
    cleanup(dir);
  }
});

test('no blocked-state option command passes inline JSON', () => {
  const found = Object.entries(BLOCKED_TABLE).flatMap(([code, row]) => row.options
    .flatMap((option) => offending(`${code}/${option.id}`, option.command)));
  assert.deepEqual(found, []);
});

test('the setup hint for a flag that lacks a value prints no inline JSON command', async () => {
  const dir = await project();
  try {
    const result = await idefactory(dir, ['setup', '--governance', 'lightweight', '--map', 'unit', '--argv', '--filter']);
    assert.equal(result.code, 1);
    assert.match(result.err, /--argv-file/);
    assert.deepEqual(offending('setup hint', result.err), []);
  } finally {
    cleanup(dir);
  }
});
