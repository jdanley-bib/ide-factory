# Spec Delta: authority-levels

## MODIFIED Requirements

### Requirement: Independent and agent gates
The table SHALL assign `independent` to resolving a lockout, red waive, red reuse, reconciliation apply, attempt reopen, attempt repoint over evidence, attempt abandon, and method or attempt review. It SHALL assign `agent` to method propose, red invalidate, attempt start, verify run, accepting a baseline with a reason, and `--new-run` within the cap. `review-attempt` and `resolve-lockout` SHALL report enforcement `identity` under policy version 1 and `principal` under policy version 2.

#### Scenario: Lockout resolution
- **WHEN** the table is read for lockout resolve
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Attempt review
- **WHEN** the table is read for review-attempt
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Attempt abandon
- **WHEN** the table is read for attempt abandon
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Method proposal
- **WHEN** the table is read for method propose
- **THEN** its level is `agent`
