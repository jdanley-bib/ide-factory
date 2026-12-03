# Proposal

## Why

[Issue #63](https://github.com/jdanley-bib/ide-factory/issues/63) reports a dead end. An attempt reaches `security-checking`, but an independent security reviewer's `REJECT` is refused as "not security-stage work", so the attempt can never reach `rejected`. `attempt start` then refuses a replacement because the original attempt is live and holds evidence. No supported step concludes the attempt without faking an `ACCEPT`, deleting evidence, or weakening review and ownership checks.

Reading the code shows why the two guards disagree. Nothing guards the move from `verifying` to `security-checking`, so any attempt can enter the stage. Leaving it with `REJECT` re-reads the work item's current classification (`requiresSecurityStage(item)`), which can differ from the classification at entry, and which is false for an attempt whose work item is missing. `orchestrate.mjs` also keeps its own inline copy of the same predicate. Separately, the `attempt-ownership` spec already defines an `abandoned` attempt state and an `after-abandon` history cause, but the code has neither, so the "conclude or supersede" path the spec describes does not exist.

## What Changes

- Decide "this work requires the security stage" in one place, `requiresSecurityStage(item)`. The inline copy in `orchestrate.mjs` calls it instead of repeating the test.
- Guard the move from `verifying` to `security-checking`: it is refused for work that does not require the stage. An attempt in `security-checking` is then proof that the stage applied when it entered.
- Leaving `security-checking` with `REJECT` no longer re-reads the work item's classification. It needs verdict `REJECT` and a `securityReviewerId` that differs from the implementer, for any attempt in `security-checking`. This also lets attempts that entered the stage before the guard existed be rejected.
- Add the `abandoned` terminal attempt state and a governed command, `idefactory attempt abandon <attemptId> --by <id> --reason "<text>"`. It concludes a live attempt in one attempt-file write that keeps every piece of evidence, records who abandoned it and why, and is refused for the implementer, while HALT or a reviewer lockout is active, and at the review-rejection retry cap.
- `attempt start` replaces an `abandoned` attempt exactly as it replaces a `rejected` one, with history cause `after-abandon`. `attempt repoint` refuses an `abandoned` target, as its spec already says.
- Add the authority gate `abandon-attempt` (level `independent`, enforcement `identity`, `principal` under policy version 2), the `attempt.abandoned` control event, and an `abandon-attempt` recovery option on the `attempt-active` blocked state.
- Treat an `abandoned` attempt as terminal in `run`, status, and insights, and say in `help lockout resolve`, the skills, and the README that a lockout is resolved by any identity other than the locked agent, a verified principal under policy version 2, not necessarily a person.
- **BREAKING:** `attempt transition <id> security-checking` is refused for work that does not require the stage. Any script that entered the stage for such work now goes from `verifying` to `awaiting-review`.

## Capabilities

### New Capabilities

- `attempt-abandonment`: concluding a live attempt as `abandoned` through a governed, evidence-preserving command, and what that command refuses.

### Modified Capabilities

- `risk-gates`: the security stage is entered only by work that requires it, and `REJECT` leaves `security-checking` for any attempt in it.
- `attempt-ownership`: `attempt start` after `abandoned` records cause `after-abandon`, and `attempt repoint` refuses an abandoned target.
- `authority-levels`: the table assigns `independent` to attempt abandon.
- `blocked-states`: `attempt-active` offers `abandon-attempt`, and a rejected or abandoned current attempt stops the run naming its state.
- `cli-help`: help for `attempt transition` states the security-stage entry and `REJECT` preconditions, `attempt abandon` has help, and `lockout resolve` states who may resolve.
- `factory-event-log`: an applied abandon appends one `attempt.abandoned` event carrying ids only.
- `performance-insights`: an `abandoned` attempt is terminal and counted separately from `open`.
- `ide-adapters`: the shipped governance and review guidance names the abandon path and the lockout resolver rule.

## Out of Scope

- The review-rejection retry cap. `attempt abandon` refuses at the cap so it cannot be used to get around it. Whether the cap needs its own recovery is a separate decision.
- The `ACCEPT` exit from `security-checking`. It keeps its current rule: it requires a verdict only while the work item requires the stage.
- `red reuse`, which still takes only a `rejected` source attempt. Reusing a red from an `abandoned` attempt is a follow-up.
- Creating or resolving a lockout automatically on rejection or abandonment. Lockout creation and resolution keep their current commands and rules.
- The cloud skill's rule that a cloud agent never resolves a lockout.
- Any change to how the security stage is triggered (`securityProfile` and security-patterned checks), the required security evidence, or the independent-reviewer identity checks.
- `accepted`, `finalized`, and `finalize-failed` attempts. They keep their existing reopen and finalization-recovery paths and cannot be abandoned.

## Impact

- Code: `src/lib/attempt.mjs` (entry guard, `REJECT` rule, `abandoned` state, replaceable states, history cause), a new `src/lib/attempt-abandon.mjs`, `src/lib/orchestrate.mjs`, `src/lib/risk-gates.mjs`, `src/lib/attempt-repoint.mjs`, `src/lib/authority.mjs`, `src/lib/blocked-states.mjs`, `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/writer-lease.mjs`, `src/lib/insights.mjs`.
- Shipped guidance: `templates/skills/factory-governance`, `factory-review`, `factory-run`, `templates/factory/governance.md`, `README.md`, and the generated adapter copies in this repository.
- Records: attempt files gain an `evidence.abandonment` record and a terminal `abandoned` state. The control event log gains `attempt.abandoned`.
- Tests: a new end-to-end regression for the issue's path (reject, lockout, resolve, replacement, evidence retention, role and identity gates), plus unit tests for each new rule and for help, authority, and event coverage.
