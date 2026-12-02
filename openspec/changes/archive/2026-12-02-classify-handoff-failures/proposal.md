# Proposal

## Why

GitHub issue #56 reports an agent stuck at the handoff to review. The agent ran `attempt transition <id> awaiting-review` while an untracked evidence file sat inside the worktree. The transition was refused with "uncommitted change outside factory run-state: <path>", which is correct: the passing check evidence was bound to a clean revision and the worktree was no longer clean. Nothing was wrong with the attempt. But the refusal is a plain `Error`, so it is reported as `unclassified`: no recovery options, "no recovery is known", and the actor is the human. The agent could not tell that deleting the file and repeating the transition was safe. It looked for a state-edit workaround instead.

The cause is that the awaiting-review gate in `src/lib/attempt.mjs` builds its message from `missingCheckReasons` and the red check but throws `new Error(...)`. The same gate already knows whether each check is `missing`, `failed`, `untrusted`, or `stale`. That information is thrown away. `verify status` already reports it, so the agent has a read-only way to re-evaluate, but the stop never points at it.

No state repair is needed. The refused transition does not touch the attempt, so there is nothing to reset. What is missing is the classification, the retry class, and the supported option. The factory also records no stop for these failures today, so autonomy and reflection cannot see them.

## What Changes

- Classify the awaiting-review handoff refusal: `red-missing` (existing) when a required red is absent, `checks-unmet` (new, retry `only-after-change`) when a required check has no passing record, and `evidence-stale` (new, retry `safe`) when every unpassed check has a passing record that no longer matches the worktree or revision. The message text is unchanged.
- Give `evidence-stale` supported agent options: repeat the transition once the worktree is clean, or run `verify run` again when the revision moved, plus the read-only `verify status` to see which. None creates or edits evidence.
- Clarify "Retry classification": `safe` means the condition can clear without a change to any factory record, such as removing a stray file.
- Resolve an open `evidence-stale` or `checks-unmet` record when live evaluation shows every required check and red valid, even if the attempt state has not changed, so a cleared stop is recorded as resolved.
- Refuse `--evidence-file` early when the path is inside the project, would be reported dirty by the verification gate, and so would cause the same stale stop. The message names the cause and says to write the file outside the worktree or in an ignored path. The attempt is not changed.
- Keep every gate. Stale and missing checks, absent reds, security stages, reviewer lockouts, independent review, and approvals still block. No evidence is created. A retry never implies approval or completion.
- **BREAKING**: none. Message text, exit codes, and the transition payload are unchanged. Stops that were `unclassified` now carry a code.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `blocked-states`: clarify the `safe` retry class, classify handoff refusals, define the `evidence-stale` and `checks-unmet` stops and their options, and resolve their records from live evaluation.
- `guided-build`: refuse an evidence file inside the worktree before the transition runs.

## Impact

- `src/lib/attempt.mjs` throws `BlockedError` at the awaiting-review gate with the classified code. `src/lib/verification-evidence.mjs` or `src/lib/required-checks.mjs` exposes the per-kind state the gate already computes.
- `src/lib/blocked-states.mjs` gains two table rows and a resolution rule. `src/lib/evidence-input.mjs` gains the early refusal.
- Tests: `test/blocked-states.test.mjs`, `test/attempt.test.mjs` (or the transition tests), `test/evidence-input.test.mjs`.
- `BLOCKED_TABLE` drives help and guidance text, so the generated adapter text and adapter history may change. Regenerate them.
- Related: `factory-reflection` can count `evidence-stale` stops as a recurring stop once they are recorded. Neither change depends on the other.

Out of scope:

- A repair, reset, or "clear stop" command. The attempt is never mutated by a refused transition, and a persisted stop is derived data that no gate reads.
- A new preflight command. `verify status` already evaluates every required check and red with the gate's own rule and is read-only. The report now points to it.
- Exempting the evidence file from the clean-worktree rule. That would loosen the gate to fit one input.
- Classifying other plain-`Error` failures. Each needs its own look and can follow the same pattern.
- Changes to `next` selection. See `next-respects-readiness`.
