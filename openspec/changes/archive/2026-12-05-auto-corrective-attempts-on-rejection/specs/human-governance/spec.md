## ADDED Requirements

### Requirement: A rejection below the cap needs no lockout
A rejection of an attempt SHALL NOT require a lockout to continue the work. The factory SHALL write a lockout only for the capping rejection and for the integrity violations named in `guided-build`, and `idefactory lockout create` SHALL stay available for a lockout a person decides to make.

#### Scenario: Rejection without lockout
- **WHEN** a reviewer with an identity other than the implementer's rejects an attempt below the cap
- **THEN** no lockout exists and `complete` and `run` are not blocked by one

#### Scenario: Manual lockout still works
- **WHEN** a person runs `idefactory lockout create` after a rejection
- **THEN** a lockout exists as before and blocks `run` and `complete` until it is resolved

### Requirement: Reviewer guidance names findings, not lockouts
The shipped reviewer and security-reviewer guidance, the review skill and command, and the ceremonies document SHALL tell the reviewer to record findings with a rejection and SHALL NOT tell the reviewer to create a lockout on rejection.

#### Scenario: Shipped guidance
- **WHEN** the reviewer charter, the security-reviewer charter, the `factory-review` skill and command, and `ceremonies.md` are read
- **THEN** each tells the reviewer to record findings with the rejection
- **AND** none tells the reviewer to create a lockout on every rejection

### Requirement: A lockout may carry a cause
A lockout the factory writes SHALL carry a `cause` of `retry-cap`, `identity-conflict`, or `untrusted-evidence` in its creation record. A lockout made with `idefactory lockout create` SHALL have no `cause` field, and an existing lockout with no `cause` SHALL stay valid.

#### Scenario: Cause recorded
- **WHEN** the factory writes a lockout for the capping rejection
- **THEN** its creation record has `cause` `retry-cap` and still names the agent, reviewer, reason, and time

#### Scenario: Manual lockout has no cause
- **WHEN** `idefactory lockout create` writes a lockout
- **THEN** its creation record has no `cause` field
