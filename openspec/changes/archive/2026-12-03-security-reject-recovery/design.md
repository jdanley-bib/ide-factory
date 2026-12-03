# Design

## Context

See `proposal.md` for the motivation and the requirements in `specs/` for the behavior. This section records what the code does today and what is not yet reproduced.

Confirmed by reading the code:

- `TRANSITIONS` lets `verifying` go to `security-checking`, and `checkTransition` in `src/lib/attempt.mjs` puts no condition on that move. Only `verifying` to `awaiting-review` is refused for security-stage work.
- The exit `security-checking` to `rejected` calls `requiresSecurityStage(item)` against the work item as it is now. That is false when the item was reclassified after entry, when its `factory` block is gone, or when `getWorkItem` finds nothing.
- `run` chooses the security reviewer in `orchestrate.mjs` with an inline copy of the same test (`securityProfile` or a name matching `security|sast|threat|secret|audit`). `risk-gates.mjs` and `verification-evidence.mjs` hold the original.
- `REPLACEABLE_STATES` is `{rejected}`. `attempt-ownership` already calls `abandoned` terminal and names the cause `after-abandon`; `startAttempt` writes only `first` or `after-rejection`, and `attempt-repoint.mjs` refuses only a `rejected` target.
- Review rejections are counted per attempt. At the cap, `transitionAttempt` writes the count and throws `retry-cap`, so that attempt can never reach `rejected`.
- `attempt reopen` (`src/lib/attempt-reopen.mjs`) is the model for a governed attempt operation: one attempt-file write, an identity check, a verified-principal check under policy version 2, and one control event.

Not reproduced: the issue does not say which input made the stage's exit refuse. The existing `test/security-review-verdict.test.mjs` shows `REJECT` working for a `kind: general` item with `securityProfile: security-sensitive`. So the failing case needs the item to stop qualifying, or to be missing, between entry and rejection, or the stage to have been entered by hand for work that never required it. The design removes all three causes at once; the first task pins each with a failing test before any fix.

## Goals / Non-Goals

**Goals:**
- One definition of "this work requires the security stage", applied where an attempt enters the stage.
- A terminal state and a governed command that conclude any live attempt that cannot reach a verdict, with every record kept.
- No new way around review identity, lockouts, HALT, or the retry cap.

**Non-Goals:**
- No change to what triggers the stage, what security evidence it needs, or the `ACCEPT` exit.
- No new lockout behavior and no automatic lockout.
- No recovery for the retry cap.

## Decisions

### D1. Apply the predicate once, at entry, and let `REJECT` trust the state

`requiresSecurityStage(item)` stays the only definition. `orchestrate.mjs` calls it instead of its inline copy. `checkTransition` rejects `verifying` to `security-checking` when it is false, which includes an attempt with no work item. Leaving the stage with `REJECT` then checks only the verdict and a `securityReviewerId` that differs from the implementer. Being in `security-checking` is the proof that the stage applied.

Why not evaluate at exit as well: the work item can change after entry, and a reviewer's verdict on work already in review should not depend on a later edit to `tasks.md`. Evaluating at exit is the cause of the reported dead end.

Alternatives:
- Record a `securityStage` flag on the attempt at entry and test the flag at exit. It adds attempt state, and attempts that entered before the flag existed would carry none, so the stuck ones would stay stuck.
- Guard `REJECT` only and leave entry open. Work that never needed the stage could still sit in a stage it cannot be refused from, and the run and the guard could disagree again.

Rejecting a `REJECT` for a missing verdict or a matching identity is unchanged, so independent review is not weakened. The `ACCEPT` exit keeps its current rule, which reads the work item and applies the verdict requirement only while the stage is required.

### D2. `abandoned` is reached only through `attempt abandon`

`abandoned` joins `ATTEMPT_STATES` and `TRANSITIONS.abandoned` is `[]`. No state lists it as a target, so `attempt transition <id> abandoned` fails as an illegal transition and the refusal text names `attempt abandon`. `help attempt transition` keeps listing only what the command enforces.

Alternative: make `abandoned` a transition target from each live state. `attempt transition` is built around review verdicts and preflight, and it is not an identity-gated command beyond reviews. Putting abandon there would route a governance action through verdict machinery, and the help rule "a transition the command refuses is not listed" would then need exceptions.

### D3. A module modeled on reopen

`src/lib/attempt-abandon.mjs` exports `abandonAttempt(project, { attemptId, by, reason, principalProvider, principalSubject })`. It checks in this order and writes nothing on any refusal: attempt exists; state is one of the seven live states; `--by` and `--reason` present and `--by` valid; `--by` differs from `implementerId` when one is recorded; reviewer lockout not active (a `BlockedError` with code `reviewer-lockout`); review-rejection count below the cap; under policy version 2, the verified principal subject equals `--by`. HALT is already refused for every `attempt` subcommand except `show` and `preflight` in `handleAttempt`.

It then makes one write to the attempt file: state `abandoned`, a history entry, `updatedAt`, and `evidence.abandonment` with the identity, reason, time, and previous state. It appends a ledger line and one `attempt.abandoned` control event carrying ids only. It never touches the work item. The work item keeps pointing at the abandoned attempt, and `attempt start` replaces it with cause `after-abandon`.

`evidence.abandonment` is not one of the kinds `evidenceCounts` counts, so it does not turn an empty attempt into one with evidence.

