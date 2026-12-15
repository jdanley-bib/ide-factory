import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {
  ROLES,
  defaultStateLocation,
  factoryPath,
  ledger,
  readText,
  stateLocation,
  templatesRoot,
  writeIfMissing,
  writeText,
} from './layout.mjs';
import {
  CONSUMER_WORKFLOW_RELATIVE,
  writeConsumerWorkflowIfAbsent,
} from './ci-scaffold.mjs';
import { workIndexPath, workItemsDir } from './work.mjs';
import { syncAdapters } from './adapter-sync.mjs';
import { runOpenspec } from './openspec-cli.mjs';
import { addUndecidedShareSetting, writeShareSetting } from './reflection-consent.mjs';
import { readSelection, recordSelectionIfAbsent, toolFor } from './tools.mjs';
import { PRODUCT_CONTEXT_FILES } from './product-context.mjs';

const LEGACY_OPENSPEC_TOOLS = 'cursor,github-copilot,claude';

const STATE_FILES = [
  'team.md',
  'routing.md',
  'decisions.md',
  'config.json',
  'ceremonies.md',
  'profiles.json',
  'tiers.json',
  'definition-of-done.json',
  'checks.json',
  'README.md',
  'identity/now.md',
  'identity/wisdom.md',
  ...PRODUCT_CONTEXT_FILES.map((name) => `product/${name}`),
];

function syncOptions(options) {
  return { force: Boolean(options.force), replace: options.replace || [] };
}

/**
 * Install the factory. `options.selection` is the resolved tool list (`{ tools, source }`) for a
 * new project. An existing project keeps the selection it recorded; one with none keeps the
 * legacy layout until `idefactory tools set` records one.
 */
export function initProject(project, options = {}) {
  if (options.dryRun) {
    const effective = effectiveSelection(project, options.selection);
    const sync = syncAdapters(project, { command: 'init', ...syncOptions(options), dryRun: true, selection: effective });
    return { created: plannedState(project), sync, selection: effective, reflection: null };
  }
  fs.mkdirSync(project, { recursive: true });
  const isNew = !fs.existsSync(path.join(project, '.factory', 'team.md'));
  const { created, share } = writeState(project, options);
  if (isNew && options.selection) recordSelectionIfAbsent(project, options.selection.tools);
  const effective = readSelection(project);
  const sync = syncAdapters(project, { command: 'init', ...syncOptions(options), selection: effective });
  ensureWorkScaffold(project);
  if (options.withOpenspec) ensureOpenspec(project, options.env || process.env, effective);
  if (options.withBacklog) {
    // Deprecated: Backlog.md is no longer required. Kept for one release as a no-op hint.
    created.push('(deprecated --with-backlog ignored; use .factory/work)');
  }
  if (writeConsumerWorkflowIfAbsent(project).created) {
    created.push(CONSUMER_WORKFLOW_RELATIVE);
  }
  ledger(project, 'init', { created, adapters: sync.report.summary, tools: effective ?? null });
  return { created, sync, selection: effective, reflection: share ? { share } : null };
}

function effectiveSelection(project, selection) {
  const recorded = readSelection(project);
  if (recorded !== undefined) return recorded;
  if (fs.existsSync(path.join(project, '.factory', 'team.md'))) return undefined;
  return selection ? selection.tools : undefined;
}

