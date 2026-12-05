import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { digest, manifestPath, readManifest } from '../src/lib/adapters.mjs';
import { SECTION_END, SECTION_START } from '../src/lib/layout.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const FREEZE = /^- Gate freeze: do not add a gate, check, or lockout without a statement, in the proposal that adds it, of the observed friction or outcome it serves and the cost it adds, under `## Outcome and cost`\. Existing gates stay as they are\.$/m;
const INSTRUCTIONS = ['AGENTS.md', '.github/copilot-instructions.md'];

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

function sectionOf(text) {
  const start = text.indexOf(SECTION_START);
  const end = text.indexOf(SECTION_END);
  return text.slice(start, end + SECTION_END.length);
}

function shippedBeforeFreeze() {
  const text = fs.readFileSync(path.join(repoRoot, 'test/fixtures/instructions-shipped-before-freeze.md'), 'utf8');
  return `${SECTION_START}\n${text.trim()}\n${SECTION_END}\n`;
}

/** An install from before the gate freeze: its recorded baseline is the older shipped section. */
function seedFromBeforeFreeze(dir, rel, { recordBaseline }) {
  const manifest = readManifest(dir);
  if (recordBaseline) manifest.files[`${rel}#section`] = { digest: digest(shippedBeforeFreeze()) };
  else delete manifest.files[`${rel}#section`];
  fs.writeFileSync(manifestPath(dir), `${JSON.stringify(manifest, null, 2)}\n`);
  const before = read(dir, rel);
  const start = before.indexOf(SECTION_START);
  const end = before.indexOf(SECTION_END) + SECTION_END.length;
  fs.writeFileSync(path.join(dir, rel), `${before.slice(0, start)}${shippedBeforeFreeze().trimEnd()}${before.slice(end)}`);
}

test('init writes the gate freeze inside the marked section of each instruction file', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'copilot'])).code, 0);
    for (const rel of INSTRUCTIONS) {
      assert.match(sectionOf(read(dir, rel)), FREEZE, rel);
    }
  } finally {
    cleanup(dir);
  }
});

test('an unmodified earlier section is updated to include the gate freeze', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'copilot'])).code, 0);
    const rel = 'AGENTS.md';
    seedFromBeforeFreeze(dir, rel, { recordBaseline: false });
    const result = await idefactory(dir, ['upgrade']);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(sectionOf(read(dir, rel)), FREEZE);
  } finally {
    cleanup(dir);
  }
});

test('an edited section is preserved and text outside the markers is unchanged', async () => {
  const dir = tempProject();
  try {
    assert.equal((await idefactory(dir, ['init', '--tools', 'copilot'])).code, 0);
    const rel = 'AGENTS.md';
    seedFromBeforeFreeze(dir, rel, { recordBaseline: true });
    const edited = read(dir, rel)
      .replace(SECTION_START, `Project notes above.\n\n${SECTION_START}`)
      .replace(SECTION_END, `${SECTION_END}\n\nProject notes below.`)
      .replace('- Read `.factory/governance.md`', '- Our own edit.\n- Read `.factory/governance.md`');
    fs.writeFileSync(path.join(dir, rel), edited);
    const result = await idefactory(dir, ['upgrade']);
    assert.equal(result.code, 3, result.err + result.out);
    assert.equal(read(dir, rel), edited);
    assert.match(result.out, /preserved\s+AGENTS\.md/);
  } finally {
    cleanup(dir);
  }
});

test('the checked-in instruction files carry the gate freeze', () => {
  for (const rel of ['AGENTS.md', '.github/copilot-instructions.md']) {
    const text = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.match(sectionOf(text), FREEZE, rel);
  }
});
