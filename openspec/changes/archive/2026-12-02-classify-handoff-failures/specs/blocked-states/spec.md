## MODIFIED Requirements

### Requirement: Retry classification
The report SHALL classify retrying the same command as `safe` when the condition can clear without a change to any factory record, `only-after-change` when it repeats the same stop unless something recorded changes, or `never` when a repeat is known to be refused.

#### Scenario: Infrastructure failure
- **WHEN** the stop is `infrastructure-failure`
- **THEN** the retry class is `safe`

#### Scenario: Vacuous red
- **WHEN** the stop is `vacuous-red`
- **THEN** the retry class is `only-after-change`

#### Scenario: Retry cap
- **WHEN** the stop is `retry-cap`
- **THEN** the retry class is `never`

#### Scenario: Stale evidence
- **WHEN** the stop is `evidence-stale`
- **THEN** the retry class is `safe`

## ADDED Requirements

### Requirement: Handoff refusals are classified
An `attempt transition` to `awaiting-review` that is refused for missing red or check evidence SHALL fail with a blocked-state error and the same message text as before. The code SHALL be `red-missing` when a required failing test is absent, else `checks-unmet` when a required check has no passing record, else `evidence-stale`. The attempt SHALL NOT be changed.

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

#### Scenario: Missing red
- **WHEN** a required failing test is absent
- **THEN** the transition fails with code `red-missing`

#### Scenario: Mixed causes
- **WHEN** one required check is stale and another has no record
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Stale gate still enforced
- **WHEN** the worktree is dirty and the transition is repeated
- **THEN** it is refused again with `evidence-stale`

### Requirement: Stale evidence stop
The `evidence-stale` stop SHALL offer a read-only option to show verification status, an option to repeat the same transition, and an option to run `verify run` for a check, each with the actor and requirement the table already states. Repeating the transition SHALL be listed as supported while the attempt is in `verifying` or `security-checking`. No option SHALL create, edit, copy, or reuse evidence outside `verify run`, and no option SHALL record an approval or accept the attempt.

#### Scenario: Agent recovers from a stray file
- **WHEN** the stop is `evidence-stale`, the attempt is in `verifying`, and the stray file is removed
- **THEN** repeating the transition succeeds without a new `verify run`
- **AND** the recorded check results are the ones from before the refusal

#### Scenario: Revision moved
- **WHEN** the stop is `evidence-stale` because the revision changed
- **THEN** the report lists the `verify run` option as supported

#### Scenario: Report names an agent actor
- **WHEN** the report is built for `evidence-stale`
- **THEN** the first supported resolving option is the transition repeat
- **AND** its actor is an agent, not the human

#### Scenario: Retry does not approve
- **WHEN** a repeated transition succeeds
- **THEN** the attempt is in `awaiting-review`
- **AND** no approval, acceptance, or completion is recorded

### Requirement: Unmet checks stop
The `checks-unmet` stop SHALL have retry class `only-after-change` and SHALL offer the read-only verification status option and the `verify run` option.

#### Scenario: Unmet checks report
- **WHEN** the report is built for `checks-unmet`
- **THEN** its retry class is `only-after-change`
- **AND** the `verify run` option is supported while the attempt is in `verifying`

### Requirement: Evidence stops resolve from live evaluation
An open `evidence-stale` or `checks-unmet` record SHALL be marked resolved when live evaluation shows every required check and red valid, in addition to the existing rules for a changed attempt or state. The resolution SHALL not run a check and SHALL NOT change any evidence.

#### Scenario: Cleared stale stop
- **WHEN** an `evidence-stale` record is open, the stray file is removed, and the next run finds every required check valid
- **THEN** the record is marked resolved
- **AND** a control event records the resolution

#### Scenario: Still stale
- **WHEN** the record is open and the worktree is still dirty
- **THEN** the record stays open
