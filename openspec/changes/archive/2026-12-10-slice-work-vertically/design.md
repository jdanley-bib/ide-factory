# Design: Slice work vertically

## Context

See `proposal.md` for motivation and scope. Currently:
- `src/lib/classify.mjs` parses an optional flat `factory:` YAML block under each checkbox in `openspec/changes/<change>/tasks.md` using `parseSimpleYaml`, which skips nested indentation beyond one level.
- `src/lib/queue.mjs` (`syncTasks`, `writeNewWorkItem`, `applyTitleAndProvenance`, `renderPacket`) writes `.factory/work/items/<change>--<id>.json` without any slice metadata and renders packets from title, acceptance criteria, `proposal.md` Why, and delta spec scenarios.
- `src/lib/work.mjs` (`selectReady`, `selectReadyAcrossChanges`) selects the first ready item in `listWorkItems` order (alphabetical by change, then numeric dotted task id via `compareTaskIds`).
- `src/lib/reconcile-diff.mjs` (`driftFor`, `gateShape`) detects drift on `taskType`, `checks`, `verificationProfile`, `route`, `dependencies`, and `inferred`.
- `src/lib/read-model.mjs` (`buildStatusDocument`) produces a read-only `schemaVersion: 1` JSON document with counts and sanitized `parkedItems`.
- `openspec/changes/<change>/value-brief.md` is authored by `/factory-intake` (from #81) with 1–5 vertical slices, but no parser reads it yet.

## Goals / Non-Goals

**Goals:**
- Represent vertical slice metadata (`id`, `outcome`, `demo`, `priority`, `riskTier`, `dependsOn`) cleanly on both OpenSpec task front matter and `.factory/work/` items.
- Ingest slices from `openspec/changes/<change>/value-brief.md` when present, supporting both an explicit numeric `priority` and WSJF inputs, with deterministic precedence when a task also declares `factory.slice`.
- Order ready work in `next` and `run` by value (`priority` descending, then dependency unblocking count descending, then dotted task id) using one shared comparator.
- Emit clear, non-blocking warnings from `sync-tasks` for missing slices/demos and for all-horizontal-layer changes without demos.
- Surface read-only slice coverage and ready-queue ordering in `status --json` without leaking free-text prose or secrets.

**Non-Goals:**
- Introducing a YAML dependency (keep zero-dependency parsing in `src/lib/classify.mjs`).
- Parallel execution of multiple ready work items.
- Hard-blocking `sync-tasks`, `next`, `run`, or `complete` on missing demos or horizontal-layer warnings.
- Changing `task-reconciliation` decision types or `--plan` / `--apply` CLI flags.

## Decisions

### 1. Task front-matter schema and zero-dependency nested `slice:` parsing
Extend `parseSimpleYaml` in `src/lib/classify.mjs` to support one level of nested mapping under `slice:` (in addition to existing flat keys under `factory:`):

```yaml
- [ ] 1.1 Add export endpoint and CLI view
  factory:
    slice:
      id: S1
      outcome: Operators can export daily status in one command
      demo: Run `idefactory status --json` and inspect the exported file
      priority: 12.5
      riskTier: low
      dependsOn: [1.0]
```

- **Rationale**: Keeps the `factory:` block idiomatic and readable without adding an external YAML parser. Numeric values for `priority` (integers or decimals, positive or zero) are parsed with `Number(...)` and validated with `Number.isFinite`; non-numeric values throw `ClassifiedError('task-configuration-invalid', ...)` matching `taskType` and `route`.
- **Dependencies merge**: `classifyTask` merges `slice.dependsOn` (array of task ids) with `factory.dependencies` (or inferred sequential dependency if `factory.dependencies` is omitted and `slice.dependsOn` is not explicitly set). Wait: if `slice.dependsOn` is explicitly provided (even as `[]`), it overrides sequential inference just like `factory.dependencies`, and when both `factory.dependencies` and `slice.dependsOn` are present, they are unioned without duplicates.
- **Alternative considered**: Putting slice fields directly as top-level `factory:` keys (`sliceOutcome`, `sliceDemo`, etc.). Rejected because Issue #89 specifically calls for `slice` fields and grouping them under `slice:` keeps `factory:` tidy and maps 1:1 to `item.slice`.

### 2. Parsing `openspec/changes/<change>/value-brief.md` in `src/lib/value-brief.mjs`
Create a dedicated, pure read-only parser module `src/lib/value-brief.mjs` exporting `readValueBriefSlices(project, change)`:
- Looks for `openspec/changes/<change>/value-brief.md`. Returns `{ exists: false, slices: [] }` when absent.
- Parses the `## Slices` section (case-insensitive heading match). Supports structured slice entries formatted as `### <slice-id>: <title>` or `- **<slice-id>**: ...` with key-value metadata lines (`outcome:`, `demo:` / `demo-script:`, `priority:`, `risk-tier:` / `riskTier:`, `depends-on:` / `dependsOn:`, and optional WSJF inputs `business-value:` / `businessValue:`, `time-criticality:` / `timeCriticality:`, `risk-reduction:` / `riskReduction:`, `job-size:` / `jobSize:`).
- **WSJF calculation**: When `priority` is not explicitly set on a slice and all four WSJF inputs are positive finite numbers (`jobSize > 0`), computes `priority = Number(((businessValue + timeCriticality + riskReduction) / jobSize).toFixed(2))`.
- **Matching slices to tasks**: Match **only** when a task's `factory.slice.id` matches a brief slice's `id` (case-insensitive). Do not fall back to major-group numbers (`1.*`), `tasks:` lists, or positional order; any open task without a matching `factory.slice.id` (and without its own inline `factory.slice.demo`) remains unlinked and triggers the non-blocking `missing-slice-or-demo` warning.
- **Precedence**: Task-level `factory.slice` fields override brief fields per-property; missing task-level fields inherit from the linked brief slice.
- **Alternative considered**: Falling back to major-group numbers or positional 1:1 matching when `factory.slice.id` is omitted, or requiring a JSON block inside `value-brief.md`. Rejected because explicit `factory.slice.id` linking avoids silent mis-attribution (matching `task-reconciliation`'s no-guessing rule), and structured Markdown key-value lines under `## Slices` stay human-readable while remaining deterministically parseable.

### Structured Slice Metadata Example

Below is the exact syntax accepted by both the `value-brief.md` parser (`src/lib/value-brief.mjs`) and the `tasks.md` front-matter parser (`src/lib/classify.mjs`) for the same slice (`S1`).

**`openspec/changes/<change>/value-brief.md` (`## Slices` entry):**

```markdown
## Slices

### S1: Priority-ordered ready queue
- outcome: Operators get the highest-value ready work item from `idefactory next` and `idefactory run`.
- demo: Run `idefactory sync-tasks demo-change && idefactory next --change demo-change` and verify the higher-priority ready task is selected.
- businessValue: 8
- timeCriticality: 5
- riskReduction: 3
- jobSize: 2
- riskTier: low
- dependsOn: []
```

**`openspec/changes/<change>/tasks.md` (`factory.slice` front-matter block):**

```yaml
- [ ] 1.1 Order ready work items by slice priority and verify with unit tests
  factory:
    slice:
      id: S1
      outcome: Operators get the highest-value ready work item from `idefactory next` and `idefactory run`.
      demo: Run `idefactory sync-tasks demo-change && idefactory next --change demo-change` and verify the higher-priority ready task is selected.
      priority: 8
      riskTier: low
      dependsOn: []
```

*WSJF note*: When `priority` is omitted on a brief slice and positive numeric `businessValue`, `timeCriticality`, `riskReduction`, and `jobSize` are supplied, `sync-tasks` computes `priority = (businessValue + timeCriticality + riskReduction) / jobSize` (rounded to 2 decimal places; in the example above, `(8 + 5 + 3) / 2 = 8`). Supplying an explicit numeric `priority` in either `value-brief.md` or `tasks.md` overrides the WSJF calculation, and any field set under `factory.slice` in `tasks.md` overrides the linked brief slice (a task linked via `id: S1` can omit fields it wants to inherit from `value-brief.md`).

### 3. Work-item `slice` persistence and reconciliation compatibility
Store normalized `slice` on `.factory/work/items/<change>--<id>.json` only when at least one slice field is present:
```json
"slice": {
  "id": "S1",
  "outcome": "...",
  "demo": "...",
  "priority": 12.5,
  "riskTier": "low",
  "dependsOn": ["1.0"]
}
```
- **In-flight safety**: In `applyTitleAndProvenance` (`src/lib/queue.mjs`), items that already have an attempt keep their stored `slice` unchanged (matching `acceptanceCriteria` and `factory`). Any change to `slice.dependsOn` already surfaces through `driftFor` because `dependsOn` feeds into `item.dependencies`. Unattempted items update their `slice` metadata on re-sync.
- **Renumbering**: `applyRenumbers` preserves `item.slice` on renumbered items.

### 4. Value-ordered ready selection (`src/lib/work.mjs`)
Introduce a shared comparator `compareReadyItems(a, b, unfinishedDependentsCount)`:
1. **Priority score descending**: Items with a finite numeric `slice.priority` rank ahead of items without one. Among two prioritized items, higher numeric `priority` comes first (`b.slice.priority - a.slice.priority`).
2. **Dependency unblocking descending**: Among items with equal priority (or both unprioritized), the item with more unfinished (non-`done`, non-held) sibling items depending on it comes first, so bottleneck dependencies clear earlier.
3. **Deterministic tie-breaker**: Existing `compareWorkItems(a, b)` (change name, then numeric dotted task id via `compareTaskIds`).

Both `selectReady(project, change)` and `selectReadyAcrossChanges(project)` filter to ready items (`isReady`) and sort with `compareReadyItems`, guaranteeing `idefactory next`, `idefactory run`, and `idefactory status --json` (`readyQueue`) agree on queue order.

### 5. Non-blocking advisory warnings in `sync-tasks`
Compute `warnings` in `syncTasks` (`src/lib/queue.mjs`) over open (non-`done`, non-held) work items of the synced change:
- **Missing slice / missing demo**: Collects open task ids missing `slice` or missing a non-empty `slice.demo`. Emits a structured warning `{ code: 'missing-slice-or-demo', tasks: [...], message: '...' }`.
- **Horizontal-layer warning**: Applies when the change has at least one open task, **zero** open tasks have a non-empty `slice.demo`, and **every** open task's title (or inferred kind) matches a horizontal technical layer heuristic:
  - Schema / data layer (`schema`, `migration`, `database`, `table`, `model`, `sql`, `prisma`, `drizzle`)
  - API / backend layer (`api`, `endpoint`, `route`, `controller`, `service`, `backend`, `handler`, `resolver`)
  - UI / frontend layer (`ui`, `frontend`, `component`, `page`, `view`, `screen`, `css`, `layout`, `form`)
  Emits `{ code: 'horizontal-layer-plan', message: '...' }`.
- **CLI surface (`src/lib/run.mjs`)**: Text mode prints warnings to stderr (matching `syncCheckLines`) and exits 0; `--json` includes `warnings: [...]` alongside existing keys (`ok`, `change`, `created`, `skipped`, `suggestions`, `drift`).

### 6. Work packet and read-model integration
- **Work packet (`src/lib/queue.mjs`)**: When `item.slice` has any of `outcome`, `demo`, `priority`, or `riskTier`, `renderPacket` inserts a compact `Slice:` block right after the task metadata and before `Why` / `Scenarios`. Omitted when `item.slice` is absent.
- **Read model (`src/lib/read-model.mjs`)**: `buildStatusDocument` computes:
  - `sliceCoverage`: `{ total, withSlice, withDemo, withoutDemo }` over non-held open/all items (let's scope to non-held items so dropped/deferred items don't skew coverage).
  - `readyQueue`: all ready items across changes sorted by `compareReadyItems`, projected to `{ change, task, priority, hasDemo, riskTier }` (`priority` is `number | null`, `riskTier` is `string | null`). Free-text `outcome` and `demo` are deliberately excluded to preserve the no-free-text / no-secrets contract of `factory-read-model`.

## Risks / Trade-offs

- **[Risk] Horizontal-layer heuristic false positives on short technical titles** → Mitigation: Require *every* open task in the change to match a layer keyword AND *none* to have a demo script; adding a demo script to even one slice suppresses the warning, and the warning is always non-blocking (exit 0).
- **[Risk] Unlinked tasks when `value-brief.md` exists** → Mitigation: `sync-tasks` matches only tasks that explicitly declare `factory.slice.id` and warns on any unlinked open task rather than guessing by position or major-group number (consistent with `task-reconciliation`).
- **[Risk] Changing `selectReady` order surprises existing tests that rely on dotted task-id order** → Mitigation: Items without `slice.priority` tie on priority and fall through to dependents count and then `compareTaskIds`; existing tasks with sequential dependencies (`1.2` depends on `1.1`) only have one ready item at a time anyway, preserving existing test behavior.
