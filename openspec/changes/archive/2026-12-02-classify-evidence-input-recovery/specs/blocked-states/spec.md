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

#### Scenario: Invalid evidence input
- **WHEN** the stop is `invalid-evidence-input`
- **THEN** the retry class is `safe`

### Requirement: Agent guidance
Every shipped factory skill that runs or builds work SHALL tell the agent to branch on the report: act on a supported option whose actor is an agent, ask the human only when the actor is `human` and the option needs authority, stop when the retry class is `never`, and not ask for any decision listed under standing decisions. The same guidance SHALL describe the bounded recovery for an `invalid-evidence-input` stop and the route for an `unclassified` stop of `attempt transition` that left the attempt state unchanged. Both SHALL say to run `attempt preflight` and to stop when the state is ambiguous, the attempt changed, or a human gate applies.

#### Scenario: Skill reads the report
- **WHEN** a shipped factory-run skill is read
- **THEN** it names the actor, the supported flag, and the retry classes

#### Scenario: Skill does not re-ask
- **WHEN** a shipped factory-build skill is read
- **THEN** it says not to ask for a decision listed under standing decisions

#### Scenario: Skill names the evidence recovery
- **WHEN** a shipped factory-review skill is read
- **THEN** it names `invalid-evidence-input`, the preflight command, and the evidence file outside the project
- **AND** it says to stop when the attempt state changed or another gate applies

#### Scenario: Skill names the route for an existing stop
- **WHEN** a shipped factory-run skill is read
- **THEN** it says that an `unclassified` `attempt transition` stop with an unchanged attempt is handled by running the preflight and following the report it prints

## ADDED Requirements

### Requirement: Evidence input refusals are classified
An `attempt transition` that is refused because its supplied evidence cannot be used SHALL fail with a blocked-state error that has code `invalid-evidence-input` and the same message text as before, and SHALL NOT change the attempt. The refusals covered are those listed in the scenarios below.

#### Scenario: Malformed inline JSON
- **WHEN** `--evidence` holds text that does not parse as JSON
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the message is the one the refusal printed before
- **AND** the attempt file is unchanged

#### Scenario: Quotes mangled by the shell
- **WHEN** `--evidence` holds `{reviewerId:alice,verdict:REJECT}` because the shell removed the quotation marks
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the attempt state and evidence are unchanged

#### Scenario: Evidence file that is not an object
- **WHEN** `--evidence-file` names a file that holds a JSON array
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Missing, empty, or unreadable file
- **WHEN** `--evidence-file` names a path that does not exist, is empty, is a directory, or cannot be read
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Flag misuse
- **WHEN** an evidence flag is given without a value, or both sources are given
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Evidence file inside the worktree
- **WHEN** `--evidence-file` names an untracked, non-ignored file inside the project
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the file still exists

#### Scenario: Unsupported key or contradicting verdict
- **WHEN** the evidence holds an unsupported key, a value of the wrong type, or a verdict that conflicts with the requested state
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the attempt is unchanged

#### Scenario: Caller-supplied check results
- **WHEN** the evidence holds a `red` or `verification` check result
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Reviewer evidence left out
- **WHEN** a review transition has no `reviewerId` in the evidence and none on the attempt, or a security-stage transition has no `securityReviewerId` or the wrong verdict
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the message is the one the refusal printed before

### Requirement: Other transition refusals keep their handling
A refusal of a gate precondition, an illegal state transition, a halt, a retry cap, or a security reviewer identity conflict SHALL keep its existing code and handling and SHALL NOT become `invalid-evidence-input`.

#### Scenario: Gate refusals keep their codes
- **WHEN** a transition to `awaiting-review` is refused for a stale check, an unrecorded check, or an absent red
- **THEN** its code is `evidence-stale`, `checks-unmet`, or `red-missing`

#### Scenario: Illegal transition stays unclassified
- **WHEN** the requested state is not allowed from the attempt's current state
- **THEN** the refusal is not `invalid-evidence-input`

### Requirement: Invalid evidence input stop
The `invalid-evidence-input` stop SHALL list a read-only option that runs `attempt preflight` for the same attempt and target state, which does not resolve the stop, and an option that repeats the transition with `--evidence-file`. The repeat SHALL have authority `independent` when the target state is `accepted` or `rejected`, and authority `agent` otherwise. No option SHALL create, edit, copy, or reuse evidence, record an approval, or accept the attempt.

#### Scenario: Reviewer rejection
- **WHEN** the stop is `invalid-evidence-input`, the target state is `rejected`, and the attempt is in `awaiting-review`
- **THEN** the first supported resolving option is the transition with `--evidence-file`
- **AND** its authority level is `independent` and its actor is not the implementing agent

#### Scenario: Implementer handoff
- **WHEN** the stop is `invalid-evidence-input`, the target state is `awaiting-review`, and the attempt is in `verifying`
- **THEN** the first supported resolving option is the transition with `--evidence-file`
- **AND** its authority level is `agent`

#### Scenario: Preflight listed
- **WHEN** the report is built for `invalid-evidence-input`
- **THEN** the preflight option is listed and does not resolve the stop

#### Scenario: A retry does not approve
- **WHEN** a repeated transition with a valid evidence file succeeds
- **THEN** the attempt is in the requested state
- **AND** no approval and no completion is recorded by the retry

### Requirement: The evidence retry is supported only while nothing else applies
The transition option of an `invalid-evidence-input` stop SHALL be listed as supported only while the attempt's current state allows the target state, no HALT file exists, and no reviewer lockout is active. No option SHALL name a transition when the target state is unknown.

#### Scenario: State no longer allows the target
- **WHEN** the attempt has already left the state that allows the target state
- **THEN** the transition option is not supported
- **AND** the report says there is no supported recovery and names a person

#### Scenario: Active lockout or halt
- **WHEN** a reviewer lockout is active or the HALT file exists
- **THEN** the transition option is not supported

#### Scenario: Unknown target state
- **WHEN** the report is built without a target state
- **THEN** no option names a transition

### Requirement: Evidence content is not persisted by a stop
A recorded stop for `invalid-evidence-input` SHALL write the control event and the per-item record with the table message and without the thrown message. Neither SHALL contain evidence text or any part of the evidence JSON. The text printed to the caller SHALL stay as it was.

#### Scenario: Secret-like text in bad evidence
- **WHEN** a transition fails with inline JSON that holds a secret-like token and does not parse
- **THEN** the token appears in no control event and no file under `.factory/blocked`
- **AND** the printed error is the one the refusal printed before

### Requirement: Evidence input stops are recorded
An `invalid-evidence-input` stop SHALL be recorded as a durable control event and as the per-item record for the attempt's work item. An open record SHALL be marked resolved by the existing rule when the attempt's state changes or a new attempt starts. Two identical refusals SHALL record one stop.

#### Scenario: Recorded
- **WHEN** a transition fails with `invalid-evidence-input`
- **THEN** a `blocked.recorded` event names the code, the actor, the retry class, and whether a supported agent option existed
- **AND** the per-item record exists for the attempt's change and task

#### Scenario: Resolved by the recovery
- **WHEN** the same transition later succeeds with a valid evidence file
- **THEN** the record is marked resolved by the state change

#### Scenario: Repeated refusal
- **WHEN** the same refusal happens twice with the attempt state unchanged
- **THEN** one `blocked.recorded` event exists
