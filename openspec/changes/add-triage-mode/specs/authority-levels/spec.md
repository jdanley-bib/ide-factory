# Spec Delta

## ADDED Requirements

### Requirement: Triage approval and rejection are human gates
The authority table SHALL contain `triage-approve` and `triage-reject` with level `human`, enforcement `identity`, and `principalUnderV2: true`, plus `triage-status` with level `agent`, enforcement `none`, and actor `tooling`. `EVENT_GATES` SHALL map `triage.approved` to `triage-approve` and `triage.rejected` to `triage-reject`.

#### Scenario: Triage gate levels
- **WHEN** the authority table is read for `triage-approve`, `triage-reject`, and `triage-status`
- **THEN** `triage-approve` and `triage-reject` are `human` with enforcement `identity` (and `principal` under policy version 2)
- **AND** `triage-status` is `agent` with enforcement `none`

#### Scenario: Triage approval event gate
- **WHEN** a `triage.approved` control event is evaluated by `gateForEvent`
- **THEN** it maps to `triage-approve`
