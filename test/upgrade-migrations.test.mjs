import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { digest, manifestPath, readManifest } from '../src/lib/adapters.mjs';
import { planMigrations } from '../src/lib/install.mjs';
import { ROLES } from '../src/lib/layout.mjs';
import { PRODUCT_CONTEXT_FILES } from '../src/lib/product-context.mjs';
import { hashTree } from './adapter-helpers.mjs';
import { cleanup, idefactory, repoRoot, tempProject } from './helpers.mjs';

const NEUTRAL = { IDEFACTORY_TOOLS: '', CURSOR_AGENT: '' };
const REVIEW = '.cursor/commands/factory-review.md';

function read(dir, rel) {
  return fs.readFileSync(path.join(dir, rel), 'utf8');
}

function template(rel) {
  return fs.readFileSync(path.join(repoRoot, 'templates', rel), 'utf8');
}

function readJson(dir, rel) {
  return JSON.parse(read(dir, rel));
}

function writeJson(dir, rel, value) {
  fs.writeFileSync(path.join(dir, rel), `${JSON.stringify(value, null, 2)}\n`);
}

function ledgerEvents(dir) {
  const file = path.join(dir, '.factory/ledger.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function asker(answers) {
  const questions = [];
  return {
    questions,
    ask: async (question) => {
      questions.push(question);
      return answers.shift() ?? '';
    },
  };
}

async function legacyProject() {
  const dir = tempProject();
  assert.equal((await idefactory(dir, ['init', '--tools', 'grok-build'], NEUTRAL)).code, 0);
  return dir;
}

/** Strip a fresh project back to a pre-roles, pre-tiers, pre-product legacy shape. */
function makeLegacy(dir) {
  fs.rmSync(path.join(dir, '.factory/agents/product-owner'), { recursive: true, force: true });
  fs.rmSync(path.join(dir, '.factory/tiers.json'), { force: true });
  fs.rmSync(path.join(dir, '.factory/product/vision.md'), { force: true });
  const config = readJson(dir, '.factory/config.json');
  delete config.reflection;
  config.migrationsMarker = 'keep-me';
  writeJson(dir, '.factory/config.json', config);
  const profiles = readJson(dir, '.factory/profiles.json');
  delete profiles.cli;
  profiles.docs = { checks: ['docs', 'custom-check'], humanGate: false };
  writeJson(dir, '.factory/profiles.json', profiles);
}

test('catalog covers every template role file, product file, tiers, and shipped profile', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const plan = planMigrations(dir);
    const byPath = new Map(plan.items.map((item) => [`${item.path}#${item.key ?? ''}`, item]));
    for (const role of ROLES) {
      for (const leaf of ['charter.md', 'history.md']) {
        assert.ok(byPath.has(`.factory/agents/${role}/${leaf}#`), `catalog missing ${role}/${leaf}`);
      }
    }
    for (const name of PRODUCT_CONTEXT_FILES) {
      assert.ok(byPath.has(`.factory/product/${name}#`), `catalog missing product/${name}`);
    }
    assert.equal(byPath.get('.factory/tiers.json#').status, 'add');
    assert.equal(byPath.get('.factory/agents/product-owner/charter.md#').status, 'add');
    assert.equal(byPath.get('.factory/agents/reviewer/charter.md#').status, 'present');
    const shipped = JSON.parse(template('factory/profiles.json'));
    for (const key of Object.keys(shipped)) {
      assert.ok(byPath.has(`.factory/profiles.json#${key}`), `catalog missing profile ${key}`);
    }
    assert.equal(byPath.get('.factory/profiles.json#cli').status, 'add');
    assert.deepEqual(byPath.get('.factory/profiles.json#cli').value, shipped.cli);
    const share = byPath.get('.factory/config.json#reflection.share');
    assert.equal(share.status, 'add');
    assert.equal(share.value, 'undecided');
  } finally {
    cleanup(dir);
  }
});

