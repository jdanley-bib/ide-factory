import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUTHORITY, ENFORCEMENTS, LEVELS } from '../src/lib/authority.mjs';
import { BLOCKED_TABLE } from '../src/lib/blocked-states.mjs';

export const GUIDANCE_HEADING = '## Blocked states and authority';
export const STOP_RULES_TEMPLATE = 'templates/factory/stop-rules.md';
export const STOP_RULES_INSTALLED = '.factory/stop-rules.md';
export const GUIDANCE_TARGETS = [
  'templates/cursor/rules/factory.mdc',
  'templates/cline/rules/factory.md',
  'templates/copilot/factory.agent.md',
  ...['factory-run', 'factory-coordinator', 'factory-governance', 'factory-openspec', 'factory-status', 'factory-plan', 'factory-review']
    .map((skill) => `templates/skills/${skill}/SKILL.md`),
];

const LEVEL_TEXT = {
  agent: '`agent` (an implementing agent may decide)',
  independent: '`independent` (an identity other than the implementer decides)',
  human: '`human` (a person decides)',
};
const ENFORCEMENT_TEXT = {
  none: '`none` (recorded, not checked)',
  identity: '`identity` (the command checks the approver identity)',
  principal: '`principal` (the command checks a verified principal)',
};

const ROUTINE_HEADING = '## Routine steps and external effects';
const SECTION_END = /^## |^<!-- idefactory:owned -->/m;

function commandFor(table, gateId) {
  for (const row of Object.values(table)) {
    const option = row.options.find((entry) => entry.id === gateId);
    if (option) {
      return option.command
        .replaceAll('{change}', '<change>')
        .replaceAll('{task}', '<task>')
        .replaceAll('{action}', '<action>')
        .replaceAll('{attemptId}', '<attemptId>');
    }
  }
  return null;
}

/** The canonical stop-rules block rendered from the authority and blocked-state tables. */
export function renderGuidanceBlock({ authority = AUTHORITY, table = BLOCKED_TABLE } = {}) {
  const humanGates = Object.entries(authority)
    .filter(([, gate]) => gate.level === 'human')
    .map(([id, gate]) => ({ id, why: gate.why, command: commandFor(table, id) }));
  const levelLines = LEVELS.map((level) => LEVEL_TEXT[level]);
  const enforcementLines = ENFORCEMENTS.map((label) => ENFORCEMENT_TEXT[label]);
  return [
    GUIDANCE_HEADING,
    '',
    'Read the report with `--json` before you act on it. Take the first option that is `supported`, has `resolves: true`, and has an authority of `agent` or `independent`:',
    '- `agent`: run it yourself.',
    '- `independent`: run it only under an identity other than the implementer\'s, such as the reviewing role. Never run it as the implementer.',
    '- `human`: a person decides. Stop and quote the report to them. Do not ask for a decision that the packet lists under standing decisions.',
    '',
    'A person is needed only for these gates, which the authority table marks `human`:',
    ...humanGates.map((gate) => `- \`${gate.id}\`: ${gate.why}${gate.command ? `. Command: \`${gate.command}\`` : '.'}`),
    '',
    'Stop rules:',
    '- `retry: never`: stop and report. Do not retry.',
    '- `retry: only-after-change`: retry only after the recorded state changes.',
    '- Condition stops (`vacuous-red`, `unchanged-state`, `host-usage-unavailable`, `invalid-budget`) clear when their condition is resolved. Resolve it and run again without `--new-run`.',
    '- `paused` (the wall-clock budget) is not a failure: run again without `--new-run`, in this chat or a later one, and the same session continues.',
    '- Budget stops (`max-agent-steps`, `max-tasks`, `max-failures`) take `--new-run` only within `run.maxNewRuns`. Past the cap, the report names a person.',
    '- `max-tokens` and `max-cost` take `--new-run` only after a person decides.',
    '- `invalid-evidence-input`: the transition was refused before the attempt changed. Read the attempt state again, write the evidence as one JSON object to a file in the operating system\'s temporary directory outside the project, and run `idefactory attempt preflight <attemptId> <state> --evidence-file <file> --json`. Repeat the transition with that file only when the preflight is `ok` and the attempt state is the one you reasoned about. Stop and report when the state changed, the preflight is not `ok`, another gate applies, or a person must decide. A repeat is never an approval.',
    '- An `unclassified` stop of `attempt transition` whose attempt state did not change: run the same preflight and follow the report it prints.',
    '',
    `Authority levels: ${levelLines.join('; ')}. Enforcement labels: ${enforcementLines.join('; ')}.`,
  ].join('\n');
}

/** Full contents of the single generated stop-rules reference file (`templates/factory/stop-rules.md`). */
export function renderStopRulesDocument({ authority = AUTHORITY, table = BLOCKED_TABLE } = {}) {
  return [
    '# Stop rules and authority',
    '',
    '<!-- idefactory:owned -->',
    '',
    renderGuidanceBlock({ authority, table }),
    '',
  ].join('\n');
}

/** Compact pointer placed in every skill and rule template instead of repeating the full tables. */
export function renderGuidancePointer() {
  return [
    GUIDANCE_HEADING,
    '',
    `Read the report with \`--json\` before acting. Take the first \`supported\` option with \`resolves: true\` whose authority is \`agent\` or \`independent\` (using a non-implementer identity for \`independent\`). Stop and quote the report to a person only for \`human\` gates. Do not ask for a decision listed under Standing decisions. See \`${STOP_RULES_INSTALLED}\` for the full human-gate table, stop rules, retry classes, and recovery guidance.`,
  ].join('\n');
}

