# Proposal

## Why

One blocked work item currently stops the entire factory run even when other ready items exist in the same change. In consumer runs (e.g., `trader`), a single stalled item triggered repeated run stops while ready `todo` items remained untouched in `.factory/work/index.json`. `idefactory next` already respects readiness, but `idefactory run` does not park a blocked item to release the session to other ready work.

## What Changes

- Add a `parked` work-item status (with `parkedReason`, `unparkCondition`, `question`, and timestamp metadata) to represent items waiting on a human decision, an approval, or a changed dependency.
- Update `idefactory run` so that when an active work item stops on a human or external decision (such as `human-gate` or a human-actor blocked state), the run parks that item with its reason and unpark condition, records the event, and continues selecting the next ready, unparked work item.
- Automatically evaluate unpark conditions on subsequent runs (e.g., when a matching approval is recorded, a decision is recorded, or a blocking dependency completes) so parked items return to ready (`todo`) and are picked up automatically.
- When every remaining non-done work item is parked (or blocked/waiting with no ready items left), stop the run once with a summary that lists parked items first along with each item's reason/question and unpark condition.
- Surface `parked` counts and parked-item summaries in the factory read model (`idefactory status --json` and text run/status reports), listing parked items first in the run report.

## Out of Scope

- Parallel execution of multiple ready work items (covered separately by `run-slices-in-parallel`).
- Changing human approval authority rules or adding new approval gates.
- Modifying `HALT` behavior (a project-level `HALT` still stops the entire run immediately).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bounded-run-sessions`: Park items blocked on human or external decisions and continue the run to the next ready, unparked item; re-evaluate unpark conditions on later runs; stop once with a parked-first summary when no ready items remain.
- `blocked-states`: Classify parked work items with their park reason, question, and unpark condition, and report parked items first in run stop summaries while preserving live-state unpark resolution.
- `factory-read-model`: Include `parked` in `workCounts` and expose parked-item metadata (ids, reason code, unpark condition kind — without secrets or free-text notes) in `idefactory status --json`.

## Outcome and cost

This change adds no gate, check, or lockout.

## Impact

- `src/lib/work.mjs`: Add `parked` status, parking/unparking helpers, and ensure `isReady` / `selectReady` / `workCounts` handle `parked` items.
- `src/lib/orchestrate.mjs`: Park human/external-decision stops instead of halting the run while ready items exist; re-evaluate unpark conditions at run entry; format parked-first run summaries.
- `src/lib/blocked-states.mjs`: Support parked-item classification, unpark condition metadata, and live-state resolution when unparked.
- `src/lib/read-model.mjs`: Include `parked` in `workCounts` and sanitized parked summaries in `status --json`.
- `src/lib/run.mjs` & `src/lib/event-log.mjs`: Emit `work-item.parked` / `work-item.unparked` events and render parked items first in run output.
- Tests covering parking on human decision, continuing to ready items, automatic unparking on recorded decision/approval/dependency change, and all-parked run stop summary.
