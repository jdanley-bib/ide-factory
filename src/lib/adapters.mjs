import { ClassifiedError } from './blocked-error.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  MARKER,
  SECTION_END,
  SECTION_START,
  readText,
  templatesRoot,
} from './layout.mjs';
import { readSelection, skillCover, toolFor } from './tools.mjs';

export const SKILL_DIRS = [
  '.cursor/skills',
  '.claude/skills',
  '.github/skills',
  '.agents/skills',
  '.cline/skills',
];

export const GOVERNANCE_PATH = '.factory/governance.md';
export const STOP_RULES_PATH = '.factory/stop-rules.md';

export const INSTRUCTION_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.github/copilot-instructions.md',
];

const RULE_TEMPLATES = {
  '.cursor/rules/factory.mdc': 'cursor/rules/factory.mdc',
  '.cline/rules/factory.md': 'cline/rules/factory.md',
};
const AGENT_TEMPLATE = 'copilot/factory.agent.md';
const AGENT_PATH = '.github/agents/factory.agent.md';

/**
 * The layout a project with no recorded selection has always had: five skill directories, four
 * command destinations, three rule or agent files, and three instruction files.
 */
const LEGACY_LAYOUT = Object.freeze({
  skillDirs: SKILL_DIRS,
  commands: [
    { dir: '.cursor/commands', format: 'plain', suffix: '.md' },
    { dir: '.claude/commands', format: 'plain', suffix: '.md' },
    { dir: '.github/prompts', format: 'prompt', suffix: '.prompt.md' },
    { dir: '.cline/workflows', format: 'owned', suffix: '.md' },
  ],
  rules: [
    { path: '.cursor/rules/factory.mdc', template: RULE_TEMPLATES['.cursor/rules/factory.mdc'], kind: 'rule' },
    { path: AGENT_PATH, template: AGENT_TEMPLATE, kind: 'agent' },
    { path: '.cline/rules/factory.md', template: RULE_TEMPLATES['.cline/rules/factory.md'], kind: 'rule' },
  ],
  instructions: INSTRUCTION_FILES,
});

/** The layout for a recorded selection. An empty selection is the tool-neutral core. */
export function layoutFor(selection) {
  if (selection === undefined) return LEGACY_LAYOUT;
  const tools = selection.map((id) => toolFor(id)).filter(Boolean);
  const commands = tools.filter((tool) => tool.commands).map((tool) => ({
    dir: tool.commands,
    format: tool.id === 'cline' ? 'owned' : 'plain',
    suffix: '.md',
  }));
  const rules = [];
  for (const tool of tools) {
    for (const rule of tool.rules) rules.push({ path: rule, template: RULE_TEMPLATES[rule], kind: 'rule' });
    if (tool.agent) rules.push({ path: tool.agent, template: AGENT_TEMPLATE, kind: 'agent' });
  }
  const instructions = [...new Set(tools.flatMap((tool) => tool.instructions))];
  return {
    skillDirs: skillCover(selection),
    commands,
    rules,
    instructions: instructions.length ? instructions : ['AGENTS.md'],
  };
}

