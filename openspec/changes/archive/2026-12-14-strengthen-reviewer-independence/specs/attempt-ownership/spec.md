# Spec Delta: attempt-ownership

## ADDED Requirements

### Requirement: Policy version 2 requires distinct verified principals on acceptance
When governance policy version is 2, transitioning an attempt to `accepted` SHALL require a confirmed verified principal for the reviewer that differs from the implementer's verified principal. If either principal is unverified or both principals share the same provider and subject, acceptance SHALL be refused without mutating the attempt.

#### Scenario: Same verified principal under policy version 2
- **WHEN** governance policy version is 2 and the implementer and reviewer share the same verified principal subject
- **THEN** transitioning the attempt to `accepted` is refused with `identity-conflict`
- **AND** the attempt remains in `awaiting-review`

#### Scenario: Unverified reviewer principal under policy version 2
- **WHEN** governance policy version is 2 and the reviewer's principal is not confirmed by the configured verifier
- **THEN** transitioning the attempt to `accepted` is refused with `verified-principal-required`
- **AND** the attempt remains in `awaiting-review`

#### Scenario: Distinct verified principals under policy version 2
- **WHEN** governance policy version is 2 and the implementer and reviewer have distinct confirmed verified principals
- **THEN** the attempt transitions to `accepted`
- **AND** the attempt records independence level `principal-independent`

### Requirement: Accepted attempts record reviewer independence level
Every accepted attempt SHALL record an `independenceLevel` on its review evidence: `principal-independent` when distinct verified principals were confirmed, `session-independent` when distinct IDE-adapter-recorded session identifiers or model profiles were recorded without distinct verified principals, or `identity-only` when only distinct self-asserted identities were supplied. `session-independent` SHALL NOT satisfy policy version 2 principal separation.

#### Scenario: Separate session or model profile under policy version 1
- **WHEN** governance policy version is 1 and the IDE adapter records a reviewer session id or model profile distinct from the implementer's
- **THEN** the accepted attempt records `independenceLevel` as `session-independent`

#### Scenario: Distinct self-asserted identities only under policy version 1
- **WHEN** governance policy version is 1 and only distinct `implementerId` and `reviewerId` strings are supplied without distinct session ids, model profiles, or verified principals
- **THEN** the accepted attempt records `independenceLevel` as `identity-only`

#### Scenario: Session-independent does not bypass policy version 2
- **WHEN** governance policy version is 2 and the reviewer supplies a distinct session id but shares the implementer's verified principal
- **THEN** acceptance is refused
