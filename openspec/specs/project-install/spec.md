# project-install Specification

## Purpose
Installs factory team memory and IDE instructions into a new or existing software project without discarding work already there.

## Requirements

### Requirement: Install shared state and adapters
The system SHALL create `.factory/` team state and the instruction, skill, command, and rule files of the selected tools when `idefactory init` runs in a project. It SHALL NOT create files that belong only to a tool that is not selected.

#### Scenario: New project
- **WHEN** init runs with `--tools grok-build,claude` in a directory that has no `.factory/`
- **THEN** the directory contains `.factory/team.md`, `.factory/routing.md`, `.factory/decisions.md`, `.factory/config.json`, a Grok Build rule at `.cursor/rules/factory.mdc`, a factory skill named `factory-coordinator` under `.agents/skills`, and a Claude Code skill named `factory-coordinator`
- **AND** it contains no `.github/agents/` and no `.cline/` factory file

#### Scenario: New project with Copilot
- **WHEN** init runs with `--tools copilot` in a directory that has no `.factory/`
- **THEN** the directory contains a Copilot agent file at `.github/agents/factory.agent.md` and a skill named `factory-coordinator` under `.agents/skills`
- **AND** it contains no `.github/prompts/factory-*.prompt.md`

#### Scenario: Existing unrelated files
- **WHEN** init runs in a directory that already contains an application file
- **THEN** that application file is unchanged

#### Scenario: Cline adapter files
- **WHEN** init runs with `--tools cline` in a directory that has no `.factory/`
- **THEN** the directory contains `.cline/rules/factory.md`, `.cline/skills/factory-coordinator/SKILL.md`, and `.cline/workflows/factory-status.md`

### Requirement: Preserve team memory on reinstall
The system SHALL keep an existing non-empty `.factory/decisions.md` and an existing agent history that contains a session note when init runs again.

#### Scenario: Decisions survive
- **WHEN** `decisions.md` already contains an accepted decision and init runs again
- **THEN** that decision text is still present

#### Scenario: History survives
- **WHEN** an agent history contains a session note and init runs again
- **THEN** that session note is still present

### Requirement: Merge instruction files
The system SHALL insert a marked factory section into an existing `AGENTS.md`, `CLAUDE.md`, or `.github/copilot-instructions.md` and SHALL NOT replace the rest of that file.

#### Scenario: Existing AGENTS.md
- **WHEN** `AGENTS.md` already contains project text and init runs
- **THEN** the project text remains and a factory section delimited for idefactory is present

### Requirement: Leave other team systems alone
The system SHALL NOT create, modify, or delete a `.squad/` directory.

#### Scenario: Squad directory present
- **WHEN** `.squad/team.md` exists and init runs
- **THEN** `.squad/team.md` is byte-for-byte unchanged

### Requirement: Run budget defaults
When init creates `.factory/config.json`, that file SHALL include positive integer defaults for maximum agent steps, completed tasks, wall-clock duration, and tool failures, and the maximum agent steps default SHALL be at least 100. When `.factory/config.json` already exists, init SHALL leave it byte-for-byte unchanged.

#### Scenario: New project budgets
- **WHEN** init runs in a directory that has no factory config
- **THEN** the new config sets a positive maximum for agent steps, completed tasks, wall-clock duration, and tool failures
- **AND** the agent-step maximum is at least 100

#### Scenario: Existing config preserved
- **WHEN** `.factory/config.json` already exists and init runs again
- **THEN** that file is byte-for-byte unchanged

### Requirement: Install check registry
Init SHALL write a schema-valid versioned check registry when the project has none, and that new registry SHALL contain no check argv. Init SHALL leave an existing registry byte-for-byte unchanged on reinstall.

#### Scenario: New project registry
- **WHEN** init runs in a directory that has no check registry
- **THEN** the project contains a schema-valid versioned check registry

#### Scenario: New registry has no unit command
- **WHEN** init runs in a directory that has no check registry
- **THEN** the new registry does not map `unit`

#### Scenario: Existing registry survives
- **WHEN** a check registry already exists and init runs again
- **THEN** that registry is byte-for-byte unchanged

### Requirement: Profile human gates
A new init SHALL write `profiles.json` with `release.humanGate` true and `security-sensitive.humanGate` true. A later init SHALL leave an existing `profiles.json` byte-for-byte unchanged.

#### Scenario: New install gates
- **WHEN** init runs in a project that has no `profiles.json`
- **THEN** `release.humanGate` is true
- **AND** `security-sensitive.humanGate` is true

#### Scenario: Existing profiles survive
- **WHEN** `profiles.json` already exists and init runs again
- **THEN** that file is byte-for-byte unchanged

### Requirement: Preserve unrelated Cline files
Init and upgrade SHALL NOT modify an existing `.cline/` file that the factory does not own.

#### Scenario: Team style rule
- **WHEN** `.cline/rules/team-style.md` already exists and init runs
- **THEN** that file is byte-for-byte unchanged

#### Scenario: Upgrade leaves a team file
- **WHEN** `.cline/rules/team-style.md` already exists and upgrade runs
- **THEN** that file is byte-for-byte unchanged

### Requirement: Instruction section names Cline
The marked factory instruction section SHALL name the Cline factory rule.

#### Scenario: Agents section
- **WHEN** init merges the factory section into `AGENTS.md`
- **THEN** that section names `.cline/rules/factory.md`

### Requirement: Preserve check registry
A later init SHALL leave an existing `.factory/checks.json` byte-for-byte unchanged.

#### Scenario: Existing registry survives reinstall
- **WHEN** `checks.json` already contains a project-specific entry and init runs again
- **THEN** that file is byte-for-byte unchanged

### Requirement: New install uses lightweight policy
A new init SHALL set governance policy version to 1 in `.factory/config.json` and SHALL NOT write a principal verifier. A later init SHALL leave an existing policy version unchanged.

#### Scenario: First init sets version 1
- **WHEN** init runs in a directory that has no `.factory/`
- **THEN** `.factory/config.json` records governance policy version 1
- **AND** it contains no principal verifier

#### Scenario: Reinstall keeps the policy version
- **WHEN** `config.json` already records governance policy version 2 and init runs again
- **THEN** that policy version is still 2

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