test('--plan-migrations lists the additions and writes nothing', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const before = hashTree(dir);
    const result = await idefactory(dir, ['upgrade', '--plan-migrations'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /add \.factory\/agents\/product-owner\/charter\.md/);
    assert.match(result.out, /add \.factory\/agents\/product-owner\/history\.md/);
    assert.match(result.out, /add \.factory\/product\/vision\.md/);
    assert.match(result.out, /add \.factory\/tiers\.json/);
    assert.match(result.out, /add \.factory\/config\.json#reflection\.share = "undecided"/);
    assert.match(result.out, /add \.factory\/profiles\.json#cli/);
    assert.match(result.out, /present \.factory\/agents\/reviewer\/charter\.md/);
    assert.match(result.out, /nothing was written/);
    assert.deepEqual(hashTree(dir), before);

    const json = await idefactory(dir, ['upgrade', '--plan-migrations', '--json'], NEUTRAL);
    assert.equal(json.code, 0, json.err + json.out);
    const doc = JSON.parse(json.out);
    assert.equal(doc.planMigrations, true);
    const share = doc.migrations.find((item) => item.key === 'reflection.share');
    assert.equal(share.status, 'add');
    assert.equal(share.value, 'undecided');
    assert.ok(doc.migrations.find((item) => item.path === '.factory/tiers.json').status === 'add');
    assert.deepEqual(hashTree(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('--plan-migrations and --apply-migrations together are refused and create nothing', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const result = await idefactory(dir, ['upgrade', '--plan-migrations', '--apply-migrations'], NEUTRAL);
    assert.notEqual(result.code, 0);
    assert.match(`${result.out}${result.err}`, /--plan-migrations and --apply-migrations cannot be used together/);
    assert.equal(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')), false);
    assert.equal(fs.existsSync(path.join(dir, '.factory/tiers.json')), false);
  } finally {
    cleanup(dir);
  }
});

test('--apply-migrations adds only absent files and keys, keeps customized bytes, and records the ledger', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const customCharter = '# Reviewer\n\nOur own reviewer charter.\n';
    fs.writeFileSync(path.join(dir, '.factory/agents/reviewer/charter.md'), customCharter);
    fs.rmSync(path.join(dir, '.factory/agents/reviewer/history.md'), { force: true });
    // Roster text is never a migration target, even though it differs from the templates:
    // rewriting the roster deliberately is --force-roster's job, not a migration's.
    const customTeam = '# Team\n\nCustom roster.\n';
    const customRouting = '# Routing\n\nCustom routing.\n';
    fs.writeFileSync(path.join(dir, '.factory/team.md'), customTeam);
    fs.writeFileSync(path.join(dir, '.factory/routing.md'), customRouting);

    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);

    assert.equal(read(dir, '.factory/agents/reviewer/charter.md'), customCharter);
    assert.equal(read(dir, '.factory/agents/reviewer/history.md'), template('factory/agents/reviewer/history.md'));
    assert.equal(read(dir, '.factory/agents/product-owner/charter.md'), template('factory/agents/product-owner/charter.md'));
    assert.equal(read(dir, '.factory/agents/product-owner/history.md'), template('factory/agents/product-owner/history.md'));
    assert.equal(read(dir, '.factory/tiers.json'), template('factory/tiers.json'));
    assert.equal(read(dir, '.factory/product/vision.md'), template('factory/product/vision.md'));
    assert.equal(read(dir, '.factory/team.md'), customTeam);
    assert.equal(read(dir, '.factory/routing.md'), customRouting);
    assert.match(result.out, /Warning:.*differ from current templates:.*--force-roster/i);

    const config = readJson(dir, '.factory/config.json');
    assert.equal(config.reflection.share, 'undecided');
    assert.equal(config.migrationsMarker, 'keep-me');
    assert.deepEqual(config.tools, ['grok-build']);

    const profiles = readJson(dir, '.factory/profiles.json');
    assert.deepEqual(profiles.cli, JSON.parse(template('factory/profiles.json')).cli);
    assert.deepEqual(profiles.docs, { checks: ['docs', 'custom-check'], humanGate: false });

    const created = ledgerEvents(dir).at(-1).migrationsCreated;
    assert.ok(Array.isArray(created), 'ledger entry carries migrationsCreated');
    for (const entry of [
      '.factory/agents/product-owner/charter.md',
      '.factory/tiers.json',
      '.factory/product/vision.md',
      '.factory/config.json#reflection.share',
      '.factory/profiles.json#cli',
    ]) {
      assert.ok(created.includes(entry), `ledger missing ${entry}: ${created.join(', ')}`);
      assert.match(result.out, new RegExp(`created ${entry.replace(/[.]/g, '\\.').replace('#', '#')}`));
    }
  } finally {
    cleanup(dir);
  }
});

test('a second --apply-migrations run writes nothing', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    assert.equal((await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL)).code, 0);
    const before = hashTree(dir);
    const second = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(second.code, 0, second.err + second.out);
    assert.match(second.out, /nothing to migrate/);
    assert.deepEqual(hashTree(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('--apply-migrations --dry-run reports the additions and writes nothing', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const before = hashTree(dir);
    const result = await idefactory(dir, ['upgrade', '--apply-migrations', '--dry-run'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.match(result.out, /Dry run: nothing was written/);
    assert.match(result.out, /add \.factory\/tiers\.json/);
    assert.deepEqual(hashTree(dir), before);
  } finally {
    cleanup(dir);
  }
});

test('a recorded reflection.share on is kept and reported present, never reset to undecided', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const config = readJson(dir, '.factory/config.json');
    config.reflection = { share: 'on' };
    writeJson(dir, '.factory/config.json', config);

    const plan = planMigrations(dir);
    const share = plan.items.find((item) => item.key === 'reflection.share');
    assert.equal(share.status, 'present');

    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.equal(readJson(dir, '.factory/config.json').reflection.share, 'on');
    const created = ledgerEvents(dir).at(-1).migrationsCreated ?? [];
    assert.ok(!created.includes('.factory/config.json#reflection.share'));
  } finally {
    cleanup(dir);
  }
});

test('malformed profiles.json is skipped and left unchanged while other additions apply', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const broken = '{not json\n';
    fs.writeFileSync(path.join(dir, '.factory/profiles.json'), broken);
    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.equal(read(dir, '.factory/profiles.json'), broken);
    assert.match(result.out, /skipped \.factory\/profiles\.json/);
    assert.equal(read(dir, '.factory/tiers.json'), template('factory/tiers.json'));
    assert.ok(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')));
    assert.equal(readJson(dir, '.factory/config.json').reflection.share, 'undecided');
  } finally {
    cleanup(dir);
  }
});

test('malformed config.json is skipped and left unchanged while other additions apply', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const broken = '{not json\n';
    fs.writeFileSync(path.join(dir, '.factory/config.json'), broken);
    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(result.code, 0, result.err + result.out);
    assert.equal(read(dir, '.factory/config.json'), broken);
    assert.match(result.out, /skipped \.factory\/config\.json#reflection\.share/);
    assert.equal(read(dir, '.factory/tiers.json'), template('factory/tiers.json'));
    assert.ok(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')));
  } finally {
    cleanup(dir);
  }
});

test('an interactive share answer wins over the reflection.share migration item', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const asked = asker(['yes']);
    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL, { isTTY: true, ask: asked.ask });
    assert.equal(result.code, 0, result.err + result.out);
    assert.equal(asked.questions.length, 1);
    assert.equal(readJson(dir, '.factory/config.json').reflection.share, 'on');
    const created = ledgerEvents(dir).at(-1).migrationsCreated ?? [];
    assert.ok(!created.includes('.factory/config.json#reflection.share'));
  } finally {
    cleanup(dir);
  }
});

