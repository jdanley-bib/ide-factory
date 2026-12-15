import { standingDecisionsText } from './standing-decisions.mjs';
import { formatProductContextBlock } from './product-context.mjs';
import { BlockedError, haltError, ClassifiedError } from './blocked-error.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { attemptsRoot, getAttempt } from './attempt.mjs';
import { orderFindings } from './findings.mjs';
import { describeReopens } from './attempt-reopen.mjs';
import { latestRunSession } from './run-session.mjs';
import { assertNoRetainedScrappedBranch } from './scrap.mjs';
import { assertPlanApproved, evaluatePlanApproval } from './plan-review.mjs';
import { classifyTask, defaultAcceptanceCriteria, parseFactoryBlock } from './classify.mjs';
import { readValueBriefSlices, resolveTaskSlice } from './value-brief.mjs';
import { describeException, listAttemptExceptions } from './red-exceptions.mjs';
import { halted, ledger, readText, writeText, factoryPath } from './layout.mjs';
import { describeProblems, resolveRequirements } from './required-checks.mjs';
import { unknownRequirementWarnings } from './requirements.mjs';
import { scanExistenceOnlyTests } from './risk-tiers.mjs';
import { describeAttemptMethod, describeCoverage, describeMethod } from './red-method.mjs';
import {
  SCENARIO_LIMIT,
  readChangeScenarios,
  readChangeWhy,
  scenarioFullText,
} from './change-scenarios.mjs';
import { classifyDiff, driftFor, itemHasAttempt, itemText } from './reconcile-diff.mjs';
import {
  ensureWorkDirs,
  getWorkItem,
  isHeld,
  listWorkItems,
  removeWorkItemFile,
  selectReady,
  selectReadyAcrossChanges,
  upsertWorkItem,
  waitingItems,
} from './work.mjs';

export function parseChangeRoute(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  for (const line of lines) {
    if (/^- \[[^\]]*\]/.test(line)) return null;
    const match = line.match(/^factory-route:\s*(\S+)\s*$/);
    if (!match) continue;
    if (match[1] !== 'quick' && match[1] !== 'full') {
      throw new ClassifiedError('task-configuration-invalid', `factory-route must be quick or full, got ${match[1]}`);
    }
    return match[1];
  }
  return null;
}

export function parseCheckboxes(markdown) {
  const tasks = [];
  const pattern = /^- \[([^\]]*)\]\s+(\d+(?:\.\d+)+)\s+(.+)$/gm;
  let match = pattern.exec(markdown);
  while (match) {
    const mark = match[1].trim().toLowerCase();
    tasks.push({
      done: mark === 'x',
      id: match[2],
      title: match[3].trim(),
    });
    match = pattern.exec(markdown);
  }
  return tasks;
}

export function normalizeTaskText(title) {
  return String(title || '').trim().replace(/\s+/g, ' ');
}

export function provenanceForTitle(title) {
  const text = normalizeTaskText(title);
  return {
    algorithm: 'sha256',
    text,
    digest: createHash('sha256').update(text, 'utf8').digest('hex'),
  };
}

export function loadChangeTasks(project, change) {
  assertChangeName(change);
  const file = path.join(project, 'openspec', 'changes', change, 'tasks.md');
  if (!fs.existsSync(file)) {
    throw new ClassifiedError('change-not-found', `OpenSpec change not found: openspec/changes/${change}/tasks.md`);
  }
  const markdown = fs.readFileSync(file, 'utf8');
  const changeRoute = parseChangeRoute(markdown);
  const brief = readValueBriefSlices(project, change);
  return parseCheckboxes(markdown).map((task) => {
    const { factory, acceptanceCriteria } = parseFactoryBlock(markdown, task.id);
    const slice = resolveTaskSlice(factory?.slice, brief.slices);
    const effectiveFactory = slice ? { ...(factory || {}), slice } : factory;
    return { ...task, factory: effectiveFactory, slice, acceptanceCriteria, markdown, changeRoute };
  });
}

const HORIZONTAL_LAYER_RE = /\b(schema|migration|database|db|table|model|sql|prisma|drizzle|api|endpoint|route|controller|service|backend|handler|resolver|ui|frontend|component|page|view|screen|css|layout|form)\b/i;

