import { ClassifiedError } from './blocked-error.mjs';
import { layoutFor, loadHistory } from './adapters.mjs';
import { syncAdapters } from './adapter-sync.mjs';
import { retireUnselected } from './retire.mjs';
import { ledger } from './layout.mjs';
import {
  TOOLS,
  readSelection,
  resolveToolIds,
  runtimeTool,
  setRecordedSelection,
  skillCover,
} from './tools.mjs';

export const TOOLS_USAGE = [
  'idefactory tools list [--json] [--path dir]',
  'idefactory tools add <tool>... [--dry-run] [--json] [--path dir]',
  'idefactory tools remove <tool>... [--dry-run] [--json] [--path dir]',
  'idefactory tools set <tool>... | none [--dry-run] [--json] [--path dir]',
].join('\n');

/** Read-only view of the registry, the recorded selection, and the skill directories in use. */
export function toolsStatus(project) {
  const selection = readSelection(project);
  const legacy = selection === undefined;
  return {
    legacy,
    selection: legacy ? null : selection,
    skillDirs: layoutFor(selection).skillDirs,
    runtime: runtimeTool(),
    tools: TOOLS.map((tool) => ({
      id: tool.id,
      aliases: tool.aliases,
      openspec: tool.openspec,
      skillsRead: tool.skillsRead,
      commands: tool.commands,
      rules: tool.rules,
      agent: tool.agent,
      instructions: tool.instructions,
      selected: legacy ? null : selection.includes(tool.id),
    })),
  };
}

function nextSelection(action, before, ids) {
  if (action === 'set') return [...new Set(ids)];
  const current = before || [];
  if (action === 'add') return [...new Set([...current, ...ids])];
  if (action === 'remove') return current.filter((id) => !ids.includes(id));
  throw new ClassifiedError('invalid-usage', `unknown tools action: ${action}`);
}

/**
 * Change the recorded selection, then write the files it implies and retire the ones it no
 * longer renders. With `dryRun` nothing is written.
 * @param {string} project
 * @param {{ action: 'add'|'remove'|'set', tools?: string[], dryRun?: boolean }} options
 */
export function changeSelection(project, { action, tools = [], dryRun = false }) {
  const before = readSelection(project);
  const ids = resolveToolIds(tools.filter((value) => value !== 'none'));
  if (before === undefined && action !== 'set') {
    throw new ClassifiedError('tool-selection-required',
      'This project has no recorded tool selection (legacy layout). Record one with: idefactory tools set <tool>... | none',
    );
  }
  if (action !== 'set' && ids.length === 0) throw new ClassifiedError('invalid-usage', `tools ${action} needs at least one tool id.`);
  const after = nextSelection(action, before, ids);
  const notes = [];
  if (action === 'remove') {
    const absent = ids.filter((id) => !(before || []).includes(id));
    if (absent.length) notes.push(`not selected, nothing to remove: ${absent.join(', ')}`);
  }
  if (action === 'add') {
    const present = ids.filter((id) => (before || []).includes(id));
    if (present.length) notes.push(`already selected: ${present.join(', ')}`);
  }

  if (dryRun) {
    const sync = syncAdapters(project, { command: 'tools', dryRun: true, selection: after });
    const retired = retireUnselected(project, { selection: after, dryRun: true, history: loadHistory() });
    return { before: before ?? null, after, dryRun, sync: sync.report, retired, notes, skillDirs: skillCover(after) };
  }

  setRecordedSelection(project, after);
  const sync = syncAdapters(project, { command: 'tools', selection: after });
  const retired = retireUnselected(project, { selection: after });
  const retiredPaths = new Set([...retired.removed, ...retired.sectionRemoved]);
  sync.report.orphans = sync.report.orphans.filter((orphan) => !retiredPaths.has(orphan.path));
  sync.report.summary.orphan = sync.report.orphans.length;
  ledger(project, 'tools', { action, before: before ?? null, after, retired: retired.removed });
  return { before: before ?? null, after, dryRun, sync: sync.report, retired, notes, skillDirs: skillCover(after) };
}
