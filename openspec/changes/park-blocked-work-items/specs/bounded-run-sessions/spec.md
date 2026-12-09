## ADDED Requirements

### Requirement: Parking blocked work items
When an active work item stops on a human or external decision and another work item in the change is ready, `idefactory run` SHALL set that item's status to `parked` with its reason, question, and unpark condition (`human-decision`, `approval`, or `dependency-change`), append a `work-item.parked` event, and continue to the next ready, unparked item in the same session. Project-level `HALT` and change-level budget ceilings SHALL still stop the run immediately.

#### Scenario: Human-blocked item is parked and ready item continues
- **WHEN** item A is blocked on a human decision and item B in the same change is ready
- **THEN** the run sets item A's status to `parked` with its reason, question, and unpark condition
- **AND** the run continues with item B without closing the session

#### Scenario: Ready selection skips parked items
- **WHEN** item A has status `parked` and item B has status `todo` with all dependencies satisfied
- **THEN** `idefactory run` and `idefactory next` skip item A and select item B

#### Scenario: Project HALT is not parked
- **WHEN** a `HALT` file exists in the project root
- **THEN** `idefactory run` exits with an error immediately and does not park any work item

### Requirement: Automatic unparking on cleared condition
At the start of a run (before selecting the next work item), `idefactory run` SHALL evaluate every `parked` work item in the change against live state. When a parked item's unpark condition is satisfied — a matching approval is recorded, the required human decision is recorded, or the blocking dependency is `done` — the run SHALL clear the park metadata, transition the item back to `todo`, append a `work-item.unparked` event, and allow the run to pick it up.

#### Scenario: Recorded decision unparks item for next run
- **WHEN** item A is `parked` waiting on a human decision and that decision is recorded
- **THEN** the next `idefactory run` transitions item A back to `todo`
- **AND** item A is eligible for selection and picked up when ready

#### Scenario: Recorded approval unparks item
- **WHEN** item A is `parked` with unpark condition `approval` and a matching valid approval is recorded
- **THEN** the next `idefactory run` unparks item A and resumes work on it

#### Scenario: Completed dependency unparks item
- **WHEN** item A is `parked` with unpark condition `dependency-change` waiting on item B and item B is `done`
- **THEN** the next `idefactory run` unparks item A

### Requirement: All-parked run stop summary
When every remaining non-done work item in the change is `parked` (or no ready, unparked work item remains while parked items exist), `idefactory run` SHALL stop once with stop reason `blocked`, emit no orchestration request, and print a summary that lists parked items first, naming each parked item's id, park reason, question, and unpark condition.

#### Scenario: Every remaining item is parked
- **WHEN** item A and item B are both `parked` and no other ready items remain
- **THEN** `idefactory run` stops once with stop reason `blocked` and emits no orchestration request
- **AND** the run report lists item A and item B first with each item's question and unpark condition
