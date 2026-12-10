# Spec Delta: spec-to-backlog

## ADDED Requirements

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
