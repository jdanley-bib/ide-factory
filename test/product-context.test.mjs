import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { initProject, upgradeProject } from '../src/lib/install.mjs';
import { doctor } from '../src/lib/govern.mjs';
import { buildPacket } from '../src/lib/queue.mjs';
import { upsertWorkItem } from '../src/lib/work.mjs';
import { runFactory } from '../src/lib/orchestrate.mjs';
import {
  FILE_EXCERPT_LIMIT,
  PRODUCT_CONTEXT_FILES,
  UNFILLED_MARKER,
  boundedExcerpt,
  formatProductContextBlock,
  inspectProductContext,
  listPendingDrafts,
} from '../src/lib/product-context.mjs';

function makeTempDir(prefix = 'product-context-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function initGitRepo(dir) {
  spawnSync('git', ['init', '-b', 'main'], { cwd: dir, encoding: 'utf8' });
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, encoding: 'utf8' });
  spawnSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, encoding: 'utf8' });
}

test('init creates five unfilled product context templates in the worktree and preserves existing ones', () => {
  const dir = makeTempDir();
  try {
    initGitRepo(dir);
    initProject(dir);
    for (const name of PRODUCT_CONTEXT_FILES) {
      const file = path.join(dir, '.factory', 'product', name);
      assert.equal(fs.existsSync(file), true, `expected ${name} in worktree`);
      assert.match(fs.readFileSync(file, 'utf8'), new RegExp(UNFILLED_MARKER));
    }

    const visionPath = path.join(dir, '.factory', 'product', 'vision.md');
    fs.writeFileSync(visionPath, '# Product Vision\n\nServe small teams.\n');
    fs.unlinkSync(path.join(dir, '.factory', 'product', 'glossary.md'));

    initProject(dir);
    assert.equal(fs.readFileSync(visionPath, 'utf8'), '# Product Vision\n\nServe small teams.\n');
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'product', 'glossary.md')), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('upgrade scaffolds missing product context templates without overwriting existing files and respects dry-run', () => {
  const dir = makeTempDir();
  try {
    initProject(dir);
    const visionPath = path.join(dir, '.factory', 'product', 'vision.md');
    fs.writeFileSync(visionPath, '# Product Vision\n\nHuman vision.\n');
    for (const name of PRODUCT_CONTEXT_FILES.filter((f) => f !== 'vision.md')) {
      fs.unlinkSync(path.join(dir, '.factory', 'product', name));
    }

    upgradeProject(dir, { dryRun: true });
    assert.equal(fs.existsSync(path.join(dir, '.factory', 'product', 'personas.md')), false);

    upgradeProject(dir);
    assert.equal(fs.readFileSync(visionPath, 'utf8'), '# Product Vision\n\nHuman vision.\n');
    for (const name of PRODUCT_CONTEXT_FILES.filter((f) => f !== 'vision.md')) {
      const file = path.join(dir, '.factory', 'product', name);
      assert.equal(fs.existsSync(file), true, `expected upgrade to scaffold ${name}`);
      assert.match(fs.readFileSync(file, 'utf8'), new RegExp(UNFILLED_MARKER));
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('inspectProductContext and boundedExcerpt classify files and enforce bounds', () => {
  const dir = makeTempDir();
  try {
    initProject(dir);
    fs.writeFileSync(path.join(dir, '.factory', 'product', 'vision.md'), '# Vision\n\nClear value.\n');
    fs.writeFileSync(path.join(dir, '.factory', 'product', 'personas.md'), '   \n\n');
    fs.unlinkSync(path.join(dir, '.factory', 'product', 'glossary.md'));
    const longText = 'Constraint rule. '.repeat(40);
    fs.writeFileSync(path.join(dir, '.factory', 'product', 'constraints.md'), longText);

    const entries = Object.fromEntries(inspectProductContext(dir).map((e) => [e.name, e.status]));
    assert.equal(entries['vision.md'], 'filled');
    assert.equal(entries['personas.md'], 'unfilled');
    assert.equal(entries['glossary.md'], 'missing');
    assert.equal(entries['constraints.md'], 'filled');
    assert.equal(entries['codebase-map.md'], 'unfilled');

    const excerpt = boundedExcerpt(longText, FILE_EXCERPT_LIMIT);
    assert.equal(excerpt.truncated, true);
    assert.ok(excerpt.text.length <= FILE_EXCERPT_LIMIT + 3);

    const block = formatProductContextBlock(dir);
    assert.match(block, /Clear value\./);
    assert.match(block, /truncated; full text in \.factory\/product\/constraints\.md/);
    assert.doesNotMatch(block, /Remove the marker line above/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('doctor reports unfilled and missing product context files as warnings, never errors', () => {
  const dir = makeTempDir();
  try {
    initProject(dir);
    const initial = doctor(dir);
    const productWarnings = initial.warnings.filter((w) => w.includes('.factory/product/'));
    assert.equal(productWarnings.length, PRODUCT_CONTEXT_FILES.length);
    assert.equal(initial.errors.filter((e) => e.includes('.factory/product/')).length, 0);

    fs.writeFileSync(path.join(dir, '.factory', 'product', 'vision.md'), '# Vision\n\nFilled.\n');
    fs.writeFileSync(path.join(dir, '.factory', 'product', 'glossary.md'), '# Glossary\n\nFilled.\n');
    const partial = doctor(dir);
    const partialWarnings = partial.warnings.filter((w) => w.includes('.factory/product/'));
    assert.equal(partialWarnings.length, 3);
    assert.equal(partialWarnings.some((w) => w.includes('vision.md') || w.includes('glossary.md')), false);

    for (const name of PRODUCT_CONTEXT_FILES) {
      fs.writeFileSync(path.join(dir, '.factory', 'product', name), `# ${name}\n\nFilled content.\n`);
    }
    const filled = doctor(dir);
    assert.equal(filled.warnings.filter((w) => w.includes('.factory/product/')).length, 0);

    const draftPath = path.join(dir, '.factory', 'product', 'vision.draft.md');
    fs.writeFileSync(draftPath, `${UNFILLED_MARKER}\n# Vision Draft\n\n- Claim [ASSUMPTION]\n`);
    assert.deepEqual(listPendingDrafts(dir).map((d) => d.relPath), ['.factory/product/vision.draft.md']);
    const withDraft = doctor(dir);
    assert.equal(withDraft.warnings.some((w) => w.includes('.factory/product/vision.draft.md')), true);
    assert.equal(withDraft.errors.filter((e) => e.includes('.factory/product/')).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('init and upgrade install factory-product-draft skill and command with drafting guardrails', () => {
  const dir = makeTempDir();
  try {
    initProject(dir);
    const skillPath = path.join(dir, '.cursor', 'skills', 'factory-product-draft', 'SKILL.md');
    const commandPath = path.join(dir, '.cursor', 'commands', 'factory-product-draft.md');
    assert.equal(fs.existsSync(skillPath), true);
    assert.equal(fs.existsSync(commandPath), true);

    const skill = fs.readFileSync(skillPath, 'utf8');
    assert.match(skill, /no web research/i);
    assert.match(skill, /never overwrite/i);
    assert.match(skill, /\.draft\.md/);
    assert.match(skill, new RegExp(UNFILLED_MARKER));
    assert.match(skill, /\[SOURCE:/);
    assert.match(skill, /\[ASSUMPTION\]/);

    const command = fs.readFileSync(commandPath, 'utf8');
    assert.match(command, /factory-product-draft/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('next packet and run orchestration request include product context excerpts and preserve role isolation', () => {
  const dir = makeTempDir();
  try {
    initProject(dir);
    upsertWorkItem(dir, {
      change: 'demo-change',
      id: '1.1',
      title: 'Update docs',
      status: 'todo',
      factory: { roles: ['engineer', 'reviewer'], taskType: 'lightweight', checks: [] },
    });

    const unfilledPacket = buildPacket(dir, process.env, 'demo-change');
    assert.equal(unfilledPacket.empty, false);
    assert.match(unfilledPacket.text, /Product context:/);
    assert.match(unfilledPacket.text, /No product context files are filled yet\./);
    assert.doesNotMatch(unfilledPacket.text, /Remove the marker line above/);
    assert.match(unfilledPacket.text, /Charter: \.factory\/agents\/engineer\/charter\.md/);
    assert.doesNotMatch(unfilledPacket.text, /reviewer\/charter\.md/);

    fs.writeFileSync(path.join(dir, '.factory', 'product', 'vision.md'), '# Vision\n\nBuild reliable tools.\n');
    fs.writeFileSync(path.join(dir, '.factory', 'product', 'constraints.md'), '# Constraints\n\nNo PII in logs.\n');

    const filledPacket = buildPacket(dir, process.env, 'demo-change');
    assert.match(filledPacket.text, /Build reliable tools\./);
    assert.match(filledPacket.text, /No PII in logs\./);
    assert.match(filledPacket.text, /\.factory\/product\/vision\.md/);
    assert.match(filledPacket.text, /\.factory\/product\/constraints\.md/);

    fs.mkdirSync(path.join(dir, 'openspec', 'changes', 'demo-change'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'openspec', 'changes', 'demo-change', 'tasks.md'),
      '# Tasks\n\n## 1. Docs\n\n- [ ] 1.1 Update docs\n  ```yaml\n  factory:\n    taskType: lightweight\n    verificationProfile: docs\n    checks: []\n  ```\n',
    );
    spawnSync(process.execPath, [path.resolve('src/cli.mjs'), 'setup', '--governance', 'lightweight', '--map', 'unit', '--argv', process.execPath, '-e', 'process.exit(0)'], {
      cwd: dir,
      encoding: 'utf8',
    });
    spawnSync(process.execPath, [path.resolve('src/cli.mjs'), 'checks', 'add', 'build', '--argv', process.execPath, '-e', 'process.exit(0)'], {
      cwd: dir,
      encoding: 'utf8',
    });
    spawnSync(process.execPath, [path.resolve('src/cli.mjs'), 'plan', 'approve', 'demo-change', '--approver', 'human-po', '--note', 'ok'], {
      cwd: dir,
      encoding: 'utf8',
    });
    const runResult = runFactory(dir, process.env, { change: 'demo-change' });
    assert.match(runResult.text, /Product context:/);
    assert.match(runResult.text, /Build reliable tools\./);
    assert.match(runResult.text, /No PII in logs\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
