## MODIFIED Requirements

### Requirement: Security evidence
Moving from `security-checking` to `awaiting-review` SHALL require a passing CLI security record for each required security check kind, bound to that attempt and the current clean source revision. A red result or a caller-supplied security payload SHALL NOT count. Required security kinds are the security-patterned kinds in the item's required checks. With none, the required kind SHALL be `threat-review` when `securityProfile` was set explicitly, and none when it was inferred.

#### Scenario: Missing security record
- **WHEN** security-checking work moves to `awaiting-review` without a passing CLI security record
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Passing record allows review
- **WHEN** a passing CLI security record for each required kind is bound to the attempt and the current clean source revision
- **THEN** the transition to `awaiting-review` succeeds

#### Scenario: Red result is not security evidence
- **WHEN** the only new security result is a recorded red result
- **THEN** the transition to `awaiting-review` is rejected

#### Scenario: Inferred security profile with nothing registered
- **WHEN** an item's `securityProfile` was inferred from its title, no security-patterned kind is required, and the attempt is in `security-checking`
- **THEN** the transition to `awaiting-review` succeeds without a CLI security record

#### Scenario: Explicit security profile still needs threat review
- **WHEN** an item's factory block sets `securityProfile` to `security-sensitive` and lists no security-patterned check
- **THEN** a passing `threat-review` record is required, and the item has a requirement problem while `threat-review` has no registered command

#### Scenario: Registered security kind is required
- **WHEN** an item's `securityProfile` was inferred and `sast` is registered and in its required checks
- **THEN** a passing `sast` record is required to leave `security-checking`
