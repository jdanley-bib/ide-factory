import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { classifyTask, parseFactoryBlock } from '../src/lib/classify.mjs';
import { parseValueBriefSlices, resolveTaskSlice } from '../src/lib/value-brief.mjs';
import { getWorkItem, listWorkItems, selectReady, selectReadyAcrossChanges } from '../src/lib/work.mjs';
import { buildPacket, syncTasks } from '../src/lib/queue.mjs';
import { buildStatusDocument } from '../src/lib/read-model.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

function writeChange(dir, change, tasksMd, valueBriefMd = null) {
  const changeDir = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), tasksMd);
  if (valueBriefMd !== null) {
    fs.writeFileSync(path.join(changeDir, 'value-brief.md'), valueBriefMd);
  }
}

async function initProject(dir) {
  const res = await idefactory(dir, ['init']);
  assert.equal(res.code, 0, res.err);
  await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test']);
}

test('1.1 parses nested factory.slice fields, validates numeric priority, and merges dependsOn', () => {
  const md = `# Tasks

- [ ] 1.1 Order ready work items by slice priority
  factory:
    dependencies: [1.0]
    slice:
      id: S1
      outcome: Operators get the highest-value ready work item.
      demo: Run idefactory next and check the selected task.
      priority: 12.5
      riskTier: low
      dependsOn: [1.0, 0.9]
`;
  const { factory } = parseFactoryBlock(md, '1.1');
  assert.equal(factory.slice.id, 'S1');
  assert.equal(factory.slice.priority, '12.5');

  const classified = classifyTask({ id: '1.1', title: 'Order ready work items', factory });
  assert.deepEqual(classified.dependencies, ['1.0', '0.9']);

  assert.throws(
    () => classifyTask({
      id: '1.2',
      title: 'Bad priority task',
      factory: { slice: { id: 'S2', priority: 'high' } },
    }),
    (err) => err.classification === 'task-configuration-invalid',
  );
});

test('1.2 parses value-brief.md slices with WSJF and matches only via explicit factory.slice.id', () => {
  const briefMd = `# Value Brief

## Problem
Tasks lack priority and demos.

## Slices

### S1: Priority-ordered ready queue
- outcome: Operators get the highest-value ready work item.
- demo: Run idefactory next and check the selected task.
- businessValue: 8
- timeCriticality: 5
- riskReduction: 3
- jobSize: 2
- riskTier: low
- dependsOn: []

### S2: Status read model
- outcome: Operators see slice coverage in status JSON.
- demo: Run idefactory status --json and verify sliceCoverage.
- priority: 15
- riskTier: medium
- dependsOn: [1.1]
`;
  const slices = parseValueBriefSlices(briefMd);
  assert.equal(slices.length, 2);
  assert.equal(slices[0].id, 'S1');
  assert.equal(slices[0].priority, 8);
  assert.equal(slices[0].riskTier, 'low');
  assert.deepEqual(slices[0].dependsOn, []);
  assert.equal(slices[1].id, 'S2');
  assert.equal(slices[1].priority, 15);
  assert.deepEqual(slices[1].dependsOn, ['1.1']);

  const linked = resolveTaskSlice({ id: 's1', priority: 20 }, slices);
  assert.equal(linked.outcome, 'Operators get the highest-value ready work item.');
  assert.equal(linked.demo, 'Run idefactory next and check the selected task.');
  assert.equal(linked.priority, 20);

  const unlinked = resolveTaskSlice(null, slices);
  assert.equal(unlinked, null);
  const unknownId = resolveTaskSlice({ id: 'S99' }, slices);
  assert.equal(unknownId.outcome, undefined);
});

test('2.1 & 2.2 sync-tasks ingests value-brief.md, warns on unlinked/missing-demo tasks, and rejects invalid priority', async () => {
  const dir = tempProject();
  try {
    await initProject(dir);
    writeChange(
      dir,
      'demo-change',
      `# Tasks

- [ ] 1.1 Implement priority queue
  factory:
    slice:
      id: S1
- [ ] 1.2 Unlinked task with no slice id
`,
      `# Value Brief

## Slices

### S1: Priority queue
- outcome: Highest priority ready item runs first.
- demo: Run idefactory next --change demo-change.
- businessValue: 8
- timeCriticality: 5
- riskReduction: 3
- jobSize: 2
- riskTier: low
- dependsOn: []
`,
    );

    const res = await idefactory(dir, ['sync-tasks', 'demo-change', '--json']);
    assert.equal(res.code, 0, res.err);
    const payload = JSON.parse(res.out);
    assert.equal(payload.ok, true);
    assert.equal(payload.created, 2);
    assert.ok(Array.isArray(payload.warnings));
    const missing = payload.warnings.find((w) => w.code === 'missing-slice-or-demo');
    assert.ok(missing, 'expected missing-slice-or-demo warning');
    assert.deepEqual(missing.tasks, ['1.2']);

    const item1 = getWorkItem(dir, 'demo-change', '1.1');
    assert.equal(item1.slice.id, 'S1');
    assert.equal(item1.slice.outcome, 'Highest priority ready item runs first.');
    assert.equal(item1.slice.demo, 'Run idefactory next --change demo-change.');
    assert.equal(item1.slice.priority, 8);
    assert.equal(item1.slice.riskTier, 'low');
    assert.deepEqual(item1.dependencies, []);

    const item2 = getWorkItem(dir, 'demo-change', '1.2');
    assert.equal(item2.slice, undefined);

    writeChange(
      dir,
      'bad-priority',
      `# Tasks

- [ ] 1.1 Broken priority
  factory:
    slice:
      id: S1
      priority: high
`,
    );
    const bad = await idefactory(dir, ['sync-tasks', 'bad-priority']);
    assert.notEqual(bad.code, 0);
    assert.equal(getWorkItem(dir, 'bad-priority', '1.1'), null);
  } finally {
    cleanup(dir);
  }
});

