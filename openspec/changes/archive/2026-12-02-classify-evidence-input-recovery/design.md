# Design

## Context

`attempt transition` is handled in `src/lib/run.mjs`. It calls `readTransitionEvidence` (`src/lib/evidence-input.mjs`) and then `transitionAttempt` (`src/lib/attempt.mjs`). `transitionAttempt` does its checks before its first write, in this order: the attempt lookup, the `TRANSITIONS` table, `rejectCallerSuppliedCheckResults`, `assertSuppliedEvidence`, and `validateEvidence`. `validateEvidence` is where the gate preconditions live, and #56 made its awaiting-review refusal a `BlockedError`.

The evidence-shape failures are all plain `Error`s. `codeForError` maps a plain `Error` to `unclassified`. `recordFailure` in `run.mjs` then skips `recordStop` for `unclassified` and, for a mutating command, appends a `command.error` event with a command name and no code. So the failure is not on the durable record, the report has no options, and the actor is `human`.

The retry class on that report is `only-after-change`. The stop rules in the shipped guidance say to retry such a stop only after the recorded state changes. A refused parse changes no recorded state, so that condition can never hold. That is the trap, in addition to the missing options.

The independence rule between implementer and reviewer is not enforced by the transition. `complete` compares `implementerId` and `reviewerId`, and the lockout commands check identities. The transition checks the identity format only. This design adds no identity rule.

The #56 change listed a new preflight command as out of scope, because `verify status` already evaluated checks and reds and the refused handoff needed no new evaluator. That reasoning does not hold here. Nothing evaluates evidence input or the transition as a whole without trying it.

## Goals / Non-Goals

**Goals:**
- A reviewer or implementer who hits a pre-mutation evidence refusal can read from the report alone which command is supported, under which authority, and that retrying with a corrected file is safe.
- A stop issued before this change has a documented, bounded route.
- The recovery never relaxes a gate. A person is still needed wherever one was needed.
- Keep message text, exit codes, and the transition payload unchanged.

**Non-Goals:**
- Retaining check output, a stdin option, a temporary-file helper, or any new identity rule. See the proposal.
- Classifying every plain `Error`.

## Decisions

**1. One new code for the evidence-shape class, classified at the throw site.** `invalid-evidence-input` replaces the plain `Error` at each throw in `evidence-input.mjs` and in `assertSuppliedEvidence` and `rejectCallerSuppliedCheckResults`, with the existing message. As in #56, classification is by code at the source, not by parsing message text. One code, not one per message, because every case has the same recovery. Alternative: classify in `codeForError` from the text. Rejected because it ties classification to wording.

**2. What is in and what stays out.** The refusals in `validateEvidence` about the evidence a review transition requires are input errors and are classified: `accepted requires evidence.reviewerId`, `rejected requires evidence.reviewerId`, `accepted requires verdict ACCEPT`, and the two security-stage refusals for a missing `securityReviewerId` or a wrong verdict. A reviewer who leaves out `reviewerId` would otherwise meet the same dead end. The gate preconditions in `validateEvidence` (checks, reds, the security stage, the method), the illegal-transition error, the retry cap, and `securityReviewerId must differ from implementerId` keep their handling. They are refusals about the attempt, not about the supplied input, and a corrected file would not clear them. The last one is arguably an input error, but it depends on the attempt's recorded `implementerId`, so it is a refusal about identity. It stays plain, and the preflight reports it as a refusal with no supported resolving option.

**3. Retry class `safe`.** The class means the condition can clear without a change to any factory record. The cause here is the caller's input, which is not a factory record, so a corrected retry clears it. Repeating the identical command does not. The option text and the guidance say "with a corrected evidence file". Alternative: a new class for input errors. Rejected because the three classes already carry the guidance, and `only-after-change` is what trapped the agent.

**4. The target state travels with the report.** `blockedScope` for `attempt transition` carries only the attempt id today. It gains `targetState` from the second positional argument, and `buildBlockedReport` copies it to the context and to the report. Options are chosen from it:

| Target state | Repeat option | Authority |
|---|---|---|
| `accepted`, `rejected` | `review-attempt` (existing) | `independent`, enforcement `identity` |
| any other legal target | `retry-with-evidence-file` (new) | `agent` |
| unknown | none | not listed |

The existing `review-attempt` entry in `AUTHORITY` is reused. Reusing the id keeps one authority definition and the "advertised options are accepted" conformance test. `retry-with-evidence-file` gets an `AUTHORITY` entry like `retry-transition`. A command template gains a `{state}` fill. Alternative: always advertise one agent option. Rejected because it would label a review verdict as something the implementing agent may run.

