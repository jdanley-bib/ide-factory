import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { repoRoot } from './helpers.mjs';

export const CORE_SKILL_BUDGET = 8500;
export const WORKFLOW_SKILL_BUDGET = 5500;
export const FOCUSED_SKILL_BUDGET = 3500;

export const SKILL_BUDGETS = Object.freeze({
  'factory-run': CORE_SKILL_BUDGET,
  'factory-cloud': CORE_SKILL_BUDGET,
  'factory-governance': CORE_SKILL_BUDGET,
  'factory-coordinator': CORE_SKILL_BUDGET,
  'factory-build': CORE_SKILL_BUDGET,
  'factory-openspec': WORKFLOW_SKILL_BUDGET,
  'factory-review': WORKFLOW_SKILL_BUDGET,
  'factory-plan': WORKFLOW_SKILL_BUDGET,
  'factory-status': WORKFLOW_SKILL_BUDGET,
  'factory-triage': WORKFLOW_SKILL_BUDGET,
  'factory-full': WORKFLOW_SKILL_BUDGET,
  'factory-verify': WORKFLOW_SKILL_BUDGET,
  'factory-intake': FOCUSED_SKILL_BUDGET,
  'factory-discover': FOCUSED_SKILL_BUDGET,
  'factory-requirements': FOCUSED_SKILL_BUDGET,
  'factory-product-draft': FOCUSED_SKILL_BUDGET,
  'factory-scrap': FOCUSED_SKILL_BUDGET,
  'factory-setup': FOCUSED_SKILL_BUDGET,
  'factory-tdd': FOCUSED_SKILL_BUDGET,
  'factory-debug': FOCUSED_SKILL_BUDGET,
});

export const README_SECTION_BUDGETS = Object.freeze({
  '## How a change gets built': 3500,
  '## Gates and stops': 16000,
  '## Commands': 5000,
});

export function extractReadmeSection(text, heading) {
  const normalized = text.replace(/\r\n/g, '\n');
  const marker = `${heading}\n`;
  const start = normalized.indexOf(marker);
  if (start < 0) return null;
  const rest = normalized.slice(start + marker.length);
  const next = rest.search(/^## /m);
  const body = next < 0 ? rest : rest.slice(0, next);
  return `${marker}${body}`;
}

export function checkSkillBudgets(entries, budgets = SKILL_BUDGETS) {
  const violations = [];
  for (const { name, file, text } of entries) {
    const budget = budgets[name];
    if (budget === undefined) {
      violations.push(`${file} has no configured size budget`);
      continue;
    }
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > budget) {
      violations.push(`${file} is ${bytes} bytes (budget: ${budget} bytes)`);
    }
  }
  return violations;
}

export function checkReadmeBudgets(readmeText, budgets = README_SECTION_BUDGETS) {
  const violations = [];
  for (const [heading, budget] of Object.entries(budgets)) {
    const section = extractReadmeSection(readmeText, heading);
    if (section === null) {
      violations.push(`README.md is missing budgeted section "${heading}"`);
      continue;
    }
    const bytes = Buffer.byteLength(section, 'utf8');
    if (bytes > budget) {
      violations.push(`README.md "${heading}" is ${bytes} bytes (budget: ${budget} bytes)`);
    }
  }
  return violations;
}

test('every shipped skill template under templates/skills/*/SKILL.md fits within its byte budget', () => {
  const skillsRoot = path.join(repoRoot, 'templates', 'skills');
  const entries = fs.readdirSync(skillsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => {
      const rel = `templates/skills/${entry.name}/SKILL.md`;
      return {
        name: entry.name,
        file: rel,
        text: fs.readFileSync(path.join(repoRoot, rel), 'utf8'),
      };
    });
  assert.ok(entries.length > 0);
  assert.deepEqual(checkSkillBudgets(entries), []);
});

test('every budgeted agent-read README.md section fits within its byte budget', () => {
  const readme = fs.readFileSync(path.join(repoRoot, 'README.md'), 'utf8');
  assert.deepEqual(checkReadmeBudgets(readme), []);
});

test('an over-budget skill reports the file name, actual size, and budget', () => {
  const oversized = 'x'.repeat(FOCUSED_SKILL_BUDGET + 42);
  const violations = checkSkillBudgets([
    { name: 'factory-debug', file: 'templates/skills/factory-debug/SKILL.md', text: oversized },
  ]);
  assert.equal(violations.length, 1);
  assert.match(violations[0], /templates\/skills\/factory-debug\/SKILL\.md/);
  assert.match(violations[0], new RegExp(String(FOCUSED_SKILL_BUDGET + 42)));
  assert.match(violations[0], new RegExp(String(FOCUSED_SKILL_BUDGET)));
});

test('an over-budget README section reports the section heading, actual size, and budget', () => {
  const heading = '## Commands';
  const oversized = `${heading}\n${'y'.repeat(5050)}\n`;
  const violations = checkReadmeBudgets(oversized, { [heading]: 5000 });
  assert.equal(violations.length, 1);
  assert.match(violations[0], /## Commands/);
  assert.match(violations[0], /budget: 5000 bytes/);
});
