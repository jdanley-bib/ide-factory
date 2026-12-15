# Spec Delta

## ADDED Requirements

### Requirement: Verified tier approval gate
The authority table SHALL include `verified-tier-approval` with level `human` and enforcement `principal`. Recording a `code-review` approval SHALL use the existing `record-approval` gate (`human`, `identity`, `principalUnderV2: true`).

#### Scenario: Verified tier approval gate in authority table
- **WHEN** the authority table is read for `verified-tier-approval`
- **THEN** its level is `human`
- **AND** its enforcement is `principal`
