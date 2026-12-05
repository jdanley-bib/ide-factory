## MODIFIED Requirements

### Requirement: Terminal attempts may be replaced with history
When the current attempt is `rejected` or `abandoned`, `attempt start` SHALL create a new attempt and point the work item at it. A clean rejection below the cap SHALL do the same for the attempt it rejects. Every change of a work item's current attempt SHALL append an entry to the work item's attempt history with the previous attempt id (or null), the new attempt id, a cause of `first`, `after-rejection`, `after-abandon`, or `repair`, and the time. History SHALL be append-only and SHALL remain after the work item is completed.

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

#### Scenario: Automatic replacement after a clean rejection
- **WHEN** a clean rejection below the cap is recorded for the current attempt
- **THEN** a new attempt is created and becomes current without `attempt start`
- **AND** history gains one entry with cause `after-rejection` naming both attempt ids
- **AND** the rejected attempt's evidence is unchanged by the replacement

#### Scenario: No replacement at the cap or on an integrity violation
- **WHEN** a rejection is the capping rejection, or writes a lockout for an integrity violation
- **THEN** the rejected attempt stays the work item's current attempt
- **AND** history gains no entry
