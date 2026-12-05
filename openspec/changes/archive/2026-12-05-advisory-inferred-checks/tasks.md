# Tasks

## 1. Red tests first

- [x] 1.1 Write the red test for the issue's first outcome in new `test/advisory-checks.test.mjs`: a project with only `unit` registered, a task titled with the word "security" and no `factory` block, `sync-tasks`, then `run` for that change. Assert the attempt starts and the packet has an `Advisory checks` line naming `dependency-audit` and `threat-review`. Verify: `node --test test/advisory-checks.test.mjs` fails on this test because the run stops with `requirement problems` for an unmapped kind, and for no other reason.
- [x] 1.2 Add red tests in the same file for plan-time reporting: with the same project, `doctor` exits non-zero and names the item, the kind, and `idefactory checks add <kind> --argv <part>...` for a task whose `factory` block lists `threat-review`; `checks preview` lists that kind as blocking with exit 1; for the plain security-title task both report the kinds as advisory with exit 0. Verify: `node --test test/advisory-checks.test.mjs` fails these tests for the missing output and exit codes.
- [x] 1.3 Add guard tests that must already pass: a task whose `factory` block lists `build` (unregistered) has a requirement problem and no attempt starts; a registered `build` that has no passing record makes `complete` fail naming `build`; a failing `build` record makes `complete` fail. Verify: these tests pass on the current code with `node --test test/advisory-checks.test.mjs`.

## 2. Record what classification inferred

- [x] 2.1 Make `classifyTask` return `inferred`, the fixed-order subset of `checks`, `verificationProfile`, `securityProfile` that the task's `factory` block did not set, keep it through the quick route, and store it as `factory.inferred` from `sync-tasks`, including filling in a missing record for an item that has no attempt when its classification equals the plan. Verify: new tests in `test/advisory-checks.test.mjs` cover the plain task, a block that sets `checks` and `verificationProfile` only, an existing item that gains its record, adopting a promotion through drift and `--apply`, an attempted item that stays without a record, and a quick-route item; `node --test test/queue.test.mjs test/advisory-checks.test.mjs` passes.
- [x] 2.2 Add the inferred list to the drift shape only when the stored item has one, so an attempted item with no record reports no drift. Verify: a new test in `test/advisory-checks.test.mjs` syncs an attempted item stored without `inferred` and gets no drift; `node --test test/advisory-checks.test.mjs test/reconcile.test.mjs` passes.

## 3. Split required and advisory checks

- [x] 3.1 Make `resolveRequirements` return required checks with a `basis` of `explicit`, `inferred`, or `registered`, and an `advisory` list with the reason, using the rules in design D2 and D3. Keep `requiredChecksFor` and `redKindsFor` on the required set only. Verify: the test from 1.1 gets past the attempt start, and `node --test test/requirements.test.mjs test/verification-evidence.test.mjs test/attempt.test.mjs` passes with new cases for a registered inferred kind, a listed kind, an explicit profile kind, an inferred undefined profile, and a stored item with no record.
- [x] 3.2 Make every `unmapped-kind` problem name the exact `idefactory checks add <kind> --argv <part>...` command, from one helper that `sync-tasks`, `doctor`, and `checks preview` also use. Verify: a test asserts the problem text from `requirements`, from `attempt start`, and from `run` contains the command.
- [x] 3.3 Give `requiredSecurityKinds` the project and judge security evidence on the required set: the security-patterned required kinds, else `threat-review` for an explicit `securityProfile`, else none. Update its callers in `attempt.mjs`. Verify: new cases in `test/risk-gates.test.mjs` cover the three new scenarios of the `risk-gates` delta, and `node --test test/risk-gates.test.mjs test/security-reject-recovery.test.mjs test/security-review-verdict.test.mjs` passes.

## 4. Disclose advisory checks

- [x] 4.1 Add an `Advisory checks` line, its reason, and the promote hint to the implementer and reviewer packets, and make the `Checks:` line list the required kinds. Verify: `node --test test/packet-scenarios.test.mjs test/queue.test.mjs` passes with a new packet case, and the test from 1.1 now asserts the line.
- [x] 4.2 Set the run request's `checks` to the required kinds and add `advisoryChecks`. Verify: `node --test test/orchestration.test.mjs` passes with an updated assertion and a new case; no existing request-shape test needs a change other than the intended field.
- [x] 4.3 Add `advisory` and per-check `basis` to `idefactory requirements` in text and `--json`, keeping `schemaVersion` 1. Verify: `node --test test/requirements.test.mjs` asserts the JSON fields and that nothing is written.

## 5. Report at plan time

- [x] 5.1 Add one function that returns blocking and advisory rows for the open work items, and use it in `sync-tasks` output. Verify: tests for the two `spec-to-backlog` reporting scenarios pass with `node --test test/queue.test.mjs test/advisory-checks.test.mjs`, and the exit code is zero for advisory rows.
- [x] 5.2 Make `checks preview` print blocking and advisory lists and the registering commands, and exit 1 only when a blocking row exists. Verify: the preview tests from 1.2 pass and `node --test test/checks-preview.test.mjs` still passes.
- [x] 5.3 Make `doctor` report a blocking row as an error and an advisory row or an unused profile kind as a warning. Verify: the doctor tests from 1.2 pass and `node --test test/doctor-foundations.test.mjs test/govern.test.mjs` passes.

## 6. Register one check

- [x] 6.1 Add `idefactory checks add <kind> --argv ... | --argv-file | --argv-json`: parse as `setup` does, reject a shell string, refuse to replace an entry, validate with the registry rules, and write one entry with the project working directory, 120000 ms, and no artifacts. Verify: new tests cover the three `verification-evidence` scenarios, and show `config.json` is byte-for-byte unchanged.
- [x] 6.2 Classify the command for the writer lease (`checks add` mutating, `checks preview` read-only), add its help and usage line, and update the frozen global help digest. Verify: `node --test test/writer-lease.test.mjs test/command-help.test.mjs test/help-guidance.test.mjs` passes, including a test that `checks add` fails with the lease-held error and leaves `checks.json` unchanged.

## 7. Documentation and skills

- [x] 7.1 Update `README.md`, `templates/skills/factory-build/SKILL.md`, and `templates/skills/factory-verify/SKILL.md` to say that inferred checks without a command are advisory, that a `factory` block promotes one, and that `checks add` registers one. Regenerate the adapter copies with `node src/cli.mjs upgrade` and `node scripts/build-adapter-history.mjs`. Verify: `node src/cli.mjs upgrade --dry-run` reports nothing to update, and the docs tests (`node --test test/docs-agree-on-red.test.mjs test/guidance-wording.test.mjs test/adapter-history.test.mjs`) pass.

## 8. Verification

- [x] 8.1 Run the whole suite and strict validation. Verify: `npm test` passes with no failing test, `npx openspec validate advisory-inferred-checks --strict` passes, and `git status` shows no change outside `src/`, `test/`, `templates/`, `README.md`, the generated adapter copies, and `openspec/`.
