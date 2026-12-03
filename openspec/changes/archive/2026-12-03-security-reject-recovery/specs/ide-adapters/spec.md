# Spec Delta

## ADDED Requirements

### Requirement: Governance guidance names the abandon path
Every shipped copy of the factory-governance skill, and the shipped governance baseline, SHALL name `idefactory attempt abandon` as the way to conclude a live attempt that cannot be rejected. They SHALL state that it needs an identity other than the implementer, keeps all evidence, grants no verdict, and does not bypass a lockout, HALT, or the retry cap.

#### Scenario: Governance skill copies
- **WHEN** the factory-governance skill in `templates/skills` and in each shipped IDE skill directory is read
- **THEN** each names `idefactory attempt abandon` and its identity rule
- **AND** each says it does not bypass a lockout, HALT, or the retry cap

#### Scenario: Governance baseline
- **WHEN** the shipped governance baseline is read
- **THEN** it names `idefactory attempt abandon` and says it keeps all evidence

#### Scenario: Not described as human-only
- **WHEN** the guidance names the abandon path
- **THEN** it does not call the action human-only, because the authority table marks it `independent`

### Requirement: Guidance states who resolves a lockout
Every shipped copy of the factory-governance skill, and the README, SHALL state that a lockout is resolved by any identity other than the locked agent, that policy version 2 requires a verified principal, and that the factory does not verify that the resolver is a person.

#### Scenario: Resolver rule in the governance skill
- **WHEN** the factory-governance skill copies are read
- **THEN** each states the distinct-identity rule and the policy version 2 principal rule

#### Scenario: Resolver rule in the README
- **WHEN** the README section on reviewer lockouts is read
- **THEN** it states the same rule and does not call the resolver a human

### Requirement: Review guidance covers a security rejection
Every shipped copy of the factory-review skill and the shipped security-reviewer charter SHALL tell a security reviewer who rejects work in `security-checking` to record the rejection with `attempt transition <attemptId> rejected`, verdict `REJECT`, and a `securityReviewerId`, and then to request the lockout as for any rejection.

#### Scenario: Review guidance
- **WHEN** the factory-review skill copies and the security-reviewer charter are read
- **THEN** each describes the security rejection transition with its verdict and reviewer identity
- **AND** each describes the lockout request

#### Scenario: Upgrade restores the wording
- **WHEN** a generated copy holds the earlier wording and upgrade runs
- **THEN** it holds the current wording