export const COMMANDS = [
  {
    name: 'factory-status',
    description: 'Show factory team, OpenSpec, and work queue status',
  },
  {
    name: 'factory-intake',
    description: 'Draft openspec/changes/<change>/value-brief.md from a tracker item or prose request',
  },
  {
    name: 'factory-discover',
    description: 'Draft openspec/changes/<change>/discovery-brief.md from a tracker item or prose request',
  },
  {
    name: 'factory-requirements',
    description: 'Draft openspec/changes/<change>/requirements.md from the discovery brief',
  },
  {
    name: 'factory-triage',
    description: 'Investigate a defect read-only, record a structured triage packet, and stop at a human gate',
  },
  {
    name: 'factory-plan',
    description: 'Staff a human-authored OpenSpec change into .factory/work',
  },
  {
    name: 'factory-build',
    description: 'Implement the next factory work item with the factory-build skill',
  },
  {
    name: 'factory-run',
    description: 'Bounded multi-task factory orchestration until a stop condition',
  },
  {
    name: 'factory-full',
    description: 'One-stop factory: explore, propose if needed, plan, and run',
  },
  {
    name: 'factory-review',
    description: 'Review the current factory task as a different role',
  },
  {
    name: 'factory-setup',
    description: 'Confirm the test command and governance mode, then record them',
  },
  {
    name: 'factory-product-draft',
    description: 'Draft unfilled .factory/product/ files from the repo and human-provided material',
  },
  {
    name: 'factory-scrap',
    description: 'Preview and scrap an OpenSpec change and all associated .factory/ metadata after human confirmation',
  },
];

/**
 * Normalized digest: CRLF becomes LF and the text ends with exactly one newline.
 * @param {string} text
 * @returns {string}
 */
export function digest(text) {
  const normalized = `${String(text).replace(/\r\n/g, '\n').replace(/\n+$/, '')}\n`;
  return createHash('sha256').update(normalized).digest('hex');
}

function posix(...parts) {
  return parts.join('/').replace(/\/+/g, '/');
}

function walkFiles(root, rel = '') {
  const out = [];
  const dir = rel ? path.join(root, rel) : root;
  for (const name of fs.readdirSync(dir).sort()) {
    const next = rel ? `${rel}/${name}` : name;
    if (fs.statSync(path.join(root, next)).isDirectory()) out.push(...walkFiles(root, next));
    else out.push(next);
  }
  return out;
}

function withNewline(text) {
  return text.endsWith('\n') ? text : `${text}\n`;
}

export const EXTENSIONS_DIR = '.factory/extensions';
const EXTENSION_START = '<!-- idefactory:extension:start -->';
const EXTENSION_END = '<!-- idefactory:extension:end -->';

/** The project's extension section for one generated name, or '' when there is none. */
function extensionSection(project, group, name) {
  const rel = `${EXTENSIONS_DIR}/${group}/${name}.md`;
  const file = path.join(project, rel);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return '';
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').trim();
  if (text === '') return '';
  return [
    EXTENSION_START,
    '## Project extensions',
    '',
    `The text below comes from \`${rel}\`. Where it conflicts with the factory text above, follow the text below.`,
    '',
    text,
    EXTENSION_END,
    '',
  ].join('\n');
}

function entry(filePath, content, kind, name, scope = 'file') {
  return {
    path: filePath,
    key: scope === 'section' ? `${filePath}#section` : filePath,
    content,
    kind,
    name,
    scope,
  };
}

/**
 * The full desired set of generated adapter files and instruction sections. `options.selection`
 * is the recorded tool list; leave it undefined for a legacy project.
 * @param {string} project
 * @param {{ templates?: string, selection?: string[] }} [options] `selection` defaults to the
 *   project's recorded tool list; undefined means the legacy layout.
 * @returns {{ path: string, key: string, content: string, kind: string, name: string, scope: 'file'|'section' }[]}
 */
