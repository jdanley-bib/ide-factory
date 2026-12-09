# Spec Delta

## ADDED Requirements

### Requirement: Triage board states are configurable
`idefactory board configure` SHALL accept `--state-triage`, `--state-triage-in-progress`, and `--state-triage-waiting` and store `triage`, `triageInProgress`, and `triageWaiting` under `board.states` in `.factory/config.json`, defaulting to `Triage`, `Triage In Progress`, and `Waiting on Human`.

#### Scenario: Defaults are filled
- **WHEN** board configure runs with an organization and a project only
- **THEN** config stores default triage states `Triage`, `Triage In Progress`, and `Waiting on Human`

#### Scenario: Custom triage states configured
- **WHEN** board configure runs with `--state-triage "Gathering Requirements" --state-triage-in-progress "Investigating"`
- **THEN** config stores those names under `board.states.triage` and `board.states.triageInProgress`

## MODIFIED Requirements

### Requirement: Allowed transitions
`idefactory board transition <change> --to <key>` SHALL accept only `in-progress`, `waiting`, `blocked`, `in-review`, `ready-for-human-review`, `triage-in-progress`, and `triage-waiting`, and SHALL map each to the configured state. Any other key, including `ready`, `new`, `done`, and `triage`, SHALL fail without a board call.

#### Scenario: Agent cannot retrigger
- **WHEN** transition runs with `--to ready`
- **THEN** the command exits non-zero and the board client is not invoked

#### Scenario: Agent cannot retrigger triage
- **WHEN** transition runs with `--to triage`
- **THEN** the command exits non-zero and the board client is not invoked
