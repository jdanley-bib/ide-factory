import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  SCENARIO_LIMIT,
  WHY_LIMIT,
  fitsFullText,
  readChangeScenarios,
  readChangeWhy,
  scenarioFullText,
} from '../src/lib/change-scenarios.mjs';
import { cleanup, tempProject } from './helpers.mjs';

function write(dir, rel, text) {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

const CHANGE_DIR = 'openspec/changes/demo';

const CLI_SPEC = [
  '## ADDED Requirements',
  '',
  '### Requirement: Help names the red optional',
  'The help SHALL say red is optional.',
  '',
  '#### Scenario: Requirements help',
  '- **WHEN** the requirements text prints',
  '- **THEN** it says Red may be recorded for',
  '',
  '## MODIFIED Requirements',
  '',
  '### Requirement: New-run help',
  'The new-run help SHALL name --new-run.',
  '',
  '#### Scenario: New run named',
  '- **WHEN** help run prints',
  '- **THEN** --new-run appears',
  '',
  '## REMOVED Requirements',
  '',
  '### Requirement: Old help',
  'The old help SHALL be dropped.',
  '',
  '## RENAMED Requirements',
  '',
  '- FROM: `### Requirement: Old name`',
  '- TO: `### Requirement: New name`',
  '',
].join('\n');

const GUIDED_SPEC = [
  '## ADDED Requirements',
  '',
  '### Requirement: Packet carries scenarios',
  'The packet SHALL carry scenarios.',
  '',
  '#### Scenario: Packet shows them',
  '- **WHEN** a packet renders',
  '- **THEN** the Scenarios section is present',
  '',
].join('\n');

function seedChange(dir) {
  write(dir, `${CHANGE_DIR}/proposal.md`, '# Change\n\n## Why\n\nThe factory asks for red tests first.\n\n## What Changes\n\n- nothing\n');
  write(dir, `${CHANGE_DIR}/specs/cli-help/spec.md`, CLI_SPEC);
  write(dir, `${CHANGE_DIR}/specs/scenario-driven-build/spec.md`, GUIDED_SPEC);
}

test('ADDED and MODIFIED requirements come back in full with their scenarios and capability path', () => {
  const dir = tempProject();
  try {
    seedChange(dir);
    const result = readChangeScenarios(dir, 'demo');
    assert.equal(result.hasDeltaSpecs, true);
    const names = result.requirements.map((entry) => [entry.capability, entry.specPath, entry.name]);
    assert.deepEqual(names, [
      ['cli-help', 'specs/cli-help/spec.md', 'Help names the red optional'],
      ['cli-help', 'specs/cli-help/spec.md', 'New-run help'],
      ['scenario-driven-build', 'specs/scenario-driven-build/spec.md', 'Packet carries scenarios'],
    ]);
    const first = result.requirements[0];
    assert.deepEqual(first.scenarios.map((entry) => entry.name), ['Requirements help']);
    assert.match(first.scenarios[0].body, /THEN\*\* it says Red may be recorded for/);
    assert.match(first.body, /^### Requirement: Help names the red optional/);
  } finally {
    cleanup(dir);
  }
});

test('REMOVED and RENAMED sections are left out of the requirements', () => {
  const dir = tempProject();
  try {
    seedChange(dir);
    const text = scenarioFullText(readChangeScenarios(dir, 'demo').requirements);
    assert.doesNotMatch(text, /Old help/);
    assert.doesNotMatch(text, /Old name|New name/);
  } finally {
    cleanup(dir);
  }
});

test('specs narrows the requirements to the named capabilities', () => {
  const dir = tempProject();
  try {
    seedChange(dir);
    const result = readChangeScenarios(dir, 'demo', { specs: ['cli-help'] });
    assert.deepEqual([...new Set(result.requirements.map((entry) => entry.capability))], ['cli-help']);
    assert.equal(result.requirements.length, 2);
    assert.deepEqual(result.missingCapabilities, []);
  } finally {
    cleanup(dir);
  }
});

test('a capability named in specs with no delta spec is reported as missing', () => {
  const dir = tempProject();
  try {
    seedChange(dir);
    const result = readChangeScenarios(dir, 'demo', { specs: ['cli-help', 'no-such-capability'] });
    assert.deepEqual(result.missingCapabilities, ['no-such-capability']);
    assert.equal(result.requirements.length, 2);
  } finally {
    cleanup(dir);
  }
});

test('the full text fits at exactly 12000 characters and not above it', () => {
  const body = (length) => {
    const head = '### Requirement: Long one\n';
    return head + 'x'.repeat(length - head.length);
  };
  const at = [{ body: body(SCENARIO_LIMIT) }];
  assert.equal(scenarioFullText(at).length, SCENARIO_LIMIT);
  assert.equal(fitsFullText(at), true);
  const over = [{ body: body(SCENARIO_LIMIT + 1) }];
  assert.equal(fitsFullText(over), false);
});

test('the why text is cut at 1500 characters and flagged', () => {
  const dir = tempProject();
  try {
    write(dir, `${CHANGE_DIR}/proposal.md`, `## Why\n\n${'w'.repeat(WHY_LIMIT + 40)}\n\n## What Changes\n\nnone\n`);
    const why = readChangeWhy(dir, 'demo');
    assert.equal(why.text.length, WHY_LIMIT);
    assert.equal(why.cut, true);
  } finally {
    cleanup(dir);
  }
});

test('a short why is returned whole and not flagged', () => {
  const dir = tempProject();
  try {
    write(dir, `${CHANGE_DIR}/proposal.md`, '## Why\n\nThe business asks for it.\n\n## What Changes\n\nnone\n');
    assert.deepEqual(readChangeWhy(dir, 'demo'), { text: 'The business asks for it.', cut: false });
  } finally {
    cleanup(dir);
  }
});

test('a missing proposal or a proposal with no Why section gives no why', () => {
  const dir = tempProject();
  try {
    assert.equal(readChangeWhy(dir, 'demo'), null);
    write(dir, `${CHANGE_DIR}/proposal.md`, '## What Changes\n\nnone\n');
    assert.equal(readChangeWhy(dir, 'demo'), null);
  } finally {
    cleanup(dir);
  }
});

test('no delta spec files and an absent change directory both give an empty result without error', () => {
  const dir = tempProject();
  try {
    assert.deepEqual(readChangeScenarios(dir, 'demo'), { hasDeltaSpecs: false, requirements: [], missingCapabilities: [] });
    write(dir, `${CHANGE_DIR}/proposal.md`, '## Why\n\nWhy.\n');
    assert.deepEqual(readChangeScenarios(dir, 'demo'), { hasDeltaSpecs: false, requirements: [], missingCapabilities: [] });
  } finally {
    cleanup(dir);
  }
});
