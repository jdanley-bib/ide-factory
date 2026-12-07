## MODIFIED Requirements

### Requirement: Insights report
`idefactory insights` SHALL print flow, quality, verification, friction, and cost metrics derived from the attempt records, the control event log, and the run sessions, optionally limited by `--change`, `--since`, and `--tool`. With `--json` it SHALL print one JSON object with a schema version. It SHALL NOT ask for input or change operational state. A successful report SHALL NOT create or modify any file or append an event; a non-zero outcome in an initialized project SHALL append only its classified `command.error` event.

#### Scenario: Report from records
- **WHEN** the project holds finalized attempts, verification records, and closed run sessions
- **THEN** the report prints each metric group with its sample size

#### Scenario: Read-only
- **WHEN** the report runs successfully
- **THEN** no file under `.factory/` is created or modified and no event is appended

#### Scenario: Filters
- **WHEN** `--change`, `--since`, or `--tool` is given
- **THEN** only records of that change, at or after that time, or with that tool label are counted
- **AND** a malformed `--since` or an unknown `--tool` exits non-zero, writes no operational state, and records the classified failure event in an initialized project
