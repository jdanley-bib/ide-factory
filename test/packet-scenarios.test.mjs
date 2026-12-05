import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';

const CHANGE = 'openspec/changes/demo';

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function task(id, title, specs) {
  return [
    `- [ ] ${id} ${title}`,
    '  factory:',
    '    kind: general',
    '    checks: [unit]',
    '    verificationProfile: cli',
    '    roles: [engineer, reviewer, scribe]',
    ...(specs ? [`    specs: [${specs.join(', ')}]`] : []),
    '',
  ].join('\n');
}

function requirement(name, scenario) {
  return [
    `### Requirement: ${name}`,
    `The ${name} requirement SHALL hold.`,
    '',
    `#### Scenario: ${scenario}`,
    `- **WHEN** ${name} is exercised`,
    `- **THEN** ${name} holds`,
    '',
  ].join('\n');
}

function seed(dir, { cliBody = requirement('Help names red', 'Requirements help'), tasks } = {}) {
  write(dir, `${CHANGE}/proposal.md`, '# Change\n\n## Why\n\nFactory engineers build tests instead of the business behavior.\n\n## What Changes\n\n- scenario-driven build\n');
  write(dir, `${CHANGE}/specs/cli-help/spec.md`, `## ADDED Requirements\n\n${cliBody}`);
  write(dir, `${CHANGE}/specs/scenario-driven-build/spec.md`, `## ADDED Requirements\n\n${requirement('Packet carries scenarios', 'Packet shows them')}`);
  write(dir, `${CHANGE}/tasks.md`, tasks || `${task('1.1', 'Add help line', ['cli-help'])}${task('1.2', 'Whole change')}`);
}

async function init(dir) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  const sync = await idefactory(dir, ['sync-tasks', 'demo']);
  assert.equal(sync.code, 0, sync.err + sync.out);
}

function scenariosSection(packet) {
  const start = packet.indexOf('Scenarios (');
  const end = packet.indexOf('Description:', start);
  return packet.slice(start, end);
}

function packetFor(dir, id, role = 'engineer') {
  return renderWorkPacket(dir, getWorkItem(dir, 'demo', id), role);
}

