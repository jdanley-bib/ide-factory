## MODIFIED Requirements

### Requirement: Events are not evidence or a queue
The factory SHALL NOT treat an event log entry as verification evidence, a gate approval, or a work item. Successful status reads SHALL NOT append an event. A non-zero status outcome in an initialized project SHALL append only its classified `command.error` event and SHALL NOT change operational state.

#### Scenario: Event file is not a pass
- **WHEN** a caller presents an event log entry as a check result
- **THEN** verification does not store it as passing evidence

#### Scenario: Status does not write events
- **WHEN** status runs successfully with `--json`
- **THEN** the event log is unchanged

### Requirement: Halt resume and command errors are recorded
`idefactory resume` SHALL append one `halt.resumed` event with the time. A non-zero CLI outcome in an initialized project SHALL append one `command.error` event naming the command and its documented classified code. Neither event SHALL carry error text, notes, or paths. If the event cannot be appended, the command SHALL report an event-log warning without masking the original failure.

#### Scenario: Resume event
- **WHEN** `idefactory resume` removes HALT
- **THEN** the log gains one `halt.resumed` event

#### Scenario: Unmapped failure
- **WHEN** a command fails in an initialized project
- **THEN** the log gains one `command.error` event with the same classified code as its output
- **AND** the event omits the error text

#### Scenario: Event log unavailable
- **WHEN** a command fails and the event cannot be appended
- **THEN** the original failure and an event-log warning are reported
- **AND** the command remains non-zero

#### Scenario: Agent handoff event
- **WHEN** `run` returns exit 2 for an IDE role request
- **THEN** the classified event identifies the handoff rather than an unexpected error

#### Scenario: Existing blocked-stop records
- **WHEN** a refusal requires an existing blocked-stop event and per-item report
- **THEN** those records retain their existing deduplication and recovery-state behavior alongside the classified `command.error`
- **AND** repeating the same stop does not add another `blocked.recorded` event

## ADDED Requirements

### Requirement: Insights distinguishes historical unclassified failures
Insights SHALL count only `command.error` events with missing or `unclassified` codes as unclassified, retaining historical events without rewriting them.

#### Scenario: Mixed event history
- **WHEN** the event log contains a classified failure and a historical unclassified failure
- **THEN** insights counts only the historical failure as unclassified

#### Scenario: Classified fixture
- **WHEN** insights reads a fixture whose command failures are all classified
- **THEN** its unclassified failure count is zero
