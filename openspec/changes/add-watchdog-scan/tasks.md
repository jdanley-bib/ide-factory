# Tasks

## 1. Watchdog scan and acknowledgement engine

- [x] 1.1 Add `src/lib/watchdog.mjs` implementing `scanWatchdog(project, { now })` (read-only, computes age, last event, checkpoint, stop reason, and recommended action `resume` / `restart-with-fresh-context` / `escalate`) and `ackWatchdog(project, { runId, action, actor, reason, now })`. Verify with unit tests covering stalled detection, empty plan exit 0, idempotent double scan with no file writes, recommendation rules, and ack clearing the stall.
- [x] 1.2 Allowlist `action` and `actor` (if not already present) for `watchdog.acked` in `src/lib/event-log.mjs`. Verify with a unit test confirming `watchdog.acked` carries codes/ids only and omits free-text reason.

## 2. CLI routing, writer lease, and help

- [x] 2.1 Wire `idefactory watchdog scan [--json]` (read-only) and `idefactory watchdog ack <runId> --action <action> --actor <id> --reason "<why>"` (mutating) into `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, and `src/lib/command-help.mjs`. Verify with CLI integration tests and existing `test/command-help.test.mjs` / `test/writer-lease.test.mjs`.

## 3. Docs, `factory-cloud` skill, and verification

- [x] 3.1 Add `docs/watchdog-automation.md` with the 15-minute schedule recipe and automation prompt, update `templates/skills/factory-cloud/SKILL.md` and `README.md`, and regenerate adapter copies (`node src/cli.mjs upgrade` and `node scripts/build-adapter-history.mjs`). Verify with `node src/cli.mjs upgrade --dry-run` reporting 0 updates and a guidance test checking `docs/watchdog-automation.md` and `factory-cloud` skill copies.
- [x] 3.2 Run `npm test`, `npx openspec validate add-watchdog-scan --strict`, `node src/cli.mjs upgrade --dry-run`, and `npm run secretlint`. Verify all exit 0.
