# Spec Delta

## ADDED Requirements

### Requirement: Intent command help
Targeted help, group help (`idefactory help attempt`), and `--json` help SHALL document `attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, and `attempt reject` with their usage, flags, mutating effect, authority level where applicable, and zero-JSON examples. The global usage text SHALL remain unchanged.

#### Scenario: Group help lists intent subcommands
- **WHEN** the user runs `idefactory help attempt`
- **THEN** the output lists `begin`, `ready`, `handoff`, `accept`, and `reject` alongside the existing subcommands

#### Scenario: Targeted help for attempt ready
- **WHEN** the user runs `idefactory help attempt ready` and `idefactory help attempt ready --json`
- **THEN** both describe that it gathers `baseRev` and `changedFiles` from repository state and moves the attempt to `verifying` without JSON
- **AND** the `--json` output has `schemaVersion` 1 and lists the command as writing project state

#### Scenario: Global help unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

## MODIFIED Requirements

### Requirement: Generated commands avoid inline JSON
Text that the CLI prints for an agent or a person to run, including the work packet, a blocked-state recovery option, the MCP plan, and a setup hint or error, SHALL prefer zero-JSON intent commands for routine attempt transitions, SHALL name the file flag for any command that still takes JSON input, and SHALL NOT print a command that passes inline JSON.

#### Scenario: Work packet
- **WHEN** a work packet is rendered
- **THEN** it tells the agent to advance the attempt with `idefactory attempt ready` and `idefactory attempt handoff`
- **AND** it does not offer `--evidence` with inline JSON

#### Scenario: MCP plan acknowledgement
- **WHEN** a plan that binds a created id is rendered
- **THEN** its acknowledgement line uses `--result-file` and says what the file holds
- **AND** no line passes `--result` with inline JSON

#### Scenario: Blocked-state options
- **WHEN** a blocked-state report is built for any code
- **THEN** no option command passes inline JSON

#### Scenario: Setup hint
- **WHEN** setup reports a flag that needs a value
- **THEN** its hint names `--argv-file` and not an inline JSON command
