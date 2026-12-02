# Tasks

## 1. One shared pre-mutation check

- [x] 1.1 Pin the current behavior first: add tests that run each evidence-shape refusal (bad inline JSON, mangled quotes, missing, empty, directory, non-object, and in-worktree file, an unsupported key, a wrong type, a contradicting verdict, caller-supplied check results) and assert the exact message, the non-zero exit, and a byte-identical attempt file; verify by running them against the unchanged code and seeing them pass.
- [x] 1.2 Extract `checkTransition(project, attemptId, nextState, { evidence, supplied })` from `transitionAttempt`, covering the lookup, the `TRANSITIONS` check, `rejectCallerSuppliedCheckResults`, `assertSuppliedEvidence`, and `validateEvidence` in the existing order, returning the loaded attempt, and make `transitionAttempt` call it before its first write; verify with the existing transition tests, which must pass unchanged, and a test that spies the order of checks.

## 2. Classify the evidence-input refusals

- [x] 2.1 Add the `invalid-evidence-input` row to `BLOCKED_TABLE` with retry class `safe`, the preflight option (not resolving), and the transition options, and add `retry-with-evidence-file` to `AUTHORITY` as `agent` with enforcement `none`; verify with `test/blocked-states.test.mjs` cases for the report, retry class, options, supported flags, and actor, and with the `AUTHORITY` completeness test.
- [x] 2.2 Carry the target state: add `targetState` to `blockedScope` for `attempt transition`, to the context and the report, and a `{state}` fill for command templates; choose `review-attempt` for `accepted` and `rejected` and `retry-with-evidence-file` otherwise, and make neither supported while a halt or lockout applies or when `TRANSITIONS` does not allow the target; verify with table tests for each target state, an active lockout, a HALT file, a changed attempt state, and an unknown target.
- [x] 2.3 Throw `BlockedError('...', 'invalid-evidence-input', ...)` with the existing message text at every throw in `src/lib/evidence-input.mjs`, in `assertSuppliedEvidence`, and in `rejectCallerSuppliedCheckResults`, leaving gate refusals, the illegal-transition error, the retry cap, and the security reviewer identity error as they are; verify with the tests from 1.1, which now also assert the code and still assert the unchanged text and attempt file, and with tests that those other refusals keep their codes.
- [x] 2.4 Persist the stop without evidence content: record the control event and the per-item record from the table message and not the thrown message, and record two identical refusals once; verify with a test that puts a secret-like token in bad inline JSON and finds it in no event and no `.factory/blocked` file, a test that the printed text is unchanged, and a test of one `blocked.recorded` event for two refusals.
- [x] 2.5 Confirm resolution and measurement: an open record resolves when the attempt state changes after a successful retry, and the stop is counted with a supported agent or independent option in the autonomy report and no longer as an `unclassified-failure` finding; verify with a test over the event log, `autonomy report`, and the reflection detector.

## 3. The preflight command

- [x] 3.1 Add the `attempt preflight` leaf to the command registry and help with the transition's evidence flags and `--json`, and name it in the `attempt transition` help; verify with `node --test test/command-help.test.mjs test/help-guidance.test.mjs` and a test that `help attempt preflight --json` lists the flags and the output fields.
- [x] 3.2 Implement the dispatch in `src/lib/run.mjs` to call `readTransitionEvidence` and `checkTransition` and print the text or the `--json` object (`ok`, ids, states, `halted`, `lockoutActive`, and the report when refused) with the exit code rules, without opening any write path; verify with tests for an acceptable transition, a refused input, a gate refusal, an illegal transition, a HALT file, and an active lockout.
- [x] 3.3 Prove it is read-only and agrees with the transition: for every outcome in 3.2, compare the `.factory` tree and the control events before and after, and for a table of inputs run the preflight and then the transition and assert the same `ok` and the same code and message; verify with those two tests.

## 4. Guidance

- [x] 4.1 Add the bounded-recovery paragraph and the route for an `unclassified` `attempt transition` stop to the block rendered by `scripts/build-guidance.mjs`, and name the preflight in the factory-review and factory-build skill text where it lists blocked codes; verify with `node --test test/guidance-block.test.mjs test/guidance-wording.test.mjs test/review-guidance.test.mjs` extended for the new wording.
- [x] 4.2 Regenerate the shipped templates and the copies in use with the repository's guidance script and `node scripts/build-adapter-history.mjs`; verify with `node --test test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs test/readme-adapters.test.mjs`.
- [x] 4.3 Update the README section on blocked states and evidence files to name the new code and the preflight; verify with a test or a grep in the README test that the command and code appear.

## 5. End-to-end recovery coverage

- [x] 5.1 Reproduce issue #58 end to end through the CLI: an attempt in `awaiting-review` with existing red and passing records, a mangled inline rejection, the classified `--json` report, the preflight, the rejection through an evidence file outside the project, and the final state; verify the report has the code, `retry: safe`, an independent option, and `supported: true`, that the red and verification records are byte-identical across the refusal, and that the original `blocked.recorded` event remains.
- [x] 5.2 Cover the old-stop and concurrency cases: a stop issued with the earlier `unclassified` shape recovers through the preflight route, a verdict recorded by another identity between refusal and retry makes the preflight `ok` false and the retry stop, and two concurrent verdicts leave one verdict and one refusal; verify with those three tests.
- [x] 5.3 Cover the gates that must not weaken: a UTF-16LE file written as PowerShell 5.1 writes it, an evidence file inside the worktree, a non-object file, an active lockout, a HALT file, a stale check at the awaiting-review handoff, and a security-sensitive item each refuse or stop as before; verify one test per case that asserts the refusal and an unchanged attempt.
- [x] 5.4 Cover the full path after the recovered rejection: the rejection follows the normal lockout workflow, a replacement attempt starts, a test-first correction records a failing red, an independent review accepts, and `complete` still requires its approval and distinct identities; verify with one test that ends in a finalized attempt and asserts that nothing in the recovery recorded an approval or an acceptance.

## 6. Verify

- [x] 6.1 Run the full suite with `npm test`, run `npx openspec validate classify-evidence-input-recovery --strict`, and confirm both pass; verify by their exit codes.

## Workflow follow-up

- Sync the delta specs and archive the change when it is accepted.
- Open a separate change for retaining check output on failed checks.