**5. The stop is not supported while a halt or lockout applies, or when the state no longer allows the target.** The option `when` checks `ctx.lockoutActive`, the HALT file, and `TRANSITIONS[attempt.state]`. The transition itself does not refuse under an active lockout. Making the report conservative does not change the command. It only means a recovery does not route around a lockout, and an agent that sees no supported option stops. The same rule is the answer to concurrency: if another reviewer already recorded a verdict, the state no longer allows the target, so no option is supported.

**6. One shared pre-mutation check.** `transitionAttempt` is split. A new exported function `checkTransition(project, attemptId, nextState, { evidence, supplied })` runs the lookup, the `TRANSITIONS` check, the evidence checks, and `validateEvidence`, and returns the attempt it loaded. `transitionAttempt` calls it and then does its writes. The preflight calls it and stops. The preflight cannot disagree with the transition, and a check added later applies to both. The existing order of checks and every message stay. Alternative: a `dryRun` flag on `transitionAttempt`. Rejected because a flag on the write path invites a write on the read-only path.

**7. `attempt preflight` is a leaf command next to `attempt transition`.** Arguments and evidence flags are the transition's, with the same `readTransitionEvidence`. It prints text or, with `--json`, one object:

```
{ schemaVersion: 1, ok, attemptId, attemptState, targetState,
  halted, lockoutActive, report? }
```

`report` is the blocked report when `ok` is false. The exit code is zero only when `ok` is true. It appends no event and writes no file, and a test compares the `.factory` tree before and after. The preflight reads the attempt from disk on each run. It reports `halted` and `lockoutActive` as facts and does not add refusals the transition lacks.

**8. The preflight carries the old-stop route.** There is nothing to resolve for a stop issued before this change: it was not recorded, and its report had no options. The route is therefore a stateless command plus guidance, not data. The guidance for an `unclassified` `attempt transition` stop with an unchanged attempt says to run the preflight and follow the report it prints. The preflight is read-only and safe under any earlier stop, so the guidance does not make `unclassified` generally actionable. It only points at a command that cannot do harm and that classifies the situation. The unclassified table row stays empty, because a non-resolving option would not be shown while the report says no recovery exists.

**9. The stop is recorded, without the thrown text.** `recordFailure` already records any classified error. The new code goes through the same path, so it writes a `blocked.recorded` event and the per-item record under `.factory/blocked/`. Handoff codes skip the per-item record, and this code does not. `JSON.parse` messages in Node can quote part of the input, so the persisted report uses the table message and the printed text is unchanged. A test puts a secret-like token in bad inline JSON and searches the event log and the blocked records for it. A resolved record uses the existing rule: the attempt state changed.

**10. The recovery is guidance plus a command, with the verdict gated by the existing transition.** The shipped guidance block is rendered by `scripts/build-guidance.mjs` from the tables. It gains a short paragraph with the five steps in the spec and the stop conditions. The factory-review and factory-build skills name the preflight. A copy of the paragraph in every target is generated, not hand-written, so the copies agree. The CLI error text is unchanged and already names `--evidence-file`. Report options, error text, and guidance name the same two commands.

**11. End-to-end coverage.** A new test file drives the whole path with the real CLI: a bad inline verdict (the mangled-quote form), the classified report, the preflight, the recovery rejection, the lockout, a replacement attempt, a test-first correction, an independent review, and `complete`. It also covers a stop issued as `unclassified` (simulated by an older report shape), a state change between refusal and retry, an active lockout, a human gate at completion, a stale check at the awaiting-review handoff, and a UTF-16LE file as PowerShell 5.1 writes it. The Windows-style quoting case is simulated by passing the quote-stripped string, which is what the shell delivers.

## Risks / Trade-offs

- A caller that matched `unclassified` for these refusals sees a new code. Text and exit code are the same, so a text match still works.
- `safe` for a stop where the same command fails again can mislead a caller that retries the identical input. The option text, the report, and the guidance all say "with a corrected evidence file", and the retry caps and run budgets still bound repeats.
- A preflight followed by a transition is not atomic. Between them another writer can change the attempt. The transition re-runs the same check, and the state machine refuses a second verdict, so the worst case is a refusal, not a wrong record. A test drives two verdicts against one attempt to confirm that.
- Another command gains a registry entry, help, and guidance text. The guidance is generated and tested for agreement.
- `securityReviewerId must differ from implementerId` stays a plain refusal. That is an existing gap and is left alone on purpose.

## Migration Plan

No data migration. Records written as `command.error` before this change stay as they are. A repeat of the same refusal after the change reports the new code. Agents that hold an old unclassified stop use the preflight route in the guidance. Run the repository's guidance and adapter-history scripts so the shipped templates and the copies in use carry the new paragraph.

## Open Questions

- Should the preflight accept an `--expect-state <state>` check, so a reviewer can bind the retry to the state it reasoned about? Default: no. The state machine and the shared check already refuse a second verdict, and the guidance tells the agent to compare the state.
- Should `securityReviewerId must differ from implementerId` become an `invalid-evidence-input`? Default: no, for the reason in decision 2.
