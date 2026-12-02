# Spec Delta

## MODIFIED Requirements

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
