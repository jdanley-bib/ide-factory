# Spec Delta

## MODIFIED Requirements

### Requirement: Shared command set
The system SHALL install the status, plan, build, run, full, review, and setup commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, plan, build, run, full, review, and setup
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, and `factory-setup.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each of the seven command names

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, and `factory-review`
- **AND** each of those directories contains `SKILL.md`

## ADDED Requirements

### Requirement: Copilot commands are skills
For GitHub Copilot, the factory SHALL NOT generate `.github/prompts/factory-*.prompt.md`. The skills `factory-status`, `factory-plan`, and `factory-review` SHALL exist in the shared skill set and SHALL direct the session to `factory-coordinator`, `factory-openspec`, and the reviewer charter. The existing `factory-build`, `factory-run`, `factory-full`, and `factory-setup` skills SHALL serve as those four commands.

#### Scenario: No prompt files
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.github/prompts/` holds no `factory-*.prompt.md`

#### Scenario: Status skill
- **WHEN** `.agents/skills/factory-status/SKILL.md` is read
- **THEN** it directs the session to the `factory-coordinator` skill and states that the IDE session model does the work

#### Scenario: Prompt files from an earlier install
- **WHEN** a project selects `copilot` through `tools set` and holds unmodified `factory-*.prompt.md` files
- **THEN** those files are retired

### Requirement: Grok Build naming
Generated help, skills, commands, rules, and documentation SHALL call the tool Grok Build and SHALL NOT call it Cursor, except where the text names the alias `cursor`, a `.cursor/` path, or the OpenSpec tool id `cursor`.

#### Scenario: Generated text
- **WHEN** the generated rule, skills, and command files are read
- **THEN** none says "Cursor" outside an alias, a `.cursor/` path, or the OpenSpec tool id

#### Scenario: Paths unchanged
- **WHEN** init finishes with `--tools grok-build`
- **THEN** the rule is at `.cursor/rules/factory.mdc` and the commands are under `.cursor/commands/`

### Requirement: Cloud skill names no single IDE
The installed `factory-cloud` skill SHALL refer to the agent's own Azure DevOps MCP connection and to the automation that started the run, and SHALL NOT name Cursor or any other single IDE as the only way to reach Azure DevOps or to start a run. Its operation rules SHALL be unchanged.

#### Scenario: Skill wording
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it does not say Azure DevOps is reached only through Cursor's connection
- **AND** it still names `idefactory board claim`, `idefactory mcp ack`, and the never-merge rule
