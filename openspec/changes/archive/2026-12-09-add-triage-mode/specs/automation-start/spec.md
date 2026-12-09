# Spec Delta

## ADDED Requirements

### Requirement: Triage states and unapproved triage block Ready claim
`idefactory board claim` SHALL decide `not-ready` when a story is in a configured triage state, and SHALL decide `triage-not-approved` without writing to the board or printing a run command when a triage record exists for the change and is not `approved-for-implement`. Changes with no triage record SHALL remain unaffected.

#### Scenario: Story in triage state is not ready for implement
- **WHEN** a story is in `board.states.triage` or `board.states.triageInProgress` and `idefactory board claim` runs
- **THEN** the decision is `not-ready`
- **AND** no board write is sent and no run command is printed

#### Scenario: Unapproved triage blocks Ready claim
- **WHEN** a story is in `board.states.ready` but `.factory/triage/<change>.json` is in `awaiting-human-approval`
- **THEN** the decision is `triage-not-approved`
- **AND** no board write is sent and no run command is printed

#### Scenario: Approved triage allows Ready claim
- **WHEN** a story is in `board.states.ready` and `.factory/triage/<change>.json` is in `approved-for-implement`
- **THEN** the decision is `start`
- **AND** the printed next step is `idefactory run --change <change> --until human-gate`
