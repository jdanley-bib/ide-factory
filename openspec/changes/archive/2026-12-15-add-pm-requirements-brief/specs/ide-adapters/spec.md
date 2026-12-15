## MODIFIED Requirements

### Requirement: Shared command set
The system SHALL install the status, intake, discover, requirements, triage, plan, build, run, full, review, setup, product-draft, and scrap commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, intake, discover, requirements, triage, plan, build, run, full, review, setup, product-draft, and scrap
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-intake.md`, `factory-discover.md`, `factory-requirements.md`, `factory-triage.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, `factory-setup.md`, `factory-product-draft.md`, and `factory-scrap.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each command including `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, and `factory-scrap`

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, `factory-review`, `factory-product-draft`, and `factory-scrap`
- **AND** each of those directories contains `SKILL.md`

## ADDED Requirements

### Requirement: Requirements skill and coordinator routing
Init and upgrade SHALL install the `factory-requirements` skill beside the other factory skills. The skill SHALL state that the IDE session model does the work and that it drafts `openspec/changes/<change>/requirements.md` per the Product Manager charter, from human-provided sources only, asking for a discovery brief or confirmation when none exists. `factory-coordinator` SHALL route `/factory-requirements` requests to it.

#### Scenario: Requirements skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-requirements/SKILL.md`
- **AND** the coordinator skill names `factory-requirements`
