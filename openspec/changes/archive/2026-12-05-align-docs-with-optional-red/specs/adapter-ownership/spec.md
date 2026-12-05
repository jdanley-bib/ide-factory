## ADDED Requirements

### Requirement: Governance baseline is a generated file

Init and upgrade SHALL write `.factory/governance.md` through the same planner as other generated files, rendered from the shipped governance template for every tool selection, and SHALL record its digest in `.factory/adapters.json`. The file SHALL be created when missing and replaced when it matches its recorded baseline or a past rendering.

#### Scenario: Missing governance file
- **WHEN** init or upgrade runs in a project with no `.factory/governance.md`
- **THEN** the file is created from the shipped template
- **AND** the manifest records its digest

#### Scenario: Unmodified older install
- **WHEN** a project holds an earlier shipped rendering of governance, with no manifest entry for it, and upgrade runs
- **THEN** the file is replaced with the current rendering
- **AND** the report lists it as update

#### Scenario: Governance in a tool-neutral install
- **WHEN** init runs with an empty tool selection
- **THEN** `.factory/governance.md` is still written

### Requirement: Custom governance content is preserved and reported

A `.factory/governance.md` that matches no recorded baseline or past rendering SHALL be left byte for byte unchanged by init and upgrade. When the shipped template has changed since the recorded baseline, the file SHALL be reported as preserved with the incoming rendering and a diff staged, and the run SHALL exit with the conflict code. When the recorded baseline still matches the shipped template, the file SHALL be reported as modified and the exit code SHALL be zero.

#### Scenario: Custom governance content after a template change
- **WHEN** `.factory/governance.md` holds content that matches no past rendering and the shipped template has changed since the recorded baseline, and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as preserved, names the staged incoming copy and diff, and prints the pin and replace commands
- **AND** the exit code is the conflict code

#### Scenario: Custom governance content with an unchanged template
- **WHEN** `.factory/governance.md` holds content that matches no past rendering and the recorded baseline still equals the shipped template, and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as modified
- **AND** the exit code is zero

### Requirement: Replacing or pinning custom governance is explicit

Custom governance SHALL be replaced only by `upgrade --replace .factory/governance.md`, which keeps a backup of the previous content, and SHALL be left alone when pinned.

#### Scenario: Explicit replacement
- **WHEN** upgrade runs with `--replace .factory/governance.md` on a preserved governance file
- **THEN** the file matches the current rendering
- **AND** a backup of the previous content exists

#### Scenario: Pinned governance file
- **WHEN** `.factory/governance.md` is pinned and upgrade runs
- **THEN** the file is unchanged

#### Scenario: Preview
- **WHEN** upgrade runs with `--dry-run`
- **THEN** the plan lists the governance file's status and nothing is written