test('2.1 in-flight item preserves stored slice and surfaces slice.dependsOn drift on re-sync', async () => {
  const dir = tempProject();
  try {
    await initProject(dir);
    writeChange(
      dir,
      'inflight-change',
      `# Tasks

- [ ] 1.1 First slice
  factory:
    slice:
      id: S1
      outcome: Original outcome
      demo: Run original demo
      priority: 5
      dependsOn: []
- [ ] 1.2 Second slice
  factory:
    slice:
      id: S2
      outcome: Second outcome
      demo: Run second demo
      priority: 3
      dependsOn: []
`,
    );
    assert.equal((await idefactory(dir, ['sync-tasks', 'inflight-change'])).code, 0);
    const start = await idefactory(dir, ['attempt', 'start', 'inflight-change', '1.1', '--role', 'engineer']);
    assert.equal(start.code, 0, start.err);

    writeChange(
      dir,
      'inflight-change',
      `# Tasks

- [ ] 1.1 First slice
  factory:
    slice:
      id: S1
      outcome: Rewritten outcome
      demo: Run rewritten demo
      priority: 99
      dependsOn: [1.2]
- [ ] 1.2 Second slice
  factory:
    slice:
      id: S2
      outcome: Second outcome
      demo: Run second demo
      priority: 3
      dependsOn: []
`,
    );
    const res = await idefactory(dir, ['sync-tasks', 'inflight-change', '--json']);
    assert.equal(res.code, 0, res.err);
    const parsed = JSON.parse(res.out);
    assert.equal(parsed.drift.length, 1);
    assert.equal(parsed.drift[0].id, '1.1');

    const stored = getWorkItem(dir, 'inflight-change', '1.1');
    assert.equal(stored.slice.outcome, 'Original outcome');
    assert.equal(stored.slice.priority, 5);
    assert.deepEqual(stored.dependencies, []);
  } finally {
    cleanup(dir);
  }
});

test('2.2 horizontal-layer warning triggers only when all open tasks are layers with no demos', async () => {
  const dir = tempProject();
  try {
    await initProject(dir);
    writeChange(
      dir,
      'layered-change',
      `# Tasks

- [ ] 1.1 Create database schema migration
- [ ] 1.2 Build backend API endpoint
- [ ] 1.3 Build frontend UI component
`,
    );

    const res = await idefactory(dir, ['sync-tasks', 'layered-change']);
    assert.equal(res.code, 0);
    assert.match(res.err, /missing a vertical slice or demo script/i);
    assert.match(res.err, /horizontal technical layers/i);

    const jsonRes = await idefactory(dir, ['sync-tasks', 'layered-change', '--json']);
    assert.equal(jsonRes.code, 0);
    const parsed = JSON.parse(jsonRes.out);
    assert.ok(parsed.warnings.some((w) => w.code === 'horizontal-layer-plan'));

    writeChange(
      dir,
      'layered-with-demo',
      `# Tasks

- [ ] 1.1 Build backend API endpoint
  factory:
    slice:
      id: S1
      demo: Call GET /health and verify 200 OK
- [ ] 1.2 Build frontend UI component
`,
    );
    const suppressed = await idefactory(dir, ['sync-tasks', 'layered-with-demo', '--json']);
    assert.equal(suppressed.code, 0);
    const suppressedPayload = JSON.parse(suppressed.out);
    assert.equal(suppressedPayload.warnings.some((w) => w.code === 'horizontal-layer-plan'), false);
    assert.equal(suppressedPayload.warnings.some((w) => w.code === 'missing-slice-or-demo'), true);
  } finally {
    cleanup(dir);
  }
});

