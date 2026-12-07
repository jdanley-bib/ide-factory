## MODIFIED Requirements

### Requirement: Tool registry
The factory SHALL define each supported tool once, with the id, the files the tool owns, and the skill directories the tool reads. The ids SHALL be `grok-build`, `copilot`, `claude`, and `cline`. The id `cursor` SHALL be accepted wherever an id is accepted and SHALL mean `grok-build`. Output SHALL name the tool `grok-build`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Alias accepted
- **WHEN** a command is given `--tools cursor`
- **THEN** the selection is `grok-build`
- **AND** the recorded selection and the output use `grok-build`

#### Scenario: Unknown id
- **WHEN** a command is given `--tools vim`
- **THEN** it exits non-zero, writes no operational state, and lists the valid ids

### Requirement: Tools commands
`idefactory tools list` SHALL print the registry, the selection, the skill directories in use, and whether the layout is legacy, and SHALL NOT write. `tools add <id>...` SHALL add tools to the selection and write their files. `tools remove <id>...` SHALL remove tools and retire their files. `tools set <id>...` SHALL replace the selection. Each of the three SHALL accept `--dry-run` and `--json`, and SHALL retain the existing writer lease even for dry runs. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Add a tool
- **WHEN** `grok-build` is selected and `tools add claude` runs
- **THEN** the selection is `grok-build` and `claude`
- **AND** `.claude/skills` and `.claude/commands` exist

#### Scenario: Dry run
- **WHEN** `tools remove copilot --dry-run` runs
- **THEN** no operational state is written or deleted
- **AND** the output lists the files that would be retired, preserved, or kept

#### Scenario: Dry run under a held lease
- **WHEN** `tools add`, `tools remove`, or `tools set` runs with `--dry-run` while another writer holds the lease
- **THEN** the command exits non-zero with the lease-held error without changing operational state
- **AND** in an initialized project it appends only the classified `command.error` event

#### Scenario: Migrating a legacy project
- **WHEN** a legacy project runs `tools set grok-build,copilot`
- **THEN** `tools` is recorded, skills exist under `.agents/skills`, and unmodified copies under `.cursor/skills`, `.github/skills`, `.claude/skills`, and `.cline/skills` are retired