function computeSliceWarnings(project, change) {
  const openItems = listWorkItems(project, change)
    .filter((item) => item.status !== 'done' && !isHeld(item));
  if (openItems.length === 0) return [];

  const warnings = [];
  const missingDemo = openItems
    .filter((item) => !item.slice || !item.slice.demo || !String(item.slice.demo).trim())
    .map((item) => item.id);
  if (missingDemo.length > 0) {
    warnings.push({
      code: 'missing-slice-or-demo',
      tasks: missingDemo,
      message: `Warning: tasks missing a vertical slice or demo script: ${missingDemo.join(', ')}`,
    });
  }

  const noneHasDemo = openItems.every((item) => !item.slice?.demo || !String(item.slice.demo).trim());
  const allHorizontal = openItems.every((item) => HORIZONTAL_LAYER_RE.test(item.title));
  if (noneHasDemo && allHorizontal) {
    warnings.push({
      code: 'horizontal-layer-plan',
      message: `Warning: all open tasks in ${change} look like horizontal technical layers with no demo script; consider vertical demoable slices.`,
    });
  }
  return warnings;
}

function syncWarnings(project, change) {
  return [...computeSliceWarnings(project, change), ...unknownRequirementWarnings(project, change)];
}

export function syncTasks(project, change, _env, hooks = {}) {
  if (halted(project)) throw haltError();
  assertNoRetainedScrappedBranch(project, change);
  ensureWorkDirs(project);
  finishPendingRenumber(project, change);
  const tasks = loadChangeTasks(project, change);
  assertPlanApproved(project, change, tasks);
  const suggestions = [];
  for (const task of tasks) {
    classifyTask({
      id: task.id,
      title: task.title,
      body: task.title,
      factory: task.factory,
      routeDefault: task.changeRoute,
    });
    if (!task.factory?.route && !task.changeRoute && /\b(fix|bug|hotfix|bugfix)\b/i.test(task.title)) {
      suggestions.push('suggested route: quick');
    }
  }
  const existing = listWorkItems(project, change);

  if (existing.length === 0) {
    const res = createInitialItems(project, change, tasks);
    return { ...res, suggestions, drift: [], warnings: syncWarnings(project, change) };
  }

  const res = reconcileExistingItems(project, change, tasks, existing, hooks);
  return { ...res, suggestions, warnings: syncWarnings(project, change) };
}

function createInitialItems(project, change, tasks) {
  let created = 0;
  let skipped = 0;
  for (const task of tasks) {
    if (task.done) {
      skipped += 1;
      continue;
    }
    writeNewWorkItem(project, change, task);
    created += 1;
  }
  return finishSync(project, change, created, skipped);
}

function reconcileExistingItems(project, change, tasks, existing, hooks) {
  const diff = classifyDiff(tasks, existing);
  if (diff.kind === 'ambiguous') {
    throw reconciliationError(change, unmatchedPreviousIds(diff.tasks, diff.active), unmatchedCurrentIds(diff.tasks, diff.active));
  }
  if (diff.kind === 'renumber') {
    return applyRenumbers(project, change, diff.tasks, diff.pairs, hooks);
  }
  const result = applyTitleAndProvenance(project, change, diff.pairs);
  if (diff.kind === 'addition') {
    for (const task of diff.additions) writeNewWorkItem(project, change, task);
    return finishSync(project, change, diff.additions.length, diff.pairs.length, result.drift);
  }
  return finishSync(project, change, 0, diff.pairs.length, result.drift);
}

function titleHistoryEntry(item) {
  const text = itemText(item);
  return {
    title: item.title,
    text,
    digest: item.provenance?.digest ?? provenanceForTitle(text).digest,
    replacedAt: new Date().toISOString(),
  };
}

/**
 * Bring titles and provenance up to date. An item that has an attempt keeps its classification,
 * dependencies, and acceptance criteria; a difference is reported as drift instead.
 */
