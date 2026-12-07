import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';

/**
 * One row per supported tool. `skillsRead` is ordered, preferred first. `owns` names the
 * generated files a selected tool needs; a file or section shared by several tools is listed
 * under each of them. `host` lists environment variables that identify the tool at runtime.
 */
export const TOOLS = Object.freeze([
  {
    id: 'grok-build',
    aliases: ['cursor'],
    openspec: 'cursor',
    skillsRead: ['.agents/skills', '.cursor/skills'],
    host: ['CURSOR_AGENT'],
    commands: '.cursor/commands',
    rules: ['.cursor/rules/factory.mdc'],
    agent: null,
    instructions: ['AGENTS.md'],
  },
  {
    id: 'copilot',
    aliases: [],
    openspec: 'github-copilot',
    skillsRead: ['.agents/skills', '.github/skills'],
    host: [],
    commands: null,
    rules: [],
    agent: '.github/agents/factory.agent.md',
    instructions: ['AGENTS.md', '.github/copilot-instructions.md'],
  },
  {
    id: 'claude',
    aliases: [],
    openspec: 'claude',
    skillsRead: ['.claude/skills'],
    host: [],
    commands: '.claude/commands',
    rules: [],
    agent: null,
    instructions: ['CLAUDE.md'],
  },
  {
    id: 'cline',
    aliases: [],
    openspec: 'cline',
    skillsRead: ['.cline/skills'],
    host: [],
    commands: '.cline/workflows',
    rules: ['.cline/rules/factory.md'],
    agent: null,
    instructions: ['AGENTS.md'],
  },
]);

export const TOOL_IDS = TOOLS.map((tool) => tool.id);

/** The neutral core writes skills here and nothing tool-specific. */
export const NEUTRAL_SKILL_DIR = '.agents/skills';

export function toolFor(id) {
  return TOOLS.find((tool) => tool.id === id || tool.aliases.includes(id)) || null;
}

/** Resolve a list of ids or aliases to canonical ids, in order, without duplicates. */
export function resolveToolIds(values) {
  const out = [];
  const unknown = [];
  for (const raw of values) {
    const value = String(raw).trim();
    if (value === '') continue;
    const tool = toolFor(value);
    if (!tool) {
      unknown.push(value);
      continue;
    }
    if (!out.includes(tool.id)) out.push(tool.id);
  }
  if (unknown.length) {
    throw new ClassifiedError('invalid-usage', `unknown tool id: ${unknown.join(', ')}. Valid ids: ${TOOL_IDS.join(', ')} (cursor is an alias of grok-build).`);
  }
  return out;
}

export function parseToolList(text) {
  const value = String(text || '').trim();
  if (value === 'none') return [];
  return resolveToolIds(value.split(','));
}

/**
 * The smallest set of skill directories such that every selected tool reads at least one. A
 * directory read by more tools is taken first; a tie goes to `.agents/skills`.
 */
export function skillCover(ids) {
  const selected = ids.map((id) => toolFor(id)).filter(Boolean);
  if (selected.length === 0) return [NEUTRAL_SKILL_DIR];
  const uncovered = new Set(selected.map((tool) => tool.id));
  const candidates = [...new Set(selected.flatMap((tool) => tool.skillsRead))];
  const chosen = [];
  while (uncovered.size > 0) {
    let best = null;
    let bestCount = -1;
    for (const dir of candidates) {
      if (chosen.includes(dir)) continue;
      const count = selected.filter((tool) => uncovered.has(tool.id) && tool.skillsRead.includes(dir)).length;
      if (count === 0) continue;
      const preferred = dir === NEUTRAL_SKILL_DIR;
      const beats = count > bestCount || (count === bestCount && preferred && best !== NEUTRAL_SKILL_DIR);
      if (beats) {
        best = dir;
        bestCount = count;
      }
    }
    if (best === null) break;
    chosen.push(best);
    for (const tool of selected) {
      if (tool.skillsRead.includes(best)) uncovered.delete(tool.id);
    }
  }
  return chosen.sort((a, b) => (a === NEUTRAL_SKILL_DIR ? -1 : b === NEUTRAL_SKILL_DIR ? 1 : a.localeCompare(b)));
}

/** Tools a runtime environment identifies, in registry order. */
export function hostTool(env = process.env) {
  for (const tool of TOOLS) {
    if (tool.host.some((name) => env[name] === '1')) return tool.id;
  }
  return null;
}

/**
 * The tool that runs this session: IDEFACTORY_TOOL when valid, else the detected host, else
 * `unknown`. The label is for reporting only.
 */
export function runtimeTool(env = process.env) {
  const value = env.IDEFACTORY_TOOL;
  if (value !== undefined && value !== '') {
    const tool = toolFor(String(value).trim());
    if (tool) return { label: tool.id, source: 'override', invalid: null };
    return { label: 'unknown', source: 'invalid-override', invalid: String(value) };
  }
  const detected = hostTool(env);
  if (detected) return { label: detected, source: 'host', invalid: null };
  return { label: 'unknown', source: 'none', invalid: null };
}

/**
 * The selection a command should install: the flag, then IDEFACTORY_TOOLS, then an interactive
 * answer, then the detected host, then the neutral core (an empty list).
 */
export function resolveSelection({
  flag,
  env = process.env,
  interactive = false,
  ask = null,
} = {}) {
  if (flag !== undefined && flag !== null) {
    return { tools: parseToolList(flag), source: 'flag' };
  }
  if (env.IDEFACTORY_TOOLS !== undefined && env.IDEFACTORY_TOOLS !== '') {
    return { tools: parseToolList(env.IDEFACTORY_TOOLS), source: 'environment' };
  }
  if (interactive && ask) {
    return { tools: resolveToolIds(ask()), source: 'interactive' };
  }
  const host = hostTool(env);
  if (host) return { tools: [host], source: 'host' };
  return { tools: [], source: 'neutral-core' };
}

function configPath(project) {
  return path.join(project, '.factory', 'config.json');
}

function readConfigObject(project) {
  const file = configPath(project);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** The recorded selection, or undefined for a legacy project with no `tools` array. */
export function readSelection(project) {
  let config;
  try {
    config = readConfigObject(project);
  } catch {
    return undefined;
  }
  if (!config || !Array.isArray(config.tools)) return undefined;
  return resolveToolIds(config.tools.filter((value) => typeof value === 'string'));
}

function writeConfigObject(project, config) {
  fs.mkdirSync(path.dirname(configPath(project)), { recursive: true });
  fs.writeFileSync(configPath(project), `${JSON.stringify(config, null, 2)}\n`);
}

/** Record a selection only when none is recorded yet. Returns whether it wrote. */
export function recordSelectionIfAbsent(project, ids) {
  const config = readConfigObject(project);
  if (!config || Array.isArray(config.tools)) return false;
  writeConfigObject(project, { ...config, tools: ids });
  return true;
}

/** Replace the recorded selection. */
export function setRecordedSelection(project, ids) {
  const config = readConfigObject(project);
  if (!config) throw new ClassifiedError('factory-not-initialized', 'No .factory/config.json. Run idefactory init first.');
  writeConfigObject(project, { ...config, tools: ids });
}
