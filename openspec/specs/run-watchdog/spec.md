# run-watchdog Specification

## Purpose
Provides a read-only watchdog scan that finds stalled run sessions and recommends a recovery action, plus an acknowledgement command and automation recipe.

## Requirements

### Requirement: Watchdog scan is read-only
`idefactory watchdog scan [--json]` SHALL inspect stored run sessions, attempt timestamps, and control events without creating or modifying any file, SHALL launch no model, and SHALL exit 0 even when no session is stalled.

#### Scenario: Repeated scan is idempotent and read-only
- **WHEN** `idefactory watchdog scan --json` runs twice with no intervening state change
- **THEN** no file under `.factory/` is created or modified
- **AND** both runs report the same stalled session plan

#### Scenario: Empty plan exits zero
- **WHEN** no session is stalled
- **THEN** `idefactory watchdog scan --json` prints an empty stalled list and exits 0

### Requirement: Stalled sessions receive a recommended action
When a candidate session has had no activity for at least `watchdog.stallThresholdMinutes` (default 30, valid range 5 to 1440), `idefactory watchdog scan` SHALL list it with its run id, change, age, last event, checkpoint, stop reason, and one recommended action from `resume`, `restart-with-fresh-context`, or `escalate`.

#### Scenario: Stalled session listed with checkpoint and action
- **WHEN** an open session with a checkpoint has had no event for longer than the configured threshold
- **THEN** `idefactory watchdog scan` lists that session with its age, checkpoint, and recommended action

### Requirement: Watchdog ack records the action taken
`idefactory watchdog ack <runId> --action <resume|restart-with-fresh-context|escalate> --actor <id> --reason "<why>"` SHALL append one `watchdog.acked` control event naming the run id, change, action, and actor (omitting free-text reason from the code-only event log), and SHALL clear that session from subsequent scans until newer unacknowledged stall activity occurs.

#### Scenario: Acknowledged session leaves the stalled list
- **WHEN** `idefactory watchdog ack` records an action for a stalled session
- **THEN** the control event log gains one `watchdog.acked` event
- **AND** a subsequent `idefactory watchdog scan` no longer lists that session as stalled

### Requirement: Automation prompt and schedule recipe
The repository SHALL ship a 15-minute watchdog schedule recipe and automation prompt under `docs/` and SHALL extend the `factory-cloud` skill to run `idefactory watchdog scan --json` and acknowledge actions taken.

#### Scenario: Docs and cloud skill name watchdog scan and ack
- **WHEN** `docs/watchdog-automation.md` and every shipped `factory-cloud` skill copy are read
- **THEN** they name `idefactory watchdog scan`, `idefactory watchdog ack`, and the 15-minute schedule
