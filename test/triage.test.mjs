import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readControlEvents } from '../src/lib/event-log.mjs';
import { listWorkItems } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { azDb, azEnv, azLog, writeChange } from './az-helpers.mjs';

const ORG = 'https://dev.azure.com/contoso';
const CHANGE = 'fix-billing-dup';

function validPacket(overrides = {}) {
  return {
    schemaVersion: 1,
    rca: {
      proven: ['Retry handler re-enqueues without checking idempotency key'],
      assumed: ['Upstream gateway delivers at-least-once'],
      suspected: ['Webhook timeout increased after 2026-12-01'],
    },
    repro: {
      steps: [
        'Send POST /webhooks/charge with eventId=evt_1',
        'Replay the same payload within 50ms before worker commits',
      ],
      whyNaiveReproMisses: 'Sequential single-threaded replay hits the committed row and skips the race window.',
    },
    introducingCandidates: [
      {
        kind: 'commit',
        ref: 'abc1234',
        confidence: 'medium',
        evidence: 'Removed unique constraint check before enqueue in worker.mjs',
      },
    ],
    recommendation: {
      decision: 'fix',
      rationale: 'Restoring the idempotency check prevents duplicate charges with minimal blast radius.',
      preferredOptionId: 'opt-minimal',
      fixScopeOptions: [
        {
          id: 'opt-minimal',
          summary: 'Guard enqueue with existing idempotency key lookup',
          minimal: true,
          blastRadius: 'Single webhook handler file',
          risks: ['Requires unique index on eventId'],
        },
      ],
    },
    openQuestions: [
      { question: 'Should duplicates return 200 or 409?', defaultAnswer: '200 (idempotent ack)' },
    ],
    outOfScope: [
      'No product feature invention beyond duplicate-charge defect',
      'No production data backfill',
    ],
    ...overrides,
  };
}

function writeTempJson(prefix, data) {
  const file = path.join(os.tmpdir(), `${prefix}-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.json`);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  return file;
}

