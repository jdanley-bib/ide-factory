# Spec Delta

## MODIFIED Requirements

### Requirement: Terminal attempts may be replaced with history
When the current attempt is `rejected` or `abandoned`, `attempt start` SHALL create a new attempt and point the work item at it. Every change of a work item's current attempt SHALL append an entry to the work item's attempt history with the previous attempt id (or null), the new attempt id, a cause of `first`, `after-rejection`, `after-abandon`, or `repair`, and the time. History SHALL be append-only and SHALL remain after the work item is completed.

#### Scenario: Start after rejection
- **WHEN** the current attempt is `rejected` and `attempt start` runs
- **THEN** a new attempt is created and becomes current
- **AND** history gains an entry with cause `after-rejection` naming both attempt ids

#### Scenario: Start after abandon
- **WHEN** the current attempt is `abandoned` and has recorded evidence, and `attempt start` runs
- **THEN** a new attempt is created and becomes current
- **AND** history gains an entry with cause `after-abandon` naming both attempt ids
- **AND** the abandoned attempt file is unchanged

#### Scenario: First start
- **WHEN** `attempt start` runs for a work item with no attempt
- **THEN** history gains one entry with cause `first` and a null previous attempt id

#### Scenario: History survives completion
- **WHEN** a work item with history is completed
- **THEN** its history entries are still present

### Requirement: Repair targets are checked
The target attempt SHALL exist, belong to the same change and task, differ from the current attempt, and be neither `rejected` nor `abandoned`. Repair SHALL be refused while HALT is set.

#### Scenario: Wrong target
- **WHEN** the target belongs to another task, equals the current attempt, or is rejected
- **THEN** repair is refused with a message naming which rule failed

#### Scenario: Abandoned target
- **WHEN** the target attempt is `abandoned`
- **THEN** repair is refused with a message that names the state and says to start a new attempt
- **AND** nothing is written

#### Scenario: Halted
- **WHEN** HALT is set
- **THEN** repair is refused
