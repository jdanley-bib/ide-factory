# Tasks: Slice work vertically

## 1. Task Front Matter and Value-Brief Slice Parsing

- [ ] 1.1 Extend `parseFactoryBlock` and `classifyTask` in `src/lib/classify.mjs` to parse nested `slice` fields (`id`, `outcome`, `demo`, `priority`, `riskTier`, `dependsOn`), validate numeric `priority`, and merge `slice.dependsOn` into `dependencies`; verify with unit tests in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.
- [ ] 1.2 Add `src/lib/value-brief.mjs` to parse `openspec/changes/<change>/value-brief.md` `## Slices` entries (including numeric `priority` and WSJF `(businessValue + timeCriticality + riskReduction) / jobSize` calculation) and match slices to tasks explicitly via `factory.slice.id` (no positional or major-group fallback) with task-level precedence; verify with unit tests in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.

## 2. Sync Persistence and Advisory Slicing Warnings

- [ ] 2.1 Update `syncTasks`, `writeNewWorkItem`, `applyTitleAndProvenance`, and `applyRenumbers` in `src/lib/queue.mjs` to persist `slice` metadata on `.factory/work/` items from `value-brief.md` and `factory.slice`, preserve stored `slice` on attempted items, and keep `slice.dependsOn` participating in dependency drift; verify with unit tests in `test/slice-work-vertically.test.mjs` and existing reconciliation tests (`node --test test/reconcile*.test.mjs`).
- [ ] 2.2 Emit non-blocking `missing-slice-or-demo` and `horizontal-layer-plan` warnings from `syncTasks` in `src/lib/queue.mjs` and surface them in `src/lib/run.mjs` (stderr in text mode, `warnings` array in `--json`, exit code 0), leaving behavior without `value-brief.md` unchanged except for the warning; verify with CLI tests in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.

## 3. Priority-Ordered Ready Selection and Packet Rendering

- [ ] 3.1 Add `compareReadyItems` in `src/lib/work.mjs` (descending numeric `slice.priority`, then descending unfinished dependents count, then `compareWorkItems`) and apply it in `selectReady` and `selectReadyAcrossChanges` so `idefactory next` and `idefactory run` agree on value order; verify with unit and CLI tests in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.
- [ ] 3.2 Update `renderPacket` in `src/lib/queue.mjs` to include a `Slice` section (`outcome`, `demo`, `priority`, `riskTier`) when `item.slice` is present and omit it when absent; verify with packet rendering assertions in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.

## 4. Read-Model Projection and Full Regression Check

- [ ] 4.1 Extend `buildStatusDocument` in `src/lib/read-model.mjs` with read-only `sliceCoverage` (`total`, `withSlice`, `withDemo`, `withoutDemo`) and priority-ordered `readyQueue` entries (`change`, `task`, `priority`, `hasDemo`, `riskTier` only, omitting free-text prose and secrets); verify with `idefactory status --json` tests in `test/slice-work-vertically.test.mjs` run via `node --test test/slice-work-vertically.test.mjs`.
- [ ] 4.2 Run the full test suite (`npm test`) and confirm all existing and new tests pass with zero regressions and no unintended file writes.