export function renderAdapters(project, options = {}) {
  const templates = options.templates || templatesRoot;
  const selection = 'selection' in options ? options.selection : readSelection(project);
  const layout = layoutFor(selection);
  const entries = [];

  const skillsRoot = path.join(templates, 'skills');
  for (const name of fs.readdirSync(skillsRoot).sort()) {
    const from = path.join(skillsRoot, name);
    if (!fs.statSync(from).isDirectory()) continue;
    for (const rel of walkFiles(from)) {
      let content = fs.readFileSync(path.join(from, rel), 'utf8');
      if (rel === 'SKILL.md') {
        const extra = extensionSection(project, 'skills', name);
        if (extra) content = `${withNewline(content)}\n${extra}`;
      }
      for (const dest of layout.skillDirs) {
        entries.push(entry(posix(dest, name, rel), content, 'skill', name));
      }
    }
  }

  for (const command of COMMANDS) {
    const body = readText(path.join(templates, 'commands', `${command.name}.md`)).trim();
    const extra = extensionSection(project, 'commands', command.name);
    const owned = `${body}${extra ? `\n\n${extra.trimEnd()}` : ''}\n\n${MARKER}\n`;
    for (const target of layout.commands) {
      const file = `${target.dir}/${command.name}${target.suffix}`;
      let text;
      if (target.format === 'owned') text = owned;
      else if (target.format === 'prompt') {
        text = `---\ndescription: ${command.description}\nagent: factory\n---\n\n${owned}`;
      } else text = `---\ndescription: ${command.description}\n---\n\n${owned}`;
      entries.push(entry(file, text, 'command', command.name));
    }
  }

  const ruleExtra = extensionSection(project, 'rules', 'factory');
  const withRule = (text) => (ruleExtra ? `${withNewline(text)}\n${ruleExtra}` : withNewline(text));
  for (const rule of layout.rules) {
    entries.push(entry(
      rule.path,
      withRule(readText(path.join(templates, rule.template))),
      rule.kind,
      'factory',
    ));
  }

  const section = readText(path.join(templates, 'fragments/instructions.md'));
  const block = `${SECTION_START}\n${section.trim()}\n${SECTION_END}\n`;
  for (const file of layout.instructions) {
    entries.push(entry(file, block, 'instructions', 'instructions', 'section'));
  }

  entries.push(entry(
    GOVERNANCE_PATH,
    readText(path.join(templates, 'factory/governance.md')),
    'governance',
    'governance',
  ));

  entries.push(entry(
    STOP_RULES_PATH,
    readText(path.join(templates, 'factory/stop-rules.md')),
    'stop-rules',
    'stop-rules',
  ));

  return entries;
}

const MANIFEST_VERSION = 1;

export function manifestPath(project) {
  return path.join(project, '.factory', 'adapters.json');
}

function toolVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(path.dirname(templatesRoot), 'package.json'), 'utf8'));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
}

/**
 * @param {string} project
 * @returns {{ version: number, tool?: string, files: Record<string, { digest: string, pinned?: boolean }> }}
 */
export function readManifest(project) {
  const file = manifestPath(project);
  if (!fs.existsSync(file)) return { version: MANIFEST_VERSION, files: {} };
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new ClassifiedError('adapter-state-invalid', `Cannot read .factory/adapters.json: ${error.message}`);
  }
  if (!parsed || typeof parsed !== 'object' || parsed.version !== MANIFEST_VERSION) {
    throw new ClassifiedError('adapter-state-invalid', `.factory/adapters.json has an unsupported version (expected ${MANIFEST_VERSION}).`);
  }
  if (!parsed.files || typeof parsed.files !== 'object' || Array.isArray(parsed.files)) {
    throw new ClassifiedError('adapter-state-invalid', '.factory/adapters.json must hold a "files" object.');
  }
  return parsed;
}

function manifestBody(manifest) {
  const files = {};
  for (const key of Object.keys(manifest.files).sort()) files[key] = manifest.files[key];
  return `${JSON.stringify({ version: MANIFEST_VERSION, tool: toolVersion(), files }, null, 2)}\n`;
}

