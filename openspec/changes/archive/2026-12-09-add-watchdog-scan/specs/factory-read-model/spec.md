## ADDED Requirements

### Requirement: Watchdog scan JSON contract
`idefactory watchdog scan --json` SHALL print one JSON object with `schemaVersion: 1`, `generatedAt`, `thresholdMinutes`, and `stalled` entries containing codes, ids, timestamps, durations, checkpoint metadata, and recommended actions only. It SHALL NOT include approval notes, exception reasons, check logs, environment values, or secrets.

#### Scenario: JSON scan omits free text and secrets
- **WHEN** `idefactory watchdog scan --json` runs on a project whose notes or logs contain a secret-like string
- **THEN** the JSON output has `schemaVersion: 1` and does not contain that string
