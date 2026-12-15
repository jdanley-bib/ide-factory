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

export const DOCUMENT_BUDGETS = Object.freeze({
  'README.md': 10000,
  'docs/install-and-tools.md': 18000,
  'docs/team-and-workflow.md': 9000,
  'docs/gates-tiers-and-done.md': 9000,
  'docs/attempts-evidence-and-recovery.md': 10000,
  'docs/commands.md': 11500,
  'docs/cloud-and-board.md': 5500,
});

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

export function checkDocumentBudgets(textsByFile, budgets = DOCUMENT_BUDGETS) {
  const violations = [];
  for (const [file, budget] of Object.entries(budgets)) {
    const text = textsByFile[file];
    if (text === undefined || text === null) {
      violations.push(`"${file}" is missing (budget: ${budget} bytes)`);
      continue;
    }
    const bytes = Buffer.byteLength(text, 'utf8');
    if (bytes > budget) {
      violations.push(`"${file}" is ${bytes} bytes (budget: ${budget} bytes)`);
    }
  }
  for (const file of Object.keys(textsByFile)) {
    if (budgets[file] === undefined) {
      violations.push(`"${file}" has no configured size budget`);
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

test('every budgeted living documentation file fits within its byte budget', () => {
  const texts = {};
  for (const rel of Object.keys(DOCUMENT_BUDGETS)) {
    const file = path.join(repoRoot, rel);
    texts[rel] = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }
  assert.deepEqual(checkDocumentBudgets(texts), []);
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

test('an over-budget documentation file reports the file, actual size, and budget', () => {
  const violations = checkDocumentBudgets({ 'README.md': 'x'.repeat(10042) }, { 'README.md': 10000 });
  assert.equal(violations.length, 1);
  assert.match(violations[0], /README\.md/);
  assert.match(violations[0], /10042/);
  assert.match(violations[0], /budget: 10000 bytes/);
});
