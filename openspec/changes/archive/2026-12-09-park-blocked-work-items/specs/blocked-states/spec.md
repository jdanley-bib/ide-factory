## ADDED Requirements

### Requirement: Parked work-item metadata and reporting
When a work item is parked for a human or external decision, its blocked-state record and run report SHALL include the park reason code, the human-facing question, and the structured unpark condition (`kind` of `human-decision`, `approval`, or `dependency-change`, plus its target reference). Run reports SHALL list parked items first ahead of other blocked or waiting details.

#### Scenario: Parked item report includes question and unpark condition
- **WHEN** a work item is parked on a `human-gate` stop
- **THEN** the blocked-state record and run report include the item id, reason code, question, and `approval` unpark condition

#### Scenario: Run report lists parked items first
- **WHEN** a run report summarizes a change that has both parked items and other status details
- **THEN** the parked items section appears before other status details in the report

### Requirement: Live-state unpark resolution
An open blocked-state record for a parked work item SHALL be marked resolved when live evaluation shows its unpark condition is satisfied (matching approval recorded, human decision recorded, or blocking dependency completed), consistent with live-state blocked-record resolution.

#### Scenario: Unpark resolves the blocked record
- **WHEN** a parked work item's unpark condition is satisfied on a subsequent run
- **THEN** its open blocked record under `.factory/blocked/` is marked resolved with the resolution kind
- **AND** a control event records the resolution
