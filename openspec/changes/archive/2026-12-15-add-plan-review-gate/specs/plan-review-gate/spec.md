# plan-review-gate Specification

## Purpose

Defines the human plan review gate (`idefactory plan approve <change>`) that binds work-item creation and queue dispatch to an approved digest of `value-brief.md` and `tasks.md`, with per-tier configuration and staleness detection.

## ADDED Requirements

### Requirement: Plan approval binds to the brief and tasks digest
`idefactory plan approve <change>` SHALL compute a canonical SHA-256 digest of `value-brief.md` (when present) and `tasks.md`, write a scoped approval record under `.factory/approvals/plans/<change>.json`, and append a decision entry to `.factory/decisions.md`. The record SHALL store the change name, approver, timestamp, note, per-file and combined digests, and policy version.

#### Scenario: Approving a change records its plan digest
- **WHEN** `idefactory plan approve <change> --approver human-po --note "Reviewed brief and slices"` runs for an existing change with `value-brief.md` and `tasks.md`
- **THEN** `.factory/approvals/plans/<change>.json` is written with `planDigest`, `valueBriefDigest`, `tasksDigest`, `approver`, `note`, and `approvedAt`
- **AND** `.factory/decisions.md` gains an entry naming `<change>`, `human-po`, and the digest

#### Scenario: Approving a change without value-brief.md binds to tasks.md
- **WHEN** `idefactory plan approve <change> --approver human-po --note "Tasks reviewed"` runs for a change that has `tasks.md` and no `value-brief.md`
- **THEN** the approval record stores `valueBriefDigest: null` and the SHA-256 digest of `tasks.md`

#### Scenario: Approving a missing change fails without writing
- **WHEN** `idefactory plan approve <missing-change> --approver human-po --note "ok"` runs for a change whose directory or `tasks.md` does not exist
- **THEN** the command exits non-zero
- **AND** no plan approval file is written

### Requirement: Plan review gate is configurable per tier
Each tier in `.factory/tiers.json` MAY declare a boolean `planReview` field, defaulting in `idefactory install` to `false` for `T0` and `true` for `T1`–`T3`. The gate SHALL be enabled for a change when any open task resolves to a tier with `planReview: true`, disabled when all open tasks resolve to tiers with `planReview: false`, and disabled when `.factory/tiers.json` is absent.

#### Scenario: T0 change requires no plan approval
- **WHEN** every open task in a change resolves to `T0` and `.factory/tiers.json` sets `T0.planReview` to `false`
- **THEN** `sync-tasks` and `next` require no plan approval for that change

#### Scenario: Mixed-tier change enables the gate
- **WHEN** a change contains one `T0` task and one `T1` task and `T1.planReview` is `true`
- **THEN** the plan review gate is enabled for the change

#### Scenario: Invalid planReview configuration fails cleanly
- **WHEN** a tier entry in `.factory/tiers.json` sets `planReview` to a non-boolean value
- **THEN** configuration validation reports an error naming `.factory/tiers.json` and the invalid tier

### Requirement: Changed brief or tasks invalidates plan approval and lists what changed
When an approved change's `value-brief.md` or `tasks.md` is modified after approval (including adding or removing `value-brief.md`), the factory SHALL treat the stored plan approval as stale and SHALL report which file(s) changed (`value-brief.md`, `tasks.md`, or both) together with a concise summary of what changed (such as added, removed, or edited task ids or changed brief sections).

#### Scenario: Editing value-brief.md after approval marks the approval stale
- **WHEN** `value-brief.md` is modified after `idefactory plan approve <change>` succeeded
- **THEN** plan approval validation reports the approval as stale, names `value-brief.md` as changed, lists the changed sections, and names `idefactory plan approve <change>` to re-approve

#### Scenario: Editing tasks.md after approval marks the approval stale
- **WHEN** `tasks.md` is modified after `idefactory plan approve <change>` succeeded
- **THEN** plan approval validation reports the approval as stale, names `tasks.md` as changed, lists the added, removed, or modified task ids, and names `idefactory plan approve <change>` to re-approve

#### Scenario: Re-approving after an edit clears staleness
- **WHEN** `idefactory plan approve <change>` runs again after an edit to `value-brief.md` or `tasks.md`
- **THEN** the stored digest is updated to match the current files and the approval is valid again

### Requirement: Stale plan approval stops next from handing out new items
When the plan review gate is enabled for a change and its plan approval is missing or stale, `idefactory next` SHALL NOT hand out a new (not-yet-started) work item from that change. Instead, `idefactory next` SHALL report the stale or missing plan approval, list what changed when stale, and name `idefactory plan approve <change>`.

#### Scenario: Next refuses new items after brief changes
- **WHEN** a change was approved and synced, then `value-brief.md` is edited, and `idefactory next` runs
- **THEN** `idefactory next` does not hand out a new work item from that change
- **AND** the output reports the plan approval as stale, names `value-brief.md`, and names `idefactory plan approve <change>`

#### Scenario: Next skips stale change or stops when no other ready item exists
- **WHEN** `idefactory next` runs for a specific change whose plan approval is stale
- **THEN** `idefactory next` exits with a human-level blocked error naming the stale approval and the `idefactory plan approve <change>` command
