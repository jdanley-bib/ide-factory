# Tasks

## 1. Records and time model

- [x] 1.1 Add `src/lib/insights.mjs` with the loader for attempts, control events, and run sessions in sorted order, counting unreadable and incomplete records; verify with `test/insights.test.mjs` cases for a corrupt attempt file, a corrupt event line, a corrupt session, and an attempt with no history.
- [x] 1.2 Add the active-time function (sorted timestamps, idle-gap rule, verification intervals always active, negative gaps contribute zero) and the `insights.idleGapMinutes` config read with a 30-minute default; verify with `test/insights-time.test.mjs` for the overnight gap, a 40-minute verification run, a configured limit, and a clock-skew pair.
- [x] 1.3 Add nearest-rank median and 90th percentile with the fewer-than-five guard; verify with table-driven unit tests for sample sizes 0, 1, 4, 5, and 10.

## 2. Metrics

- [x] 2.1 Compute flow metrics per state and for the planned-to-finalized span, with open attempts counted separately; verify with a fixture of finalized and open attempts and the expected counts, medians, and percentiles.
- [x] 2.2 Compute quality metrics: attempts per task, share needing more than one attempt, rejection share, first-pass verification share, and failing-test-to-first-pass time; verify with fixtures for the rework and first-pass scenarios in the spec.
- [x] 2.3 Compute verification metrics (runs, per-attempt median, failed, timed out, wall time) from the recorded start and finish; verify with the three-run 1, 1, 0 fixture.
- [x] 2.4 Compute friction metrics from events and sessions and count `command.error` events by command name as unclassified failures, and include the intervention counts by calling the existing autonomy report builder; verify with a test that the stops-by-code counts and the unclassified-by-command counts match the log and that the intervention counts equal those of `autonomy report` over the same range.
- [x] 2.5 Compute cost metrics with `tokens` as not observable unless sessions recorded host usage, then summed with the source and session count; verify with fixtures for no usage and for two sessions with usage.

## 3. Command

- [x] 3.1 Add `idefactory insights` with `--change`, `--since`, `--tool`, `--by`, and `--json`, text and JSON output with a schema version, the coverage and scope lines, and zero-count output for an empty project; verify with tests for text, JSON, an empty project, and a directory-digest test showing no file changes and no event appended.
- [x] 3.2 Validate `--since`, `--tool`, and `--by` and exit non-zero without writing on a bad value; verify with tests for a malformed `--since`, an unknown tool, and an unknown `--by`.
- [x] 3.3 Implement `--by week|change|tool` grouping in sorted order; verify with a fixture spanning two ISO weeks, two changes, and two tool labels.
- [x] 3.4 Add a test that a review note, an approval note, and a check log containing a secret-like string never appear in the text or JSON report; verify the test passes.
- [x] 3.5 Add the help entry for `insights` without changing the global usage text, mention the command in the README and the `factory-run` and `factory-coordinator` skills, copy to the adapter paths in use, and run `node scripts/build-adapter-history.mjs`; verify with `node --test test/command-help.test.mjs test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs test/help-guidance.test.mjs test/readme-adapters.test.mjs`.

## 4. Tool label

- [x] 4.1 Record the runtime tool label on a new attempt and add `tool` to the run-session reader's whitelist and to the session opener; verify with tests that an attempt created with `IDEFACTORY_TOOL=copilot` records `copilot`, that a session round-trips through read and write keeping `tool`, and that a record without it reads as `unknown`.
- [x] 4.2 Confirm that an invalid label is stored as `unknown` and that no authorization or blocked-state result changes with the label; verify with a test over the same records under two labels.

## 5. Integration

- [x] 5.1 Add a fixture project copied from a trimmed set of real attempt, event, and session shapes and a test that the report over it is byte-identical on two runs; verify the test passes.
- [x] 5.2 Run `npm test` and `npx openspec validate factory-insights --strict`; verify both exit zero.

## Workflow follow-up

- Run `idefactory insights` against this repository's own `.factory/` records and review the output for numbers that look wrong, then adjust the idle-gap default if needed. This needs a human to judge the figures, so it is not a factory work item.
- Archive the change after the project's review requirements are satisfied.
