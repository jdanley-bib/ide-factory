# Design

## Context

Today, `src/lib/work.mjs` defines four work-item statuses (`todo`, `in_progress`, `done`, `blocked`). `src/lib/orchestrate.mjs` already isolates per-item budget stops (`max-agent-steps`, `max-failures`, `wall-clock`) by marking the item `blocked` and continuing to the next ready item. However, when a work item hits a human or external decision stop (such as `human-gate` or a `human`-actor blocked state), `run` immediately stops the entire session even when other ready `todo` items exist in the change.

This change introduces a dedicated `parked` state with structured unpark conditions so `idefactory run` can park human/external-blocked items, continue executing ready items, automatically unpark items when their condition clears, and present parked items first in the run report.

## Goals / Non-Goals

**Goals:**
- Represent human/external-decision stalls distinctly from generic `blocked` items via status `parked` plus structured `parked` metadata (`reasonCode`, `question`, `unparkCondition`, `parkedAt`, `runId`).
- Allow `idefactory run` to park a human/external-blocked item and immediately continue with the next ready, unparked item in the same session.
- Re-evaluate `parked` items automatically at run entry against live state (approvals, recorded decisions, dependency completion) so unparking requires no extra manual command.
- Stop once with a parked-first summary when every remaining non-done item is parked (or no ready items remain).
- Expose `parked` counts and sanitized `parkedItems` metadata in `idefactory status --json`.

**Non-Goals:**
- Parallel execution of multiple ready items (`run-slices-in-parallel`).
- Changing human approval authority, principal verification, or `HALT` semantics.
- Introducing new gates, checks, or lockouts.

## Decisions

### 1. Work-item `parked` status and metadata shape
Add `'parked'` to `STATUSES` in `src/lib/work.mjs`. A parked work item stores:

```json
{
  "status": "parked",
  "parked": {
    "reasonCode": "approval-missing",
    "question": "Approve deploy action for task 1.2",
    "unparkCondition": {
      "kind": "approval",
      "ref": "deploy"
    },
    "parkedAt": "2026-12-08T22:00:00.000Z",
    "runId": "run-..."
  }
}
```

`unparkCondition.kind` is one of:
- `approval`: cleared when a valid matching approval exists in `.factory/approvals/` for `(change, task, action)`.
- `human-decision`: cleared when the underlying human-actor condition clears in live state (e.g., a capped lockout is resolved, setup decision is recorded, or an explicit decision/unpark is recorded).
- `dependency-change`: cleared when all referenced dependency task IDs in `unparkCondition.deps` (or `item.dependencies`) have status `done` and are not held.

`isReady()` already requires `normalizeStatus(item.status) === 'todo'`, so `parked` items are automatically excluded from `selectReady()` and `selectReadyAcrossChanges()`. `workCounts()` and `refreshIndex()` will include `parked`.

### 2. Parking during `idefactory run`
In `src/lib/orchestrate.mjs`:
- Before the selection loop, run `evaluateParkedItems(project, change, { now })` to check every `parked` item's `unparkCondition` against live state. For each item whose condition is satisfied, clear `item.parked`, set `status: 'todo'`, resolve its open `.factory/blocked/` record, and append a `work-item.unparked` event.
- Inside the loop, when an item encounters a parkable stop (e.g., `human-gate` or a `human`-actor blocked stop scoped to that item — excluding project-level `HALT`, change-level budget ceilings, `invalid-budget`, `invalid-session`, and `host-usage-unavailable`):
  1. Persist `status: 'parked'` and `parked` metadata on the work item.
  2. Record the blocked-state report under `.factory/blocked/<change>--<task>.json` with the park metadata and emit `work-item.parked`.
  3. Re-check for another ready, unparked item. If one exists, continue the loop in the same session.
  4. If no ready, unparked item remains, stop once and render the parked-first summary. Preserve `stopReason: 'human-gate'` when a single pending item stops on a human gate (while still emitting the parked-first summary); use `stopReason: 'blocked'` when all remaining items are parked across mixed or multiple blockers.

### 3. Guarded manual unpark command
Add `idefactory work unpark <taskId> --reason "<decision>" [--change <name>] [--path dir]` as a mutating command under the writer lease:
- Only unparks items whose status is `parked` with `unparkCondition.kind === 'human-decision'`.
- Refuses to bypass an active `approval` condition, an active reviewer lockout, or an unsatisfied `dependency-change` condition (live-state evaluation auto-unparks those when their underlying condition clears).
- Clears `item.parked`, transitions the item back to `todo`, records the decision reason, resolves the open `.factory/blocked/` record, and appends `work-item.unparked`.

### 4. Run report ordering and read-model safety
- When `idefactory run` produces a stop summary (text or JSON), parked items are listed first: each entry shows task id, reason code, question, and unpark condition.
- In `src/lib/read-model.mjs`, `WORK_STATUSES` adds `'parked'`, and `buildStatusDocument()` adds `parkedItems` containing only `{ change, task, reasonCode, unparkConditionKind, parkedAt }`. Free-text `question` is omitted from `status --json` so secrets cannot leak into the read model.

## Risks / Trade-offs

- **Backward compatibility of `workCounts`**: Existing callers expecting `{ todo, in_progress, done, blocked }` will now also see `parked: 0`. Additive key in JSON is backward-compatible; tests asserting exact `deepEqual` on `workCounts` will need updating.
- **Single-item `human-gate` preservation**: Preserving `stopReason: 'human-gate'` for a single pending item stopping on a human gate maintains compatibility with existing single-item `human-gate` callers and tests while still emitting the parked-first summary.
- **Dependent items**: If item B depends on parked item A, `isReady()` already treats B as not ready (since A is not `done`). B remains `todo` (waiting) rather than being marked `parked`, so only the root blocker A is listed as parked.
