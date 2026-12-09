# Tasks

## 1. Per-item budget state and daily new-run cap

- [x] 1.1 Add optional `itemBudgets` per-work-item counters (`agentSteps`, `failureCount`, `countedFailureIds`, `startedAt`, `elapsedMs`, `stoppedReason`) and change-level safety ceiling fields to `src/lib/run-session.mjs`, keeping schema version 1 backward-compatible. Verify with a unit test that validates legacy sessions without `itemBudgets` and persists/reads updated per-item counters.
- [x] 1.2 Replace `resolveMaxNewRuns` and `newRunRefusal` in `src/lib/run-session.mjs` with `run.maxNewRunsPerDay` counted per UTC calendar day, keeping `run.maxNewRuns` as a working alias that emits a notice naming `run.maxNewRunsPerDay` (and giving `run.maxNewRunsPerDay` precedence when both are set). Verify with unit tests covering same-day cap, next-UTC-day reset, resumed sessions excluded, and the `run.maxNewRuns` alias notice.

## 2. Per-item enforcement and isolation in the run loop

- [x] 2.1 Update `src/lib/orchestrate.mjs` to track agent steps, countable verification failures, and wall-clock time per work item; when an item exhausts its per-item budget, mark it `blocked` with its budget stop reason and continue selecting the next ready work item, while enforcing the rolled-up change-level safety ceiling. Verify with integration tests: (a) a work item failing 5 times stops while the next ready item proceeds, (b) 30 healthy work items complete without hitting `new-run-cap`, and (c) hitting the change-level safety ceiling closes the session.
- [x] 2.2 Update `src/lib/blocked-states.mjs` and `src/lib/authority.mjs` messages that name `run.maxNewRuns` so they name `run.maxNewRunsPerDay`. Verify with unit tests checking `new-run-cap` blocked report text.

## 3. Insights per-item budget reporting

- [x] 3.1 Extend `src/lib/insights.mjs` to aggregate `itemBudgets` from run sessions into `cost.perItem` (agent steps, failures, elapsed time, and budget-stopped item count) in both JSON and text output, ignoring legacy sessions that lack `itemBudgets`. Verify with unit tests covering populated `itemBudgets`, legacy sessions, `--json`, and `--by` grouping.

## 4. Docs, help, and verification

- [x] 4.1 Update `src/lib/command-help.mjs`, `README.md`, and run skill templates (`templates/skills/factory-run/SKILL.md` and `templates/rules/factory.md` if applicable), then regenerate adapter copies with `node src/cli.mjs upgrade` and `node scripts/build-adapter-history.mjs`. Verify with `node src/cli.mjs upgrade --dry-run` reporting 0 updates and existing command-help/guidance tests passing.
- [x] 4.2 Run the full test suite (`npm test`), `npx openspec validate budget-runs-per-work-item --strict`, and `npm run secretlint`, fixing any regressions. Verify all tests pass and validation/secretlint exit 0.
