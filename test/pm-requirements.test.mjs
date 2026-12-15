import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { definedRequirementIds, requirementIdsIn, unknownRequirementWarnings } from '../src/lib/requirements.mjs';
import { listWorkItems } from '../src/lib/work.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

test('init installs product-manager role, 10-role team.md, routing.md, and factory-requirements across adapters', async () => {
  const dir = tempProject();
  try {
    const res = await idefactory(dir, ['init', '--tools', 'grok-build,claude,copilot,cline'], NEUTRAL);
    assert.equal(res.code, 0, res.err + res.out);

    const charter = read(dir, '.factory/agents/product-manager/charter.md');
    const history = read(dir, '.factory/agents/product-manager/history.md');
    assert.match(charter, /ASSUMPTION/);
    assert.match(charter, /\*\*Goals\*\*/);
    assert.match(charter, /\*\*Outcome metric\*\*/);
    assert.match(charter, /baseline and a target/);
    assert.match(charter, /\*\*Functional requirements\*\*/);
    assert.match(charter, /REQ-<nnn>/);
    assert.match(charter, /\*\*Non-functional requirements\*\*/);
    assert.match(charter, /NFR-<nnn>/);
    assert.match(charter, /\*\*Regulatory and privacy constraints\*\*/);
    assert.match(charter, /\*\*Non-goals\*\*/);
    assert.match(charter, /no `discovery-brief\.md` exists/);
    assert.match(charter, /confirmation to proceed/);
    assert.match(charter, /no network calls/);
    assert.match(charter, /web or market research/);
    assert.match(charter, /template:unfilled/);
    assert.match(charter, /not evidence/);
    assert.match(charter, /Refuse if asked to approve your own/);
    assert.match(charter, /score or slice/);
    assert.match(charter, /Architect owns that/);
    assert.match(charter, /do not implement product code/i);
    assert.match(history, /# History/);

    const team = read(dir, '.factory/team.md');
    assert.match(team, /\| Product Manager \| product-manager \| active \|/);

    const routing = read(dir, '.factory/routing.md');
    assert.match(routing, /Requirements brief \| Product Manager \| Lead \| Human PO/);

    for (const rel of [
      '.agents/skills/factory-requirements/SKILL.md',
      '.claude/skills/factory-requirements/SKILL.md',
      '.cline/skills/factory-requirements/SKILL.md',
      '.cursor/commands/factory-requirements.md',
      '.claude/commands/factory-requirements.md',
      '.cline/workflows/factory-requirements.md',
    ]) {
      assert.ok(fs.existsSync(path.join(dir, rel)), `missing ${rel}`);
    }

    const skill = read(dir, '.agents/skills/factory-requirements/SKILL.md');
    assert.match(skill, /requirements\.md/);
    assert.match(skill, /ASSUMPTION/);
    assert.match(skill, /no network/i);
    assert.match(skill, /REQ-<nnn>/);
    assert.match(skill, /confirmation to proceed/);
    assert.match(skill, /Refuse self-approval/);
    assert.match(skill, /IDE session model does the work/);

    const coordinator = read(dir, '.agents/skills/factory-coordinator/SKILL.md');
    assert.match(coordinator, /\/factory-requirements/);
    assert.match(coordinator, /factory-requirements` skill/);
  } finally {
    cleanup(dir);
  }
});

test('upgrade preserves existing roster files and warns when product-manager is missing', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build'], NEUTRAL)).code, 0);
    fs.rmSync(path.join(dir, '.factory/agents/product-manager'), { recursive: true, force: true });
    const customTeam = '# Team\n\nCustom roster.\n';
    fs.writeFileSync(path.join(dir, '.factory/team.md'), customTeam);

    const up = await idefactory(dir, ['upgrade'], NEUTRAL);
    assert.equal(up.code, 0, up.err + up.out);
    assert.equal(read(dir, '.factory/team.md'), customTeam);
    assert.equal(fs.existsSync(path.join(dir, '.factory/agents/product-manager/charter.md')), false);
    assert.match(up.out, /Warning:.*missing role\(s\): product-manager.*--force-roster/i);
  } finally {
    cleanup(dir);
  }
});

test('shipped intake links requirements and openspec guidance copies the proposal Why from briefs', () => {
  const intake = read(repoRoot, 'templates/skills/factory-intake/SKILL.md');
  assert.match(intake, /requirements\.md/);
  assert.match(intake, /reuse its one outcome metric with baseline and target/);
  assert.match(intake, /REQ-.*NFR-/);

  const openspec = read(repoRoot, 'templates/skills/factory-openspec/SKILL.md');
  assert.match(openspec, /copy the proposal's `## Why` from those briefs/);
});

test('personas.md documents the Product Manager agent and the ten-role roster', () => {
  const personas = read(repoRoot, '.factory/product/personas.md');
  assert.match(personas, /Product Manager Agent \(`product-manager`\)/);
  assert.match(personas, /requirements\.md/);
  assert.match(personas, /ten-role roster/);
});

test('requirement id parsing keeps document order without duplicates', () => {
  assert.deepEqual(
    requirementIdsIn('- REQ-001 first\n- NFR-002 second\n- REQ-001 again\nprose REQ-010'),
    ['REQ-001', 'NFR-002', 'REQ-010'],
  );
  const defined = definedRequirementIds('REQ-001 and NFR-001');
  assert.ok(defined.has('REQ-001'));
  assert.ok(defined.has('NFR-001'));
  assert.equal(defined.size, 2);
});

function writeChange(dir, change, { requirementsMd = null, specBody = null } = {}) {
  const changeDir = path.join(dir, 'openspec', 'changes', change);
  fs.mkdirSync(path.join(changeDir, 'specs', 'widget'), { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), '# Tasks\n\n- [ ] 1.1 Implement the widget\n');
  if (requirementsMd !== null) fs.writeFileSync(path.join(changeDir, 'requirements.md'), requirementsMd);
  if (specBody !== null) fs.writeFileSync(path.join(changeDir, 'specs', 'widget', 'spec.md'), specBody);
}

const WIDGET_SPEC = `# Widget delta

## ADDED Requirements

### Requirement: Widget frobnicate
The widget SHALL frobnicate on demand.

#### Scenario: Known citations
- **WHEN** the widget frobs (REQ-001, NFR-001)
- **THEN** it frobs within the stated budget

#### Scenario: Unknown citation
- **WHEN** the widget zorks (REQ-099)
- **THEN** it zorks anyway
`;

const REQUIREMENTS_MD = `# Requirements

## Outcome metric
- Metric: widget frob success rate; baseline 80%, target 95%.

## Functional requirements
- REQ-001: The widget shall frobnicate on demand.

## Non-functional requirements
- NFR-001: The widget shall respond within 100 ms.
`;

async function initSyncedProject(dir) {
  assert.equal((await idefactory(dir, ['init'], NEUTRAL)).code, 0);
  assert.equal((await idefactory(dir, ['setup', '--governance', 'lightweight', '--no-test'], NEUTRAL)).code, 0);
}

test('sync-tasks warns on a scenario citation of an unknown requirement id and still creates items', async () => {
  const dir = tempProject();
  try {
    await initSyncedProject(dir);
    writeChange(dir, 'pm-demo', { requirementsMd: REQUIREMENTS_MD, specBody: WIDGET_SPEC });

    // Direct scan: only REQ-099 is unknown; REQ-001/NFR-001 are defined.
    const warnings = unknownRequirementWarnings(dir, 'pm-demo');
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].code, 'unknown-requirement-id');
    assert.match(warnings[0].message, /REQ-099/);
    assert.match(warnings[0].message, /Unknown citation/);
    assert.doesNotMatch(warnings[0].message, /REQ-001 \(/);

    const first = await idefactory(dir, ['sync-tasks', 'pm-demo'], NEUTRAL);
    assert.equal(first.code, 0, first.err + first.out);
    assert.match(first.err, /unknown requirement ids: REQ-099/);
    assert.equal(listWorkItems(dir, 'pm-demo').length, 1);

    // Reconcile path warns the same way on a second sync.
    const second = await idefactory(dir, ['sync-tasks', 'pm-demo'], NEUTRAL);
    assert.equal(second.code, 0, second.err + second.out);
    assert.match(second.err, /unknown requirement ids: REQ-099/);
  } finally {
    cleanup(dir);
  }
});

test('sync-tasks emits no unknown-id warning when only known ids are cited or no brief exists', async () => {
  const dir = tempProject();
  try {
    await initSyncedProject(dir);

    writeChange(dir, 'pm-known', { requirementsMd: REQUIREMENTS_MD, specBody: WIDGET_SPEC.replace('REQ-099', 'REQ-001') });
    const known = await idefactory(dir, ['sync-tasks', 'pm-known'], NEUTRAL);
    assert.equal(known.code, 0, known.err + known.out);
    assert.doesNotMatch(known.err, /unknown requirement ids/);
    assert.deepEqual(unknownRequirementWarnings(dir, 'pm-known'), []);

    writeChange(dir, 'pm-no-brief', { specBody: WIDGET_SPEC });
    const noBrief = await idefactory(dir, ['sync-tasks', 'pm-no-brief'], NEUTRAL);
    assert.equal(noBrief.code, 0, noBrief.err + noBrief.out);
    assert.doesNotMatch(noBrief.err, /unknown requirement ids/);
    assert.deepEqual(unknownRequirementWarnings(dir, 'pm-no-brief'), []);
    assert.equal(listWorkItems(dir, 'pm-no-brief').length, 1);
  } finally {
    cleanup(dir);
  }
});
