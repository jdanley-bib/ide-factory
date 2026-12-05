## MODIFIED Requirements

### Requirement: Friction metrics
The report SHALL give stops by invariant code and by run-session stop reason, red exceptions by type, red invalidations, lockouts created, lockouts per completed item, corrective attempts opened, attempt repoints, attempt reopens, and failures with no blocked-state code by command name, from the control event log, the attempt records, and the run sessions, and SHALL include the human-intervention counts that `idefactory autonomy report` gives for the same range.

#### Scenario: Stops by code
- **WHEN** the log holds three `blocked.recorded` events with code `vacuous-red` and one with `approval-missing`
- **THEN** the report lists `vacuous-red` 3 and `approval-missing` 1

#### Scenario: Unclassified failures by command
- **WHEN** the log holds three `command.error` events for `attempt transition` and one for `complete`
- **THEN** the report lists `attempt transition` 3 and `complete` 1 as unclassified failures

#### Scenario: Intervention counts agree
- **WHEN** both reports run over the same range
- **THEN** the intervention counts match

#### Scenario: Lockouts per completed item
- **WHEN** the range holds two `lockout.created` events and four work items with a finalized attempt
- **THEN** the report gives 2 lockouts, 4 completed items, and 0.5 lockouts per completed item

#### Scenario: No completed item
- **WHEN** the range holds a lockout and no finalized attempt
- **THEN** the report gives 1 lockout, 0 completed items, and no per-item value

#### Scenario: Corrective attempts
- **WHEN** the log holds three `attempt.corrective-opened` events in the range
- **THEN** the report lists 3 corrective attempts
