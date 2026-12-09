# Spec Delta

## MODIFIED Requirements

### Requirement: Shared command set
The system SHALL install the status, intake, triage, plan, build, run, full, review, setup, and product-draft commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, intake, triage, plan, build, run, full, review, setup, and product-draft
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-intake.md`, `factory-triage.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, `factory-setup.md`, and `factory-product-draft.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each command including `factory-intake` and `factory-triage`

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-intake`, `factory-triage`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, `factory-review`, and `factory-product-draft`
- **AND** each of those directories contains `SKILL.md`

## ADDED Requirements

### Requirement: Triage skill and coordinator routing
Init and upgrade SHALL install `factory-triage` beside the other factory skills. It SHALL state that the IDE session model does the work, that triage is read-only defect investigation distinct from `factory-run` and `factory-cloud`, that it records a schema-valid packet via `idefactory triage record` and stops at a human gate, and that it never claims Ready work, opens PRs, invents features, or runs `reflect submit`. `factory-coordinator` SHALL route triage requests to `factory-triage`.

#### Scenario: Triage skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-triage/SKILL.md` naming `idefactory triage claim`, `idefactory triage record`, and the human-gate stop
- **AND** the coordinator skill routes triage requests to `factory-triage`

#### Scenario: Cloud skill separates Ready implement from triage
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it states that `factory-cloud` handles Ready implement work only and directs triage-state work items to `factory-triage`