test('--apply-migrations still stages and exits 3 for a preserved adapter while applying migrations', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const manifest = readManifest(dir);
    manifest.files[REVIEW] = { digest: digest('what an older release wrote\n') };
    fs.writeFileSync(manifestPath(dir), `${JSON.stringify(manifest, null, 2)}\n`);
    fs.writeFileSync(path.join(dir, REVIEW), 'Review as our team does.\n');

    const result = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(result.code, 3, result.err + result.out);
    assert.equal(read(dir, REVIEW), 'Review as our team does.\n');
    assert.match(result.out, /1 preserved/);
    assert.match(result.out, /incoming: (\S+)/);
    assert.equal(read(dir, '.factory/tiers.json'), template('factory/tiers.json'));
    assert.ok(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')));
    const last = ledgerEvents(dir).at(-1);
    assert.equal(last.adapters.preserved, 1);
    assert.ok(last.migrationsCreated.includes('.factory/tiers.json'));
  } finally {
    cleanup(dir);
  }
});

test('legacy layout is named in the plan and migrations never record a tool selection', async () => {
  const dir = await legacyProject();
  try {
    makeLegacy(dir);
    const config = readJson(dir, '.factory/config.json');
    delete config.tools;
    writeJson(dir, '.factory/config.json', config);

    const plan = await idefactory(dir, ['upgrade', '--plan-migrations'], NEUTRAL);
    assert.equal(plan.code, 0, plan.err + plan.out);
    assert.match(plan.out, /legacy layout \(no tool selection recorded\)/);
    assert.match(plan.out, /idefactory tools set <tool>\.\.\. \| none/);
    assert.equal('tools' in readJson(dir, '.factory/config.json'), false);

    const applied = await idefactory(dir, ['upgrade', '--apply-migrations'], NEUTRAL);
    assert.equal(applied.code, 0, applied.err + applied.out);
    assert.equal('tools' in readJson(dir, '.factory/config.json'), false);
    assert.ok(fs.existsSync(path.join(dir, '.factory/agents/product-owner/charter.md')));
  } finally {
    cleanup(dir);
  }
});

test('help and install documentation document the migration flags, the --force-roster boundary, and tools set', async () => {
  const dir = await legacyProject();
  try {
    const installDoc = template('../docs/install-and-tools.md');
    assert.match(installDoc, /--plan-migrations/);
    assert.match(installDoc, /--apply-migrations/);
    assert.match(installDoc, /idefactory tools set <tool>\.\.\. \| none/);
    assert.match(installDoc, /deliberate roster rewrite remains `idefactory init --force-roster`/);

    const help = await idefactory(dir, ['help', 'upgrade'], NEUTRAL);
    assert.equal(help.code, 0, help.err + help.out);
    assert.match(help.out, /--plan-migrations/);
    assert.match(help.out, /--apply-migrations/);
    assert.match(help.out, /deliberate roster rewrite is `idefactory init --force-roster`/);
    assert.match(help.out, /idefactory tools set <tool>\.\.\. \| none/);
  } finally {
    cleanup(dir);
  }
});
