# Proposal

## Why

GitHub issue #58 reports an independent reviewer who could not record a rejection. The reviewer ran `attempt transition <id> rejected --evidence <json>` and the shell mangled the quotes, so the JSON did not parse. The command refused before it touched the attempt, which is correct. But the refusal is a plain `Error` thrown from `readTransitionEvidence`, so `codeForError` maps it to `unclassified`. The report has no options, a human actor, and retry class `only-after-change`. The generated guidance says to stop when recovery is unsupported, and `only-after-change` can never be met because a refused parse changes no record. The error text says to use `--evidence-file`, but the structured report does not authorize it. The verdict stayed unrecorded and a person had to step in.

This is the same defect #56 fixed for the stale-evidence handoff, in another place. It is a class, not one message. Every evidence-shape refusal before the transition writes anything is a plain `Error`: a missing or empty file, a directory, bad JSON, JSON that is not an object, the in-worktree file refusal that #56 added, unsupported or mistyped keys, a verdict that contradicts the transition, caller-supplied check results, and the reviewer or security-reviewer identity or verdict that a review transition requires and the evidence leaves out. An agent that follows "use `--evidence-file`" and writes the file inside the project hits a second unsupported stop.

Two further gaps make it worse. The refusal is not recorded as a stop, only as a `command.error` with no code, so autonomy and reflection cannot see which refusal it was. And a reviewer who already holds an old unclassified stop has no supported way forward, because there is no stored record to resolve and no read-only command that re-evaluates a transition.

## What Changes

- Classify evidence-input refusals at their throw sites as one new blocked code, `invalid-evidence-input`, with retry class `safe`. The message text, exit code, and the rule that nothing is written stay as they are. Gate refusals (`red-missing`, `checks-unmet`, `evidence-stale`) and an illegal state transition keep their current handling.
- Give the new stop supported options chosen by the target state: for `accepted` or `rejected`, the transition with `--evidence-file`, authority `independent` (the existing `review-attempt` gate); for any other target, the same transition with authority `agent`; plus a read-only preflight. The report names the target state so the option is the right one. No option is supported while a halt or an active lockout applies.
- Add `idefactory attempt preflight <attemptId> <state> [--evidence json | --evidence-file path]`. It runs the transition's own pre-mutation checks and writes nothing, so it can be run safely under any earlier stop, including a stop issued before this change. It prints the attempt state and either `ok` or the classified report. The transition and the preflight call one shared check, so they cannot disagree.
- Record the new stop through `recordStop`, so it is a durable control event and a per-item record. The record never contains evidence content. Parse errors can quote part of the input, so the persisted message is the table message, not the thrown text.
- State the bounded recovery in the generated agent guidance: confirm the failure was before any change, write one JSON object to a file outside the project in the OS temporary directory, run the preflight, re-read the attempt state, and record the verdict only when the preflight is `ok` and nothing else applies. Stop on an ambiguous state, another gate, a changed attempt, or a human gate. For an existing `unclassified` stop on `attempt transition`, the guidance names the preflight as the route. A retry is never an approval.
- Cover the whole recovery with tests, including the Windows-style mangled inline JSON, an old unclassified stop, a changed attempt, an active lockout, and the path from rejection through lockout, a replacement attempt, test-first correction, independent review, and completion.
- **BREAKING**: none. Stops that were `unclassified` now carry a code. Message text, exit codes, and the transition payload are unchanged.

## Capabilities

### New Capabilities

- `transition-preflight`: a read-only check of a proposed attempt transition and its evidence, sharing its checks with the transition, and the bounded recovery that uses it.

### Modified Capabilities

- `blocked-states`: classify evidence-input refusals, define the `invalid-evidence-input` stop and its options, keep recorded stops free of evidence content, clarify the `safe` retry class for it, and extend the agent guidance with the recovery and the route for existing unclassified transition stops.

## Impact

- `src/lib/attempt.mjs`: the pre-mutation checks of `transitionAttempt` move into one exported function that both the transition and the preflight call. `assertSuppliedEvidence` and the caller-supplied-result check throw `BlockedError`.
- `src/lib/evidence-input.mjs`: every refusal throws `BlockedError` with the existing text.
- `src/lib/blocked-states.mjs`: one table row, a target-state field in the scope and context, and the new options. `src/lib/authority.mjs` gains the new option ids.
- `src/lib/run.mjs`, `src/lib/command-help.mjs`: the `attempt preflight` subcommand, its registry entry, and help. `blockedScope` carries the target state.
- `scripts/build-guidance.mjs` and the shipped templates: the guidance block gains the recovery paragraph. The adapter history and the copies in use are regenerated.
- Tests: `test/blocked-states.test.mjs`, `test/evidence-input.test.mjs`, the transition tests, a new preflight test file, and a new end-to-end test file.
- Related: the reflection detector `unclassified-failure` counts these refusals today and will stop counting them. Neither change depends on the other.

Out of scope:

- Retaining check output for failed checks. The records keep only a digest and an exit code, and keeping output needs decisions on size, redaction, and binding to the digest. It is a separate change.
- An `--evidence-stdin` option, and a helper that creates and cleans up the temporary evidence file. `--evidence-file` stays the documented route.
- A repair, reset, or "clear stop" command. A refused transition never changes the attempt, so there is nothing to repair.
- Changing who may review. The reviewer-versus-implementer comparison stays in `complete` and the lockout commands. The preflight reports no new identity rule.
- Classifying other plain-`Error` failures, including an illegal state transition. Those stay unclassified, and the preflight reports them as a stop.
- Loosening any gate: stale or missing checks, absent reds, the security stage, reviewer lockouts, approvals, and HALT.
