# transition-preflight Specification

## Purpose
Let an agent or reviewer check an attempt transition and its evidence before it is made, without changing any factory state, and recover from a refused evidence input within bounds that keep every gate in force.

## Requirements

### Requirement: Transition preflight
`idefactory attempt preflight <attemptId> <state> [--evidence json | --evidence-file path]` SHALL evaluate whether the same transition would be accepted now, using the checks `attempt transition` runs before it changes anything. It SHALL accept the same evidence sources, apply the same validation, and fail with the same codes and message text as the transition would.

#### Scenario: Same answer as the transition
- **WHEN** the same attempt, target state, and evidence are given to the preflight and to the transition
- **THEN** the preflight reports `ok` true exactly when the transition succeeds
- **AND** when the transition refuses, the preflight reports the same code and message

### Requirement: Preflight output
With `--json` the preflight SHALL print one object that holds `ok`, the attempt id, the attempt's current state, the target state, and, when `ok` is false, the blocked-state report. The exit code SHALL be zero when `ok` is true and non-zero otherwise.

#### Scenario: Acceptable transition
- **WHEN** the evidence is valid and the transition would succeed
- **THEN** the output has `ok` true, the attempt's current state, and the target state
- **AND** the exit code is zero

#### Scenario: Refused transition
- **WHEN** the evidence holds malformed inline JSON
- **THEN** the output has `ok` false and a report with code `invalid-evidence-input`
- **AND** the exit code is non-zero

### Requirement: Preflight has no effects
The preflight SHALL NOT change operational state, post any comment, or record any verdict, approval, or reviewer identity. A successful preflight SHALL NOT write any file or append any event. A non-zero preflight in an initialized project SHALL append only its classified `command.error` event.

#### Scenario: Nothing is written
- **WHEN** the preflight succeeds
- **THEN** the files under `.factory`, including the attempt, are byte for byte unchanged
- **AND** no control event is appended

#### Scenario: Passing preflight records nothing
- **WHEN** the preflight reports `ok` true for a rejection
- **THEN** the attempt still has no review verdict and no reviewer identity from it

#### Scenario: Refused preflight
- **WHEN** the preflight exits non-zero in an initialized project
- **THEN** operational state including the attempt is unchanged
- **AND** the only appended event is its classified `command.error`

### Requirement: Preflight and transition share one check
The checks that `attempt transition` runs before its first write SHALL be one function that both `attempt transition` and `attempt preflight` call. The function SHALL cover the attempt lookup, the allowed state change, the evidence checks, and the gate preconditions for the target state. A check added to the transition SHALL apply to the preflight without a second change.

#### Scenario: Gate refusal agrees
- **WHEN** a transition to `awaiting-review` is refused because a check is stale
- **THEN** the preflight reports code `evidence-stale` for the same input

#### Scenario: Illegal transition agrees
- **WHEN** the requested state is not allowed from the attempt's current state
- **THEN** the preflight reports `ok` false with the same message the transition prints
- **AND** the report has no supported resolving option

### Requirement: Preflight reports the gates that stay in force
The preflight output SHALL state whether a HALT file exists and whether a reviewer lockout is active. It SHALL NOT change what the transition enforces and SHALL NOT report an identity rule the transition does not apply.

#### Scenario: Halt
- **WHEN** a HALT file exists
- **THEN** the preflight reports `ok` false with code `halted`

#### Scenario: Active lockout
- **WHEN** a reviewer lockout is active
- **THEN** the output states that a lockout is active
- **AND** the report offers no supported transition option

### Requirement: Bounded recovery of a pre-mutation evidence stop
An agent that holds an `invalid-evidence-input` stop, or an `unclassified` stop of `attempt transition` whose attempt state has not changed, SHALL recover only as follows: read the attempt state again, write the evidence as one JSON object to a file in the operating system's temporary directory outside the project, run the preflight with that file, and run the transition only when the preflight reports `ok` true. The original stop SHALL stay in the event log.

#### Scenario: Reviewer records a rejection
- **WHEN** a reviewer's inline evidence failed to parse, the attempt is still in `awaiting-review`, and the reviewer supplies a valid object in a temporary file
- **THEN** the preflight reports `ok` true
- **AND** the transition to `rejected` records the review verdict and the reviewer identity from the file
- **AND** the original `blocked.recorded` event for the refusal is still in the log

#### Scenario: Existing unclassified stop
- **WHEN** a stop was issued as `unclassified` before this capability existed and the attempt is unchanged
- **THEN** running the preflight with a valid evidence file needs no earlier record of the stop and reports `ok` true
- **AND** the transition then succeeds

#### Scenario: Rejection follows the lockout workflow
- **WHEN** the recovered rejection succeeds
- **THEN** the attempt is `rejected` and the retry and lockout counts are those a normal rejection records
- **AND** no acceptance or completion exists

### Requirement: The recovery stops where a decision is needed
The recovery SHALL stop and report when the attempt state is not the one the agent reasoned about, the preflight is not `ok`, another gate applies, a human gate applies, or the state or any side effect is ambiguous. A repeated transition SHALL NOT be treated as an approval, and the recovery SHALL NOT hand-edit state or create evidence.

#### Scenario: Attempt changed in between
- **WHEN** another reviewer recorded a verdict after the refusal
- **THEN** the preflight reports `ok` false
- **AND** the recovery stops without recording a second verdict

#### Scenario: Another gate applies
- **WHEN** the preflight reports a stale check, a halt, or a retry cap
- **THEN** the recovery does not run the transition

#### Scenario: Human gate unaffected
- **WHEN** the recovered verdict is an acceptance
- **THEN** completion still requires the approval and the independent identities it required before
- **AND** the recovery created no approval

### Requirement: Preflight is documented and discoverable
`idefactory help attempt preflight` SHALL describe the command, its read-only nature, its evidence sources, and its output. `attempt transition` help SHALL name it. Every recovery option that names `attempt preflight` SHALL be accepted by the command registry.

#### Scenario: Help
- **WHEN** `idefactory help attempt preflight --json` runs
- **THEN** the output describes the evidence flags, the output fields, and that no state changes

#### Scenario: Advertised command exists
- **WHEN** the conformance test checks every recovery option in the blocked-state table
- **THEN** the preflight option resolves to a registered command in every state it names
