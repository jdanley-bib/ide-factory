# autonomy-measurement Specification

## Purpose
Reports how often and why a human was needed, derived from recorded control events, and separates intentional policy decisions from failures and redundant prompts.

## Requirements

### Requirement: Autonomy report
`idefactory autonomy report` SHALL print human interventions, non-human decisions, agent-handled stops, autonomous recoveries, and unrecorded stops from the event log and closed sessions (filterable by `--change` and `--since`), or schema version 2 JSON with `--json`, without writing files or events. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Report from events
- **WHEN** the event log holds two stops that needed a human and one stop that did not
- **THEN** the report counts two interventions and one handled stop

#### Scenario: Read-only
- **WHEN** the report runs successfully
- **THEN** no file under `.factory/` is created or modified

#### Scenario: Empty log
- **WHEN** the event log has no stop events and no closed sessions hold a stop
- **THEN** the report shows zero interventions and states that no stop events were recorded

### Requirement: Intervention categories
Each human intervention SHALL belong to one category: `policy-decision` (intentional human-level act: approval, halt resume, spend ceiling, or new-run cap), `failure` (no supported recovery or unclassified invariant), or `redundant` (a supported agent-runnable resolving option existed). Independent-identity acts (lockout resolution, red waiver/reuse, reconciliation apply) SHALL NOT count as human interventions.

#### Scenario: Approval for a deployment
- **WHEN** a run stops for a missing `deploy` approval
- **THEN** the intervention is a `policy-decision`

#### Scenario: Unsupported recovery
- **WHEN** a stop names a human actor and no supported recovery
- **THEN** the intervention is a `failure`

#### Scenario: Avoidable stop
- **WHEN** a stop names a human actor but a supported option for an agent existed
- **THEN** the intervention is `redundant`

#### Scenario: Lockout resolved by another identity
- **WHEN** a lockout is resolved by an identity other than the locked agent
- **THEN** the report lists it as a decision that needed no person
- **AND** it is not counted as an intervention

### Requirement: Stops without a human actor
A stop whose actor is not the human SHALL NOT count as an intervention. The report SHALL count it as handled, and SHALL count an autonomous recovery when a later event resolves it without a human decision between them.

#### Scenario: Review handled by another agent
- **WHEN** a stop names an independent agent as the actor and a later review resolves it
- **THEN** the report counts a handled stop and no intervention

#### Scenario: Recovered transient failure
- **WHEN** an infrastructure failure stop is followed by a successful retry with no human decision between
- **THEN** the report counts one autonomous recovery

### Requirement: Routine success measure
The report SHALL state `measurementComplete` as true when no closed run session holds a stop without a recorded stop event, and SHALL state `routineClean` as true only when `measurementComplete` is true and the selected range holds no `failure` and no `redundant` interventions. It SHALL list every intervention with its time, category, invariant code, change, and task.

#### Scenario: Only policy decisions
- **WHEN** every intervention is a `policy-decision` and no stop is unrecorded
- **THEN** `routineClean` is true

#### Scenario: A failure present
- **WHEN** one intervention is a `failure`
- **THEN** `routineClean` is false

#### Scenario: Blind report is not clean
- **WHEN** a closed session holds a stop with no recorded stop event
- **THEN** `measurementComplete` is false
- **AND** `routineClean` is false

### Requirement: Codes only
The report and the events it reads SHALL contain codes, ids, and times only. They SHALL NOT contain approval notes, exception reasons, check output, environment values, or error text.

#### Scenario: Secret-like note
- **WHEN** an approval note contains a secret-like string
- **THEN** the report does not contain it

### Requirement: Report scope is stated
The report SHALL state that it covers interventions the factory recorded and not prompts typed into an IDE chat.

#### Scenario: Scope line
- **WHEN** the report prints
- **THEN** it includes the scope statement

### Requirement: Human decisions are counted
An event for a human-level gate, namely an approval issued or revoked and a halt resume, SHALL count as an intervention in the `policy-decision` category. An event for an independent-level or agent-level gate SHALL be listed under `decisions` with its level and SHALL NOT count as an intervention.

#### Scenario: Approval event
- **WHEN** the log holds an `approval.issued` event
- **THEN** the report counts one `policy-decision` intervention for it

#### Scenario: Halt resume event
- **WHEN** the log holds a `halt.resumed` event
- **THEN** the report counts one `policy-decision` intervention

#### Scenario: Waiver event
- **WHEN** the log holds a `red-exception.recorded` event for a waiver
- **THEN** the report lists it under `decisions` at level `independent` and does not count an intervention

### Requirement: Unrecorded stops are reported
The report SHALL list each closed run session whose stop reason is a stop, not `all-done`, `needs-agent`, or `needs-complete`, and for which no `blocked.recorded` event shares its change and stop code. Each entry SHALL carry the run id, change, stop reason, code, and close time, and SHALL NOT carry text. An unreadable session SHALL be listed as unreadable and SHALL NOT stop the report.

#### Scenario: Stop with no event
- **WHEN** a session closed with `vacuous-red` and the log has no matching stop event
- **THEN** `unrecordedStops` lists that session with code `vacuous-red`

#### Scenario: Recorded stop
- **WHEN** a matching `blocked.recorded` event exists
- **THEN** the session is not listed

#### Scenario: Corrupt session file
- **WHEN** a session file is not valid JSON
- **THEN** it is listed as unreadable
- **AND** the report still prints

### Requirement: Coverage is stated
The report SHALL state `eventsRead` and `noStopEvents`. When events were read but none were stops, the text output SHALL say so. The JSON output SHALL keep `noEvents` for one release as an alias of `noStopEvents`.

#### Scenario: Events but no stops
- **WHEN** the log holds 486 events and none are stop events
- **THEN** the text says 486 events were read and none were stops
- **AND** the JSON has `eventsRead` 486 and `noStopEvents` true
