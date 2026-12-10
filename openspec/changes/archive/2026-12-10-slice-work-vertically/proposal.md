# Proposal: Slice work vertically with outcome, demo, and priority on every work item

## Why

`/factory-plan` runs `idefactory sync-tasks`, which converts each unchecked checkbox in `tasks.md` into a `.factory/work/` item with no outcome, priority score, vertical slice reference, or demo script (`src/lib/queue.mjs`, `src/lib/classify.mjs`). Dependencies come only from sequential id inference or optional YAML, `next` selects the first ready item by dotted task id rather than value, and horizontal-layer plans (schema, API, UI with no demoable increment) pass through `sync-tasks` silently. Adding vertical slice metadata from `value-brief.md` and task `factory:` blocks, ordering ready work by priority, and surfacing non-blocking slicing warnings aligns execution order with product value.

## What Changes

- **Task front matter and work-item `slice` fields**: Extend `parseFactoryBlock` and `classifyTask` (`src/lib/classify.mjs`) and work-item persistence (`src/lib/queue.mjs`, `src/lib/work.mjs`) to support optional `slice` metadata on each task and work item: `id` (optional slice reference), `outcome`, `demo` (demo script), `priority` (numeric score, or computed from WSJF fields in `value-brief.md`), `riskTier` (risk tier reference), and `dependsOn` (merged into work-item `dependencies`).
- **Value-brief slice ingestion in `sync-tasks`**: When `openspec/changes/<change>/value-brief.md` exists, `sync-tasks` parses its slices section (outcome, demo script, priority score or WSJF inputs, risk tier reference, depends-on) and attaches matching slice metadata to work items, with task-level `factory.slice` fields taking precedence over brief defaults.
- **Non-blocking slicing warnings in `sync-tasks`**:
  - Warn and list every open task that has no slice or no demo script (exit code remains 0).
  - Emit a horizontal-layer warning when every open task of a change matches horizontal technical layers (such as schema/database, API/backend, UI/frontend) and none has a demo script.
  - When no `value-brief.md` exists, `sync-tasks` preserves existing work-item creation and reconciliation behavior except for emitting the non-blocking warnings.
- **Value-ordered ready selection and packet rendering**:
  - Update `selectReady` and `selectReadyAcrossChanges` (`src/lib/work.mjs`, used by `idefactory next` and `idefactory run`) to select among ready items by highest numeric priority score first, then dependency unblocking order and dotted task id as deterministic tie-breakers.
  - Include a `Slice` section (outcome, demo script, priority score, risk tier reference) in rendered work packets (`src/lib/queue.mjs`) when slice metadata is present.
- **Read-model projection**: Extend `idefactory status --json` (`src/lib/read-model.mjs`) with read-only, secret-safe `sliceCoverage` counts and a priority-ordered `readyQueue` summary (keeping `schemaVersion: 1`).

## Out of Scope

- Parallel execution of multiple work items at once.
- Prioritization or scoring frameworks beyond a numeric `priority` field and the WSJF formula (`(businessValue + timeCriticality + riskReduction) / jobSize`) when supplied in `value-brief.md`.
- Hard-blocking `sync-tasks`, `next`, `run`, or `complete` on missing demos, missing slices, or horizontal-layer warnings (warnings are advisory only).
- Demo execution automation or PO acceptance gates (tracked separately).
- Rewriting `.factory/work/` reconciliation decisions or changing `task-reconciliation` semantics for in-flight items.

## Outcome and cost

This change adds two non-blocking advisory checks in `idefactory sync-tasks` (no hard gate and no lockout): a missing-slice/missing-demo warning and a horizontal-layer warning.

- **Observed friction / outcome**: Consumer plans (for example, `jdanl89/trader`'s `paper-trading-platform` change with 34 horizontal capability tasks) flow into `.factory/work/` without an outcome, priority, or demoable increment, causing the factory to build technical layers in task-id order instead of highest-value vertical slices. Surfacing missing-demo and horizontal-layer warnings at `sync-tasks` time gives the human and planner immediate feedback before implementation starts.
- **Cost**: One read of `openspec/changes/<change>/value-brief.md` (when present) and an in-memory pass over the change's open tasks during `sync-tasks`, plus warning lines on stderr / in `sync-tasks --json`. Exit codes remain zero and existing changes without a value brief continue to sync and execute without blocking.

## Capabilities

### New Capabilities

*(None — this change extends existing backlog sync, guided-build selection/packets, and read-model capabilities.)*

### Modified Capabilities

- `spec-to-backlog`: Parse `slice` metadata from task `factory:` blocks and `openspec/changes/<change>/value-brief.md`, store `slice` fields on `.factory/work/` items, and emit non-blocking warnings when tasks lack a slice/demo or when all tasks in a change are horizontal layers without demos.
- `guided-build`: Order ready work selection in `idefactory next` and `idefactory run` by descending priority score (with dependency/id tie-breaking) and render slice outcome, demo script, priority, and risk tier in work packets when present.
- `factory-read-model`: Expose read-only, sanitized `sliceCoverage` counts and priority-ordered `readyQueue` metadata in `idefactory status --json` while keeping `schemaVersion: 1` and excluding free-text notes or secrets.

*(Confirmed against `openspec/specs/`: `value-brief` governs `/factory-intake` drafting and is not broken; `task-reconciliation` already tracks `dependencies` drift and preserves in-flight items without requiring spec changes.)*

## Impact

- **Core library**: `src/lib/classify.mjs`, `src/lib/value-brief.mjs` (new parser module for reading `value-brief.md` slices), `src/lib/queue.mjs`, `src/lib/work.mjs`, `src/lib/read-model.mjs`, `src/lib/run.mjs` (`sync-tasks` CLI output and `--json` shape).
- **Backward compatibility**: Existing work items without `slice` metadata remain valid and sort after prioritized items in their existing dotted task-id order. Changes without `value-brief.md` behave identically except for the advisory warnings.
- **Tests**: Unit and CLI integration tests covering `value-brief.md` parsing (including WSJF calculation), `factory.slice` front-matter parsing and precedence, `sync-tasks` missing-demo and horizontal-layer warnings, priority-ordered `next` / `run` selection, packet rendering, reconciliation preservation, and `status --json` read-model output.
