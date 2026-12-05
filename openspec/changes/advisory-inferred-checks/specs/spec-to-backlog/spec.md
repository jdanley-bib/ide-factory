## ADDED Requirements

### Requirement: Classification records what it inferred
`sync-tasks` SHALL store with each work item which of `checks`, `verificationProfile`, and `securityProfile` it inferred from the task text. Values from the task's own `factory` block SHALL NOT be recorded as inferred.

#### Scenario: Plain task
- **WHEN** a task has no `factory` block and sync-tasks creates its work item
- **THEN** the item records `checks`, `verificationProfile`, and `securityProfile` as inferred

#### Scenario: Human-authored values
- **WHEN** a task's `factory` block sets `checks` and `verificationProfile` but not `securityProfile`
- **THEN** the item records only `securityProfile` as inferred

### Requirement: The inferred record is kept in step by sync
A sync with no drift SHALL fill in a missing record for an item that has no attempt. Adopting a changed classification SHALL rewrite the record. An item that has an attempt SHALL keep its stored record, or its lack of one. Drift detection SHALL compare the record only when the stored item has one.

#### Scenario: Existing item without a record
- **WHEN** sync-tasks runs for an item with no attempt and no inferred record, and its stored classification equals the plan's
- **THEN** the item gains the record the plan gives
- **AND** its other fields are unchanged

#### Scenario: Adopting a promotion
- **WHEN** a human adds `checks: [threat-review]` to the `factory` block of a synced task, sync-tasks reports drift, and `--apply` adopts the classification
- **THEN** the item no longer records `checks` as inferred

#### Scenario: Attempted item without a record
- **WHEN** sync-tasks runs for a change whose attempted item has no inferred record
- **THEN** it reports no drift because of the missing record
- **AND** the item is unchanged

### Requirement: Sync reports blocking and advisory checks
`sync-tasks` SHALL report, for each open item, a requirement problem for a required kind with no registered command and SHALL name the command that registers it. It SHALL report advisory checks separately and SHALL NOT treat them as problems.

#### Scenario: Blocking kind
- **WHEN** sync-tasks creates an item whose task lists a kind with no registered command
- **THEN** the output names the item, the kind, and the registering command

#### Scenario: Advisory kind
- **WHEN** sync-tasks creates an item whose only unregistered kinds are inferred
- **THEN** the output lists them as advisory
- **AND** the exit code is zero
