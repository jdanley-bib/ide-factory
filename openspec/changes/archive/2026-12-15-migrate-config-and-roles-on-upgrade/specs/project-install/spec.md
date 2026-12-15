# Spec Delta

## ADDED Requirements

### Requirement: Migration plan lists additions and writes nothing
`idefactory upgrade --plan-migrations` SHALL list every proposed migration addition — file path, or JSON file and key — with its proposed content or value, and SHALL also list catalog items already present and items that cannot be migrated. It SHALL write no file, manifest, ledger entry, or `.factory/upgrade/` run directory.

#### Scenario: Plan for a legacy project
- **WHEN** `upgrade --plan-migrations` runs in a project initialized before `product-owner`, `tiers.json`, and `.factory/product/` existed
- **THEN** the plan lists the missing product-owner charter and history, the missing product files, and the missing `tiers.json` as proposed additions
- **AND** no file under the project changes

#### Scenario: Plan as JSON
- **WHEN** `upgrade --plan-migrations --json` runs
- **THEN** the output is one JSON document whose migrations list carries each item's path or key and its status
- **AND** nothing is written

#### Scenario: Contradictory flags
- **WHEN** `upgrade --plan-migrations --apply-migrations` runs
- **THEN** the command fails naming both flags and no operational state changes

### Requirement: Applying migrations creates only the planned additions and records them
`idefactory upgrade --apply-migrations` SHALL create only the absent files and absent JSON keys in the migration catalog, from the shipped templates, and SHALL record each applied addition in the project's ledger. It SHALL NOT create a file that is not in the catalog or report an addition it did not apply.

#### Scenario: Legacy project adopts the new state
- **WHEN** migrations are applied in a project with no `.factory/tiers.json` and no product-owner agent files
- **THEN** `.factory/tiers.json` and `.factory/agents/product-owner/charter.md` and `history.md` exist with the shipped template content
- **AND** the ledger records each created path

#### Scenario: Nothing to add
- **WHEN** every catalog item is already present and migrations are applied
- **THEN** no file is created or edited and no migration ledger entry is appended

### Requirement: Applying migrations twice writes nothing the second time
A second `upgrade --apply-migrations` run with no catalog change in between SHALL write nothing: no new or edited files, no manifest change, and no new ledger entry.

#### Scenario: Second application is a no-op
- **WHEN** migrations are applied twice in a row
- **THEN** the second run creates and edits no file and appends no ledger entry
- **AND** its report lists every catalog item as already present

### Requirement: Absent JSON keys are added without changing existing values
For a JSON migration target, applying migrations SHALL add only keys that are absent — `reflection.share` with the value `undecided`, and shipped profile entries missing from `.factory/profiles.json`. Every existing key and value SHALL be kept, and `reflection.share` SHALL never be set to `on` by a migration.

#### Scenario: Absent sharing setting becomes explicitly undecided
- **WHEN** `.factory/config.json` has no `reflection` key and migrations are applied
- **THEN** `reflection.share` is `undecided` and every other config key and value is unchanged

#### Scenario: Recorded sharing choice is kept
- **WHEN** `reflection.share` is `on` or `off` and migrations are applied
- **THEN** the recorded value is unchanged and the item is reported as already present

#### Scenario: Missing profile entry is added
- **WHEN** `.factory/profiles.json` has no `cli` entry and migrations are applied
- **THEN** the shipped `cli` entry is added and existing profile entries are unchanged

#### Scenario: Malformed JSON is skipped, not repaired
- **WHEN** a JSON migration target does not parse and migrations are applied
- **THEN** that file is left unchanged and reported as skipped with the reason
- **AND** the other proposed additions are still applied

### Requirement: Legacy tool selection is documented, never changed by a migration
The plan SHALL name when a project has no recorded tool selection (legacy layout), and the documentation SHALL say to record one with `idefactory tools set <tool>... | none`. Applying migrations SHALL NOT record, add, or remove a tool selection.

#### Scenario: Legacy layout is named in the plan
- **WHEN** `upgrade --plan-migrations` runs in a project with no recorded tool selection
- **THEN** the plan notes the legacy layout and names `idefactory tools set`
- **AND** applying the migrations afterwards leaves the recorded selection absent

#### Scenario: Recorded selection is kept
- **WHEN** a project has a recorded tool selection and migrations are applied
- **THEN** the selection is byte-for-byte unchanged
