# Proposal

## Why

GitHub issue #56 also reports that `idefactory next --change <name>` can hand out a work item whose dependencies are not finished. `buildPacket` in `src/lib/queue.mjs` asks for the first ready item, and when there is none it falls back to the first item with status `todo`. Without `--change`, `selectAcrossChanges` does the same: it prefers a `todo` item with no dependencies and otherwise returns any `todo` item. A held item (`deferred` or `dropped`) can be returned too.

`idefactory run` does not behave this way. It picks the item in progress or the first ready item, and stops with `blocked` and the `no-ready-work` report when there is neither. So the two commands disagree about the same backlog. An agent that reads `next` first starts a task before its dependency exists, then fails later in a confusing place.

The empty case is already handled: `next` prints the `no-ready-work` report with `sync-tasks` and `status` options when no packet is built. The only defect is that the fallback means that case is never reached while any `todo` remains.

## What Changes

- Make `next` build a packet only for a ready item: status `todo`, not held, every dependency done and not held. This applies with and without `--change`.
- When no item is ready, return the existing empty result and the `no-ready-work` report, as `run` does.
- Name what is waiting in the empty result. The text says how many `todo` items wait and, for the first few, the unfinished dependencies each waits on. The JSON result carries the same as a `waiting` list of change, task, and dependency ids.
- Select across changes by the same readiness rule, so the first ready item is chosen and a `todo` item with unfinished dependencies is never chosen.
- Keep `next` text-only, one role per packet, and halted when `HALT` exists. Do not change `run`.
- **BREAKING**: a caller that relied on `next` returning a blocked `todo` item now gets the empty result. That caller was starting work out of order.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `guided-build`: `next` selects only ready work and reports what waits when none is ready.

## Impact

- `src/lib/queue.mjs`: `buildPacket` and `selectAcrossChanges` use `isReady` and `selectReady` from `src/lib/work.mjs`. `src/lib/run.mjs` passes the waiting list into the JSON and text output.
- Tests: `test/blocked-states.test.mjs` (existing empty-case test keeps its text), `test/queue.test.mjs` or the `next` tests, plus a new test for a dependency chain and for a held item.
- No spec text for `no-ready-work` changes. No new dependencies.

Out of scope:

- Changing how `run` selects work.
- Starting the next ready item on the agent's behalf, or reordering the backlog.
- Treating a `blocked` or `in_progress` item as ready.
- Changes to how dependencies are written in `tasks.md` or synced into work items.