async function initLight(dir) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  assert.equal((await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test'])).code, 0);
}

test('triage start, record, status, approve, and reject lifecycle', async () => {
  const dir = tempProject();
  const packetFile = writeTempJson('triage-valid', validPacket());
  const badPacketFile = writeTempJson('triage-bad', validPacket({
    introducingCandidates: [{ kind: 'commit', ref: 'abc', confidence: 'certain', evidence: 'guess' }],
  }));
  const insideFile = path.join(dir, 'inside-packet.json');
  try {
    await initLight(dir);

    // HALT refuses triage start
    fs.writeFileSync(path.join(dir, 'HALT'), 'stop\n');
    const haltedStart = await idefactory(dir, ['triage', 'start', CHANGE, '--json']);
    assert.notEqual(haltedStart.code, 0);
    assert.equal(JSON.parse(haltedStart.out).blocked.invariant.code, 'halted');
    fs.unlinkSync(path.join(dir, 'HALT'));

    // Start local triage
    const started = await idefactory(dir, ['triage', 'start', CHANGE, '--triaged-by', 'agent-triage-1', '--json']);
    assert.equal(started.code, 0, started.err || started.out);
    assert.equal(JSON.parse(started.out).state, 'investigating');
    assert.equal(listWorkItems(dir, CHANGE).length, 0, 'triage never creates .factory/work items');

    // Invalid packet fails closed
    const bad = await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', badPacketFile, '--json']);
    assert.notEqual(bad.code, 0);
    assert.equal(JSON.parse(bad.out).blocked.invariant.code, 'triage-packet-invalid');
    assert.equal(fs.existsSync(path.join(dir, 'openspec', 'changes', CHANGE, 'triage-packet.json')), false);

    // Packet inside project worktree is rejected
    fs.writeFileSync(insideFile, JSON.stringify(validPacket()));
    const inside = await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', insideFile, '--json']);
    assert.notEqual(inside.code, 0);
    assert.equal(JSON.parse(inside.out).blocked.invariant.code, 'triage-packet-invalid');
    fs.unlinkSync(insideFile);

    // Valid packet writes both artifacts and stops at human gate
    const recorded = await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', packetFile, '--json']);
    assert.equal(recorded.code, 0, recorded.err || recorded.out);
    const recDoc = JSON.parse(recorded.out);
    assert.equal(recDoc.state, 'awaiting-human-approval');
    assert.equal(recDoc.blocked.invariant.code, 'triage-approval-required');
    assert.equal(recDoc.blocked.actor, 'human');
    assert.equal(recDoc.blocked.recovery.options[0].id, 'triage-approve');
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', CHANGE, 'triage-packet.json')));
    assert.ok(fs.existsSync(path.join(dir, 'openspec', 'changes', CHANGE, 'triage-packet.md')));

    // Status is strictly read-only
    const eventsBefore = readControlEvents(dir).length;
    const status = await idefactory(dir, ['triage', 'status', CHANGE, '--json']);
    assert.equal(status.code, 0, status.err || status.out);
    const statusDoc = JSON.parse(status.out);
    assert.equal(statusDoc.schemaVersion, 1);
    assert.equal(statusDoc.state, 'awaiting-human-approval');
    assert.equal(statusDoc.packetRecorded, true);
    assert.equal(readControlEvents(dir).length, eventsBefore);

    // Self-approval by triaging agent is refused
    const selfApprove = await idefactory(dir, [
      'triage', 'approve', CHANGE, '--approver', 'agent-triage-1', '--decision', 'fix', '--note', 'self', '--json',
    ]);
    assert.notEqual(selfApprove.code, 0);
    assert.equal(JSON.parse(selfApprove.out).blocked.invariant.code, 'identity-conflict');

    // Rejection returns to needs-reinvestigation
    const rejected = await idefactory(dir, [
      'triage', 'reject', CHANGE, '--approver', 'human-lead', '--note', 'Repro misses retry path', '--json',
    ]);
    assert.equal(rejected.code, 0, rejected.err || rejected.out);
    assert.equal(JSON.parse(rejected.out).record.state, 'needs-reinvestigation');

    // Re-record packet and approve for fix
    const reRecorded = await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', packetFile, '--json']);
    assert.equal(reRecorded.code, 0, reRecorded.err || reRecorded.out);
    const approved = await idefactory(dir, [
      'triage', 'approve', CHANGE, '--approver', 'human-lead', '--decision', 'fix', '--scope', 'opt-minimal', '--note', 'Approved minimal fix', '--json',
    ]);
    assert.equal(approved.code, 0, approved.err || approved.out);
    assert.equal(JSON.parse(approved.out).record.state, 'approved-for-implement');

    const decisions = fs.readFileSync(path.join(dir, '.factory', 'decisions.md'), 'utf8');
    assert.match(decisions, /triage rejected/);
    assert.match(decisions, /triage approved \(fix\)/);
    const events = readControlEvents(dir);
    assert.ok(events.some((e) => e.type === 'blocked.resolved' && e.invariant === 'triage-approval-required' && e.resolution === 'triage-approval'));
  } finally {
    fs.rmSync(packetFile, { force: true });
    fs.rmSync(badPacketFile, { force: true });
    cleanup(dir);
  }
});

test('unapproved triage blocks sync-tasks, run, and Ready board claim; approval unlocks; greenfield unaffected', async () => {
  const dir = tempProject();
  const packetFile = writeTempJson('triage-gate', validPacket());
  const snapshotFile = writeTempJson('wi-ready', {
    id: 401,
    rev: 5,
    fields: {
      'System.State': 'Ready for Factory',
      'System.Tags': 'factory',
      'Custom.OpenSpecChange': CHANGE,
    },
  });
  try {
    await initLight(dir);
    assert.equal((await idefactory(dir, [
      'board', 'configure', '--organization', ORG, '--project', 'Shop', '--transport', 'mcp',
    ])).code, 0);
    writeChange(dir, CHANGE);
    writeChange(dir, 'greenfield-feature');

    // Greenfield change with no triage record syncs normally
    const greenSync = await idefactory(dir, ['sync-tasks', 'greenfield-feature', '--json']);
    assert.equal(greenSync.code, 0, greenSync.err || greenSync.out);

    // Start + record triage for CHANGE
    assert.equal((await idefactory(dir, ['triage', 'start', CHANGE, '--triaged-by', 'triage-bot'])).code, 0);
    assert.equal((await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', packetFile])).code, 0);

    // sync-tasks blocked
    const blockedSync = await idefactory(dir, ['sync-tasks', CHANGE, '--json']);
    assert.notEqual(blockedSync.code, 0);
    assert.equal(JSON.parse(blockedSync.out).blocked.invariant.code, 'triage-approval-required');

    // run blocked
    const blockedRun = await idefactory(dir, ['run', '--change', CHANGE, '--json']);
    assert.notEqual(blockedRun.code, 0);
    assert.equal(JSON.parse(blockedRun.out).blocked.invariant.code, 'triage-approval-required');

    // Ready board claim returns triage-not-approved with no plan
    const blockedClaim = await idefactory(dir, [
      'board', 'claim', CHANGE, '--work-item', '401', '--snapshot', snapshotFile, '--json',
    ]);
    assert.equal(blockedClaim.code, 0, blockedClaim.err || blockedClaim.out);
    const claimDoc = JSON.parse(blockedClaim.out);
    assert.equal(claimDoc.decision, 'triage-not-approved');
    assert.equal(claimDoc.plan, null);
    assert.equal(claimDoc.next, null);

    // Human approves fix -> unlocks sync-tasks and Ready board claim
    assert.equal((await idefactory(dir, [
      'triage', 'approve', CHANGE, '--approver', 'human-lead', '--decision', 'fix', '--note', 'Go ahead',
    ])).code, 0);

    const unlockedSync = await idefactory(dir, ['sync-tasks', CHANGE, '--json']);
    assert.equal(unlockedSync.code, 0, unlockedSync.err || unlockedSync.out);

    const unlockedClaim = await idefactory(dir, [
      'board', 'claim', CHANGE, '--work-item', '401', '--snapshot', snapshotFile, '--json',
    ]);
    assert.equal(unlockedClaim.code, 0, unlockedClaim.err || unlockedClaim.out);
    const unlockedDoc = JSON.parse(unlockedClaim.out);
    assert.equal(unlockedDoc.decision, 'start');
    assert.match(unlockedDoc.next, /idefactory run --change fix-billing-dup/);
  } finally {
    fs.rmSync(packetFile, { force: true });
    fs.rmSync(snapshotFile, { force: true });
    cleanup(dir);
  }
});

test('triage claim under MCP: fallback triage-wi-id, revision guard, not-triage on Ready, and boardWritePolicy', async () => {
  const dir = tempProject();
  const triageSnap = writeTempJson('wi-triage', {
    id: 4821,
    rev: 4,
    fields: {
      'System.State': 'Triage',
      'System.Tags': 'factory',
      'Custom.OpenSpecChange': '',
    },
  });
  const readySnap = writeTempJson('wi-ready-state', {
    id: 4821,
    rev: 5,
    fields: {
      'System.State': 'Ready for Factory',
      'System.Tags': 'factory',
      'Custom.OpenSpecChange': 'triage-wi-4821',
    },
  });
  const packetFile = writeTempJson('triage-mcp-pkt', validPacket());
  try {
    await initLight(dir);
    assert.equal((await idefactory(dir, [
      'board', 'configure', '--organization', ORG, '--project', 'Shop', '--transport', 'mcp',
    ])).code, 0);

    // Ready state is not-triage and writes nothing
    const notTriage = await idefactory(dir, [
      'triage', 'claim', '--work-item', '4821', '--snapshot', readySnap, '--json',
    ]);
    assert.equal(notTriage.code, 0, notTriage.err || notTriage.out);
    assert.equal(JSON.parse(notTriage.out).decision, 'not-triage');
    assert.equal(JSON.parse(notTriage.out).plan, null);

    // Blank change field derives triage-wi-4821 and builds revision-guarded MCP plan
    const claimed = await idefactory(dir, [
      'triage', 'claim', '--work-item', '4821', '--snapshot', triageSnap, '--json',
    ]);
    assert.equal(claimed.code, 0, claimed.err || claimed.out);
    const claimDoc = JSON.parse(claimed.out);
    assert.equal(claimDoc.decision, 'start');
    assert.equal(claimDoc.change, 'triage-wi-4821');
    assert.doesNotMatch(claimDoc.next, /idefactory run/);
    assert.ok(claimDoc.plan);
    const firstUpdate = claimDoc.plan.operations[0];
    assert.equal(firstUpdate.tool, 'wit_work_item_write');
    assert.deepEqual(firstUpdate.arguments.updates[0], { op: 'Test', path: '/rev', value: 4 });
    assert.ok(firstUpdate.arguments.updates.some((u) => u.path === '/fields/Custom.OpenSpecChange' && u.value === 'triage-wi-4821'));

    // Ack claim plan
    assert.equal((await idefactory(dir, ['mcp', 'ack', claimDoc.plan.id])).code, 0);

    // Duplicate revision returns duplicate
    const dup = await idefactory(dir, [
      'triage', 'claim', '--work-item', '4821', '--snapshot', triageSnap, '--json',
    ]);
    assert.equal(JSON.parse(dup.out).decision, 'duplicate');
    assert.equal(JSON.parse(dup.out).plan, null);

    // Test comment-only policy on triage record (no state transition, only comment)
    const configPath = path.join(dir, '.factory', 'config.json');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    config.triage = { boardWritePolicy: 'comment-only' };
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

    const recCommentOnly = await idefactory(dir, [
      'triage', 'record', 'triage-wi-4821', '--packet-file', packetFile, '--json',
    ]);
    assert.equal(recCommentOnly.code, 0, recCommentOnly.err || recCommentOnly.out);
    const recDoc = JSON.parse(recCommentOnly.out);
    assert.ok(recDoc.plan);
    assert.equal(recDoc.plan.operations.length, 1);
    assert.equal(recDoc.plan.operations[0].tool, 'wit_work_item_comment_write');

    // Test read-only policy suppresses all board writes
    config.triage = { boardWritePolicy: 'read-only' };
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    const recReadOnly = await idefactory(dir, [
      'triage', 'record', 'triage-wi-4821', '--packet-file', packetFile, '--json',
    ]);
    assert.equal(recReadOnly.code, 0, recReadOnly.err || recReadOnly.out);
    assert.equal(JSON.parse(recReadOnly.out).plan, null);
  } finally {
    fs.rmSync(triageSnap, { force: true });
    fs.rmSync(readySnap, { force: true });
    fs.rmSync(packetFile, { force: true });
    cleanup(dir);
  }
});

test('no-fix triage approval permanently blocks implementation', async () => {
  const dir = tempProject();
  const packetFile = writeTempJson('triage-nofix', validPacket({
    recommendation: {
      decision: 'no-fix',
      rationale: 'Observed behavior matches documented API contract.',
      fixScopeOptions: [],
    },
  }));
  try {
    await initLight(dir);
    writeChange(dir, CHANGE);
    assert.equal((await idefactory(dir, ['triage', 'start', CHANGE])).code, 0);
    assert.equal((await idefactory(dir, ['triage', 'record', CHANGE, '--packet-file', packetFile])).code, 0);
    const approved = await idefactory(dir, [
      'triage', 'approve', CHANGE, '--approver', 'human-lead', '--decision', 'no-fix', '--note', 'Working as designed', '--json',
    ]);
    assert.equal(approved.code, 0, approved.err || approved.out);
    assert.equal(JSON.parse(approved.out).record.state, 'closed-no-fix');

    const runRes = await idefactory(dir, ['run', '--change', CHANGE, '--json']);
    assert.notEqual(runRes.code, 0);
    assert.equal(JSON.parse(runRes.out).blocked.invariant.code, 'triage-state-conflict');
  } finally {
    fs.rmSync(packetFile, { force: true });
    cleanup(dir);
  }
});
