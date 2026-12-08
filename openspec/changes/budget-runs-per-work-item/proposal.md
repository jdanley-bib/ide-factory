# Proposal

## Why

Run budgets (`defaultMaxAgentSteps`, `defaultMaxTasks`, `defaultMaxFailures`, wall clock) and `run.maxNewRuns` are currently counted across an entire change's lifetime. Long changes made of many healthy small work items hit the lifetime new-run cap or carry earlier failures into later items, stopping healthy work that should continue.

## What Changes

- Apply agent-step, failure, and wall-clock budgets per work item instead of only across the whole change; when one work item exhausts its per-item budget, stop that item and continue the run to the next ready item.
- Retain a higher change-level safety ceiling rolled up across the session so runaway changes still halt cleanly.
- Replace the lifetime `run.maxNewRuns` cap with a per-day cap (`run.maxNewRunsPerDay`) so a long change with many healthy items does not trip `new-run-cap`. Keep `run.maxNewRuns` as a backward-compatible alias that still works and prints a deprecation notice naming `run.maxNewRunsPerDay`.
- Report per-work-item budget usage (agent steps, failures, elapsed time, and items stopped by a per-item budget) in `idefactory insights`.

## Outcome and cost

This proposal adds no gate, check, or lockout; it scopes existing step, failure, and time budgets to each work item and replaces the lifetime new-run cap with a per-day cap to reduce false stops on healthy multi-item changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `bounded-run-sessions`: Scope agent-step, failure, and wall-clock budgets per work item with a change-level safety ceiling; stop only the exhausted item and continue to the next ready item; replace the lifetime `run.maxNewRuns` cap with a per-day cap (`run.maxNewRunsPerDay`) while keeping `run.maxNewRuns` as an alias with a notice.
- `performance-insights`: Report per-work-item budget usage (steps, failures, and budget-stopped items) derived from run-session records.

## Out of scope

- Cost or token budgets across the portfolio (tracked separately in `measure-cost-per-accepted-slice`).
- General work-item parking for non-budget blockers such as human gates or lockouts (tracked separately in `park-blocked-work-items`).

## Impact

- `src/lib/run-session.mjs` (per-item budget counters, change-level safety ceiling, `run.maxNewRunsPerDay` with `run.maxNewRuns` alias and notice)
- `src/lib/orchestrate.mjs` (per-item budget enforcement, stopping an exhausted work item and advancing to the next ready item)
- `src/lib/insights.mjs` (per-item budget usage reporting in JSON and text output)
- `src/lib/blocked-states.mjs`, `src/lib/command-help.mjs`, `README.md`, and run skill templates (updated cap name and behavior docs)
- Tests covering per-item budgets, 30-item healthy runs without `new-run-cap`, failing-item isolation, `run.maxNewRuns` alias notice, and `insights` output
