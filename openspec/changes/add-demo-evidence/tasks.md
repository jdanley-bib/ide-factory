# Tasks: Record demo evidence for each slice

## 1. Demo Recording (Scan, Limits, Store, Bind)

- [ ] 1.1 Add `src/lib/demo-evidence.mjs` with `recordDemo`: resolve script/artifact paths inside the project root (rejecting escapes, directories, and unreadable files with `demo-artifact-invalid`), require a resolvable clean HEAD via `resolveGitBinding`/`gitSnapshot` (refusing with `demo-source-unbound` naming the first dirty path), and append the record to `attempt.evidence.demo`; verify with unit tests in `test/demo-evidence.test.mjs` covering a clean record, dirty refusal, missing file, and unknown attempt (`attempt-not-found`), run via `node --test test/demo-evidence.test.mjs`.
- [ ] 1.2 Add the built-in secrets pattern scan and size limits (10 MiB per file, 25 MiB combined) to `recordDemo`, validating every file before storing any byte, failing secrets with `demo-secret-detected` (path and rule id only, never the matched value) and oversize with `demo-artifact-too-large`; verify with tests in `test/demo-evidence.test.mjs` using a runtime-assembled seeded secret (contiguous value absent from the tree) asserting nothing is stored and the secret appears in no output, attempt file, or event, plus per-file and combined oversize cases.
- [ ] 1.3 Store validated bytes copy-by-digest under `factoryPath(project, 'demo', attemptId, '<digest>-<sanitized-basename>')`, append a codes/digests-only `demo.recorded` control event, and keep earlier records untouched (latest is current); verify with tests in `test/demo-evidence.test.mjs` asserting stored references and digests with no embedded bytes, a second recording appending, and stored files changed only under `.factory/demo/`.

## 2. Demo Status and Stale Detection

- [ ] 2.1 Export the existing `changedSince` helper from `src/lib/verification-evidence.mjs` without behavior change and add `demoStatus` in `src/lib/demo-evidence.mjs` mirroring `verifyStatus` (latest record, `missing`/`stale`/`valid` state, reason, revision, recordedAt, script/artifact references, per-criterion coverage from the work item's `acceptanceCriteria`, read-only, exit-zero states); verify with tests in `test/demo-evidence.test.mjs` for missing, valid-covered, and uncovered states in text and `--json` (schemaVersion 1) forms, plus a directory-digest assertion that status writes nothing.
- [ ] 2.2 Implement stale rules in `demoStatus`: malformed record or stored path escaping `.factory/demo/<attemptId>/`, snapshot error or dirty worktree, non-ancestor revision, git error (fail closed), first non-run-state changed path named as the reason, and missing/digest-mismatched stored files named as the reason, with run-state-only HEAD movement staying valid; verify with tests in `test/demo-evidence.test.mjs` for product-change stale (reason names the path), run-state-commit valid, tampered artifact stale, and non-git/unresolvable stale.

## 3. CLI Surface, Help, Failure Catalog, and Run-State Routing

- [ ] 3.1 Wire `idefactory demo record <attemptId> --script <file> --artifact <path>...` and `idefactory demo status <attemptId> [--json] [--path dir]` in `src/lib/run.mjs` following the `verify` handlers (status before the HALT check, record after it), register `demo record` as a mutating writer-lease command in `src/lib/writer-lease.mjs` while `demo status` stays read-only, and add help leaves in `src/lib/command-help.mjs`; verify with CLI tests in `test/demo-evidence.test.mjs` (record/status round-trip through the real CLI, HALT refusal on record) and `node --test test/command-help.test.mjs test/writer-lease.test.mjs`.
- [ ] 3.2 Add `demo-secret-detected`, `demo-artifact-invalid`, `demo-artifact-too-large`, and `demo-source-unbound` to `src/lib/failure-catalog.mjs` (retry `only-after-change`) so `help failures` documents them; verify with `node --test test/failure-conformance.test.mjs` and a CLI check that each refusal prints its documented code.
- [ ] 3.3 Treat `.factory/demo/` as factory run-state: add `'demo'` to `MOVED_TOP_LEVEL` in `src/lib/layout.mjs` and `'.factory/demo/'` to `FACTORY_RUN_STATE_PREFIXES` in `src/lib/verification-evidence.mjs`; verify with tests in `test/demo-evidence.test.mjs` that storing a demo does not dirty the next clean-HEAD check recording at the same HEAD and that a demo-only commit keeps an earlier check record valid, plus existing state-location tests (`node --test test/state-location.test.mjs`).

## 4. Scrap Integration and Full Regression

- [ ] 4.1 Extend scrap inspection in `src/lib/scrap.mjs` to collect `.factory/demo/<attemptId>` for attempts of the scrapped change beside their attempt files, honoring the same dry-run/remove flow; verify with tests in `test/demo-evidence.test.mjs` (or the existing scrap suite) showing a scrapped change's demo directories are listed and removed, run via `node --test test/scrap*.test.mjs test/demo-evidence.test.mjs`.
- [ ] 4.2 Run the full suite (`npm test`) and `openspec validate add-demo-evidence --strict`; verify both exit zero with no regressions and no unintended file writes outside `.factory/demo/` and the attempt file during recording.

## Workflow follow-up

- Archive the change after the project's review requirements are satisfied.
- Verify the archived result.
