# Spec Delta

## ADDED Requirements

### Requirement: Security stage entry is guarded
A transition from `verifying` to `security-checking` SHALL be accepted only for work that requires the security stage, using the same test that makes `verifying` to `awaiting-review` illegal. For other work, and for an attempt with no work item, it SHALL be rejected and the attempt SHALL stay in `verifying`.

#### Scenario: Work that requires the stage
- **WHEN** a security-sensitive attempt in `verifying` moves to `security-checking`
- **THEN** the transition succeeds

#### Scenario: Work that does not require the stage
- **WHEN** an attempt whose work item has no `security-sensitive` profile and no security-patterned check moves from `verifying` to `security-checking`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

#### Scenario: Attempt with no work item
- **WHEN** an attempt whose work item cannot be found moves from `verifying` to `security-checking`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

### Requirement: Run requests the stage for the work that may enter it
`run` SHALL request the security reviewer to enter `security-checking` for an attempt in `verifying` exactly when that transition would be accepted, and SHALL request review otherwise.

#### Scenario: Request matches the guard
- **WHEN** a work item's checks or profile make it require the stage
- **THEN** `run` requests the security reviewer and the requested transition is accepted

#### Scenario: No stage requested
- **WHEN** a work item does not require the stage
- **THEN** `run` requests review, not the security reviewer

## MODIFIED Requirements

### Requirement: Security review verdict
When a work item requires the security stage, moving from `security-checking` to `awaiting-review` SHALL require a stored verdict of `ACCEPT` and a security reviewer identity distinct from the implementer. Without both, the transition SHALL be rejected and the attempt SHALL stay in `security-checking`. A stored `REJECT` with a distinct security reviewer identity SHALL move any attempt in `security-checking` directly to `rejected`.

#### Scenario: Missing verdict blocks review
- **WHEN** security-stage work has no stored verdict and the next step would move it to `awaiting-review`
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Same reviewer and implementer is rejected
- **WHEN** the stored security reviewer identity equals the implementer identity
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Accepted verdict advances to review
- **WHEN** a stored verdict of `ACCEPT` and a distinct security reviewer identity are present
- **THEN** the transition to `awaiting-review` succeeds

#### Scenario: Rejected verdict ends the attempt
- **WHEN** a stored verdict of `REJECT` and a distinct security reviewer identity are present
- **THEN** the attempt transitions directly to `rejected`
- **AND** no review request is made

#### Scenario: Rejection needs a verdict and a distinct reviewer
- **WHEN** an attempt in `security-checking` moves to `rejected` without a `REJECT` verdict, without a security reviewer identity, or with one equal to the implementer
- **THEN** the transition is rejected
- **AND** the attempt remains in `security-checking`

#### Scenario: Rejection after the work item changed
- **WHEN** an attempt is in `security-checking` and its work item no longer requires the security stage, or cannot be found
- **THEN** a `REJECT` verdict with a distinct security reviewer identity still moves it to `rejected`

#### Scenario: Work not requiring the stage is unaffected
- **WHEN** the work item does not require the security stage and its attempt in `security-checking` moves to `awaiting-review`
- **THEN** the `ACCEPT` verdict and security reviewer requirements do not apply to that transition
- **AND** a `REJECT` still follows the rule above
