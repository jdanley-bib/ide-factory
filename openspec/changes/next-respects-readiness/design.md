# Design

## Context

`isReady(project, item, allItems)` in `src/lib/work.mjs` is the one readiness rule: status `todo`, not held, and every dependency present, not held, and `done`. `selectReady(project, change)` returns the first ready item in a change. `run` uses it through `orchestrate.mjs`. `buildPacket` uses it first but then falls back to any `todo` item, and `selectAcrossChanges` never calls it.

`next` already returns the `no-ready-work` report for an empty result, with the `sync-tasks` and `status` options, and an existing test pins the text "No ready To Do work item".

See proposal.md - Why for the motivation.

## Goals / Non-Goals

**Goals:**
- `next` and `run` agree on what is ready.
- An empty result says why, so the agent need not guess.

**Non-Goals:**
- A new stop code or a new option. `no-ready-work` already fits.
- Changing `run`.

## Decisions

**1. Delete the fallback and reuse `isReady`.** `buildPacket` uses `selectReady` for a change. `selectAcrossChanges` walks the items and returns the first one `isReady` accepts, passing the siblings of its own change so each readiness check reads one change's items once. Alternative: keep the fallback behind a flag. Rejected because the fallback is the defect, and a flag keeps the wrong default.

**2. The empty result carries a waiting list.** `todo` items that are not ready are listed with the dependency ids that are not done (or missing). The text shows the count and the first three. The JSON adds `waiting` as an array of `{change, task, waitingOn}`. Existing JSON keys, the exit code, and the report are unchanged. Alternative: leave the text as is. Rejected because "no ready work" with `todo` items left looks like a bug without the reason.

**3. Held items are not waiting.** A held item is deferred or dropped on purpose, so it is left out of the waiting list as well as out of selection.

## Risks / Trade-offs

- A backlog with a cycle or a dependency on a missing id has no ready item. The empty result now says so instead of starting a task that can never be unblocked, and names the missing dependency id.
- An agent that never read the empty case now meets it more often. The report already offers `sync-tasks` and `status`, and the skills already tell the agent to branch on the report.

## Migration Plan

No data migration. The change takes effect on the next `next` call.

## Open Questions

None.
