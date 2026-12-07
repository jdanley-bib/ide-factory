# ide-tool-selection Specification

## Purpose
Lets a project choose which IDE tools the factory installs files for, and add or remove a tool later, so a project carries only the adapter files its tools read.

## Requirements

### Requirement: Tool registry
The factory SHALL define each supported tool once, with the id, the files the tool owns, and the skill directories the tool reads. The ids SHALL be `grok-build`, `copilot`, `claude`, and `cline`. The id `cursor` SHALL be accepted wherever an id is accepted and SHALL mean `grok-build`. Output SHALL name the tool `grok-build`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Alias accepted
- **WHEN** a command is given `--tools cursor`
- **THEN** the selection is `grok-build`
- **AND** the recorded selection and the output use `grok-build`

#### Scenario: Unknown id
- **WHEN** a command is given `--tools vim`
- **THEN** it exits non-zero, writes no operational state, and lists the valid ids

### Requirement: Skill read paths
The registry SHALL record `.agents/skills` and `.cursor/skills` as the skill directories `grok-build` reads, `.agents/skills` and `.github/skills` for `copilot`, `.claude/skills` for `claude`, and `.cline/skills` for `cline`. `claude` and `cline` SHALL NOT be treated as readers of `.agents/skills`.

#### Scenario: Claude is not covered by the shared directory
- **WHEN** only `claude` is selected
- **THEN** skills are written under `.claude/skills` and not under `.agents/skills`

### Requirement: Minimal skill cover
Init, upgrade, and the tools commands SHALL write the factory skills only to the smallest set of directories such that every selected tool reads at least one of them, preferring `.agents/skills` for a tool that reads it. No skill SHALL be written to a directory that no selected tool reads.

#### Scenario: Two tools share one directory
- **WHEN** `grok-build` and `copilot` are selected
- **THEN** skills exist under `.agents/skills`
- **AND** `.cursor/skills` and `.github/skills` hold no factory skill

#### Scenario: All four tools
- **WHEN** all four tools are selected
- **THEN** skills exist under `.agents/skills`, `.claude/skills`, and `.cline/skills` only

#### Scenario: One tool
- **WHEN** only `cline` is selected
- **THEN** skills exist under `.cline/skills` only

### Requirement: Selection is recorded
When init resolves a selection, it SHALL record it as the `tools` array in `.factory/config.json`. When `.factory/config.json` already holds a `tools` array, init SHALL NOT change it. Upgrade SHALL NOT change it.

#### Scenario: Recorded on init
- **WHEN** init runs with `--tools grok-build,claude` in a new project
- **THEN** `.factory/config.json` has `tools` equal to `["grok-build","claude"]`

#### Scenario: Existing selection kept
- **WHEN** `.factory/config.json` has `tools` and init runs with a different `--tools`
- **THEN** the recorded `tools` is unchanged and the output says to use `idefactory tools set`

### Requirement: Selection precedence
Init SHALL resolve the selection in this order: the `--tools` flag, then `IDEFACTORY_TOOLS`, then an interactive answer when the session is interactive, then the detected host tool, then the tool-neutral core. Upgrade SHALL use the recorded `tools`.

#### Scenario: Flag beats the environment
- **WHEN** `IDEFACTORY_TOOLS=cline` is set and init runs with `--tools copilot`
- **THEN** the selection is `copilot`

#### Scenario: Detected host tool
- **WHEN** init runs non-interactively with no flag and no variable, and the host signals `grok-build`
- **THEN** the selection is `grok-build`

### Requirement: Tool-neutral core
When the selection is empty after resolution, init SHALL install `.factory/` state, the skills under `.agents/skills`, and the factory section of `AGENTS.md`, and SHALL install no tool-specific rule, command, or agent file. It SHALL say that no tool was selected and name `idefactory tools add`.

