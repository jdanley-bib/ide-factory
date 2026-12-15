import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const INSTALLED_GOVERNANCE = ['.agents/skills/factory-governance/SKILL.md'];
const INSTALLED_REVIEW = [
  '.agents/skills/factory-review/SKILL.md',
  '.factory/agents/security-reviewer/charter.md',
];

const ASK_HUMAN = /\bask (?:the|a|an) (?:human|person|people)\b/gi;

/**
 * Each shipped "ask the human" phrase is listed here with the reason it stays. Adding a phrase
 * without an entry fails. Only a human-level gate may be named as the reason to ask a person.
 */
const ASK_HUMAN_ALLOWLIST = {
  'templates/skills/factory-governance/SKILL.md': { count: 1, reason: 'record-approval: a person approves an external effect' },
  'templates/skills/factory-openspec/SKILL.md': { count: 1, reason: 'the human authors OpenSpec, so a conflict with decisions is theirs to settle' },
  'templates/factory/agents/analyst/charter.md': { count: 1, reason: 'product-decision: the human answers discovery facilitation questions' },
  'templates/skills/factory-discover/SKILL.md': { count: 1, reason: 'product-decision: the human answers discovery facilitation questions' },
  'templates/factory/agents/product-manager/charter.md': { count: 1, reason: 'product-decision: the human supplies a discovery brief or confirms proceeding without one' },
  'templates/skills/factory-requirements/SKILL.md': { count: 1, reason: 'product-decision: the human supplies a discovery brief or confirms proceeding without one' },
};

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

function walkTemplates(dir) {
  const files = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) files.push(...walkTemplates(full));
    else if (name.endsWith('.md')) files.push(full);
  }
  return files;
}

function assertGovernance(text, rel) {
  assert.match(text, /idefactory attempt abandon <attemptId> --by <id>/, rel);
  assert.match(text, /Abandon needs an identity other than the implementer/, rel);
  assert.match(text, /grants no verdict/, rel);
  assert.match(text, /does not bypass a lockout, HALT, or the retry cap/, rel);
  assert.match(text, /any identity other than the locked agent/, rel);
  assert.match(text, /verified principal/, rel);
  assert.match(text, /does not verify that the resolver is a person/, rel);
}

function assertReview(text, rel) {
  assert.match(text, /idefactory attempt transition <attemptId> rejected/, rel);
  assert.match(text, /"verdict": "REJECT"/, rel);
  assert.match(text, /securityReviewerId/, rel);
  assert.match(text, /Do not create a lockout/, rel);
  assert.doesNotMatch(text, /idefactory lockout create --agent <implementer-id>/, rel);
}

test('installed governance copies name abandon and the lockout resolver rule', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    for (const rel of INSTALLED_GOVERNANCE) assertGovernance(read(dir, rel), rel);
    assert.match(read(dir, '.factory/governance.md'), /\*\*Abandon\.\*\* `idefactory attempt abandon <attemptId> --by <id>/);
  } finally {
    cleanup(dir);
  }
});

test('the shipped governance skill and baseline match the installed copies', () => {
  const skill = fs.readFileSync(path.join(repoRoot, 'templates/skills/factory-governance/SKILL.md'), 'utf8');
  const baseline = fs.readFileSync(path.join(repoRoot, 'templates/factory/governance.md'), 'utf8');
  assertGovernance(skill, 'templates/skills/factory-governance/SKILL.md');
  assert.match(baseline, /\*\*Abandon\.\*\* `idefactory attempt abandon <attemptId> --by <id>/);
  assert.match(baseline, /keeps every evidence record/);
});

test('the attempts documentation lockout section names the resolver rule and does not call the resolver a human', () => {
  const attemptsDoc = fs.readFileSync(path.join(repoRoot, 'docs/attempts-evidence-and-recovery.md'), 'utf8');
  const paragraph = attemptsDoc.split('\n').find((line) => line.startsWith('A lockout is an immutable record'));
  assert.ok(paragraph, 'the lockout paragraph exists');
  assert.match(paragraph, /any identity other than the locked agent/);
  assert.match(paragraph, /policy version 2/);
  assert.match(paragraph, /does not verify that the resolver is a person/);
  assert.doesNotMatch(paragraph, /resolver[^.]*human|human[^.]*resolv/i);
  assert.match(attemptsDoc, /## Abandoning a live attempt/);
  assert.match(attemptsDoc, /`idefactory attempt abandon <attemptId> --by <id> --reason "text"`/);
});

test('installed review copies and the security-reviewer charter describe the security rejection', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init'])).code, 0);
    for (const rel of INSTALLED_REVIEW) assertReview(read(dir, rel), rel);
  } finally {
    cleanup(dir);
  }
});

test('the shipped review skill and charter describe the security rejection', () => {
  assertReview(fs.readFileSync(path.join(repoRoot, 'templates/skills/factory-review/SKILL.md'), 'utf8'), 'templates/skills/factory-review/SKILL.md');
  assertReview(fs.readFileSync(path.join(repoRoot, 'templates/factory/agents/security-reviewer/charter.md'), 'utf8'), 'templates/factory/agents/security-reviewer/charter.md');
});

test('no shipped template gains an "ask the human" phrase outside the allowlist', () => {
  const templates = path.join(repoRoot, 'templates');
  const found = {};
  for (const file of walkTemplates(templates)) {
    const rel = path.relative(repoRoot, file).split(path.sep).join('/');
    const matches = fs.readFileSync(file, 'utf8').match(ASK_HUMAN) || [];
    if (matches.length) found[rel] = matches.length;
  }
  for (const [rel, count] of Object.entries(found)) {
    const allowed = ASK_HUMAN_ALLOWLIST[rel];
    assert.ok(allowed, `${rel} asks a person without an allowlist entry`);
    assert.equal(count, allowed.count, `${rel} has ${count} "ask the human" phrases; allowlist expects ${allowed.count}`);
  }
  for (const rel of Object.keys(ASK_HUMAN_ALLOWLIST)) {
    assert.ok(found[rel], `${rel} is allowlisted but no longer asks a person; remove the entry`);
  }
});
