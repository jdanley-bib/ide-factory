# Tasks

## 1. Selection

- [x] 1.1 Replace the fallback in `buildPacket` with `selectReady` and rewrite `selectAcrossChanges` to return the first item `isReady` accepts, grouped by change; verify with `test/queue.test.mjs` cases for an unfinished dependency, a later ready item, two changes, a held item, and a missing dependency id.
- [x] 1.2 Reproduce the report in the issue: a change whose only `todo` item waits on an unfinished dependency; verify that `next --change` before the fix returned the blocked item and after the fix returns the empty result with the `no-ready-work` report.
- [x] 1.3 Confirm `next` and `run` agree on the same fixtures; verify with a test that runs both over a ready, a waiting, and a held backlog and compares the selected task or the `no-ready-work` stop.

## 2. Empty result

- [x] 2.1 Compute the waiting list (`todo`, not held, with unfinished or missing dependency ids) and add it to the text and the `--json` result without changing existing keys or the exit code; verify with tests for the count, the first-three cap, the JSON shape, and the empty list.
- [x] 2.2 Confirm the existing empty-case test still passes with its text and report; verify `node --test test/blocked-states.test.mjs`.

## 3. Integration

- [x] 3.1 Confirm `HALT` still stops `next` and that no ledger entry is written for an empty result; verify with the existing halt test and a new assertion on the ledger.
- [ ] 3.2 Run the full suite and `npx openspec validate next-respects-readiness --strict`; verify both pass.
