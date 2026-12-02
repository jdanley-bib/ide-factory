# Tasks

## 1. Classify the handoff

- [x] 1.1 Expose the per-kind check state the awaiting-review gate already computes (valid, failed, untrusted, stale, missing) next to the reason, without changing how a verdict is reached; verify with a unit test that a clean, a dirty, a failed, and an unrecorded check map to `valid`, `stale`, `failed`, and `missing`.
- [x] 1.2 Add the `checks-unmet` and `evidence-stale` rows to `BLOCKED_TABLE` with retry classes `only-after-change` and `safe` and the options in the spec, and reuse `verify status`, the transition, and `verify run` registry entries; verify with `test/blocked-states.test.mjs` cases for the report, options, supported flags, retry class, and actor of each code, and that every advertised option is accepted by the command registry.
- [x] 1.3 Throw `BlockedError` at the awaiting-review gate with the priority `red-missing`, then `checks-unmet`, then `evidence-stale`, keeping the message text byte for byte; verify with transition tests for stale, missing, failed, absent red, and mixed causes, each asserting the code, the unchanged message, and an unchanged attempt file.
- [x] 1.4 Update any help or guidance text that defines the `safe` retry class to say it means no factory record has to change; verify with `node --test test/command-help.test.mjs test/help-guidance.test.mjs`.

## 2. Recovery and recording

- [x] 2.1 Reproduce the issue: put an untracked file in the worktree, run the transition to `awaiting-review`, read the report with `--json`, remove the file, repeat, and confirm success without a new `verify run`; verify with an integration test that also asserts the check records are unchanged and no approval or acceptance exists.
- [x] 2.2 Confirm the gates still hold: a dirty worktree, a missing check, an absent red, a security-sensitive item, an active lockout, and a halt each still refuse the transition; verify with one test per gate asserting the refusal and an unchanged attempt.
- [x] 2.3 Record the new stops through `recordStop` and add the live-evaluation resolution for `evidence-stale` and `checks-unmet`; verify with a test that an open record resolves with kind `evidence-valid` once every check and red is valid, stays open while the worktree is dirty, and does not run a check.
- [x] 2.4 Confirm that two concurrent refused transitions write one `blocked.recorded` event and that an `evidence-stale` stop is counted as having a supported agent option in the autonomy report; verify with a test over the event log and `autonomy report`.

## 3. Early refusal of an in-worktree evidence file

- [x] 3.1 Add the refusal in `src/lib/evidence-input.mjs` using git and the verification gate's dirtiness predicate, applied only to a path inside a git worktree project; verify with `test/evidence-input.test.mjs` cases for an untracked file, an ignored file, a factory run-state file, a temp-dir file, and a non-git project.
- [x] 3.2 Confirm the refusal names the path and cause, leaves the attempt and the file unchanged, and that inline `--evidence` is unaffected; verify with tests that compare the attempt file before and after.

## 4. Docs and integration

- [x] 4.1 Mention the two codes and the safe retry in the packet and the `factory-build` and `factory-run` skills only if their text lists blocked codes; copy to the adapter paths in use and run `node scripts/build-adapter-history.mjs`; verify with `node --test test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs test/readme-adapters.test.mjs`.
- [x] 4.2 Run the full suite and `npx openspec validate classify-handoff-failures --strict`; verify both pass.