function sectionEnd(text, from) {
  const rest = text.slice(from);
  const match = rest.search(SECTION_END);
  return match < 0 ? text.length : from + match;
}

/** Replace the generated block in one template, or insert it after the routine-steps section. */
export function applyGuidanceBlock(text, block) {
  const trimmed = block.trim();
  const start = text.indexOf(`${GUIDANCE_HEADING}\n`);
  if (start >= 0) {
    const end = sectionEnd(text, start + GUIDANCE_HEADING.length);
    return `${text.slice(0, start)}${trimmed}\n\n${text.slice(end)}`;
  }
  const routine = text.indexOf(`${ROUTINE_HEADING}\n`);
  if (routine < 0) throw new Error(`no ${ROUTINE_HEADING} section to place the guidance block after`);
  const end = sectionEnd(text, routine + ROUTINE_HEADING.length);
  const before = text.slice(0, end).replace(/\s*$/, '');
  return `${before}\n\n${trimmed}\n\n${text.slice(end)}`;
}

/**
 * Each file whose generated content differs from the tables or pointer:
 * `templates/factory/stop-rules.md` plus any target template whose pointer drifted.
 */
export function staleGuidanceTargets({ root, authority, table, targets = GUIDANCE_TARGETS } = {}) {
  const stale = [];
  const expectedDoc = renderStopRulesDocument({ authority, table });
  const refFile = path.join(root, STOP_RULES_TEMPLATE);
  if (!fs.existsSync(refFile) || fs.readFileSync(refFile, 'utf8') !== expectedDoc) {
    stale.push(STOP_RULES_TEMPLATE);
  }
  const pointer = renderGuidancePointer();
  for (const rel of targets) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    if (applyGuidanceBlock(text, pointer) !== text) stale.push(rel);
  }
  return stale;
}

export function writeGuidanceBlocks({ root, authority, table, targets = GUIDANCE_TARGETS } = {}) {
  const written = [];
  const expectedDoc = renderStopRulesDocument({ authority, table });
  const refFile = path.join(root, STOP_RULES_TEMPLATE);
  if (!fs.existsSync(refFile) || fs.readFileSync(refFile, 'utf8') !== expectedDoc) {
    fs.mkdirSync(path.dirname(refFile), { recursive: true });
    fs.writeFileSync(refFile, expectedDoc);
    written.push(STOP_RULES_TEMPLATE);
  }
  const pointer = renderGuidancePointer();
  for (const rel of targets) {
    const file = path.join(root, rel);
    const text = fs.readFileSync(file, 'utf8');
    const next = applyGuidanceBlock(text, pointer);
    if (next !== text) {
      fs.writeFileSync(file, next);
      written.push(rel);
    }
  }
  return written;
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  if (process.argv.includes('--check')) {
    const stale = staleGuidanceTargets({ root });
    if (stale.length) {
      process.stderr.write(`guidance differs from the tables; run node scripts/build-guidance.mjs:\n${stale.map((rel) => `  ${rel}`).join('\n')}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write('guidance reference and pointers match the tables\n');
    }
  } else {
    const written = writeGuidanceBlocks({ root });
    process.stdout.write(`wrote guidance updates to ${written.length} file(s)\n`);
  }
}
