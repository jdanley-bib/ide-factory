# Design: budget-runs-per-work-item

## Context

`src/lib/run-session.mjs` currently stores session-wide counters (`agentSteps`, `completedTasks`, `failureCount`, `countedFailureIds`) and enforces `maxAgentSteps` (20), `maxTasks` (20), `maxWallClockMs` (4h), and `maxFailures` (5) across the entire change. `newRunRefusal` counts every non-resume session file ever created for the change against `run.maxNewRuns` (default 3). On long changes with many small healthy work items, earlier items' steps or failures exhaust the session and trigger `new-run-cap`.

## Goals / Non-Goals

- **Goals:**
  - Track agent steps, countable verification failures, and active wall-clock time per work item inside the run session.
  - Stop only the exhausted work item (marking it `blocked` with a clear budget stop reason) and advance the run loop to the next ready work item.
  - Keep a higher change-level safety ceiling so runaway changes still halt cleanly.
  - Replace the lifetime `run.maxNewRuns` cap with a UTC per-day cap `run.maxNewRunsPerDay`, keeping `run.maxNewRuns` as a working alias that prints a notice.
  - Surface per-work-item budget usage in `idefactory insights` (both JSON and text).
- **Non-Goals:**
  - Portfolio-wide cost or token budgets (`measure-cost-per-accepted-slice`).
  - General parking of non-budget blocked items (`park-blocked-work-items`).

## Decisions

### 1. Per-item budget tracking on the run session
Keep `schemaVersion: 1` for backward compatibility and add an optional `itemBudgets` map keyed by work-item id on the session object:
```json
"itemBudgets": {
  "1.1": {
    "agentSteps": 4,
    "failureCount": 1,
    "countedFailureIds": ["..."],
    "startedAt": "2026-12-07T20:00:00.000Z",
    "elapsedMs": 120000,
    "stoppedReason": null
  }
}
```
Existing sessions without `itemBudgets` remain valid and normalize to `{}`.

### 2. Per-item defaults vs. change-level safety ceiling
- Per-item defaults reuse the existing familiar values: `maxAgentSteps` 20, `maxFailures` 5, `maxWallClockMs` 14,400,000 ms (4 hours).
- Change-level safety ceilings default to generous multiples (or explicit `run.changeMaxAgentSteps`, `run.changeMaxFailures`, `run.changeMaxWallClockMs`) so a 30-item healthy change runs without hitting a session ceiling:
  - `changeMaxAgentSteps`: default `200` (or `max(200, maxAgentSteps * 10)`).
  - `changeMaxFailures`: default `25` (or `max(25, maxFailures * 5)`).
  - `changeMaxWallClockMs`: default `14_400_000` (4 hours per working segment, which pauses with a checkpoint and resumes cleanly without `--new-run`).
  - `maxTasks`: default raised or treated as per-session segment cap that pauses/continues cleanly, or default `50` so 30 healthy items never require `--new-run`.

### 3. Stopping an exhausted work item and continuing
When the active work item hits its per-item `maxAgentSteps`, `maxFailures`, or `maxWallClockMs`:
- Record `stoppedReason` (`max-agent-steps`, `max-failures`, or `wall-clock`) in `session.itemBudgets[item.id]`.
- Mark the work item `status: 'blocked'` with a structured `budgetStop` field (so `selectReady` skips it and any dependent items, and `park-blocked-work-items` can later unify it).
- Append a control event / ledger note naming the change, task, and budget reason.
- Continue the `while` loop in `orchestrate.mjs` to pick the next ready work item. If no ready work item remains, stop with `blocked`.

### 4. Daily new-run cap and `run.maxNewRuns` alias
- Add `run.maxNewRunsPerDay` (integer 1..20, default 3).
- `newRunRefusal` counts only non-resume session files for the change whose `startedAt` falls on the same UTC calendar date (`YYYY-MM-DD`) as `now`.
- If `run.maxNewRunsPerDay` is absent and `run.maxNewRuns` is set, use `run.maxNewRuns` and emit one stderr/output notice: `run.maxNewRuns is deprecated; use run.maxNewRunsPerDay instead.`
- If both are set, `run.maxNewRunsPerDay` wins.

### 5. Per-item budget metrics in `insights`
In `src/lib/insights.mjs`, aggregate `itemBudgets` across selected sessions (deduplicating or summing per `(change, taskId)` across sessions for the same item):
- `cost.perItem`: `{ items, agentSteps: summarize(...), failures: summarize(...), elapsedMs: summarize(...), stoppedByBudget }`
- Respect existing `--change`, `--since`, `--tool`, and `--by` filters, the `< 5` p90 guard, and the codes/ids/numbers-only rule.

## Risks / Trade-offs

- **Existing tests that assert session-level `max-agent-steps` / `max-failures` stops on a single-item change:** When a change has only one work item and that item exhausts its per-item budget, no other item is ready. We must be careful to preserve clear stop reporting (or keep single-item exhaustion behavior predictable) and update tests that specifically test the old lifetime cap.
- **UTC day boundary for `maxNewRunsPerDay`:** Using UTC calendar dates matches all other timestamps in `.factory/` and avoids host-timezone drift in CI and cloud agents.

## Open Questions

1. **Change-level safety ceiling defaults:** Are `changeMaxAgentSteps: 200`, `changeMaxFailures: 25`, and `maxTasks: 50` (with 4-hour segment pause) the right defaults, or should `maxTasks` be removed/uncapped for healthy items?
2. **Single-item exhaustion stop reason:** When a change has only 1 item and it hits its per-item `maxFailures` (5), should the run return `stopReason: 'blocked'` (because the item is blocked and nothing else is ready) or `max-failures`?
3. **Calendar day basis for `maxNewRunsPerDay`:** Confirm UTC calendar day (`YYYY-MM-DD`) vs. rolling 24-hour window.
4. **Deprecation notice channel:** Confirm printing the `run.maxNewRuns` notice to stderr (or stdout alongside run output) and also surfacing it in `idefactory doctor` as a warning.
