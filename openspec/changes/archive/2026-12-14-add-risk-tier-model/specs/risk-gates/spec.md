# Spec Delta

## MODIFIED Requirements

### Requirement: Security stage
When `securityProfile` is `security-sensitive`, or a check is security-patterned (for example threat-review, sast, secret, or audit) — including security-patterned checks required by the work item's effective risk tier in `.factory/tiers.json` — the attempt SHALL enter `security-checking` before `awaiting-review`. A transition from `verifying` to `awaiting-review` SHALL be rejected and SHALL leave the state unchanged. `verificationProfile` alone SHALL NOT require this stage.

#### Scenario: Bypass is rejected
- **WHEN** security-sensitive work transitions from `verifying` to `awaiting-review`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

#### Scenario: Profile name alone does not require the stage
- **WHEN** the only security-looking value is `verificationProfile` and no security-patterned check or `securityProfile` is set
- **THEN** a transition from `verifying` to `awaiting-review` is legal

#### Scenario: T2 tier with security-patterned checks requires the security stage
- **WHEN** a work item has effective tier `T2` whose configured checks include `sast`, `secret-scan`, or `dependency-audit`
- **THEN** the attempt must enter `security-checking` before `awaiting-review`

#### Scenario: T0 tier without security-patterned checks skips the security stage
- **WHEN** a work item has effective tier `T0` with only `lint` and `build` required and `securityProfile` is not `security-sensitive`
- **THEN** a transition from `verifying` to `awaiting-review` is legal
