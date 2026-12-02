# Design

## Context

Red-first is enforced in five places and described in another dozen. See `proposal.md` for the motivation.

- **Gates.** `validateEvidence` in `src/lib/attempt.mjs` refuses `verifying` and `awaiting-review` while a required test kind has `redSatisfaction === 'missing'`. `assertChecksPassed` in `src/lib/complete.mjs` does the same at completion and raises `red-missing`. `assertMethodAccepted` blocks acceptance of an attempt whose proposed method has no `ACCEPT` review.
- **Steering text.** `nextAction` in `src/lib/orchestrate.mjs` and `renderPacket` in `src/lib/queue.mjs` tell the engineer to write a failing test, name `red-confirmed`, and print a `Red required for` line. The skills, charters, rules, `governance.md`, and the review command repeat it.
- **Stops.** `verify run --red` closes a run session with `vacuous-red`, and `evaluateConditionStop` holds that stop until a method, exception, invalidation, or genuine red exists. A `red-missing` blocked record resolves only on a state change or a new attempt.
- **The shared set.** `resolveRequirements(...).redKinds` feeds the gates and also the optional red commands (`red list`, `red waive`, `red reuse`, `attempt reopen`, `method propose`) and `verify status`.

The scenarios a task must satisfy live in `openspec/changes/<change>/specs/**/spec.md`. The packet reads only `tasks.md`, so nothing connects the engineer or the reviewer to them.

## Goals / Non-Goals

**Goals:**
- Remove every red precondition without removing the red commands, so no existing record or attempt becomes invalid.
- Give the engineer and the reviewer the same statement of the requirement: the proposal's Why and the delta-spec scenarios.
- Keep the change to guidance and gate code. No new state is stored on a work item or an attempt.

**Non-Goals:**
- A mechanical check that a test covers a scenario. The CLI does not parse tests.
- A flag to bring the red gate back.
- Changing verification at a clean HEAD, the human gate, lockouts, or review by a different role.

## Decisions

**1. Make the gates pass; leave `redKindsFor` and the red modules in place.** `redKindsFor` still returns the test kinds in the resolved set, now read as "kinds a red may be recorded for". The gate branches in `attempt.mjs` and `complete.mjs` are deleted, along with their imports of `redSatisfaction`. `red-missing` in `handoff.mjs` goes with them. Alternative: delete the red subsystem. Rejected because stored attempts carry reds, exceptions, methods, and invalidations that must stay readable, and the human chose to keep the commands as optional evidence.

**2. A proposed method keeps its review gate.** `assertMethodAccepted` is unchanged. A method exists only when someone proposes it, and guidance no longer suggests it. Alternative: ignore methods at acceptance. Rejected because a reviewer who was asked for a method review would then find the record silently inert.

**3. A `vacuous-red` stop never holds.** `evaluateConditionStop` returns `{ holds: false, resolution: 'red-not-required' }` for it. The stop is still written, so an explicit `--red` run that passes is recorded and reported, and the next `run` reopens the session and continues. This also frees sessions that were closed with `vacuous-red` before the change. Alternative: stop `verify run --red` from closing the session at all. Rejected because it rewrites the stop, event, autonomy, and blocked-state requirements for no change in what the user sees. `retry-cap` after the fourth identical failure still applies to explicit red runs.

**4. Keep the `red-missing` row and resolve its open records.** The row stays in `BLOCKED_TABLE` so stored records read and print. `resolutionFor` in `blocked-states.mjs` returns `{ kind: 'red-not-required', id: null }` for an open `red-missing` record before the other rules, and `evidenceIsValid` stops requiring every red state to be non-missing. Alternative: remove the row. Rejected because a stored record with an unknown code would fail to read.

**5. Show a red state only when one exists.** `renderVerifyStatusText` and the `status` line in `govern.mjs` print a red entry only when its state is not `missing`. The JSON `reds` array is unchanged for schema stability. `requirements` text prints `Red may be recorded for:` and its JSON keeps `redKinds`.

**6. One reader builds the packet's requirement text.** A new `src/lib/change-scenarios.mjs` exports `readChangeWhy(project, change)` and `readChangeScenarios(project, change, { specs })`. It reads `proposal.md` and `specs/**/spec.md` under `openspec/changes/<change>/`. For each spec file it keeps the `## ADDED Requirements` and `## MODIFIED Requirements` sections and splits them on `### Requirement:` and `#### Scenario:` headings. The capability path is the file's directory relative to `specs/`. The packet renders the full text; when the total passes 12000 characters it renders requirement and scenario names with the capability path. The why text is cut at 1500 characters. The same function serves every role, so the reviewer's packet matches the engineer's.

**7. Narrow by capability, read live.** A task may carry `specs: [capability-path, ...]` in its factory block. The packet reads the block from `tasks.md` at render time with the existing `parseFactoryBlock`, and does not store the key on the work item. Scenario selection is guidance, so a change to the key needs no reconciliation and no change to `classifyTask` or the reconcile diff. Alternative: link each task to requirement names. Rejected as more authoring burden than a capability list, with the same reviewer-judgment limit.

**8. Rewrite guidance in place; keep the `factory-tdd` name.** The factory-tdd skill keeps its directory and becomes the "write code and validating tests together" procedure: restate the scenario as an observable behavior, write the code, add or update tests that assert the scenario's WHEN and THEN, run `verify run --check <kind>`, and do not weaken an existing test to make it pass. The factory-build skill drops the redirect to a separately installed `test-driven-development` skill. A short Optional red section in factory-build and factory-verify keeps what the existing guidance requirements need: the commands, the warning before a waiver, `red invalidate`, and that a waiver replaces no verification. Renaming the skill would retire files in every adapter and is left out.

**9. The reviewer judges coverage.** The reviewer reads each packet scenario against the diff and the tests and records the result in the transition note. The CLI does not parse the note.

## Risks / Trade-offs

- [A test that never failed can pass without exercising the scenario] → The reviewer duty names this: check the test asserts the scenario's THEN. `--red` stays available for anyone who wants proof a test can fail. Verification at a clean HEAD stays required.
- [The reviewer is judging with no mechanical help] → The same scenarios are in the reviewer's packet, and a rejection must name the unmet scenario. A later change can add a traceability check once this one shows what reviewers need.
- [The packet grows with the change] → The 12000-character fallback to names, and the `specs` key to narrow it.
- [About 53 test files mention red] → Tests that assert a gate change or go; tests of the red commands stay. A grep task checks that no shipped text still requires a red.
- [An altered red exception no longer fails completion] → Exceptions no longer gate anything. An altered method still fails completion because methods keep their review gate.
- [A separately installed test-driven-development skill may still push test-first] → The factory no longer redirects to it, and cannot control it.

## Migration Plan

1. Land the code, the shipped text, and the adapter copies together, then run `idefactory upgrade` in each project to refresh generated files.
2. No data migration. Reds, exceptions, methods, and invalidations stay as written. Open `red-missing` records resolve on the next run, and `vacuous-red` sessions reopen on the next run.
3. Rollback is reverting the change; stored records are untouched either way.

## Open Questions

- Should the `factory-tdd` skill be renamed later? It defaults to no, because the rename retires files in every adapter.
- Is 12000 characters the right packet limit? It is a constant in one place and can change without touching the specs.