function applyTitleAndProvenance(project, change, pairs) {
  const drift = [];
  for (const { task, item } of pairs) {
    const provenance = provenanceForTitle(task.title);
    const wordingChanged = normalizeTaskText(task.title) !== itemNormalizedText(item);
    const attempted = itemHasAttempt(project, item);
    const found = driftFor(project, item, task);
    if (!wordingChanged) {
      const existingProv = item.provenance;
      const provenanceEqual = existingProv
        && existingProv.algorithm === provenance.algorithm
        && existingProv.text === provenance.text
        && existingProv.digest === provenance.digest;
      const backfill = !found && !attempted && !Array.isArray(item.factory?.inferred);
      const sliceChanged = !attempted && JSON.stringify(item.slice ?? null) !== JSON.stringify(task.slice ?? null);
      if (!provenanceEqual || backfill || sliceChanged) {
        const updated = {
          ...item,
          provenance,
          ...(backfill ? {
            factory: {
              ...item.factory,
              inferred: classifyTask({
                id: task.id,
                title: task.title,
                body: task.title,
                factory: task.factory,
                routeDefault: task.changeRoute,
              }).inferred,
            },
          } : {}),
        };
        if (sliceChanged) {
          if (task.slice) updated.slice = task.slice;
          else delete updated.slice;
        }
        upsertWorkItem(project, updated);
      }
      if (found) drift.push(found);
      continue;
    }
    if (attempted) {
      upsertWorkItem(project, {
        ...item,
        title: task.title,
        provenance,
        titleHistory: [...(item.titleHistory || []), titleHistoryEntry(item)],
      });
      if (found) drift.push(found);
      continue;
    }
    const classified = classifyTask({
      id: task.id,
      title: task.title,
      body: task.title,
      factory: task.factory,
      routeDefault: task.changeRoute,
    });
    const nextItem = {
      ...item,
      id: item.id,
      change,
      title: task.title,
      status: item.status,
      attemptId: item.attemptId,
      dependencies: classified.dependencies,
      acceptanceCriteria: defaultAcceptanceCriteria(task.title, task.acceptanceCriteria),
      factory: classified,
      provenance,
      titleHistory: [...(item.titleHistory || []), titleHistoryEntry(item)],
    };
    if (task.slice) nextItem.slice = task.slice;
    else delete nextItem.slice;
    upsertWorkItem(project, nextItem);
  }
  return { drift };
}

function renumberJournalPath(project, change) {
  return factoryPath(project, 'work', 'pending', `${change}.renumber.json`);
}

function applyRenumbers(project, change, tasks, pairs, hooks = {}) {
  const planned = pairs.map(({ task, item }) => ({
    ...item,
    id: task.id,
    change,
    title: task.title,
    status: item.status,
    attemptId: item.attemptId,
    factory: item.factory || {},
    acceptanceCriteria: Array.isArray(item.acceptanceCriteria) ? item.acceptanceCriteria : [],
    provenance: item.provenance || provenanceForTitle(task.title),
  }));
  const plannedIds = new Set(planned.map((item) => item.id));
  const moved = new Map(pairs.filter(({ task, item }) => task.id !== item.id).map(({ task, item }) => [item.id, task.id]));
  const journal = {
    version: 1,
    change,
    items: planned,
    removeIds: [...moved.keys()].filter((id) => !plannedIds.has(id)),
    retargets: attemptsToRetarget(project, change, moved),
  };
  writeText(renumberJournalPath(project, change), JSON.stringify(journal, null, 2));
  runRenumberJournal(project, journal, hooks);
  return finishSync(project, change, 0, tasks.length, []);
}

function attemptsToRetarget(project, change, moved) {
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return [];
  const rows = [];
  for (const name of fs.readdirSync(root).sort()) {
    if (!name.endsWith('.json')) continue;
    const attempt = getAttempt(project, name.slice(0, -'.json'.length));
    if (attempt && attempt.change === change && moved.has(attempt.taskId)) {
      rows.push({ attemptId: attempt.id, to: moved.get(attempt.taskId) });
    }
  }
  return rows;
}

