# Spec Delta

## MODIFIED Requirements

### Requirement: Doctor checks optional integrations
Doctor SHALL NOT require `forge` or `board` config or an `ADO_TOKEN`. When `forge` exists, doctor SHALL fail for an unknown provider or an `azure-devops` provider missing organization, project, or repository, or a transport other than `mcp` or `az`. When `board` exists, doctor SHALL fail for a transport other than `mcp` or `az`, when the organization or project is missing, or when the ready state or triage trigger state equals another configured state.

#### Scenario: Local install stays healthy
- **WHEN** doctor runs after init and setup with no forge or board config and no `ADO_TOKEN`
- **THEN** doctor exits zero

#### Scenario: Ready state collision
- **WHEN** board config sets the ready state equal to the in-progress state or the triage state
- **THEN** doctor exits non-zero and names the board state

#### Scenario: Triage trigger state collision
- **WHEN** board config sets `board.states.triage` equal to `board.states.triageInProgress`
- **THEN** doctor exits non-zero and names the board state

## ADDED Requirements

### Requirement: Governance baseline documents triage boundary
The shipped governance baseline (`templates/factory/governance.md` and `.factory/governance.md`) SHALL document the boundary between triage mode (read-only defect investigation, structured triage packet, optional draft proposal/design, default human gate) and implement mode (`sync-tasks`, `run`, `factory-cloud` Ready path).

#### Scenario: Governance baseline states triage boundary
- **WHEN** a project is initialized from the shipped template
- **THEN** `.factory/governance.md` states that triage mode investigates defects without starting `idefactory run` or opening pull requests and stops at a human gate before implementation
