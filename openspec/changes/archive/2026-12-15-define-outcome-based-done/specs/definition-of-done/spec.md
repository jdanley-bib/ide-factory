# definition-of-done Specification

## Purpose

Lets a project declare, per risk tier, what must be true before a slice is done — beyond verified code — and makes `complete` check that list, with manual items satisfied by recorded confirmations and derived items evaluated by the CLI from existing records and repo state.

## ADDED Requirements

### Requirement: Done items are declared per tier
When `.factory/definition-of-done.json` is present, it SHALL declare done items per tier (`schemaVersion` 1; a `tiers` object keyed by `T0`–`T3`, each holding a list of items). Each item SHALL have an `id` and a `kind` (`manual` or `derived`), MAY have `source`, `path`, and `when` (`complete` by default, or `after-complete`), and item ids SHALL be unique within a tier.

#### Scenario: Tier list is read for the effective tier
- **WHEN** `.factory/definition-of-done.json` declares `metric-and-baseline-recorded` under `T1` and a work item's effective tier is `T1`
- **THEN** that item is part of the item's definition of done

#### Scenario: Absent file enforces no items
- **WHEN** a project has no `.factory/definition-of-done.json`
- **THEN** no definition-of-done items are enforced and `complete` behaves exactly as before this change

### Requirement: Definition-of-done configuration fails closed when invalid
An invalid `.factory/definition-of-done.json` — unreadable JSON, an unsupported `schemaVersion`, an unknown tier id, a duplicate item id within a tier, an unknown `kind`, `source`, or `when`, or a `path` item without `path` — SHALL fail closed. Readers SHALL refuse with a classified error naming the file, and where applicable the tier and item, and SHALL NOT fall back to enforcing no items.

#### Scenario: Duplicate item id is refused
- **WHEN** a tier declares the same item id twice
- **THEN** `complete` exits non-zero with a classified error naming `.factory/definition-of-done.json`, the tier, and the duplicated id
- **AND** the work item is not marked done

#### Scenario: Unknown derived source is refused
- **WHEN** a tier declares a derived item with a `source` the CLI does not implement
- **THEN** the configuration is refused naming the file, tier, and item

### Requirement: Manual items need a recorded confirmation
`idefactory confirm-done <attemptId> --item <id> --by <id> --value <text>` SHALL append a confirmation `{ item, by, value, note?, time }` to `attempt.evidence.definitionOfDone` for a `manual` item declared for the attempt's work-item tier. It SHALL refuse — writing nothing — an undeclared item, a derived item, a missing `--value` or `--by`, or a `--by` equal to the attempt's `implementerId`.

#### Scenario: Confirmation recorded for a declared manual item
- **WHEN** `T1` declares manual item `metric-and-baseline-recorded` and `confirm-done` runs with `--item metric-and-baseline-recorded --by po-agent-1 --value "activation rate baseline 12%"`
- **THEN** the attempt gains a confirmation naming that item, `po-agent-1`, and exactly that value

#### Scenario: Undeclared item is refused
- **WHEN** `confirm-done` names an item the work item's tier does not declare
- **THEN** the command exits non-zero naming the item and the tier's declared items
- **AND** no confirmation is written

#### Scenario: Derived item cannot be confirmed manually
- **WHEN** `confirm-done` names a derived item declared for the tier
- **THEN** the command exits non-zero naming the item's derived source
- **AND** no confirmation is written

#### Scenario: Implementer cannot confirm their own item
- **WHEN** `--by` equals the attempt's `implementerId`
- **THEN** the command exits non-zero with a classified identity error and nothing is written

### Requirement: Confirmations are append-only
Every manual confirmation SHALL be kept on the attempt in order and SHALL NOT be replaced, edited, or deleted by a later recording. A manual item is satisfied when at least one confirmation for its id exists on the attempt being completed.

#### Scenario: Second confirmation appends
- **WHEN** a second confirmation for the same item is recorded on an attempt that already holds one
- **THEN** both records are kept in order and the item remains satisfied