export function upgradeProject(project, options = {}) {
  if (!fs.existsSync(path.join(project, '.factory', 'team.md'))) {
    throw new ClassifiedError('factory-not-initialized', 'No .factory/ team state. Run idefactory init first.');
  }
  const migrationMode = Boolean(options.applyMigrations);
  const sync = syncAdapters(project, { command: 'upgrade', ...syncOptions(options), dryRun: Boolean(options.dryRun) });
  let rosterWarnings = rosterDriftWarnings(project);
  if (options.dryRun && !migrationMode) return { sync, reflection: null, rosterWarnings };
  if (options.dryRun && migrationMode) {
    const plan = planMigrations(project);
    return {
      sync,
      reflection: null,
      rosterWarnings,
      migrations: { plan, created: [], skipped: skippedOf(plan) },
    };
  }
  if (migrationMode) {
    if (options.share === 'on' || options.share === 'off') writeShareSetting(project, options.share);
    const plan = planMigrations(project);
    const applied = applyMigrationItems(project, plan);
    rosterWarnings = rosterDriftWarnings(project);
    const { summary } = sync.report;
    const adaptersChanged = (summary.create || 0) + (summary.update || 0) + (summary.replace || 0) > 0;
    if (adaptersChanged || applied.created.length) {
      ledger(project, 'upgrade', {
        adapters: summary,
        ...(applied.created.length ? { migrationsCreated: applied.created } : {}),
      });
    }
    return {
      sync,
      reflection: options.share === 'on' || options.share === 'off' ? { share: options.share } : null,
      rosterWarnings,
      migrations: { plan, created: applied.created, skipped: applied.skipped },
    };
  }
  const productCreated = writeProductContextTemplates(project);
  if (options.share === 'on' || options.share === 'off') writeShareSetting(project, options.share);
  ledger(project, 'upgrade', { adapters: sync.report.summary, ...(productCreated.length ? { productContextCreated: productCreated } : {}) });
  return { sync, reflection: options.share === 'on' || options.share === 'off' ? { share: options.share } : null, rosterWarnings };
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function shippedProfiles() {
  return JSON.parse(readText(path.join(templatesRoot, 'factory', 'profiles.json')));
}

function migrationFileRels() {
  const rels = [];
  for (const role of ROLES) {
    rels.push(`agents/${role}/charter.md`, `agents/${role}/history.md`);
  }
  for (const name of PRODUCT_CONTEXT_FILES) rels.push(`product/${name}`);
  rels.push('tiers.json');
  return rels;
}

function skippedOf(plan) {
  return plan.items
    .filter((item) => item.status === 'skipped')
    .map((item) => ({
      path: item.path,
      ...(item.key ? { key: item.key } : {}),
      reason: item.reason,
    }));
}

/**
 * The read-only migration catalog for a legacy project: whole team-state files that are
 * absent, and JSON keys that are absent from files that already exist. An existing file
 * is `present` whatever its content; existing JSON values are never proposed for change.
 */
export function planMigrations(project) {
  if (!fs.existsSync(path.join(project, '.factory', 'team.md'))) {
    throw new ClassifiedError('factory-not-initialized', 'No .factory/ team state. Run idefactory init first.');
  }
  const items = [];
  for (const rel of migrationFileRels()) {
    items.push({
      kind: 'file',
      path: `.factory/${rel}`,
      status: fs.existsSync(factoryPath(project, rel)) ? 'present' : 'add',
    });
  }
  const profilesPath = '.factory/profiles.json';
  const profilesAbs = factoryPath(project, 'profiles.json');
  if (!fs.existsSync(profilesAbs)) {
    items.push({ kind: 'file', path: profilesPath, status: 'add' });
  } else {
    let parsed = null;
    let parseError = null;
    try {
      parsed = JSON.parse(readText(profilesAbs));
    } catch (error) {
      parseError = error;
    }
    if (parseError) {
      items.push({ kind: 'json-key', path: profilesPath, key: null, status: 'skipped', reason: `.factory/profiles.json does not parse: ${parseError.message}` });
    } else if (!isPlainObject(parsed)) {
      items.push({ kind: 'json-key', path: profilesPath, key: null, status: 'skipped', reason: '.factory/profiles.json is not a JSON object' });
    } else {
      for (const [key, value] of Object.entries(shippedProfiles())) {
        items.push({
          kind: 'json-key',
          path: profilesPath,
          key,
          value,
          status: Object.hasOwn(parsed, key) ? 'present' : 'add',
        });
      }
    }
  }
  const configPathDisplay = '.factory/config.json';
  const configKey = 'reflection.share';
  const configAbs = factoryPath(project, 'config.json');
  if (!fs.existsSync(configAbs)) {
    items.push({ kind: 'json-key', path: configPathDisplay, key: configKey, status: 'skipped', reason: '.factory/config.json is absent' });
  } else {
    let parsed = null;
    let parseError = null;
    try {
      parsed = JSON.parse(readText(configAbs));
    } catch (error) {
      parseError = error;
    }
    if (parseError) {
      items.push({ kind: 'json-key', path: configPathDisplay, key: configKey, status: 'skipped', reason: `.factory/config.json does not parse: ${parseError.message}` });
    } else if (!isPlainObject(parsed)) {
      items.push({ kind: 'json-key', path: configPathDisplay, key: configKey, status: 'skipped', reason: '.factory/config.json is not a JSON object' });
    } else if (parsed.reflection !== undefined && !isPlainObject(parsed.reflection)) {
      items.push({ kind: 'json-key', path: configPathDisplay, key: configKey, status: 'skipped', reason: '.factory/config.json reflection is not an object' });
    } else {
      items.push({
        kind: 'json-key',
        path: configPathDisplay,
        key: configKey,
        value: 'undecided',
        status: parsed.reflection && 'share' in parsed.reflection ? 'present' : 'add',
      });
    }
  }
  return { items, legacyTools: readSelection(project) === undefined };
}

function applyMigrationItems(project, plan) {
  const created = [];
  const skipped = skippedOf(plan);
  for (const item of plan.items) {
    if (item.kind !== 'file' || item.status !== 'add') continue;
    const rel = item.path.slice('.factory/'.length);
    const to = factoryPath(project, rel);
    if (writeIfMissing(to, readText(path.join(templatesRoot, 'factory', rel)))) {
      created.push(item.path);
    }
  }
  const jsonAdds = new Map();
  for (const item of plan.items) {
    if (item.kind !== 'json-key' || item.status !== 'add' || !item.key) continue;
    if (!jsonAdds.has(item.path)) jsonAdds.set(item.path, []);
    jsonAdds.get(item.path).push(item);
  }
  for (const [display, group] of jsonAdds) {
    if (display === '.factory/config.json') {
      try {
        if (addUndecidedShareSetting(project)) created.push(`${display}#reflection.share`);
      } catch (error) {
        skipped.push({ path: display, key: 'reflection.share', reason: error.message || String(error) });
      }
      continue;
    }
    const rel = display.slice('.factory/'.length);
    const abs = factoryPath(project, rel);
    let parsed;
    try {
      parsed = JSON.parse(readText(abs));
    } catch (error) {
      skipped.push({ path: display, reason: `${display} does not parse: ${error.message}` });
      continue;
    }
    if (!isPlainObject(parsed)) {
      skipped.push({ path: display, reason: `${display} is not a JSON object` });
      continue;
    }
    let changed = false;
    for (const item of group) {
      if (Object.hasOwn(parsed, item.key)) continue;
      parsed[item.key] = item.value;
      changed = true;
      created.push(`${display}#${item.key}`);
    }
    if (changed) writeText(abs, `${JSON.stringify(parsed, null, 2)}\n`);
  }
  return { created, skipped };
}

function migrationItemLabel(item) {
  return item.key ? `${item.path}#${item.key}` : item.path;
}

export function formatMigrationPlan(plan) {
  const lines = plan.items.map((item) => {
    const label = migrationItemLabel(item);
    if (item.status === 'add') {
      const value = item.kind === 'json-key' && item.value !== undefined ? ` = ${JSON.stringify(item.value)}` : '';
      return `  add ${label}${value}`;
    }
    if (item.status === 'present') return `  present ${label}`;
    return `  skipped ${label}: ${item.reason}`;
  });
  if (plan.legacyTools) {
    lines.push('  note: legacy layout (no tool selection recorded). Record one with: idefactory tools set <tool>... | none');
  }
  return lines;
}

export function formatMigrationResult(migrations) {
  const lines = [];
  for (const entry of migrations.created) lines.push(`  created ${entry}`);
  for (const item of migrations.skipped) {
    const label = item.key ? `${item.path}#${item.key}` : item.path;
    lines.push(`  skipped ${label}: ${item.reason}`);
  }
  return lines;
}

function normalizeText(text) {
  return text.replace(/\r\n/g, '\n').trimEnd();
}

function rosterDriftWarnings(project) {
  const missingRoles = [];
  const differing = [];
  for (const rel of ['team.md', 'routing.md']) {
    const current = factoryPath(project, rel);
    const tpl = path.join(templatesRoot, 'factory', rel);
    if (!fs.existsSync(current)) differing.push(`.factory/${rel}`);
    else if (normalizeText(readText(current)) !== normalizeText(readText(tpl))) differing.push(`.factory/${rel}`);
  }
  for (const role of ROLES) {
    const charterPath = factoryPath(project, 'agents', role, 'charter.md');
    const historyPath = factoryPath(project, 'agents', role, 'history.md');
    if (!fs.existsSync(charterPath) || !fs.existsSync(historyPath)) {
      missingRoles.push(role);
      continue;
    }
    const tplCharter = path.join(templatesRoot, 'factory', 'agents', role, 'charter.md');
    if (normalizeText(readText(charterPath)) !== normalizeText(readText(tplCharter))) {
      differing.push(`.factory/agents/${role}/charter.md`);
    }
  }
  const warnings = [];
  if (missingRoles.length) {
    warnings.push(`Roster is missing role(s): ${missingRoles.join(', ')}. Existing roster files were preserved; run \`idefactory init --force-roster\` to refresh.`);
  }
  if (differing.length) {
    warnings.push(`Roster file(s) differ from current templates: ${differing.join(', ')}. Existing roster files were preserved; run \`idefactory init --force-roster\` to refresh.`);
  }
  return warnings;
}

function writeProductContextTemplates(project) {
  const created = [];
  for (const name of PRODUCT_CONTEXT_FILES) {
    const rel = `product/${name}`;
    const from = path.join(templatesRoot, 'factory', rel);
    const to = factoryPath(project, rel);
    if (writeIfMissing(to, readText(from))) created.push(rel);
  }
  return created;
}

function plannedState(project) {
  const factory = path.join(project, '.factory');
  const missing = [];
  const consider = (rel) => {
    if (!fs.existsSync(factoryPath(project, rel))) missing.push(rel);
  };
  for (const rel of STATE_FILES) consider(rel);
  consider('governance.md');
  consider('stop-rules.md');
  for (const role of ROLES) {
    for (const leaf of ['charter.md', 'history.md']) consider(path.join('agents', role, leaf));
  }
  return missing;
}

function configWithShare(template, share, location) {
  return JSON.stringify({ ...JSON.parse(template), reflection: { share }, state: { location } }, null, 2);
}

function writeState(project, options) {
  const created = [];
  let share = null;
  const factory = path.join(project, '.factory');
  const force = Boolean(options.forceRoster);
  for (const rel of STATE_FILES) {
    const from = path.join(templatesRoot, 'factory', rel);
    const to = factoryPath(project, rel);
    if (rel === 'config.json') {
      const chosen = options.share ?? 'undecided';
      if (writeIfMissing(to, configWithShare(readText(from), chosen, defaultStateLocation(project, options.env || process.env)))) {
        created.push(rel);
        share = chosen;
      }
      continue;
    }
    if (force && (rel === 'team.md' || rel === 'routing.md')) {
      writeText(to, readText(from));
      created.push(rel);
      continue;
    }
    if (writeIfMissing(to, readText(from))) created.push(rel);
  }
  for (const role of ROLES) {
    for (const leaf of ['charter.md', 'history.md']) {
      const rel = path.join('agents', role, leaf);
      const from = path.join(templatesRoot, 'factory', rel);
      const to = path.join(factory, rel);
      if (force && leaf === 'charter.md') {
        writeText(to, readText(from));
        created.push(rel);
        continue;
      }
      if (writeIfMissing(to, readText(from))) created.push(rel);
    }
  }
  writeIfMissing(path.join(factory, 'approvals', '.gitkeep'), '');
  ensureWorkScaffold(project);
  return { created, share };
}

function ensureWorkScaffold(project) {
  const dirs = [workItemsDir(project), factoryPath(project, 'attempts'), factoryPath(project, 'orchestration')];
  for (const dir of dirs) fs.mkdirSync(dir, { recursive: true });
  writeIfMissing(workIndexPath(project), JSON.stringify({ version: 1, items: [] }, null, 2));
  if (stateLocation(project) === 'local') return;
  for (const dir of dirs) writeIfMissing(path.join(dir, '.gitkeep'), '');
}

export function openspecToolsFor(selection) {
  if (selection === undefined) return LEGACY_OPENSPEC_TOOLS;
  if (selection.length === 0) return 'none';
  return selection.map((id) => toolFor(id).openspec).join(',');
}

function ensureOpenspec(project, env, selection) {
  if (fs.existsSync(path.join(project, 'openspec', 'config.yaml'))) return;
  try {
    runOpenspec(project, [
      'init',
      '--tools', openspecToolsFor(selection),
      '--no-copilot-cloud',
      '--no-animation',
    ], env);
  } catch (error) {
    if (error.code === 'NO_OPENSPEC') throw error;
    throw new ClassifiedError('external-tool-failed', error.message || 'openspec init failed');
  }
}
