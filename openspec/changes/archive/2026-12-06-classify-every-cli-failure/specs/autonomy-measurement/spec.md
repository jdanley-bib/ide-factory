## MODIFIED Requirements

### Requirement: Autonomy report
`idefactory autonomy report` SHALL print the human interventions, the decisions that needed no person, the stops handled without a human, the autonomous recoveries, and any unrecorded stops found in the control event log and the closed run sessions, optionally limited by `--change` and `--since`. With `--json` it SHALL print one JSON object with schema version 2. It SHALL NOT create or modify any file or append an event. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Report from events
- **WHEN** the event log holds two stops that needed a human and one stop that did not
- **THEN** the report counts two interventions and one handled stop

#### Scenario: Read-only
- **WHEN** the report runs successfully
- **THEN** no file under `.factory/` is created or modified

#### Scenario: Empty log
- **WHEN** the event log has no stop events and no closed sessions hold a stop
- **THEN** the report shows zero interventions and states that no stop events were recorded
