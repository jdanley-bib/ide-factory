# factory-read-model Specification

## Purpose
Gives operators one read-only JSON view of factory status and metrics derived from records the factory already stores.

## Requirements

### Requirement: JSON status is read-only
`idefactory status --json` SHALL print one JSON object to stdout and SHALL NOT create or modify any file. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Status document
- **WHEN** status runs with `--json` on an installed factory
- **THEN** stdout is a JSON object whose `schemaVersion` is 1
- **AND** no file under `.factory/` is created or modified

#### Scenario: Text status remains
- **WHEN** status runs without `--json`
- **THEN** stdout is the existing text report

### Requirement: Status metrics
The JSON object SHALL include `halt`, `activeChange`, work counts for todo, in progress, done, blocked, and parked, a sanitized `parkedItems` list (each entry containing only `change`, `task`, `reasonCode`, `unparkConditionKind`, and `parkedAt`), and metrics for attempt counts by state, open runs, stop-reason counts, and approval counts by schema version. It SHALL NOT include approval notes, check logs, environment values, or secrets.

#### Scenario: Counts match stored records
- **WHEN** the factory has one todo work item, one parked work item, and one stopped run
- **THEN** the JSON work count for `todo` is 1 and for `parked` is 1
- **AND** `parkedItems` contains one entry with `change`, `task`, `reasonCode`, `unparkConditionKind`, and `parkedAt`
- **AND** that stop reason is present in the metrics

#### Scenario: Secrets stay out of status
- **WHEN** an approval note, parked question, or check log contains a secret-like string
- **THEN** the JSON status document does not contain that string

### Requirement: Watchdog scan JSON contract
`idefactory watchdog scan --json` SHALL print one JSON object with `schemaVersion: 1`, `generatedAt`, `thresholdMinutes`, and `stalled` entries containing codes, ids, timestamps, durations, checkpoint metadata, and recommended actions only. It SHALL NOT include approval notes, exception reasons, check logs, environment values, or secrets.

#### Scenario: JSON scan omits free text and secrets
- **WHEN** `idefactory watchdog scan --json` runs on a project whose notes or logs contain a secret-like string
- **THEN** the JSON output has `schemaVersion: 1` and does not contain that string
