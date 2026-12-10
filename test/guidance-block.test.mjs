import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AUTHORITY, LEVELS } from '../src/lib/authority.mjs';
import { BLOCKED_TABLE } from '../src/lib/blocked-states.mjs';
import { SKILL_DIRS } from '../src/lib/adapters.mjs';
import { repoRoot } from './helpers.mjs';
import { driftedSections, extractSection } from './guidance-sections.mjs';
import {
  GUIDANCE_HEADING,
  GUIDANCE_TARGETS,
  STOP_RULES_INSTALLED,
  STOP_RULES_TEMPLATE,
  renderGuidanceBlock,
  renderGuidancePointer,
  staleGuidanceTargets,
} from '../scripts/build-guidance.mjs';

const BLOCK_SKILLS = ['factory-run', 'factory-coordinator', 'factory-governance', 'factory-openspec', 'factory-status', 'factory-plan', 'factory-review'];
const RULES = ['.cursor/rules/factory.mdc', '.cline/rules/factory.md', '.github/agents/factory.agent.md'];

function load(rels) {
  return rels.map((rel) => ({ name: rel, text: fs.readFileSync(path.join(repoRoot, rel), 'utf8') }));
}

function installedCopies() {
  return [
    ...RULES,
    ...SKILL_DIRS.flatMap((dir) => BLOCK_SKILLS.map((skill) => `${dir}/${skill}/SKILL.md`)),
  ];
}

test('the checked-in stop-rules reference and pointers match the tables', () => {
  const result = spawnSync(process.execPath, ['scripts/build-guidance.mjs', '--check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(staleGuidanceTargets({ root: repoRoot }), []);
});

test('a changed authority level makes only the generated stop-rules reference stale', () => {
  const changed = { ...AUTHORITY, 'waive-red': { ...AUTHORITY['waive-red'], level: 'human' } };
  assert.deepEqual(staleGuidanceTargets({ root: repoRoot, authority: changed }), [STOP_RULES_TEMPLATE]);
});

test('a changed human-gate command in the blocked-state table makes only the generated stop-rules reference stale', () => {
  const table = Object.fromEntries(Object.entries(BLOCKED_TABLE).map(([code, row]) => [code, {
    ...row,
    options: row.options.map((option) => (option.id === 'record-approval'
      ? { ...option, command: `${option.command} --changed` }
      : option)),
  }]));
  assert.deepEqual(staleGuidanceTargets({ root: repoRoot, table }), [STOP_RULES_TEMPLATE]);
});

test('every human gate in the authority table is named in the stop-rules block, and every level is described', () => {
  const block = renderGuidanceBlock();
  for (const [id, gate] of Object.entries(AUTHORITY)) {
    if (gate.level === 'human') assert.ok(block.includes(`- \`${id}\`:`), id);
  }
  for (const level of LEVELS) assert.ok(block.includes(`\`${level}\``), level);
});

test('the template and installed stop-rules reference carry the full rendered block', () => {
  const block = renderGuidanceBlock();
  const files = [
    { name: 'rendered', text: block },
    ...load([STOP_RULES_TEMPLATE, STOP_RULES_INSTALLED]),
  ];
  assert.deepEqual(driftedSections(files, GUIDANCE_HEADING), []);
});

test('every shipped template and installed copy carries the compact pointer to stop-rules.md', () => {
  const pointer = renderGuidancePointer();
  const files = [
    { name: 'pointer', text: pointer },
    ...load([...GUIDANCE_TARGETS, ...installedCopies()]),
  ];
  assert.deepEqual(driftedSections(files, GUIDANCE_HEADING), []);
});

test('a single copy with an edited pointer sentence is named as drifted', () => {
  const pointer = renderGuidancePointer();
  const files = [
    { name: 'pointer', text: pointer },
    ...load(GUIDANCE_TARGETS).map((file, index) => (index === 2
      ? { ...file, text: file.text.replace('Stop and quote the report to a person only for `human` gates.', 'Ask a person for every gate.') }
      : file)),
  ];
  assert.deepEqual(driftedSections(files, GUIDANCE_HEADING), [GUIDANCE_TARGETS[2]]);
});

test('the pointer sits under its own heading and does not swallow the routine section', () => {
  for (const file of load(GUIDANCE_TARGETS)) {
    const block = extractSection(file.text, GUIDANCE_HEADING);
    assert.ok(block, file.name);
    assert.doesNotMatch(block, /^## /m, file.name);
    assert.ok(block.includes(STOP_RULES_INSTALLED), file.name);
    assert.ok(extractSection(file.text, '## Routine steps and external effects'), file.name);
  }
});
