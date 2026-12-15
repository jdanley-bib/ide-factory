import fs from 'node:fs';
import path from 'node:path';
import { readChangeScenarios } from './change-scenarios.mjs';

const REQUIREMENT_ID = /\b(?:REQ|NFR)-\d+\b/g;

/** Every `REQ-<nnn>` / `NFR-<nnn>` id token in the text, in order, without duplicates. */
export function requirementIdsIn(text) {
  const ids = [];
  for (const match of String(text || '').matchAll(REQUIREMENT_ID)) {
    if (!ids.includes(match[0])) ids.push(match[0]);
  }
  return ids;
}

/** The requirement ids a `requirements.md` defines. */
export function definedRequirementIds(markdown) {
  return new Set(requirementIdsIn(markdown));
}

export function requirementsPath(project, change) {
  return path.join(project, 'openspec', 'changes', change, 'requirements.md');
}

/**
 * One non-blocking warning when a scenario in the change's delta specs cites a
 * requirement id that `requirements.md` does not define. No brief, no warning:
 * the brief is optional guidance, so its absence changes nothing at sync time.
 */
export function unknownRequirementWarnings(project, change) {
  const file = requirementsPath(project, change);
  if (!fs.existsSync(file)) return [];
  const defined = definedRequirementIds(fs.readFileSync(file, 'utf8'));
  const { requirements } = readChangeScenarios(project, change);
  const unknown = new Map();
  for (const requirement of requirements) {
    for (const scenario of requirement.scenarios) {
      for (const id of requirementIdsIn(scenario.body)) {
        if (defined.has(id)) continue;
        if (!unknown.has(id)) unknown.set(id, new Set());
        unknown.get(id).add(`${requirement.capability} / ${scenario.name}`);
      }
    }
  }
  if (unknown.size === 0) return [];
  const parts = [...unknown.keys()].sort().map((id) => `${id} (${[...unknown.get(id)].sort().join('; ')})`);
  return [{
    code: 'unknown-requirement-id',
    message: `Warning: scenarios cite unknown requirement ids: ${parts.join(', ')}. Add the ids to requirements.md or fix the citations.`,
  }];
}
