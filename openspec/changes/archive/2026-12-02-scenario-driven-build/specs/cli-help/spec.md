## MODIFIED Requirements

### Requirement: New-run help
`idefactory help run` SHALL describe `--new-run` as opening a new session after a budget stop or `retry-cap`, limited by `run.maxNewRuns`, and SHALL state that condition stops clear without it. The global usage text SHALL NOT change.

#### Scenario: Run help names the cap
- **WHEN** the user runs `idefactory help run`
- **THEN** the output describes `--new-run`, `run.maxNewRuns`, and that `vacuous-red` clears on the next run

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text

## ADDED Requirements

### Requirement: Requirements help marks red optional
Help SHALL document `idefactory requirements`, its `--json` form, its read-only effect, and the meaning of each field, and SHALL describe `redKinds` as the kinds for which a red may optionally be recorded. The text output SHALL label that line as optional. The attempt lifecycle help SHALL NOT list a red among the preconditions for `verifying` or `awaiting-review`.

#### Scenario: Requirements help
- **WHEN** the user runs `idefactory help requirements`
- **THEN** the output says the command is read-only and names the check sources, the red kinds as optional, the human decisions, and the problems

#### Scenario: Requirements text output
- **WHEN** the user runs `idefactory requirements <change> <task>`
- **THEN** the text has no `Red required for` line
- **AND** it labels the red kinds as ones a red may be recorded for

#### Scenario: Lifecycle names no red
- **WHEN** the user runs `idefactory help attempt transition`
- **THEN** the preconditions for `verifying` and `awaiting-review` name no red, exception, or method

## REMOVED Requirements

### Requirement: Requirements help
**Reason**: The help no longer says the gate into `verifying` requires red.
**Migration**: Use `Requirements help marks red optional`.
