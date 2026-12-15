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
import { writeShareSetting } from './reflection-consent.mjs';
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
  const sync = syncAdapters(project, { command: 'upgrade', ...syncOptions(options), dryRun: Boolean(options.dryRun) });
  const rosterWarnings = rosterDriftWarnings(project);
  if (options.dryRun) return { sync, reflection: null, rosterWarnings };
  const productCreated = writeProductContextTemplates(project);
  if (options.share === 'on' || options.share === 'off') writeShareSetting(project, options.share);
  ledger(project, 'upgrade', { adapters: sync.report.summary, ...(productCreated.length ? { productContextCreated: productCreated } : {}) });
  return { sync, reflection: options.share === 'on' || options.share === 'off' ? { share: options.share } : null, rosterWarnings };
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
