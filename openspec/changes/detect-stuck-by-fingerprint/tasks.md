# Tasks

## 1. Fingerprint computation and session storage

- [ ] 1.1 Add `src/lib/stuck-detection.mjs` to compute step fingerprints from `(checkKind, failureCode, diffHash, commandDigest)`, hash `git diff HEAD` (plus untracked files), resolve `run.loopRepeatThreshold` (default 3, range 2..10), and detect `N` consecutive equal fingerprints. Verify with unit tests covering identical fingerprints firing at `N`, changing `diffHash` resetting the streak, and out-of-range threshold fallback.
- [ ] 1.2 Extend `src/lib/run-session.mjs` to persist optional `recentFingerprints` on per-item budget entries (`itemBudgets[taskId]`) while keeping schema version 1 backward-compatible, and add `loop-detected` to explicit stop reasons. Verify with unit tests reading legacy sessions without `recentFingerprints` and persisting/reloading fingerprints across processes.

## 2. Blocked state, event log, and run-loop wiring

- [ ] 2.1 Add the `loop-detected` invariant to `src/lib/blocked-states.mjs` naming the repeated check kind and diff hash, listing supported recovery-ladder options when present and a human option last, and allowlist `checkKind`, `failureCode`, `diffHash`, `commandDigest`, and `repeatCount` in `src/lib/event-log.mjs`. Verify with unit tests checking the blocked report shape and confirming the `loop-detected` event contains codes/hashes only and no output text.
- [ ] 2.2 Wire fingerprint recording and loop detection into `src/lib/orchestrate.mjs` so three consecutive equal failing fingerprints stop the step with `loop-detected`, emit one `loop-detected` event, and clear when the diff changes. Verify with integration tests: (a) same failing check + same diff 3 times stops with `loop-detected` naming check and hash, (b) changing diff between failures reports no loop, and (c) event log has one code-only `loop-detected` event.

## 3. Docs and verification

- [ ] 3.1 Update `src/lib/command-help.mjs` and `README.md` to document `loop-detected` and `run.loopRepeatThreshold`. Verify with existing command-help tests.
- [ ] 3.2 Run `npm test`, `npx openspec validate detect-stuck-by-fingerprint --strict`, `node src/cli.mjs upgrade --dry-run`, and `npm run secretlint`. Verify all exit 0.
