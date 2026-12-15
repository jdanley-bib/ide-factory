# Spec Delta

## ADDED Requirements

### Requirement: Missing role files are added without touching existing roster files
`upgrade --apply-migrations` SHALL create the missing charter and history files of any shipped role a legacy project does not have under `.factory/agents/<role>/`, and SHALL NOT create or edit a role file that already exists. Existing charters stay byte-for-byte unchanged.

#### Scenario: New role adopted, customized charter kept
- **WHEN** a project with a customized reviewer charter applies migrations and has no product-owner agent files
- **THEN** the reviewer charter is byte-for-byte unchanged
- **AND** `.factory/agents/product-owner/charter.md` and `history.md` are created from the shipped templates

#### Scenario: One missing leaf of an existing role
- **WHEN** a role has a charter but no history file and migrations are applied
- **THEN** only the missing history file is created and the charter is unchanged

### Requirement: Existing roster files are reported, not rewritten
Applying migrations SHALL NOT edit `.factory/team.md` or `.factory/routing.md`, even when they differ from the shipped templates or omit a role added since install. Roster drift SHALL still be reported by the existing upgrade warnings, naming what a migration did not change.

#### Scenario: Older team file after adopting a role
- **WHEN** migrations add the product-owner agent files to a project whose `team.md` predates that role
- **THEN** `team.md` and `routing.md` are byte-for-byte unchanged
- **AND** the run still reports the roster drift and the existing `idefactory init --force-roster` remedy

#### Scenario: Customized routing file
- **WHEN** `routing.md` holds project edits and migrations are applied
- **THEN** `routing.md` is byte-for-byte unchanged and is listed as already present, not as an addition
