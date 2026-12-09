# Design: detect-stuck-by-fingerprint

## Context

`src/lib/run-session.mjs` already persists per-work-item budget state (`itemBudgets`) and `lastRequestFingerprint` (which only catches an identical next orchestration request with no attempt-state change). When an agent repeatedly runs a failing check against the same diff, attempt state or verification records advance, so `unchanged-state` does not fire and the run burns through its failure/step budget.

## Goals / Non-Goals

- **Goals:**
  - Compute a compact, deterministic fingerprint per step from `(checkKind, failureCode, diffHash, commandDigest)`.
  - Store recent fingerprints on the run session (per work item) so detection survives process re-entry.
  - Fire `loop-detected` after `N` consecutive equal fingerprints (default `3`, configurable via `run.loopRepeatThreshold`).
  - Surface a `loop-detected` blocked state naming the repeated check kind and diff hash, with supported recovery-ladder options first (when available) and a human option last.
  - Emit one `loop-detected` event in `.factory/observability/events.jsonl` with codes, ids, and hashes only (no check output text).
- **Non-Goals:**
  - Automatically selecting or running a new strategy (`add-self-recovery-ladder`).
  - Detecting semantic stalls where the diff or error changes on every step.

## Decisions

### 1. Fingerprint shape and diff hash
Each step fingerprint is a structured object plus a SHA-256 digest of its canonical JSON:
- `checkKind`: verification check kind (e.g., `unit`, `lint`) or `'none'` when no check ran.
- `failureCode`: failing test identifier or classified error/exit code (e.g., `exit:1`, `timeout`, or classified CLI code); never raw stderr/stdout.
- `diffHash`: SHA-256 of `git diff HEAD` plus untracked file digests (or `'no-git'` when outside a git repo). Any code edit changes `diffHash` and resets the consecutive streak.
- `commandDigest`: the verification record's `commandDigest` (or `'none'`).

### 2. Persistence on the run session
Keep `schemaVersion: 1` and store an optional `recentFingerprints` array (bounded to the last `max(threshold, 5)` entries) on each `itemBudgets[taskId]` entry (or `session.recentFingerprints` when no item is active). Legacy sessions without `recentFingerprints` remain valid and normalize to `[]`.

### 3. Consecutive repeat detection and threshold
- `run.loopRepeatThreshold` in `.factory/config.json`: integer `2..10`, default `3` (out-of-range falls back to `3`).
- A loop is detected when the last `threshold` recorded fingerprints for the work item have the same canonical `hash`.
- If the diff changes (or check kind, failure code, or command digest changes), the new fingerprint differs and the streak resets to 1.

### 4. Blocked state and recovery-ladder integration
- Add invariant `loop-detected` in `src/lib/blocked-states.mjs` with `retry: 'only-after-change'`.
- The message names the repeated `checkKind` and short `diffHash`.
- Options: accept an optional list of supported recovery-ladder options (injected when `add-self-recovery-ladder` is present), followed by a human-decision fallback option last.

### 5. Event log entry
Append one `loop-detected` event via `appendControlEvent`:
`{ type: 'loop-detected', time, change, task, attemptId, runId, checkKind, failureCode, diffHash, commandDigest, repeatCount }`.
Allowlist `checkKind`, `failureCode`, `diffHash`, `commandDigest`, `repeatCount` in `src/lib/event-log.mjs`; never log raw check output or notes.

## Risks / Trade-offs

- **Diff hash cost:** Running `git diff HEAD` once per step evaluation is fast on normal repos and avoids false positives when the agent is actively editing code.
- **Clearing the stop:** Because `loop-detected` is `retry: 'only-after-change'`, once the working tree diff changes (or a new attempt/strategy starts), the next fingerprint differs and the run can proceed.

## Open Questions

1. **Scope of `loop-detected` stop:** Should `loop-detected` stop the current step/run with `stopReason: 'loop-detected'` (exit 0, like other condition/budget stops) and leave the work item `in_progress` so the next run after a diff change resumes it, or mark the work item `blocked`?
2. **Threshold range:** Confirm `run.loopRepeatThreshold` default `3` and valid range `2..10` (with out-of-range falling back to `3`).
3. **Diff hash inputs:** Confirm hashing `git diff HEAD` + untracked file list/digests (so editing or adding a file always changes `diffHash`).
4. **Clearing behavior:** Confirm `loop-detected` clears automatically on the next run without `--new-run` once the diff hash or attempt state changes (like `unchanged-state`).
