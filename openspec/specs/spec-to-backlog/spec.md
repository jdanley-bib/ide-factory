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

### Requirement: Task front matter supports slice metadata
`sync-tasks` SHALL parse optional `slice` fields (`id`, `outcome`, `demo`, `priority`, `riskTier`, and `dependsOn`) from a task's `factory:` block and store them on the `.factory/work/` item. Any ids in `slice.dependsOn` SHALL be merged into the item's `dependencies` without duplicates. A non-numeric `slice.priority` SHALL fail sync with a task-configuration error and SHALL NOT write the work item.

#### Scenario: Task with explicit slice block
- **WHEN** a task's `factory:` block defines `slice` with `outcome`, `demo`, `priority`, `riskTier`, and `dependsOn`
- **THEN** `sync-tasks` stores those `slice` fields on the created work item
- **AND** the item's `dependencies` includes every id from `slice.dependsOn`

#### Scenario: Invalid slice priority fails sync
- **WHEN** a task's `factory:` block sets `slice.priority` to a non-numeric string such as `"high"`
- **THEN** `sync-tasks` exits with a task-configuration error
- **AND** no work item is written for that task

#### Scenario: In-flight item preserves slice metadata on re-sync
- **WHEN** a synced work item already has an attempt and `tasks.md` changes its `slice` fields
- **THEN** `sync-tasks` does not silently rewrite the item's stored `slice` or `dependencies`
- **AND** any resulting dependency change is reported as classification drift

### Requirement: Sync ingests slices from value-brief.md
When `openspec/changes/<change>/value-brief.md` exists, `sync-tasks` SHALL parse its slices and attach a brief slice only to tasks whose `factory.slice.id` matches that slice's `id`, with no positional or major-group fallback. When WSJF inputs are given without `priority`, `sync-tasks` SHALL compute `(businessValue + timeCriticality + riskReduction) / jobSize`. Task-level `factory.slice` fields SHALL override brief values.

#### Scenario: Sync populates work items from value-brief.md
- **WHEN** `sync-tasks` runs on a change with a `value-brief.md` defining slices with outcomes, demo scripts, and priority scores and tasks reference them via `factory.slice.id`
- **THEN** each linked work item carries its slice's `outcome`, `demo`, and `priority`

#### Scenario: Unlinked task does not fall back to brief order or major group
- **WHEN** `value-brief.md` defines slice `S1` and open task `1.1` omits `factory.slice.id`
- **THEN** `sync-tasks` does not attach `S1` to task `1.1`
- **AND** `sync-tasks` emits a warning listing `1.1` as missing a slice or demo

#### Scenario: WSJF formula computes priority from the brief
- **WHEN** a slice in `value-brief.md` omits `priority` and supplies positive numeric `businessValue`, `timeCriticality`, `riskReduction`, and `jobSize`
- **THEN** the work item's `slice.priority` equals `(businessValue + timeCriticality + riskReduction) / jobSize`

#### Scenario: Task front matter overrides value-brief defaults
- **WHEN** both `value-brief.md` and a task's `factory.slice` specify `priority` or `demo`
- **THEN** the work item stores the task-level value for that field and retains unmatched fields from the brief

#### Scenario: Change without value-brief.md preserves existing sync behavior
- **WHEN** `sync-tasks` runs on a change with no `value-brief.md`
- **THEN** work items are created and reconciled identically to before, except for advisory slicing warnings

### Requirement: Sync warns on tasks missing a slice or demo
`sync-tasks` SHALL emit a non-blocking warning naming every open work item that has no slice metadata or no non-empty demo script, in both human text output and `--json` (`warnings`). The warning SHALL NOT fail `sync-tasks` or prevent work-item creation.

#### Scenario: Task without a demo triggers a warning
- **WHEN** `sync-tasks` runs on a change containing an open task with no `demo` script
- **THEN** `sync-tasks` emits a warning listing that task id
- **AND** the exit code is zero

#### Scenario: All tasks have slices and demos
- **WHEN** every open task in a change has both slice metadata and a non-empty `demo` script
- **THEN** `sync-tasks` emits no missing-slice or missing-demo warning

### Requirement: Sync warns when all tasks are horizontal layers without demos
When every open task of a change matches horizontal technical layers (such as schema, database, migration, API, backend, endpoint, UI, frontend, or component) and none has a non-empty `demo` script, `sync-tasks` SHALL emit a non-blocking horizontal-layer warning recommending vertical slicing. The warning SHALL NOT fail `sync-tasks`.

#### Scenario: Horizontal layer plan with no demos
- **WHEN** a change has open tasks for schema, API, and UI and none has a `demo` script
- **THEN** `sync-tasks` emits a horizontal-layer warning
- **AND** the exit code is zero

#### Scenario: Plan with at least one demoable slice suppresses the horizontal warning
- **WHEN** a change has tasks mentioning API or UI and at least one open task has a non-empty `demo` script
- **THEN** `sync-tasks` does not emit the horizontal-layer warning

### Requirement: Sync requires plan approval when the plan review gate is enabled
When the plan review gate is enabled for a change, `idefactory sync-tasks <change>` SHALL verify a valid, non-stale plan approval for the current `value-brief.md` and `tasks.md` digest before creating any `.factory/work/` item. When missing or stale, `sync-tasks` SHALL exit non-zero without creating items, list what changed when stale, and name `idefactory plan approve <change>`.

#### Scenario: Unapproved non-T0 change is refused by sync-tasks
- **WHEN** the plan review gate is enabled for a change and no plan approval has been recorded
- **THEN** `sync-tasks` exits non-zero without creating any `.factory/work/` item
- **AND** the error names `idefactory plan approve <change>`

#### Scenario: Stale plan approval is refused by sync-tasks
- **WHEN** a change was previously approved, then `value-brief.md` or `tasks.md` is edited, and `sync-tasks` runs
- **THEN** `sync-tasks` exits non-zero without creating any `.factory/work/` item
- **AND** the error reports the approval as stale, lists what changed, and names `idefactory plan approve <change>`

#### Scenario: T0 change syncs without plan approval
- **WHEN** every open task in a change resolves to `T0` and `T0.planReview` is `false`
- **THEN** `sync-tasks` creates work items without requiring `idefactory plan approve`

#### Scenario: Approved change syncs normally
- **WHEN** a valid, non-stale plan approval exists for `<change>` and `sync-tasks` runs
- **THEN** `sync-tasks` creates work items as normal
