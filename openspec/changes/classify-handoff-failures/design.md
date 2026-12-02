# Design

## Context

The awaiting-review gate in `src/lib/attempt.mjs` asks `missingCheckReasons` for the required kinds with no passing record and asks `redSatisfaction` for each required red. It joins both into one message and throws `new Error(message)`. `codeForError` maps a plain `Error` to `unclassified`, so `buildBlockedReport` returns no options, a human actor, and "no recovery is known". `run.mjs` also skips `recordStop` for `unclassified`, so the refusal is not on the durable record and is only counted as `command.error`.

`evaluateCheckKind` in `src/lib/required-checks.mjs` already returns a state per kind: `valid`, `failed`, `untrusted`, `stale`, or `missing`. `verify status` prints those states with the reds. The gate drops the state and keeps the reason string.

The default resolution rule in `resolutionFor` (`src/lib/blocked-states.mjs`) marks a record resolved when the attempt id or the attempt state changed. A stale-evidence stop does not change either when the cause is removed, so its record would stay open.

See proposal.md - Why for the motivation.

## Goals / Non-Goals

**Goals:**
- An agent that hits a stale handoff can read, from the report alone, that repeating after cleaning is safe and which command to run.
- Keep the refusal text, exit code, and gates exactly as they are.
- Make these stops visible to autonomy and reflection as agent-resolvable.

**Non-Goals:**
- Any way to change or skip evidence.
- Classifying every plain `Error` in `attempt.mjs`.

## Decisions

**1. Classify at the gate, from the per-kind states.** The gate gets the per-kind state list from the same evaluation and throws `BlockedError` with the existing message and one invariant. Priority is `red-missing`, then `checks-unmet`, then `evidence-stale`, so the stop names the condition that needs the most. The message still lists every cause. Alternative: parse the message text in `codeForError`. Rejected because it ties classification to wording.

**2. `evidence-stale` means every unpassed check is `stale`.** A `stale` verdict already means a passing record exists but its bound revision or worktree no longer matches. A `missing`, `failed`, or `untrusted` check needs new evidence, which is `checks-unmet`. Mixed cases are `checks-unmet`, because repeating the transition cannot succeed.

**3. Retry class `safe`, defined by recorded state.** The existing wording ("clear without a change") is read as "without any change", so a deleted untracked file looked like a change. Define `safe` as clearing without a change to any factory record. Removing a stray file changes none. `only-after-change` stays for stops that repeat until something is recorded. This keeps `infrastructure-failure` and `finalize-failed` as they are.

**4. Options carry no new command.** The options are `verify status` (read-only), the same `attempt transition ... awaiting-review` (resolves when the worktree is clean), and `verify run <attemptId> --check <kind>` (resolves when the revision moved). Each has an existing registry entry, so the "advertised options are accepted" rule holds. Alternative: a `handoff repair` command. Rejected because the refused transition never mutated the attempt, so there is no state to repair, and a command that rewrote check state would be an unsupported path.

**5. Resolve from live evaluation.** For these two codes, `resolutionFor` returns `evidence-valid` when `verifyStatus` reports every check `valid` and every red satisfied, in addition to the existing state-change and new-attempt rules. It reads no stale record to decide anything, and it does not run a check. Because a valid record is reused as is, no check is rerun.

**6. Refuse an in-worktree evidence file at read time.** `readEvidenceFile` resolves the path and, when it is inside the project and the project is a git worktree, asks git whether the path would be reported dirty by the verification gate's own predicate (untracked or modified, not ignored, not factory run-state). If so it throws before parsing, naming the path and saying to write the file outside the project or under an ignored path. Alternative: exempt the evidence file from the dirtiness check for the one command. Rejected because the file remains afterward and the next `verify run` would see it, and exempting one path loosens a gate the spec requires to stay strict.

**7. Stops are recorded.** Both new codes are classified, so `run.mjs` records them with `recordStop`. Handoff codes are not special-cased, so a per-item record under `.factory/blocked/` is written and later resolved. Autonomy measurement counts an `evidence-stale` stop as one with a supported agent option, not as an intervention.

## Risks / Trade-offs

- A caller that matched the old `unclassified` code for these refusals sees a new code. The text and exit code are the same, so a text match still works.
- The early refusal fires for transitions that would not have been blocked by a dirty file, for example one with no clean-worktree requirement. The rule is path based and predictable. It costs one temp-dir write, which the skills already recommend.
- A repeated transition is `safe` but not free. The existing operation retry cap and run budgets still bound repeats, and a repeat that fails again records the same stop once.

## Migration Plan

No migration. Records written as `unclassified` before this change stay as they are. A repeat of the same refusal after the change reports the new code.

## Open Questions

- Should the gate also attach the stale path list to the report context? It would help text output, but the path names are project data, and the event log carries codes only. Default: message only, nothing in the event.
