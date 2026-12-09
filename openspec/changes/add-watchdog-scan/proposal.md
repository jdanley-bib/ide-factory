# Proposal

## Why

Nothing watches open run sessions: stalled or unclosed sessions sit idle until a human notices and opens a new run by hand. Because the CLI launches no model (`governance.md` rule 2), the factory needs a read-only watchdog scan that identifies stalled sessions and prints a concrete action plan for a scheduled automation or agent to apply, plus an acknowledgement command that records what was done.

## What Changes

- Add `idefactory watchdog scan [--json]` to inspect open/paused sessions, compute age since last activity/event, include checkpoint and stop reason, and recommend one action per stalled session (`resume`, `restart-with-fresh-context`, or `escalate`). The scan is strictly read-only, launches no model, and prints an empty plan with exit 0 when nothing is stalled.
- Add `idefactory watchdog ack <runId> --action <resume|restart-with-fresh-context|escalate> --actor <id> --reason "<why>"` to record the action taken in the control event log and mark the session acknowledged so it no longer appears as stalled on subsequent scans.
- Ship an automation prompt and 15-minute schedule recipe under `docs/` and extend the `factory-cloud` skill to run `idefactory watchdog scan --json`, apply recommended actions, and acknowledge them.

## Outcome and cost

This proposal adds no gate, check, or lockout; it adds a read-only watchdog scan and acknowledgement record so scheduled automations can recover stalled sessions without manual intervention.

## Capabilities

### New Capabilities

- `run-watchdog`: Read-only `idefactory watchdog scan [--json]` that identifies stalled sessions with age, last event, checkpoint, stop reason, and recommended action (`resume`, `restart-with-fresh-context`, `escalate`), `idefactory watchdog ack` to record actions taken, and the 15-minute automation prompt and schedule recipe.

### Modified Capabilities

- `bounded-run-sessions`: Track watchdog acknowledgements so an acknowledged session is no longer reported as stalled until a new stall occurs.
- `factory-read-model`: Define the read-only JSON contract (`schemaVersion: 1`, codes/ids/times/counts only, no notes or secrets) for `idefactory watchdog scan --json`.

## Out of scope

- Launching a model from the CLI (`governance.md` rule 2).
- Building the scheduler itself (tracked separately in `run-slices-on-cursor-automations`).

## Impact

- `src/lib/watchdog.mjs` (new module for stalled-session scanning, recommendation rules, and acknowledgement recording)
- `src/lib/run.mjs`, `src/lib/writer-lease.mjs`, `src/lib/command-help.mjs` (CLI routing for `watchdog scan` as read-only and `watchdog ack` as mutating, plus contextual help)
- `src/lib/event-log.mjs` (allowlist fields for `watchdog.acked` event)
- `docs/watchdog-automation.md` (automation prompt and 15-minute schedule recipe)
- `templates/skills/factory-cloud/SKILL.md` and regenerated adapter copies
- Tests covering stalled detection, idempotent read-only scan, empty plan exit 0, `watchdog ack` event and stall clearing, and guidance/help