#### Scenario: Nothing selected
- **WHEN** init runs non-interactively with no flag, variable, or detected host tool
- **THEN** `.agents/skills/factory-coordinator/SKILL.md` and the `AGENTS.md` section exist
- **AND** no `.cursor/`, `.claude/`, `.cline/`, or `.github/agents` factory file exists
- **AND** the output names `idefactory tools add`

### Requirement: Legacy projects are unchanged
A project whose `.factory/config.json` has no `tools` array SHALL keep the full rendering for all four tools on upgrade, including the five skill directories. `doctor` SHALL warn that the layout is legacy and name `idefactory tools set`.

#### Scenario: Upgrade of an unconfigured project
- **WHEN** a project installed before this change has no `tools` array and upgrade runs
- **THEN** the same files are refreshed that were refreshed before this change
- **AND** nothing is retired

#### Scenario: Doctor on a legacy project
- **WHEN** doctor runs on that project
- **THEN** it exits zero and warns that the layout is legacy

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

### Requirement: Retirement removes only what is unmodified
A tools command that stops a file from being generated SHALL delete the file only when it matches its recorded baseline, and SHALL keep and report a file that was edited or pinned. A file kept this way SHALL stay in the manifest as preserved. An emptied directory the factory created SHALL be removed.

#### Scenario: Unmodified copy retired
- **WHEN** `.github/skills/factory-build/SKILL.md` matches its baseline and `tools set grok-build` runs
- **THEN** the file is deleted and removed from the manifest

#### Scenario: Edited copy kept
- **WHEN** `.cursor/skills/factory-build/SKILL.md` was edited and the selection no longer needs that directory
- **THEN** the file is unchanged and the report lists it as preserved
- **AND** the report says two copies of the skill now exist

### Requirement: Shared files persist while an owner remains
A file or directory needed by any selected tool SHALL stay. Removing one tool SHALL NOT retire `.agents/skills` or the `AGENTS.md` section while another selected tool needs them.

#### Scenario: One reader remains
- **WHEN** `grok-build` and `copilot` are selected and `tools remove copilot` runs
- **THEN** `.agents/skills` is unchanged
- **AND** `.github/agents/factory.agent.md` is retired

### Requirement: Doctor checks the selection
`doctor` SHALL require the generated files of the selected tools and SHALL NOT require files of a tool that is not selected. In the neutral core it SHALL require the files the core installs and warn that no tool-specific rule is installed.

#### Scenario: Unselected tool files are not required
- **WHEN** only `claude` is selected and `.cline/rules/factory.md` does not exist
- **THEN** doctor does not report it missing

#### Scenario: Selected tool file missing
- **WHEN** `grok-build` is selected and `.cursor/rules/factory.mdc` is missing
- **THEN** doctor reports it missing

### Requirement: OpenSpec tool mapping
When init sets up OpenSpec, it SHALL pass OpenSpec only the tool ids that match the selection, using OpenSpec's own names: `cursor` for `grok-build`, `github-copilot` for `copilot`, `claude` for `claude`, and `cline` for `cline`.

#### Scenario: Grok Build maps to cursor
- **WHEN** init runs with `--with-openspec --tools grok-build`
- **THEN** OpenSpec is initialized with the tool `cursor` only

### Requirement: Runtime tool label
The factory SHALL resolve the tool running the session as the value of `IDEFACTORY_TOOL` when it is a valid id or alias, else the tool whose host signal is present in the environment, else `unknown`. The label SHALL be used only for reporting and SHALL NOT affect authorization, identity, or any blocked state.

#### Scenario: Override
- **WHEN** `IDEFACTORY_TOOL=copilot` is set
- **THEN** the label is `copilot` whatever the host signals

#### Scenario: Detected
- **WHEN** no override is set and the host signal for `grok-build` is present
- **THEN** the label is `grok-build`

#### Scenario: Invalid override
- **WHEN** `IDEFACTORY_TOOL=vim` is set
- **THEN** the label is `unknown`
- **AND** the factory reports that the value is not a valid tool id

#### Scenario: Label does not change authority
- **WHEN** the label differs between two runs
- **THEN** every authorization and blocked-state result for the same records is identical