The retry-cap test is `retryCounts[review-rejection] >= 4`, the value the cap writes. It is checked before anything is written, so a refusal changes nothing and closes no run session. The existing cap handling in `transitionAttempt` is not changed.

### D4. Which states may be abandoned

All seven live states, `planned` through `awaiting-review`, matching the `attempt-ownership` definition of live. `accepted`, `finalized`, and `finalize-failed` have reopen and finalization-recovery paths and are excluded, as are the two terminal states.

Why not only `security-checking` and `awaiting-review`: `attempt repoint` already moves a work item off any attempt that is not `rejected`, with an independent identity and a digest, so a narrower abandon would not remove any reach and would leave other stuck states without a path.

### D5. Authority and discoverability

`authority.mjs` gains `abandon-attempt`: level `independent`, enforcement `identity`, `principalUnderV2: true`, and `EVENT_GATES` maps `attempt.abandoned` to it. The `attempt-active` row in `blocked-states.mjs` gains an `abandon-attempt` option after `continue-attempt`. Its precondition mirrors the command: an abandonable state, no lockout, no HALT, below the cap. `command-help.mjs` gets the leaf, the group listing, and `GATED_COMMANDS` entry. `writer-lease.mjs` already derives the key `attempt abandon` from the command line, so it only needs adding to the mutating set that takes the writer lease.

### D6. `run` and status treat `abandoned` like `rejected`

`orchestrate.mjs` stops on a current attempt that is `rejected` or `abandoned` with the existing stop reason `rejected` and the invariant `attempt-rejected`. The message names the actual state, and the `start-new-attempt` option's precondition accepts either state. No new stop reason is added.

Alternative: a new `abandoned` stop reason and invariant. It adds an entry to the stop-reason table, run-session validation, insights stop counts, and board stops for no behavior difference.

`startAttempt` replaces an attempt in `{rejected, abandoned}` and picks the cause from the replaced attempt's state. `attempt-repoint.mjs` refuses an `abandoned` target with the same message shape as `rejected`. `insights.mjs` adds `abandoned` to `TERMINAL_STATES`, gives the attempt status `abandoned`, and adds an `attempts.abandoned` count. An abandoned attempt is not a rejection unless it holds a stored `REJECT`.

### D7. The lockout resolver rule is a wording fix

The authority table, `resolveLockout`, and the `human-governance` spec already agree: any identity other than the locked agent, a verified principal under policy version 2. Only the `--resolver` help text ("the human resolving it"), its example id `human-1`, and nearby guidance say otherwise. The change corrects that text and adds help and guidance requirements. It changes no behavior and leaves the cloud skill's rule that a cloud agent never resolves a lockout alone.

### D8. Guidance wording avoids human-only phrasing

`ide-adapters` requires every "ask the human" style phrase in a shipped template to match an allowlist entry for a human-level gate. `abandon-attempt` is `independent`, so the new text says "an identity other than the implementer" and adds no allowlist entry. The factory-review skill and the security-reviewer charter gain the rejection step, and the governance skill and `templates/factory/governance.md` gain the abandon path.

## Risks / Trade-offs

- [The entry guard breaks a flow or fixture that entered `security-checking` for work that does not require it] → It is called **BREAKING** in the proposal. The full suite runs after the guard lands, and each failing fixture is fixed to use work that requires the stage or to skip the stage.
- [`attempt abandon` becomes a way to dodge a review verdict] → It needs an identity other than the implementer, is refused under a lockout, HALT, and at the retry cap, adds no verdict, keeps every record, and appends a control event mapped to its gate, so the autonomy report lists it as an independent decision, as it does a reopen. The residual trust is the same as `attempt repoint` and `attempt reopen`: identity enforcement does not prove a person, and policy version 2 adds a verified principal.
- [A rejected-then-locked-out flow expects a lockout first] → Abandon never creates or resolves a lockout, and it refuses while one is active, so the order is the same as after any rejection: resolve, then proceed.
- [A replacement attempt loses the reason the old one was abandoned] → The reason and identity stay on the abandoned attempt, which remains in the work item's history. Showing it in the replacement packet is not in scope.
- [Older tool versions read an `abandoned` attempt as live] → `attempt start` would then refuse with `attempt-active`. Mitigation: the state appears only after an explicit `attempt abandon`, so a project that never runs it is unaffected.

## Migration Plan

- No data migration. Existing attempt files are valid. Attempts already stuck in `security-checking` can now be rejected, or abandoned if they cannot be.
- Regenerate this repository's adapters with `idefactory upgrade` and refresh the roster charters with `idefactory init --force-roster`, as the previous change did, so the shipped copies match the templates.
- Rollback is a revert of the change. An attempt file already in state `abandoned` would then read as an unknown state; repointing or editing it by hand is not supported, so the revert note says to finish or discard such work items first.

## Open Questions

- `attempt-ownership` calls `accepted` not live, but `startAttempt` still refuses a second start over an accepted attempt with evidence. This change leaves it alone.
- `red reuse` takes only a `rejected` source attempt. Allowing an `abandoned` source is a follow-up once someone needs a red from an abandoned attempt.
- The insights friction counts include repoints and reopens by event type. Whether abandons get a count of their own is a follow-up; this change adds only the `attempts.abandoned` count.
- The `ACCEPT` exit still reads the work item at exit time. Tightening that to match D1 is a separate decision.