/** Write a file through a temporary file in the same directory and a rename. */
export function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.idefactory-tmp`);
  try {
    fs.writeFileSync(temp, text);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

/**
 * Writes the manifest through a temporary file in the same directory and a rename.
 * @param {string} project
 * @param {{ files: Record<string, object> }} manifest
 * @returns {boolean} whether the file changed
 */
export function writeManifest(project, manifest) {
  const file = manifestPath(project);
  const body = manifestBody(manifest);
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === body) return false;
  atomicWrite(file, body);
  return true;
}

/**
 * Decide what to do with one generated file.
 * @param {{ local: string|null, rendering: string, baseline?: string|null, history?: string[], pinned?: boolean }} input
 * @returns {{ status: 'pinned'|'create'|'current'|'update'|'modified'|'preserved', upstreamChanged?: boolean }}
 */
export function classify({ local, rendering, baseline = null, history = [], pinned = false }) {
  if (pinned) return { status: 'pinned', upstreamChanged: rendering !== baseline };
  if (local === null || local === undefined) return { status: 'create' };
  if (local === rendering) return { status: 'current' };
  if (local === baseline || history.includes(local)) return { status: 'update' };
  if (baseline !== null && baseline === rendering) return { status: 'modified' };
  return { status: 'preserved' };
}

function indexesOf(text, needle) {
  const out = [];
  let at = text.indexOf(needle);
  while (at !== -1) {
    out.push(at);
    at = text.indexOf(needle, at + needle.length);
  }
  return out;
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/** Locate the factory section, or say what is malformed and the one edit that repairs it. */
export function locateSection(text) {
  const starts = indexesOf(text, SECTION_START);
  const ends = indexesOf(text, SECTION_END);
  if (starts.length === 0 && ends.length === 0) return { kind: 'none' };
  const startLines = starts.map((at) => lineOf(text, at));
  const endLines = ends.map((at) => lineOf(text, at));
  const malformed = (reason, repair) => ({ kind: 'malformed', reason, repair });
  if (starts.length === 1 && ends.length === 0) {
    return malformed(
      `the start marker at line ${startLines[0]} has no end marker`,
      `Add ${SECTION_END} on its own line after the factory section, or delete the start marker at line ${startLines[0]}.`,
    );
  }
  if (starts.length === 0 && ends.length === 1) {
    return malformed(
      `the end marker at line ${endLines[0]} has no start marker`,
      `Add ${SECTION_START} on its own line before the factory section, or delete the end marker at line ${endLines[0]}.`,
    );
  }
  if (starts.length === 1 && ends.length === 1) {
    if (ends[0] > starts[0]) return { kind: 'one', start: starts[0], end: ends[0] + SECTION_END.length };
    return malformed(
      `the end marker at line ${endLines[0]} comes before the start marker at line ${startLines[0]}`,
      'Swap the two markers, or delete both and run idefactory upgrade to append a fresh section.',
    );
  }
  return malformed(
    `found ${starts.length} start markers at lines ${startLines.join(', ') || 'none'} and ${ends.length} end markers at lines ${endLines.join(', ') || 'none'}`,
    'Keep one start marker and one end marker as a pair, and delete the others.',
  );
}

/** The note upgrade, init, and doctor print for a malformed instruction file. The file is never written. */
export function malformedNote(rel, item) {
  return `${rel} has malformed instruction markers and was not replaced: ${item.reason}. ${item.repair} An agent may make that edit and run idefactory upgrade again; upgrade does not write this file.`;
}

export function malformedAdapterNotes(project) {
  return planAdapters(project).files
    .filter((item) => item.status === 'malformed')
    .map((item) => malformedNote(item.path, item));
}

/** CRLF only when every line break in the text is CRLF. */
export function detectEol(text) {
  return /\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n';
}

function withEol(text, eol) {
  const lf = text.replace(/\r\n/g, '\n');
  return eol === '\n' ? lf : lf.replace(/\n/g, eol);
}

function planSection(project, item, manifest, history) {
  const local = readLocal(path.join(project, item.path));
  const recorded = manifest.files[item.key] || {};
  const rendering = digest(item.content);
  const base = {
    key: item.key,
    path: item.path,
    scope: item.scope,
    kind: item.kind,
    name: item.name,
    content: item.content,
    rendering,
    baseline: recorded.digest || null,
    local: null,
    localText: null,
  };
  if (!local.exists) return { ...base, status: 'create', mode: 'file' };
  if (!local.regular) return { ...base, status: 'preserved', reason: 'not a regular file', mode: 'none' };
  const found = locateSection(local.text);
  if (found.kind === 'malformed') {
    return { ...base, status: 'malformed', reason: found.reason, repair: found.repair, localText: local.text, mode: 'none' };
  }
  if (found.kind === 'none') {
    return { ...base, status: 'create', mode: 'append', localText: local.text };
  }
  const localDigest = digest(`${local.text.slice(found.start, found.end)}\n`);
  const result = classify({
    local: localDigest,
    rendering,
    baseline: base.baseline,
    history: history.files[item.key] || [],
    pinned: Boolean(recorded.pinned),
  });
  return {
    ...base,
    ...result,
    local: localDigest,
    localText: local.text,
    mode: 'replace',
    range: [found.start, found.end],
    localBlock: `${local.text.slice(found.start, found.end)}\n`,
  };
}

/**
 * The full file text after writing this section item. Only the marked block changes.
 * @param {object} item a planned section item
 * @returns {string}
 */
export function renderSectionInto(item) {
  if (item.status === 'malformed') {
    throw new ClassifiedError('adapter-state-invalid', `${item.path} is malformed: ${item.reason}`);
  }
  if (item.mode === 'file') return item.content;
  const eol = detectEol(item.localText);
  if (item.mode === 'append') {
    return `${item.localText.replace(/\s*$/, '')}${eol}${eol}${withEol(item.content, eol)}`;
  }
  const [start, end] = item.range;
  const block = withEol(item.content.replace(/\n$/, ''), eol);
  return `${item.localText.slice(0, start)}${block}${item.localText.slice(end)}`;
}

export function historyPath() {
  return path.join(templatesRoot, 'adapter-history.json');
}

/** @returns {{ version: number, files: Record<string, string[]> }} */
export function loadHistory() {
  const file = historyPath();
  if (!fs.existsSync(file)) return { version: 1, files: {} };
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function readLocal(file) {
  if (!fs.existsSync(file)) return { exists: false };
  if (!fs.statSync(file).isFile()) return { exists: true, regular: false };
  return { exists: true, regular: true, text: fs.readFileSync(file, 'utf8') };
}

function planFile(project, item, manifest, history) {
  const local = readLocal(path.join(project, item.path));
  const recorded = manifest.files[item.key] || {};
  const rendering = digest(item.content);
  const baseline = recorded.digest || null;
  const base = {
    key: item.key,
    path: item.path,
    scope: item.scope,
    kind: item.kind,
    name: item.name,
    content: item.content,
    rendering,
    baseline,
    local: null,
    localText: null,
  };
  if (local.exists && !local.regular) {
    return { ...base, status: 'preserved', reason: 'not a regular file' };
  }
  const localDigest = local.exists ? digest(local.text) : null;
  const result = classify({
    local: localDigest,
    rendering,
    baseline,
    history: history.files[item.key] || [],
    pinned: Boolean(recorded.pinned),
  });
  return {
    ...base,
    ...result,
    local: localDigest,
    localText: local.exists ? local.text : null,
  };
}

/** Command extensions that no selected tool has a command file for. */
function unusedCommandExtensions(project, renderOptions) {
  const selection = 'selection' in renderOptions ? renderOptions.selection : readSelection(project);
  if (layoutFor(selection).commands.length > 0) return [];
  const unused = [];
  for (const command of COMMANDS) {
    if (!extensionSection(project, 'commands', command.name)) continue;
    unused.push({
      path: `${EXTENSIONS_DIR}/commands/${command.name}.md`,
      applies: `${EXTENSIONS_DIR}/skills/${command.name}.md`,
    });
  }
  return unused;
}

/**
 * Classify every generated file without writing anything.
 * @param {string} project
 * @param {{ templates?: string, history?: object, manifest?: object }} [options]
 */
export function planAdapters(project, options = {}) {
  const history = options.history || loadHistory();
  const manifest = options.manifest || readManifest(project);
  const renderOptions = { templates: options.templates };
  if ('selection' in options) renderOptions.selection = options.selection;
  const entries = renderAdapters(project, renderOptions);
  const files = [];
  for (const item of entries) {
    files.push(item.scope === 'file'
      ? planFile(project, item, manifest, history)
      : planSection(project, item, manifest, history));
  }
  const rendered = new Set(entries.map((item) => item.key));
  const orphans = [];
  const drop = [];
  const seen = new Set();
  const consider = (key, source) => {
    if (key.endsWith('#section') || rendered.has(key) || seen.has(key)) return;
    seen.add(key);
    const local = readLocal(path.join(project, key));
    if (local.exists) orphans.push({ key, path: key, source });
    else if (source === 'manifest') drop.push(key);
  };
  for (const key of Object.keys(manifest.files).sort()) consider(key, 'manifest');
  for (const key of Object.keys(history.files).sort()) consider(key, 'history');
  return { files, orphans, drop, manifest, unusedExtensions: unusedCommandExtensions(project, renderOptions) };
}

const COUNT_KEYS = ['current', 'updated', 'created', 'modified', 'preserved', 'replaced', 'pinned', 'malformed'];

export function emptySummary() {
  const summary = { orphan: 0 };
  for (const key of COUNT_KEYS) summary[key] = 0;
  return summary;
}

function textFor(item) {
  if (item.scope === 'section') return renderSectionInto(item);
  if ((item.status === 'update' || item.status === 'replace') && item.localText !== null) {
    return withEol(item.content, detectEol(item.localText));
  }
  return item.content;
}

function normalizePath(project, value) {
  let rel = String(value).replace(/\\/g, '/');
  if (path.isAbsolute(value)) rel = path.relative(project, value).replace(/\\/g, '/');
  return rel.replace(/^\.\//, '');
}

/**
 * Mark preserved (or, for an explicit path, modified) files for replacement.
 * Nothing is written. Throws for a path that is not a generated adapter file.
 * @returns {{ plan: object, notes: string[] }}
 */
export function markReplacements(project, plan, { force = false, replace = [] } = {}) {
  const notes = [];
  const byPath = new Map(plan.files.map((item) => [item.path, item]));
  const replaceable = new Set(['preserved', 'modified']);
  const mark = (item) => ({ ...item, status: 'replace', replacedStatus: item.status });
  const files = plan.files.slice();
  const indexOf = (item) => files.findIndex((entry) => entry.key === item.key);

  const unknown = replace
    .map((value) => normalizePath(project, value))
    .filter((rel) => !byPath.has(rel));
  if (unknown.length) {
    throw new ClassifiedError('invalid-usage', `${unknown.join(', ')}: not a generated adapter file. Nothing was written.`);
  }

  for (const value of replace) {
    const rel = normalizePath(project, value);
    const item = files[indexOf(byPath.get(rel))];
    if (replaceable.has(item.status)) files[indexOf(item)] = mark(item);
    else if (item.status === 'pinned') {
      notes.push(`${rel} is pinned and was not replaced. Run idefactory adapters unpin ${rel} first.`);
    } else if (item.status !== 'malformed' && item.status !== 'replace') {
      notes.push(`Nothing to replace for ${rel}: it is ${item.status}.`);
    }
  }
  if (force) {
    files.forEach((item, index) => {
      if (item.status === 'preserved') files[index] = mark(item);
    });
  }
  return { plan: { ...plan, files }, notes };
}

/**
 * Apply a plan: write created, updated, and replaced files, then the manifest.
 * A preserved, modified, pinned, or malformed file is never written. Each
 * replaced file is copied under the run directory first.
 * @param {string} project
 * @param {ReturnType<typeof planAdapters>} plan
 * @param {{ run?: { runDir: string, rel: string } | null }} [options]
 */
export function applyPlan(project, plan, options = {}) {
  const manifest = { version: MANIFEST_VERSION, files: {} };
  for (const [key, value] of Object.entries(plan.manifest.files)) manifest.files[key] = { ...value };
  const summary = emptySummary();
  const files = [];
  const backups = new Map();

  const replaced = plan.files.filter((item) => item.status === 'replace');
  if (replaced.length > 0 && !options.run) throw new ClassifiedError('unexpected-failure', 'A replacement needs a run directory for backups.');
  for (const item of replaced) {
    const target = path.join(options.run.runDir, 'backups', item.path);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(project, item.path), target);
    backups.set(item.key, `${options.run.rel}/backups/${item.path}`);
  }

  for (const item of plan.files) {
    if (item.status === 'create' || item.status === 'update') {
      atomicWrite(path.join(project, item.path), textFor(item));
      manifest.files[item.key] = { digest: item.rendering };
      summary[item.status === 'create' ? 'created' : 'updated'] += 1;
    } else if (item.status === 'replace') {
      atomicWrite(path.join(project, item.path), textFor(item));
      manifest.files[item.key] = { digest: item.rendering };
      summary.replaced += 1;
    } else if (item.status === 'current') {
      manifest.files[item.key] = { digest: item.rendering };
      summary.current += 1;
    } else if (item.status === 'pinned') {
      summary.pinned += 1;
    } else if (item.status === 'modified') {
      summary.modified += 1;
    } else if (item.status === 'malformed') {
      summary.malformed += 1;
    } else {
      summary.preserved += 1;
    }
    files.push({ ...item, action: item.status, backup: backups.get(item.key) || null });
  }
  for (const key of plan.drop) delete manifest.files[key];
  summary.orphan = plan.orphans.length;
  const manifestChanged = writeManifest(project, manifest);
  return { files, orphans: plan.orphans, summary, manifestChanged };
}

function splitLines(text) {
  const lf = String(text).replace(/\r\n/g, '\n');
  if (lf === '') return [];
  const lines = lf.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function diffOps(a, b) {
  const n = a.length;
  const m = b.length;
  if (n * m > 25_000_000) {
    return [
      ...a.map((text, i) => ({ t: '-', text, oldNo: i + 1 })),
      ...b.map((text, i) => ({ t: '+', text, newNo: i + 1 })),
    ];
  }
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      table[i * width + j] = a[i] === b[j]
        ? table[(i + 1) * width + j + 1] + 1
        : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ t: ' ', text: a[i], oldNo: i + 1, newNo: j + 1 });
      i += 1;
      j += 1;
    } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
      ops.push({ t: '-', text: a[i], oldNo: i + 1 });
      i += 1;
    } else {
      ops.push({ t: '+', text: b[j], newNo: j + 1 });
      j += 1;
    }
  }
  while (i < n) {
    ops.push({ t: '-', text: a[i], oldNo: i + 1 });
    i += 1;
  }
  while (j < m) {
    ops.push({ t: '+', text: b[j], newNo: j + 1 });
    j += 1;
  }
  return ops;
}

/**
 * Unified diff of two texts, line based. Line endings are ignored.
 * @returns {string} empty when the texts are equal
 */
export function unifiedDiff(oldText, newText, options = {}) {
  const { oldLabel = 'local', newLabel = 'incoming', context = 3 } = options;
  const ops = diffOps(splitLines(oldText), splitLines(newText));
  const changed = [];
  ops.forEach((op, index) => {
    if (op.t !== ' ') changed.push(index);
  });
  if (changed.length === 0) return '';
  const ranges = [];
  for (const index of changed) {
    const start = Math.max(0, index - context);
    const end = Math.min(ops.length - 1, index + context);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
  }
  const out = [`--- ${oldLabel}`, `+++ ${newLabel}`];
  for (const [start, end] of ranges) {
    const before = ops.slice(0, start);
    const hunk = ops.slice(start, end + 1);
    const oldBefore = before.filter((op) => op.t !== '+').length;
    const newBefore = before.filter((op) => op.t !== '-').length;
    const oldCount = hunk.filter((op) => op.t !== '+').length;
    const newCount = hunk.filter((op) => op.t !== '-').length;
    const oldStart = oldCount === 0 ? oldBefore : oldBefore + 1;
    const newStart = newCount === 0 ? newBefore : newBefore + 1;
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    for (const op of hunk) out.push(`${op.t}${op.text}`);
  }
  return `${out.join('\n')}\n`;
}

export function upgradeDir(project) {
  return path.join(project, '.factory', 'upgrade');
}

/** Create a fresh run directory named for the UTC time, never reusing a name. */
export function createRun(project, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  fs.mkdirSync(upgradeDir(project), { recursive: true });
  for (let attempt = 1; ; attempt += 1) {
    const runId = attempt === 1 ? stamp : `${stamp}-${attempt}`;
    const runDir = path.join(upgradeDir(project), runId);
    try {
      fs.mkdirSync(runDir);
      return { runId, runDir, rel: `.factory/upgrade/${runId}` };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

function writeStaged(runDir, rel, text) {
  const file = path.join(runDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/**
 * Save the incoming rendering and a diff for every preserved file.
 * @returns {null | { runId: string, runDir: string, rel: string, files: Map<string, { incoming: string, diff: string|null }> }}
 */
export function stageConflicts(project, plan, options = {}) {
  const preserved = plan.files.filter((item) => item.status === 'preserved');
  if (preserved.length === 0) return null;
  const run = options.run || createRun(project, options.now);
  const files = new Map();
  for (const item of preserved) {
    const incomingRel = `incoming/${item.path}`;
    writeStaged(run.runDir, incomingRel, item.content);
    let diffRel = null;
    const local = item.scope === 'section' ? item.localBlock : item.localText;
    if (typeof local === 'string') {
      diffRel = `diffs/${item.path}.diff`;
      writeStaged(run.runDir, diffRel, unifiedDiff(local, item.content, {
        oldLabel: `local/${item.path}`,
        newLabel: `incoming/${item.path}`,
      }));
    }
    files.set(item.key, {
      incoming: `${run.rel}/${incomingRel}`,
      diff: diffRel ? `${run.rel}/${diffRel}` : null,
    });
  }
  return { ...run, files };
}

/**
 * Pin or unpin generated files in the manifest. Writes nothing else.
 * @param {string} project
 * @param {string[]} paths
 * @param {'pin'|'unpin'} mode
 * @returns {{ done: string[], notes: string[] }}
 */
export function setPins(project, paths, mode) {
  const plan = planAdapters(project);
  const byPath = new Map(plan.files.map((item) => [item.path, item]));
  const wanted = paths.map((value) => normalizePath(project, value));
  const unknown = wanted.filter((rel) => !byPath.has(rel));
  if (unknown.length) {
    throw new ClassifiedError('invalid-usage', `${unknown.join(', ')}: not a generated adapter file. Nothing was changed.`);
  }
  const manifest = { version: MANIFEST_VERSION, files: { ...plan.manifest.files } };
  const done = [];
  const notes = [];
  for (const rel of wanted) {
    const item = byPath.get(rel);
    const entry = manifest.files[item.key];
    if (mode === 'pin') {
      if (entry && entry.pinned) {
        notes.push(`${rel} is already pinned.`);
        continue;
      }
      manifest.files[item.key] = { digest: item.rendering, pinned: true };
      done.push(rel);
    } else if (entry && entry.pinned) {
      manifest.files[item.key] = { digest: entry.digest };
      done.push(rel);
    } else {
      notes.push(`${rel} is not pinned.`);
    }
  }
  writeManifest(project, manifest);
  return { done, notes };
}
