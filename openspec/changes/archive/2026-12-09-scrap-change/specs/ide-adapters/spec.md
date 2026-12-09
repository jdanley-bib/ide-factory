# ide-adapters Spec Delta

## MODIFIED Requirements

### Requirement: Shared command set
The system SHALL install the status, intake, triage, plan, build, run, full, review, setup, product-draft, and scrap commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, intake, triage, plan, build, run, full, review, setup, product-draft, and scrap
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-intake.md`, `factory-triage.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, `factory-setup.md`, `factory-product-draft.md`, and `factory-scrap.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each command including `factory-intake`, `factory-triage`, and `factory-scrap`

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-intake`, `factory-triage`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, `factory-review`, `factory-product-draft`, and `factory-scrap`
- **AND** each of those directories contains `SKILL.md`

## ADDED Requirements

### Requirement: Scrap skill previews before human confirmation
The installed `factory-scrap` skill SHALL instruct the IDE session to run `idefactory scrap <change> --dry-run --json` first, present the complete removal inventory and any local branch or external tracker/PR warnings to the human, and SHALL NOT run mutating `idefactory scrap --confirm` until the human explicitly confirms the change name, identity, and reason.

#### Scenario: Unconfirmed scrap stops after dry-run
- **WHEN** the `factory-scrap` skill is read
- **THEN** it directs the agent to run `--dry-run` first and wait for explicit human confirmation before passing `--confirm`
- **AND** it states that agents must never scrap a change autonomously
