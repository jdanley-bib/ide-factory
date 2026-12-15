# spec-to-backlog Specification

## ADDED Requirements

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
