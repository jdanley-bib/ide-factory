# Tasks

## 1. Work-item `parked` state and helpers

- [x] 1.1 Add `parked` to `STATUSES` and `workCounts()` in `src/lib/work.mjs`, plus `parkWorkItem()` and `unparkWorkItem()` helpers that persist and clear `item.parked` (`reasonCode`, `question`, `unparkCondition`, `parkedAt`, `runId`) and refresh `.factory/work/index.json`. Verify with unit tests in `test/work-park.test.mjs` checking `parkWorkItem`, `unparkWorkItem`, `isReady` skipping parked items, and `workCounts`.
- [x] 1.2 Implement live-state unpark condition evaluation (`approval`, `human-decision`, `dependency-change`) in `src/lib/work.mjs` (or a dedicated helper) so parked items whose conditions are met can be detected deterministically. Verify with unit tests in `test/work-park.test.mjs` covering each unpark condition kind (met vs. unmet).
- [x] 1.3 Add guarded `idefactory work unpark <taskId> --reason "<decision>"` in `src/lib/run.mjs` (under the writer lease) that unparks `human-decision` parked items and refuses to bypass active approvals, lockouts, or unsatisfied dependencies. Verify with CLI tests in `test/work-park.test.mjs`.

## 2. Run orchestration: park, continue, and auto-unpark

- [x] 2.1 Update `src/lib/orchestrate.mjs` to evaluate parked items at run entry before item selection, transitioning satisfied items back to `todo`, resolving their open `.factory/blocked/` records, and appending `work-item.unparked` events. Verify with an integration test in `test/run-park-blocked.test.mjs` showing that recording a decision or approval unparks item A and the next `idefactory run` picks it up.
- [x] 2.2 Update `src/lib/orchestrate.mjs` so that when an active work item hits a human or external decision stop (e.g., `human-gate` or a `human`-actor blocked state), the run parks that item with its reason, question, and unpark condition, appends `work-item.parked`, and continues to the next ready, unparked work item without closing the session. Verify with an integration test in `test/run-park-blocked.test.mjs` where item A hits a human gate and item B is ready, confirming A is parked and the run emits work for B.
- [x] 2.3 Update `src/lib/orchestrate.mjs` and `src/lib/run.mjs` so that when every remaining non-done item is parked (or no ready, unparked item remains while parked items exist), the run stops once with no orchestration request and renders a summary listing parked items first with each item's id, reason, question, and unpark condition. Verify with an integration test in `test/run-park-blocked.test.mjs` covering all-parked stop output in both text and `--json` modes.

## 3. Blocked-state records and read model

- [x] 3.1 Update `src/lib/blocked-states.mjs` to include park metadata (`reasonCode`, `question`, `unparkCondition`) in parked blocked-state reports and resolve open parked records when live-state unparking occurs. Verify with unit tests in `test/blocked-states.test.mjs`.
- [x] 3.2 Update `src/lib/read-model.mjs` to include `parked` in `workCounts` and a sanitized `parkedItems` array (`change`, `task`, `reasonCode`, `unparkConditionKind`, `parkedAt`) in `idefactory status --json`, excluding free-text questions and secrets. Verify with unit tests in `test/read-model.test.mjs` confirming counts, fields, and secret redaction.

## 4. Regression verification

- [x] 4.1 Run the full test suite (`npm test`) and fix any existing test assertions affected by adding `parked: 0` to `workCounts`. Verify that `npm test` passes with zero failures.
