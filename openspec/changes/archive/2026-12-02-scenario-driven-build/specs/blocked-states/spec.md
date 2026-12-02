## MODIFIED Requirements

### Requirement: Evidence stops resolve from live evaluation
An open `evidence-stale` or `checks-unmet` record SHALL be marked resolved when live evaluation shows every required check valid, in addition to the existing rules for a changed attempt or state. The resolution SHALL not run a check and SHALL NOT change any evidence.

#### Scenario: Cleared stale stop
- **WHEN** an `evidence-stale` record is open, the stray file is removed, and the next run finds every required check valid
- **THEN** the record is marked resolved
- **AND** a control event records the resolution

#### Scenario: Still stale
- **WHEN** the record is open and the worktree is still dirty
- **THEN** the record stays open

### Requirement: Other transition refusals keep their handling
A refusal of a gate precondition, an illegal state transition, a halt, a retry cap, or a security reviewer identity conflict SHALL keep its existing code and handling and SHALL NOT become `invalid-evidence-input`.

#### Scenario: Gate refusals keep their codes
- **WHEN** a transition to `awaiting-review` is refused for a stale check or an unrecorded check
- **THEN** its code is `evidence-stale` or `checks-unmet`

#### Scenario: Illegal transition stays unclassified
- **WHEN** the requested state is not allowed from the attempt's current state
- **THEN** the refusal is not `invalid-evidence-input`

## ADDED Requirements

### Requirement: Handoff refusals are classified by check evidence
An `attempt transition` to `awaiting-review` that is refused for check evidence SHALL fail with a blocked-state error and the same message text as before. The code SHALL be `checks-unmet` when a required check has no passing record, else `evidence-stale`. The attempt SHALL NOT be changed. A missing red SHALL NOT refuse the transition.

#### Scenario: Stale check
- **WHEN** every required check has a passing record that is no longer valid because the worktree has an uncommitted change outside factory run-state
- **THEN** the transition fails with code `evidence-stale`
- **AND** the message is the one the refusal printed before
- **AND** the attempt state and history are unchanged

#### Scenario: Missing check
- **WHEN** a required check has no record
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Failed check
- **WHEN** the newest record for a required check failed
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Mixed causes
- **WHEN** one required check is stale and another has no record
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Stale gate still enforced
- **WHEN** the worktree is dirty and the transition is repeated
- **THEN** it is refused again with `evidence-stale`

#### Scenario: No red does not refuse
- **WHEN** every required check is valid and the attempt has no red record, exception, or method
- **THEN** the transition is accepted

### Requirement: The red-missing code is retired but readable
No command SHALL raise the blocked code `red-missing`. The blocked-state table SHALL keep its row so a stored record with that code still reads, and live evaluation SHALL mark an open `red-missing` record resolved with resolution `red-not-required`.

#### Scenario: Stored record is readable
- **WHEN** a record written before this change has the code `red-missing`
- **THEN** reading it, listing it, and printing its report succeed

#### Scenario: Open record resolves
- **WHEN** a `red-missing` record is open and the next run evaluates its change
- **THEN** the record is marked resolved with resolution `red-not-required`
- **AND** a control event records the resolution

#### Scenario: Nothing raises it
- **WHEN** a transition to `verifying` or `awaiting-review`, or completion, is refused
- **THEN** the code is not `red-missing`

## REMOVED Requirements

### Requirement: Handoff refusals are classified
**Reason**: The code `red-missing` is no longer produced, and the ordering that put a missing red first no longer applies.
**Migration**: Use `Handoff refusals are classified by check evidence`.
