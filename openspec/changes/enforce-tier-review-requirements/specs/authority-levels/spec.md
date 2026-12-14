# Spec Delta

## ADDED Requirements

### Requirement: Tier-driven human review and verified approval gates
The authority table SHALL include `human-code-review` with level `human`, enforcement `identity`, and `principalUnderV2: true`, and `verified-tier-approval` with level `human` and enforcement `principal`. Blocked reports for missing tier review or verified approval SHALL surface these gates with their truthful enforcement labels.

#### Scenario: Human code review gate in authority table
- **WHEN** the authority table is read for `human-code-review`
- **THEN** its level is `human`
- **AND** its enforcement is `identity` under policy version 1 and `principal` under policy version 2

#### Scenario: Verified tier approval gate in authority table
- **WHEN** the authority table is read for `verified-tier-approval`
- **THEN** its level is `human`
- **AND** its enforcement is `principal`
