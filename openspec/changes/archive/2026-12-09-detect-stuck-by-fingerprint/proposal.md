# Proposal

## Why

The factory currently stops on `unchanged-state` or `max-failures` only after burning through the failure or step budget: repeated failing checks with the same diff waste iterations before the run pauses or changes strategy. Detecting repeated failure fingerprints early stops stuck loops after a small number of repeats so the run can switch strategy before exhausting its budget.

## What Changes

- Compute a deterministic step fingerprint from `(checkKind, failureCode, diffHash, commandDigest)` and store recent fingerprints per work item on the run session.
- When the same fingerprint repeats `run.loopRepeatThreshold` times in a row (default `3`, configurable), stop the step early with a `loop-detected` blocked state naming the repeated check kind and diff hash.
- List supported recovery-ladder options on the `loop-detected` blocked state when a recovery ladder exists, with a human option last.
- Append one `loop-detected` control event to `.factory/observability/events.jsonl` carrying codes and hashes only (no raw check output or free text).

## Outcome and cost

Observed friction and outcome: in consumer runs (trader), 9 of 30 stops were `unchanged-state` and 4 were `max-failures`, with a single task producing 9 run stops on one day; detecting identical `(checkKind, failureCode, diffHash, commandDigest)` repeats after 3 consecutive occurrences stops stuck loops before they burn the full step or failure budget. Cost added: one lightweight git diff hash per verification/step evaluation and a small rolling fingerprint array on the run session, plus an early `loop-detected` stop when a run genuinely repeats the exact same failing check on an unchanged diff (configurable via `run.loopRepeatThreshold`).

## Capabilities

### New Capabilities

- `stuck-detection`: Compute per-step failure fingerprints from `(checkKind, failureCode, diffHash, commandDigest)`, detect consecutive repeats at a configurable threshold (default 3), and trigger early loop stops while ignoring non-repeating diffs.

### Modified Capabilities

- `bounded-run-sessions`: Persist recent step fingerprints per work item on the run session and include `loop-detected` among explicit stop reasons.
- `blocked-states`: Define the `loop-detected` blocked state naming the repeated check and diff hash, listing supported recovery-ladder options when present and a human option last.
- `factory-event-log`: Record one `loop-detected` event with codes, ids, and hashes only (no output text).

## Out of scope

- Choosing or executing a new recovery strategy automatically (tracked separately in `add-self-recovery-ladder`).
- Detecting semantic stalls that do not produce a repeated fingerprint signal.

## Impact

- `src/lib/stuck-detection.mjs` (new module for fingerprint computation, diff hashing, and consecutive repeat detection)
- `src/lib/run-session.mjs` (store recent step fingerprints per work item on schema v1 session; resolve `run.loopRepeatThreshold`)
- `src/lib/orchestrate.mjs` (evaluate fingerprint before emitting the next step; stop with `loop-detected` when threshold is met)
- `src/lib/blocked-states.mjs` (register `loop-detected` invariant, recovery-ladder option hook, and human fallback option)
- `src/lib/event-log.mjs` (allowlist fields for `loop-detected` event)
- Tests covering 3-in-a-row detection, changing diff resetting the streak, configurable threshold, blocked-state shape, and code-only event log entry