test('the engineer and the reviewer packets hold the same Scenarios section and the Why', async () => {
  const dir = tempProject();
  try {
    seed(dir);
    await init(dir);
    const engineer = packetFor(dir, '1.2', 'engineer');
    const reviewer = packetFor(dir, '1.2', 'reviewer');
    assert.match(engineer, /Factory engineers build tests instead of the business behavior\./);
    assert.match(reviewer, /Factory engineers build tests instead of the business behavior\./);
    assert.equal(scenariosSection(engineer), scenariosSection(reviewer));
    assert.match(scenariosSection(engineer), /### Requirement: Help names red/);
    assert.match(scenariosSection(engineer), /### Requirement: Packet carries scenarios/);
    assert.match(scenariosSection(engineer), /From openspec\/changes\/demo\/specs\/cli-help\/spec\.md:/);
    assert.match(scenariosSection(engineer), /- \*\*THEN\*\* Help names red holds/);
  } finally {
    cleanup(dir);
  }
});

test('a task whose specs key names one capability holds only that capability', async () => {
  const dir = tempProject();
  try {
    seed(dir);
    await init(dir);
    const narrowed = scenariosSection(packetFor(dir, '1.1'));
    assert.match(narrowed, /### Requirement: Help names red/);
    assert.doesNotMatch(narrowed, /Packet carries scenarios/);
    assert.doesNotMatch(narrowed, /scenario-driven-build\/spec\.md/);
  } finally {
    cleanup(dir);
  }
});

test('the packet has no red requirement line and no failing-test-first wording', async () => {
  const dir = tempProject();
  try {
    seed(dir);
    await init(dir);
    for (const id of ['1.1', '1.2']) {
      for (const role of ['engineer', 'reviewer']) {
        const packet = packetFor(dir, id, role);
        assert.doesNotMatch(packet, /^Red required for/m);
        assert.doesNotMatch(packet, /failing test before/i);
      }
    }
  } finally {
    cleanup(dir);
  }
});

test('a scenario section over 12000 characters falls back to names and spec paths', async () => {
  const dir = tempProject();
  try {
    const big = Array.from({ length: 200 }, (_, i) => requirement(`Req ${i}`, `Case ${i}`)).join('\n');
    seed(dir, { cliBody: big });
    await init(dir);
    const section = scenariosSection(packetFor(dir, '1.2'));
    assert.match(section, /- Requirement: Req 0 \(specs\/cli-help\/spec\.md\)/);
    assert.match(section, /  - Scenario: Case 0/);
    assert.doesNotMatch(section, /\*\*WHEN\*\*/);
    assert.match(section, /open the spec file named for each requirement/);
  } finally {
    cleanup(dir);
  }
});

test('a change with no delta specs says so and names the proposal and design', async () => {
  const dir = tempProject();
  try {
    write(dir, `${CHANGE}/proposal.md`, '## Why\n\nA reason.\n');
    write(dir, `${CHANGE}/tasks.md`, task('1.1', 'Lonely task'));
    await init(dir);
    assert.match(scenariosSection(packetFor(dir, '1.1')), /No delta specs were found for demo\. The proposal and design are the source of the requirement\./);
  } finally {
    cleanup(dir);
  }
});

test('a specs key naming a capability with no delta spec says so', async () => {
  const dir = tempProject();
  try {
    seed(dir, { tasks: task('1.1', 'Odd task', ['no-such-capability']) });
    await init(dir);
    assert.match(scenariosSection(packetFor(dir, '1.1')), /The named capability no-such-capability has no delta spec\./);
  } finally {
    cleanup(dir);
  }
});

test('the implementer packet lists each finding of earlier rejections, blockers first, and other roles see none', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    write(dir, `${CHANGE}/tasks.md`, task('1.1', 'Add parser'));
    assert.equal((await idefactory(dir, ['sync-tasks', 'demo'])).code, 0);
    const item = getWorkItem(dir, 'demo', '1.1');
    const attempts = path.join(dir, '.factory/attempts');
    fs.mkdirSync(attempts, { recursive: true });
    const finding = (id, severity) => ({
      id, location: `src/${id}.mjs:1`, severity, evidence: `ref-${id}`, requiredChange: `change ${id}`,
    });
    const put = (id, createdAt, evidence) => fs.writeFileSync(path.join(attempts, `${id}.json`), JSON.stringify({
      id, change: 'demo', taskId: '1.1', state: 'rejected', createdAt, evidence,
    }));
    put('attempt-a', '2026-11-01T00:00:00.000Z', {
      review: { verdict: 'REJECT', notes: 'see below', findings: [finding('M1', 'minor'), finding('B1', 'blocker'), finding('J1', 'major')] },
    });
    put('attempt-b', '2026-11-02T00:00:00.000Z', { review: { verdict: 'REJECT', notes: 'notes only' } });
    put('attempt-c', '2026-11-03T00:00:00.000Z', {
      review: { verdict: 'REJECT', notes: '', findings: [finding('R1', 'major')] },
      securityReview: { verdict: 'REJECT', findings: [finding('S1', 'blocker')] },
    });

    const packet = renderWorkPacket(dir, item, 'engineer');
    assert.match(packet, /- attempt-a: see below/);
    assert.match(packet, /- attempt-a finding B1 \[blocker\] src\/B1\.mjs:1: change B1 \(evidence: ref-B1\)/);
    assert.ok(packet.indexOf('finding B1') < packet.indexOf('finding J1'));
    assert.ok(packet.indexOf('finding J1') < packet.indexOf('finding M1'));
    assert.match(packet, /- attempt-b: notes only/);
    assert.doesNotMatch(packet, /- attempt-c: /);
    assert.match(packet, /- attempt-c finding R1 \[major\]/);
    assert.match(packet, /- attempt-c security review finding S1 \[blocker\]/);
    assert.doesNotMatch(packet, /- attempt-c security review: /);
    assert.ok(packet.indexOf('attempt-a') < packet.indexOf('attempt-b'));
    assert.ok(packet.indexOf('attempt-b') < packet.indexOf('attempt-c'));

    for (const role of ['reviewer', 'security-reviewer']) {
      const other = renderWorkPacket(dir, item, role);
      assert.doesNotMatch(other, /Prior rejections/);
      assert.doesNotMatch(other, /finding B1/);
    }
  } finally {
    cleanup(dir);
  }
});