test('3.1 & 3.2 next selects by priority score, then dependents, then id, and renders Slice block', async () => {
  const dir = tempProject();
  try {
    await initProject(dir);
    writeChange(
      dir,
      'prio-change',
      `# Tasks

- [ ] 1.1 Low priority ready task
  factory:
    slice:
      id: S1
      outcome: Low priority outcome
      demo: Run low demo
      priority: 2
      riskTier: low
      dependsOn: []
- [ ] 1.2 High priority ready task
  factory:
    slice:
      id: S2
      outcome: High priority outcome
      demo: Run high demo
      priority: 10
      riskTier: medium
      dependsOn: []
- [ ] 1.3 Blocked higher priority task
  factory:
    slice:
      id: S3
      outcome: Blocked outcome
      demo: Run blocked demo
      priority: 99
      dependsOn: [1.1]
`,
    );

    assert.equal((await idefactory(dir, ['sync-tasks', 'prio-change'])).code, 0);
    const ready = selectReady(dir, 'prio-change');
    assert.equal(ready.id, '1.2');

    const nextRes = await idefactory(dir, ['next', '--change', 'prio-change']);
    assert.equal(nextRes.code, 0, nextRes.err);
    assert.match(nextRes.out, /Work item: prio-change\/1\.2/);
    assert.match(nextRes.out, /Slice:/);
    assert.match(nextRes.out, /- ID: S2/);
    assert.match(nextRes.out, /- Outcome: High priority outcome/);
    assert.match(nextRes.out, /- Demo: Run high demo/);
    assert.match(nextRes.out, /- Priority: 10/);
    assert.match(nextRes.out, /- Risk tier: medium/);

    // Equal priority breaks ties by descending unfinished dependents count
    writeChange(
      dir,
      'tie-change',
      `# Tasks

- [ ] 1.1 Ready task with no dependents
  factory:
    slice:
      id: T1
      demo: Demo T1
      priority: 5
      dependsOn: []
- [ ] 1.2 Ready task that unblocks two tasks
  factory:
    slice:
      id: T2
      demo: Demo T2
      priority: 5
      dependsOn: []
- [ ] 1.3 Waits on 1.2
  factory:
    slice:
      id: T3
      demo: Demo T3
      priority: 1
      dependsOn: [1.2]
- [ ] 1.4 Also waits on 1.2
  factory:
    slice:
      id: T4
      demo: Demo T4
      priority: 1
      dependsOn: [1.2]
`,
    );
    assert.equal((await idefactory(dir, ['sync-tasks', 'tie-change'])).code, 0);
    assert.equal(selectReady(dir, 'tie-change').id, '1.2');

    // Across changes selects highest priority ready item (prio-change/1.2 with priority 10)
    assert.equal(selectReadyAcrossChanges(dir).change, 'prio-change');
    assert.equal(selectReadyAcrossChanges(dir).id, '1.2');

    // Unsliced item omits Slice section
    writeChange(
      dir,
      'unsliced-change',
      `# Tasks

- [ ] 1.1 Plain task with no slice
`,
    );
    assert.equal((await idefactory(dir, ['sync-tasks', 'unsliced-change'])).code, 0);
    const plainPacket = buildPacket(dir, process.env, 'unsliced-change');
    assert.equal(plainPacket.empty, false);
    assert.doesNotMatch(plainPacket.text, /\nSlice:\n/);
  } finally {
    cleanup(dir);
  }
});

test('4.1 status --json exposes sliceCoverage and priority-ordered readyQueue without leaking prose or secrets', async () => {
  const dir = tempProject();
  try {
    await initProject(dir);
    const secretLike = ['tok', 'en', 'PRIVATE_PROSE_MARKER_987654'].join('_');
    writeChange(
      dir,
      'status-change',
      `# Tasks

- [ ] 1.1 Lower priority without demo
  factory:
    slice:
      id: S1
      outcome: Contains secret ${secretLike}
      priority: 2
      dependsOn: []
- [ ] 1.2 Higher priority with demo
  factory:
    slice:
      id: S2
      outcome: Safe outcome
      demo: Run demo with ${secretLike}
      priority: 10
      riskTier: high
      dependsOn: []
`,
    );

    assert.equal((await idefactory(dir, ['sync-tasks', 'status-change'])).code, 0);
    const statusRes = await idefactory(dir, ['status', '--json']);
    assert.equal(statusRes.code, 0, statusRes.err);
    assert.equal(statusRes.out.includes(secretLike), false);

    const doc = JSON.parse(statusRes.out);
    assert.equal(doc.schemaVersion, 1);
    assert.deepEqual(doc.sliceCoverage, {
      total: 2,
      withSlice: 2,
      withDemo: 1,
      withoutDemo: 1,
    });
    assert.deepEqual(doc.readyQueue, [
      { change: 'status-change', task: '1.2', priority: 10, hasDemo: true, riskTier: 'high' },
      { change: 'status-change', task: '1.1', priority: 2, hasDemo: false, riskTier: null },
    ]);

    // Also verify buildStatusDocument directly agrees
    const direct = buildStatusDocument(dir);
    assert.deepEqual(direct.sliceCoverage, doc.sliceCoverage);
    assert.deepEqual(direct.readyQueue, doc.readyQueue);
  } finally {
    cleanup(dir);
  }
});
