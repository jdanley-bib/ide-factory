## MODIFIED Requirements

### Requirement: Shared command set
The system SHALL install the status, intake, plan, build, run, full, review, setup, and product-draft commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, intake, plan, build, run, full, review, setup, and product-draft
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-intake.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, `factory-setup.md`, and `factory-product-draft.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each command including `factory-intake`

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-intake`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, `factory-review`, and `factory-product-draft`
- **AND** each of those directories contains `SKILL.md`

## ADDED Requirements

### Requirement: Intake skill and coordinator routing
Init and upgrade SHALL install the `factory-intake` skill beside the other factory skills. The `factory-intake` skill SHALL state that the IDE session model does the work, that it drafts `openspec/changes/<change>/value-brief.md` following the Product Owner charter, that unevidenced claims are marked `ASSUMPTION`, and that the Product Owner role refuses to approve its own brief. The `factory-coordinator` skill SHALL route `/factory-intake` and value-brief intake requests to `factory-intake`.

#### Scenario: Intake skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-intake/SKILL.md`
- **AND** the coordinator skill names `factory-intake`
