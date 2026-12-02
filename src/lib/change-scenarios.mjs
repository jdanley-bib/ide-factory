import fs from 'node:fs';
import path from 'node:path';

export const WHY_LIMIT = 1500;
export const SCENARIO_LIMIT = 12000;

const ADDED_OR_MODIFIED = /^## (?:ADDED|MODIFIED) Requirements\s*$/;
const SECTION = /^## /;
const REQUIREMENT = /^### Requirement:\s*(.+?)\s*$/;
const SCENARIO = /^#### Scenario:\s*(.+?)\s*$/;

function changeDir(project, change) {
  return path.join(project, 'openspec', 'changes', change);
}

function readIfPresent(file) {
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function sectionText(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start < 0) return null;
  const body = [];
  for (let i = start + 1; i < lines.length; i += 1) {
    if (SECTION.test(lines[i])) break;
    body.push(lines[i]);
  }
  return body.join('\n').trim();
}

/**
 * The `## Why` section of the change's proposal, cut to WHY_LIMIT. Null when there is no
 * proposal or no section.
 */
export function readChangeWhy(project, change) {
  const markdown = readIfPresent(path.join(changeDir(project, change), 'proposal.md'));
  if (markdown === null) return null;
  const why = sectionText(markdown, '## Why');
  if (!why) return null;
  return {
    text: why.length > WHY_LIMIT ? why.slice(0, WHY_LIMIT) : why,
    cut: why.length > WHY_LIMIT,
  };
}

function deltaSpecFiles(specsRoot) {
  if (!fs.existsSync(specsRoot)) return [];
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === 'spec.md') files.push(full);
    }
  };
  walk(specsRoot);
  return files;
}

function splitRequirements(sectionMarkdown) {
  const lines = sectionMarkdown.split(/\r?\n/);
  const blocks = [];
  let current = null;
  for (const line of lines) {
    if (SECTION.test(line)) {
      current = null;
      continue;
    }
    const match = line.match(REQUIREMENT);
    if (match) {
      current = { name: match[1], lines: [line] };
      blocks.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return blocks.map((block) => ({ name: block.name, body: block.lines.join('\n').trim() }));
}

function splitScenarios(requirementBody) {
  const lines = requirementBody.split(/\r?\n/);
  const scenarios = [];
  let current = null;
  for (const line of lines) {
    const match = line.match(SCENARIO);
    if (match) {
      current = { name: match[1], lines: [line] };
      scenarios.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return scenarios.map((scenario) => ({ name: scenario.name, body: scenario.lines.join('\n').trim() }));
}

function addedAndModified(markdown) {
  const lines = markdown.split(/\r?\n/);
  const kept = [];
  let active = false;
  for (const line of lines) {
    if (SECTION.test(line)) active = ADDED_OR_MODIFIED.test(line);
    if (active) kept.push(line);
  }
  return kept.join('\n');
}

/**
 * The requirements and scenarios in the change's delta specs, the ADDED and MODIFIED sections
 * only, narrowed to `specs` capability paths when given. A capability named in `specs` with no
 * delta spec is reported in `missingCapabilities`.
 */
export function readChangeScenarios(project, change, { specs = null } = {}) {
  const root = path.join(changeDir(project, change), 'specs');
  const files = deltaSpecFiles(root);
  const found = files.map((file) => {
    const capability = path.relative(root, path.dirname(file)).split(path.sep).join('/');
    return { capability, specPath: `specs/${capability}/spec.md`, file };
  });
  const wanted = Array.isArray(specs) && specs.length ? specs : null;
  const selected = wanted ? found.filter((entry) => wanted.includes(entry.capability)) : found;
  const missingCapabilities = wanted
    ? wanted.filter((capability) => !found.some((entry) => entry.capability === capability))
    : [];
  const requirements = [];
  for (const entry of selected) {
    const markdown = fs.readFileSync(entry.file, 'utf8');
    for (const requirement of splitRequirements(addedAndModified(markdown))) {
      requirements.push({
        capability: entry.capability,
        specPath: entry.specPath,
        name: requirement.name,
        body: requirement.body,
        scenarios: splitScenarios(requirement.body),
      });
    }
  }
  return {
    hasDeltaSpecs: found.length > 0,
    requirements,
    missingCapabilities,
  };
}

/** The full requirement text the packet would print, which the size limit is measured on. */
export function scenarioFullText(requirements) {
  return requirements.map((entry) => entry.body).join('\n\n');
}

export function fitsFullText(requirements, limit = SCENARIO_LIMIT) {
  return scenarioFullText(requirements).length <= limit;
}