/** Item files are written before any file is removed, so a crash never leaves the change without items. */
function runRenumberJournal(project, journal, hooks = {}) {
  journal.items.forEach((item, index) => {
    upsertWorkItem(project, item);
    hooks.afterWrite?.(index);
  });
  for (const id of journal.removeIds) removeWorkItemFile(project, journal.change, id);
  for (const { attemptId, to } of journal.retargets) {
    const attempt = getAttempt(project, attemptId);
    if (!attempt || attempt.taskId === to) continue;
    writeText(
      path.join(attemptsRoot(project), `${attemptId}.json`),
      JSON.stringify({ ...attempt, taskId: to, updatedAt: new Date().toISOString() }, null, 2),
    );
  }
  const file = renumberJournalPath(project, journal.change);
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function finishPendingRenumber(project, change) {
  if (!change || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(change)) return;
  const file = renumberJournalPath(project, change);
  if (!fs.existsSync(file)) return;
  runRenumberJournal(project, JSON.parse(readText(file)));
}

export function writeNewWorkItem(project, change, task) {
  const classified = classifyTask({
    id: task.id,
    title: task.title,
    body: task.title,
    factory: task.factory,
    routeDefault: task.changeRoute,
  });
  upsertWorkItem(project, {
    id: task.id,
    change,
    title: task.title,
    status: 'todo',
    dependencies: classified.dependencies,
    acceptanceCriteria: defaultAcceptanceCriteria(task.title, task.acceptanceCriteria),
    factory: classified,
    ...(task.slice ? { slice: task.slice } : {}),
    attemptId: null,
    provenance: provenanceForTitle(task.title),
  });
}

function finishSync(project, change, created, skipped, drift = []) {
  writeText(
    factoryPath(project, 'active-change.json'),
    JSON.stringify({ change, updatedAt: new Date().toISOString() }, null, 2),
  );
  ledger(project, 'sync-tasks', { change, created, skipped });
  return { created, skipped, change, drift };
}

function itemNormalizedText(item) {
  return itemText(item);
}

function unmatchedPreviousIds(tasks, existing) {
  const currentTexts = new Set(tasks.map((task) => normalizeTaskText(task.title)));
  return existing
    .filter((item) => !currentTexts.has(itemNormalizedText(item)))
    .map((item) => item.id);
}

function unmatchedCurrentIds(tasks, existing) {
  const previousTexts = new Set(existing.map((item) => itemNormalizedText(item)));
  return tasks
    .filter((task) => !previousTexts.has(normalizeTaskText(task.title)))
    .map((task) => task.id);
}

function reconciliationError(change, previousIds, currentIds) {
  const prev = [...new Set(previousIds)].sort().join(', ') || '(none)';
  const curr = [...new Set(currentIds)].sort().join(', ') || '(none)';
  return new BlockedError(
    `Reconciliation failed for change ${change}: `
    + `unmatched previous checkbox ids: ${prev}; `
    + `unmatched current checkbox ids: ${curr}. `
    + `Run idefactory sync-tasks ${change} --plan to preview the decisions needed.`,
    'reconciliation-required',
    { change },
  );
}

export function buildPacket(project, env, changeName) {
  if (halted(project)) throw haltError();
  const change = changeName || readActiveChange(project);
  const planWarnings = [];
  let item = null;
  if (change) {
    item = selectReady(project, change);
    if (item && !itemHasAttempt(project, item)) {
      assertPlanApproved(project, change, listWorkItems(project, change));
    }
  } else {
    const allItems = listWorkItems(project);
    const changes = [...new Set(allItems.map((i) => i.change))];
    const blockedChanges = new Map();
    for (const c of changes) {
      const cItems = allItems.filter((i) => i.change === c);
      const ready = selectReady(project, c);
      if (!ready || itemHasAttempt(project, ready)) continue;
      const evalRes = evaluatePlanApproval(project, c, cItems);
      if (evalRes.required && evalRes.status !== 'valid') {
        blockedChanges.set(c, evalRes);
        const reason = evalRes.status === 'stale'
          ? `stale (${evalRes.diff.summary})`
          : 'missing';
        planWarnings.push(`Warning: skipping ${c} because its plan approval is ${reason}. Run: ${evalRes.command}`);
      }
    }
    const eligibleChanges = changes.filter((c) => !blockedChanges.has(c));
    const candidates = eligibleChanges
      .map((c) => selectReady(project, c))
      .filter(Boolean);
    if (candidates.length > 0) {
      item = selectReadyAcrossChanges(project);
      if (item && blockedChanges.has(item.change)) {
        candidates.sort((a, b) => {
          const pa = typeof a.slice?.priority === 'number' ? a.slice.priority : -Infinity;
          const pb = typeof b.slice?.priority === 'number' ? b.slice.priority : -Infinity;
          if (pb !== pa) return pb - pa;
          return String(a.change).localeCompare(String(b.change));
        });
        item = candidates[0];
      }
    } else if (blockedChanges.size > 0) {
      const [firstChange] = blockedChanges.keys();
      assertPlanApproved(project, firstChange, allItems.filter((i) => i.change === firstChange));
    }
  }
  if (!item) {
    const waiting = waitingItems(project, change || undefined);
    return { empty: true, text: `No ready To Do work item.\n${waitingText(waiting)}`, waiting, warnings: planWarnings };
  }
  const config = readConfig(project);
  const role = primaryRole(item);
  const modelProfile = item.factory?.modelProfile || config.roles?.[role]?.modelProfile || 'coding-standard';
  const warningPrefix = planWarnings.length ? `${planWarnings.join('\n')}\n\n` : '';
  const text = warningPrefix + renderPacket({ role, item, modelProfile, project });
  ledger(project, 'next', { role, change: item.change, task: item.id });
  return { empty: false, text, role, task: item, item, warnings: planWarnings };
}

const WAITING_LIST_LIMIT = 3;

function waitingText(waiting) {
  if (!waiting.length) return '';
  const noun = waiting.length === 1 ? 'item waits' : 'items wait';
  const lines = waiting.slice(0, WAITING_LIST_LIMIT)
    .map((entry) => `- ${entry.change}/${entry.task} waits on ${entry.waitingOn.join(', ')}`);
  return `${waiting.length} To Do ${noun} on unfinished dependencies:\n${lines.join('\n')}\n`;
}

function standingBlock(project, item) {
  const text = standingDecisionsText(project, item);
  return text ? `\n${text}` : '';
}

function productContextBlock(project) {
  const text = formatProductContextBlock(project);
  return text ? `\n${text}\n` : '';
}

function renderPacket({ role, item, modelProfile, project }) {
  const criteria = (item.acceptanceCriteria || []).map((entry) => `- ${entry}`).join('\n');
  const roles = (item.factory?.roles || []).join(', ');
  const prior = priorRejectionBlock(project, item, role) + redExceptionBlock(project, item, role) + methodBlock(project, item, role) + reopenBlock(project, item, role) + acceptedBaselineBlock(project, item, role) + standingBlock(project, item);
  return `# Work packet

Role: ${role}
Implementing agent: ${role}
Model profile: ${modelProfile}
Charter: .factory/agents/${role}/charter.md
History: .factory/agents/${role}/history.md

Read that charter and that history only. Do not read any other agent's charter.
${productContextBlock(project)}
Work item: ${item.change}/${item.id}
Title: ${item.title}
Status: ${item.status}
Change: ${item.change}
Roles pipeline: ${roles || role}
Verification profile: ${item.factory?.verificationProfile || '(default)'}
Checks: ${checksLine(project, item)}
${requirementLines(project, item)}Task class: ${taskClassOf(item)}
${sliceBlock(item)}${whyBlock(project, item)}${scenarioBlock(project, item)}
Description:
openspec-task: ${item.id}

Change: openspec/changes/${item.change}/tasks.md

${item.title}

Acceptance criteria:
${criteria || '- (see the task)'}
${prior}
Method:
- Prefer common scaffolds and libraries over hand-rolled toolchains (for example npm create vite@latest for a SPA).
- Write the code that satisfies each scenario in the Scenarios section above, and add or update validating tests for those scenarios in this attempt.
- Red evidence is optional. Record a red with idefactory verify run --red only when it helps you.
- Advance the attempt without JSON: idefactory attempt begin <id> --by <actor>, idefactory attempt ready <id>, idefactory attempt handoff <id>, and idefactory attempt accept|reject <id> --by <reviewer>. For structured multi-finding rejections or custom payloads, use idefactory attempt transition --evidence-file <path> outside the project.
- Print the resolved requirement set with idefactory requirements ${item.change} ${item.id}.
- Run verification profile checks before claiming done.
- Review is a different role: reviewer. The implementer does not approve their own work.
- Finalize with idefactory complete ${item.change} ${item.id} --attempt <id>.
${reviewerScenarioLine(role)}
The IDE session model does the work. Do not start a model process.
`;
}

function reviewerScenarioLine(role) {
  if (role !== 'reviewer' && role !== 'security-reviewer') return '';
  return '- Check each scenario against the diff and its validating tests. Accept only when every required check is valid at the current clean HEAD and each scenario is satisfied and validated; otherwise reject, naming the unmet scenarios.\n';
}

function taskSpecs(project, item) {
  const file = path.join(project, 'openspec', 'changes', item.change, 'tasks.md');
  if (!fs.existsSync(file)) return null;
  const specs = parseFactoryBlock(fs.readFileSync(file, 'utf8'), item.id).factory?.specs;
  return Array.isArray(specs) && specs.length ? specs : null;
}

function sliceBlock(item) {
  const slice = item?.slice;
  if (!slice || typeof slice !== 'object') return '';
  const lines = [];
  if (slice.id) lines.push(`- ID: ${slice.id}`);
  if (slice.outcome) lines.push(`- Outcome: ${slice.outcome}`);
  if (slice.demo) lines.push(`- Demo: ${slice.demo}`);
  if (typeof slice.priority === 'number' && Number.isFinite(slice.priority)) lines.push(`- Priority: ${slice.priority}`);
  if (slice.riskTier) lines.push(`- Risk tier: ${slice.riskTier}`);
  if (!lines.length) return '';
  return `\nSlice:\n${lines.join('\n')}\n`;
}

function whyBlock(project, item) {
  if (!project) return '';
  const why = readChangeWhy(project, item.change);
  if (!why) return '';
  const cut = why.cut ? ` (cut at 1500 characters; the full text is in openspec/changes/${item.change}/proposal.md)` : '';
  return `\nWhy (the business problem this change serves${cut}):\n${why.text}\n`;
}

function scenarioBlock(project, item) {
  if (!project) return '';
  const scenarios = readChangeScenarios(project, item.change, { specs: taskSpecs(project, item) });
  const lines = [
    '',
    'Scenarios (write the code that satisfies each one; its tests must validate it):',
  ];
  if (!scenarios.hasDeltaSpecs) {
    lines.push(`No delta specs were found for ${item.change}. The proposal and design are the source of the requirement.`);
  }
  for (const capability of scenarios.missingCapabilities) {
    lines.push(`The named capability ${capability} has no delta spec.`);
  }
  if (scenarios.requirements.length === 0 && scenarios.hasDeltaSpecs) {
    lines.push('No ADDED or MODIFIED requirement matches this task.');
  }
  if (scenarios.requirements.length && scenarioFullText(scenarios.requirements).length <= SCENARIO_LIMIT) {
    let spec = null;
    for (const requirement of scenarios.requirements) {
      if (requirement.specPath !== spec) {
        spec = requirement.specPath;
        lines.push(`From openspec/changes/${item.change}/${spec}:`);
      }
      lines.push(requirement.body);
    }
  } else if (scenarios.requirements.length) {
    for (const requirement of scenarios.requirements) {
      lines.push(`- Requirement: ${requirement.name} (${requirement.specPath})`);
      for (const scenario of requirement.scenarios) lines.push(`  - Scenario: ${scenario.name}`);
    }
    lines.push(`The full WHEN and THEN lines are in openspec/changes/${item.change}/specs/; open the spec file named for each requirement.`);
  }
  return `${lines.join('\n')}\n`;
}

function priorRejectionBlock(project, item, role) {
  if (!project || role === 'reviewer' || role === 'security-reviewer' || role === 'scribe') return '';
  const notes = priorRejections(project, item.change, item.id);
  if (notes.length === 0) return '';
  return `\nPrior rejections:\n${notes.join('\n')}\n`;
}

function taskClassOf(item) {
  return item.factory?.taskType === 'lightweight' ? 'lightweight' : 'code';
}

function currentAttempt(project, item) {
  return project && item.attemptId ? getAttempt(project, item.attemptId) : null;
}

function methodBlock(project, item, role) {
  const attempt = currentAttempt(project, item);
  const row = attempt ? describeAttemptMethod(project, attempt) : null;
  if (!row) return '';
  const lines = [describeMethod(row), ...describeCoverage(row)];
  if (role === 'reviewer' || role === 'security-reviewer') {
    lines.push(
      `Record a method review: idefactory method review ${row.attemptId} --verdict ACCEPT|REJECT --reviewer <id> --note "text". `
      + 'Reject the method when its reason class does not fit the diff.',
    );
  } else if (!row.review) {
    lines.push('A different role must record a method review before this attempt can be accepted.');
  }
  return `\nRed method:\n${lines.map((line) => `- ${line}`).join('\n')}\n`;
}

function acceptedBaselineBlock(project, item, role) {
  if (!project || (role !== 'reviewer' && role !== 'security-reviewer')) return '';
  const baseline = latestRunSession(project, item.change)?.testBaseline;
  if (baseline?.result !== 'accepted') return '';
  return `\nAccepted baseline (a failing baseline the run accepted for this HEAD only):\n- HEAD: ${baseline.sourceRevision}\n- Reason: ${baseline.reason || '(none recorded)'}\n- Accepted at: ${baseline.acceptedAt || 'unknown'}\n`;
}

function reopenBlock(project, item, role) {
  if (role !== 'reviewer' && role !== 'security-reviewer') return '';
  const attempt = currentAttempt(project, item);
  const lines = attempt ? describeReopens(attempt) : [];
  if (lines.length === 0) return '';
  return `\nReopened attempt (the earlier verdict does not cover the amended evidence):\n${lines.map((line) => `- ${line}`).join('\n')}\n`;
}

function checksLine(project, item) {
  if (!project) return (item.factory?.checks || []).join(', ') || '(default)';
  const { checks } = resolveRequirements(project, item);
  return checks.map((entry) => entry.kind).join(', ') || '(none)';
}

function requirementLines(project, item) {
  if (!project) return '';
  const { checks, advisory, problems, tier, testEffortGuideline } = resolveRequirements(project, item);
  const listed = checks.map((entry) => `${entry.kind} (${entry.sources.join(', ')})`).join(', ');
  const lines = [];
  if (tier) lines.push(`Risk tier: ${tier}`);
  if (testEffortGuideline) lines.push(`Test-effort guideline (${tier}): ${testEffortGuideline}`);
  lines.push(`Required checks: ${listed || 'none'}`);
  if (advisory.length) {
    const kinds = advisory.map((entry) => entry.kind).join(', ');
    lines.push(
      `Advisory checks: ${kinds} (inferred from the task text, no registered command; not enforced)`,
      'A human promotes an advisory check by listing it in the task factory block, or registers a command with idefactory checks add.',
    );
  }
  if (problems.length) {
    lines.push('Requirement problems (no attempt can start until fixed):', ...describeProblems(problems));
  }
  return `${lines.join('\n')}\n`;
}

function redExceptionBlock(project, item, role) {
  if (!project || (role !== 'reviewer' && role !== 'security-reviewer')) return '';
  const parts = [];
  const root = attemptsRoot(project);
  if (fs.existsSync(root)) {
    const lines = [];
    for (const name of fs.readdirSync(root).sort()) {
      if (!name.endsWith('.json')) continue;
      const attempt = getAttempt(project, name.slice(0, -'.json'.length));
      if (!attempt || attempt.change !== item.change || attempt.taskId !== item.id) continue;
      for (const row of listAttemptExceptions(project, attempt)) lines.push(`- ${describeException(row)}`);
    }
    if (lines.length) parts.push(`\nRed exceptions:\n${lines.join('\n')}\n`);
  }
  const declaredPaths = Array.isArray(item?.factory?.paths) ? item.factory.paths : [];
  const flaggedTests = scanExistenceOnlyTests(project, declaredPaths);
  if (flaggedTests.length) {
    const flagLines = flaggedTests.map((f) => `- ${f.path}: ${f.reason}`);
    parts.push(`\nAcceptance evidence warnings (file-existence-only tests):\n${flagLines.join('\n')}\n`);
  }
  return parts.join('');
}

function priorRejections(project, change, taskId) {
  const root = attemptsRoot(project);
  if (!fs.existsSync(root)) return [];
  const rows = [];
  for (const name of fs.readdirSync(root)) {
    if (!name.endsWith('.json')) continue;
    const attempt = getAttempt(project, name.slice(0, -'.json'.length));
    if (!attempt || attempt.change !== change || attempt.taskId !== taskId || !attempt.id) continue;
    const reviewReject = attempt.state === 'rejected' || attempt.evidence?.review?.verdict === 'REJECT';
    const securityReject = attempt.evidence?.securityReview?.verdict === 'REJECT';
    const outcomeReject = (Array.isArray(attempt.evidence?.poAcceptance) ? attempt.evidence.poAcceptance : [])
      .some((record) => record?.verdict === 'REJECT_OUTCOME');
    if (!reviewReject && !securityReject && !outcomeReject) continue;
    rows.push(attempt);
  }
  rows.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  const lines = [];
  const findingLines = (attempt, findings, prefix) => orderFindings(findings).map((finding) => (
    `- ${attempt.id} ${prefix}finding ${finding.id} [${finding.severity}] ${finding.location}: ${finding.requiredChange} (evidence: ${finding.evidence})`
  ));
  const findingsOf = (record) => (Array.isArray(record?.findings) ? record.findings.filter((item) => item && typeof item === 'object') : []);
  for (const attempt of rows) {
    if (attempt.state === 'rejected' || attempt.evidence?.review?.verdict === 'REJECT') {
      const findings = findingsOf(attempt.evidence?.review);
      const notes = attempt.evidence?.review?.notes || '';
      if (notes || findings.length === 0) lines.push(`- ${attempt.id}: ${notes}`);
      lines.push(...findingLines(attempt, findings, ''));
    }
    if (attempt.evidence?.securityReview?.verdict === 'REJECT') {
      const findings = findingsOf(attempt.evidence.securityReview);
      const note = attempt.evidence.securityReview.notes || (findings.length === 0 ? attempt.evidence.securityReview.verdict : '');
      if (note) lines.push(`- ${attempt.id} security review: ${note}`);
      lines.push(...findingLines(attempt, findings, 'security review '));
    }
    for (const record of (Array.isArray(attempt.evidence?.poAcceptance) ? attempt.evidence.poAcceptance : [])) {
      if (record?.verdict !== 'REJECT_OUTCOME') continue;
      const unmet = (Array.isArray(record.unmet) ? record.unmet : []).filter((entry) => typeof entry === 'string' && entry.trim());
      const suffix = record.note ? ` ${record.note}` : '';
      lines.push(`- ${attempt.id} outcome rejection: unmet criteria [${unmet.join('; ')}]${suffix}`);
    }
  }
  return lines;
}

function primaryRole(item) {
  if (item.factory?.route === 'quick') return 'engineer';
  const roles = item.factory?.roles || [];
  if (roles.includes('architect')) return 'architect';
  const implementer = roles.find((role) => !['reviewer', 'scribe', 'security-reviewer', 'test-engineer'].includes(role));
  return implementer || 'engineer';
}

export function renderWorkPacket(project, item, role) {
  return renderPacket({
    role,
    item,
    modelProfile: 'coding-standard',
    project,
  });
}

function readActiveChange(project) {
  const file = factoryPath(project, 'active-change.json');
  if (!fs.existsSync(file)) return '';
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).change || '';
  } catch {
    return '';
  }
}

function readConfig(project) {
  const file = path.join(project, '.factory', 'config.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(readText(file));
  } catch {
    return {};
  }
}

function assertChangeName(change) {
  if (!change || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(change)) {
    throw new ClassifiedError('invalid-usage', 'Usage: idefactory sync-tasks <change-name>');
  }
}

export { haltError };
