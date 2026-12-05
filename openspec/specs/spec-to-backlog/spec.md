# spec-to-backlog Specification

## Purpose
Turns unchecked tasks in a human-authored OpenSpec change into `.factory/work/` items, while OpenSpec `tasks.md` remains the human plan.

## Requirements

### Requirement: Human-authored change
The system SHALL read `openspec/changes/<name>/` and SHALL NOT invent a product idea or write a new OpenSpec proposal on its own.

#### Scenario: Sync refuses a missing change
- **WHEN** sync-tasks runs for a change that does not exist
- **THEN** the command exits with an error and creates no work item

### Requirement: Create tasks from unchecked boxes
The system SHALL create one `.factory/work/` item for each unchecked task in the change's `tasks.md` that the task locator does not already tie to a work item, including a task added after the first sync, and SHALL skip a checkbox that already has a work item. A wording-preserving rewrite of a task that already has a work item SHALL NOT create a second work item.

#### Scenario: First sync
- **WHEN** `tasks.md` has two unchecked boxes and no matching work items
- **THEN** sync-tasks creates two work items

#### Scenario: Second sync
- **WHEN** sync-tasks runs again for the same change
- **THEN** it does not create another work item for an already synced checkbox

#### Scenario: Wording-preserving rewrite
- **WHEN** a synced task keeps the same normalized text and the same checkbox id, aside from whitespace
- **THEN** sync-tasks does not create a second work item
- **AND** that work item's id and status stay the same

#### Scenario: Task added after the first sync
- **WHEN** a change has synced work items and an unchecked task with a new id and new text is added to `tasks.md`
- **AND** no other task was reworded, removed, or renumbered
- **THEN** sync-tasks creates one work item for it
- **AND** every existing work item is unchanged

#### Scenario: Addition together with a rewording
- **WHEN** a task is added and another task is reworded in the same edit
- **THEN** sync-tasks treats the edit as ambiguous, changes nothing, and returns a reconciliation report

### Requirement: Skip completed checkboxes
The system SHALL NOT create a work item for a checked task in `tasks.md`.

#### Scenario: Checked box
- **WHEN** `tasks.md` marks a task done and sync-tasks runs
- **THEN** no work item is created for that checkbox id

### Requirement: Single queue
The system SHALL use `.factory/work/` as the only machine execution queue and SHALL keep OpenSpec `tasks.md` as the human-authored plan.

#### Scenario: No factory backlog file
- **WHEN** sync-tasks completes
- **THEN** `.factory/` contains no `backlog.md` task list

#### Scenario: Factory work queue
- **WHEN** sync-tasks completes for a change with an unchecked task
- **THEN** the corresponding work item exists under `.factory/work/`
- **AND** no Backlog.md task is required

### Requirement: Task locator and provenance
Sync SHALL tie one change and one checkbox task to one work item, and SHALL store a provenance hash of that task's normalized text on the item it creates.

#### Scenario: Provenance stored on first sync
- **WHEN** sync-tasks creates a work item for an unchecked task
- **THEN** the item stores a provenance hash of that task's normalized text
- **AND** the item's id is the checkbox id

#### Scenario: Repeated sync is idempotent
- **WHEN** sync-tasks runs again and `tasks.md` is unchanged
- **THEN** work-item ids and statuses are unchanged

### Requirement: Unambiguous reorder keeps one item
When every stored task text matches exactly one current task text and a checkbox id changes, sync SHALL keep one work item for that task and SHALL preserve its status.

#### Scenario: Renumbered task
- **WHEN** one synced task keeps its normalized text and its checkbox id changes
- **THEN** the work item at the new checkbox id has the status it had before
- **AND** no second work item exists for that task

### Requirement: Ambiguous remap fails closed
When an edit splits, merges, removes, or reorders tasks so that stored tasks do not match current tasks one to one, sync SHALL leave `.factory/work/` unchanged and SHALL return a reconciliation report. The report SHALL name each unmatched stored item and each unmatched current task, and SHALL name the plan command that previews the decisions needed.

#### Scenario: Split leaves the queue unchanged
- **WHEN** one synced task is replaced by two tasks that do not match the stored tasks one to one
- **THEN** sync-tasks exits with an error
- **AND** no work item is created, updated, or deleted
- **AND** the output is a reconciliation report

#### Scenario: Merge leaves the queue unchanged
- **WHEN** two synced tasks are replaced by one task
- **THEN** sync-tasks exits with an error
- **AND** `.factory/work/` is unchanged

#### Scenario: Removed task
- **WHEN** a synced task is removed from `tasks.md`
- **THEN** sync-tasks exits with an error and leaves `.factory/work/` unchanged
- **AND** the report names the stored item and the plan command

### Requirement: Hand-checked box is not completion
A checkbox marked done by editing OpenSpec `tasks.md` SHALL NOT mark its work item done, SHALL NOT accept an attempt, and SHALL NOT satisfy factory completion.

#### Scenario: Hand-checked box
- **WHEN** a synced task's checkbox is changed from unchecked to checked without complete
- **AND** sync-tasks runs again
- **THEN** the work item status is unchanged
- **AND** the attempt is not accepted

### Requirement: Archive and spec sync preserve factory state
Moving a change into the OpenSpec archive, or writing accepted specs into the main specs, SHALL NOT change attempt state, evidence, or work-item status, and SHALL NOT accept an attempt.

#### Scenario: Archive preserves evidence
- **WHEN** the change directory is moved under the OpenSpec archive path
- **THEN** attempt state, stored evidence, and work-item status are unchanged
- **AND** the attempt is not accepted

#### Scenario: Spec sync preserves evidence
- **WHEN** accepted spec text is written into the main spec
- **THEN** attempt state, stored evidence, and work-item status are unchanged
- **AND** the attempt is not accepted

### Requirement: Pinned OpenSpec package
The project SHALL depend on `@fission-ai/openspec` at exactly `1.14.3` and SHALL NOT gain a Backlog.md, Squad, or Squad4Cursor package.

#### Scenario: Exact OpenSpec version
- **WHEN** the package manifest is read
- **THEN** `@fission-ai/openspec` is `1.14.3` with no version range
- **AND** the manifest does not gain `@bradygaster/squad` or a `@squad4cursor/*` package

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
