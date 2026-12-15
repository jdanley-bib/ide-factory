# Spec Delta

## ADDED Requirements

### Requirement: Migration additions never overwrite an existing file
`upgrade --apply-migrations` SHALL create a migration file only when its path is absent, and SHALL leave every existing file byte-for-byte unchanged, whether or not it matches a template or a recorded baseline. It SHALL NOT use the adapter planner's update, force, or replace paths for team-state files.

#### Scenario: Customized charter beside a new role charter
- **WHEN** a project has a customized `.factory/agents/reviewer/charter.md` and no `.factory/agents/product-owner/charter.md`, and migrations are applied
- **THEN** the reviewer charter is byte-for-byte unchanged
- **AND** the product-owner charter is created from the shipped template

#### Scenario: Existing file with template content
- **WHEN** `.factory/tiers.json` already exists and migrations are applied
- **THEN** it is left byte-for-byte unchanged and reported as already present, not as an addition

### Requirement: Migrations do not change adapter sync outcomes
Applying migrations SHALL NOT change how generated adapter files are classified, replaced, preserved, or reported, and SHALL NOT turn an adapter conflict into a success or a success into a conflict. `--force` and `--replace` SHALL keep their existing meanings for generated files only.

#### Scenario: Adapter conflict during a migration run
- **WHEN** `upgrade --apply-migrations` runs and one generated adapter file is preserved
- **THEN** that file is unchanged, its incoming rendering and diff are staged as today, and the exit code is the conflict code
- **AND** the migration additions that were applied are still reported and recorded

#### Scenario: Clean adapter sync during a migration run
- **WHEN** `upgrade --apply-migrations` runs and every generated file is current or replaced as an unmodified file
- **THEN** the adapter report and exit code are the same as a plain `upgrade` run