### Requirement: Derived items are evaluated by the CLI, not asserted
A derived item SHALL be satisfied only by CLI evaluation, never by a caller-supplied record: `source: "po-acceptance"` iff the latest PO verdict is `ACCEPT` or `ACCEPT_WITH_FOLLOWUP` with a bound human acceptance and is not stale; `source: "path"` iff the declared project-relative `path` exists; `source: "change-archived"` iff the change exists under `openspec/changes/archive/` as an entry ending in the change id.

#### Scenario: Demo accepted derives from PO acceptance records
- **WHEN** a tier declares derived item `demo-accepted` with `source: "po-acceptance"` and the attempt holds a human-accepted, non-stale PO verdict
- **THEN** the item is satisfied with no confirmation recorded for it

#### Scenario: Unaccepted demo does not satisfy the derived item
- **WHEN** the latest PO verdict is `ACCEPT` but no human acceptance bound to it exists
- **THEN** the item is unmet and the refusal names `idefactory accept <attemptId>`

#### Scenario: Declared path must exist
- **WHEN** a tier declares a derived `path` item whose path does not exist in the project
- **THEN** the item is unmet and the refusal names the declared path

#### Scenario: Change archive is checked from repo state
- **WHEN** the change is present under `openspec/changes/archive/` in an entry ending with the change id
- **THEN** a `change-archived` item is satisfied
- **AND** when no such entry exists the item is unmet

### Requirement: Complete checks complete-time items for the effective tier
When `.factory/definition-of-done.json` is present, `complete` SHALL refuse — classified, naming each missing item id with its resolving command — when any item with `when: "complete"` (the default) declared for the work item's effective tier is unmet. A `T0` item SHALL be judged against the `T0` list only.

#### Scenario: T1 item without a recorded baseline is named
- **WHEN** a `T1` item declares manual item `metric-and-baseline-recorded` and no confirmation for it exists on the attempt
- **THEN** `complete` exits non-zero naming `metric-and-baseline-recorded` and `idefactory confirm-done <attemptId> --item metric-and-baseline-recorded`
- **AND** the work item is not marked done

#### Scenario: All items recorded allows completion
- **WHEN** every `complete`-time item for the tier is satisfied, derived or by confirmation
- **THEN** `complete` proceeds on its existing criteria, including this check

#### Scenario: T0 item uses the T0 list
- **WHEN** a `T0` item is completed and the `T0` list omits an item the `T1` list declares
- **THEN** only the `T0` items are checked, and the unrecorded `T1`-only item is not named

#### Scenario: Every missing item is named together
- **WHEN** two declared `complete`-time items are unmet
- **THEN** the refusal names both item ids and their resolving commands in one refusal

### Requirement: After-complete items do not block complete
An item declared with `when: "after-complete"` SHALL NOT refuse `complete`, regardless of its state at completion time. Such items are reported only after the work item is done.

#### Scenario: Unarchived change does not block completion
- **WHEN** a `T3` item declares `change-archived` with `when: "after-complete"` and the change is not yet under `openspec/changes/archive/`
- **THEN** `complete` is not refused for that item

### Requirement: Doctor validates the file and explains missing items
`doctor` SHALL exit non-zero, naming the file, tier, and item, when `.factory/definition-of-done.json` is present and invalid; SHALL name each `complete`-time item unmet for an unfinished work item with its resolving command; and SHALL report each `after-complete` item still missing for a done work item. When the file is absent, `doctor` SHALL report no definition-of-done errors.

#### Scenario: Invalid configuration fails doctor
- **WHEN** a tier declares a duplicate item id and `doctor` runs
- **THEN** `doctor` exits non-zero naming `.factory/definition-of-done.json`, the tier, and the duplicated id

#### Scenario: Missing baseline is explained before complete
- **WHEN** an unfinished `T1` item's tier declares `metric-and-baseline-recorded` and no confirmation exists on its latest accepted attempt
- **THEN** `doctor` names that item and the `confirm-done` command that records it

#### Scenario: Unarchived change is explained after completion
- **WHEN** a work item is done, its tier declares `change-archived` as `after-complete`, and no archive entry exists for the change
- **THEN** `doctor` reports the change is not archived yet, naming the missing item
