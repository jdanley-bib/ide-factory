## ADDED Requirements

### Requirement: Corrective attempt events carry ids only
A corrective attempt opened by a rejection SHALL append one `attempt.corrective-opened` event naming the change, task, previous attempt id, and new attempt id. The event SHALL NOT include notes, findings, or evidence contents. A `lockout.created` event for a lockout the factory wrote SHALL also name its `cause` code.

#### Scenario: Corrective event content
- **WHEN** a clean rejection below the cap opens the next attempt
- **THEN** the log gains one `attempt.corrective-opened` event with both attempt ids
- **AND** the event omits the notes and the findings

#### Scenario: Lockout cause code
- **WHEN** the factory writes a lockout for the capping rejection
- **THEN** the log gains one `lockout.created` event with cause `retry-cap`
