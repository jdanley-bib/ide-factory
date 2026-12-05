## MODIFIED Requirements

### Requirement: Transition evidence keys and shapes
`idefactory attempt transition` SHALL accept only the evidence keys `reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `notes`, `findings`, `changedFiles`, and `baseRev`. Any other key, or a supported key with a value of the wrong type, SHALL fail before the attempt changes and name the key or value. A `verdict` that conflicts with the transition SHALL be refused.

#### Scenario: Nested review shape is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with evidence that nests the notes under a `review` key
- **THEN** the command exits with an error that names `review` and points to the top-level `notes` key
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Documented top-level notes are stored
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId`, `verdict` of `REJECT`, and top-level `notes` containing review findings
- **THEN** the attempt moves to `rejected`
- **AND** its stored `evidence.review.notes` equals those findings

#### Scenario: Misspelled key is refused
- **WHEN** a transition is given evidence with a key such as `note` that the command does not support
- **THEN** the command exits with an error that names `note`
- **AND** the attempt is not changed

#### Scenario: Wrong value type is refused
- **WHEN** `notes` is an object, or `changedFiles` is not an array of strings
- **THEN** the command exits with an error that names that key
- **AND** the attempt is not changed

#### Scenario: Conflicting verdict is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with a `verdict` of `ACCEPT`
- **THEN** the transition is refused with an error that names the conflicting verdict
- **AND** the attempt is not changed

#### Scenario: Rejection without a verdict is accepted
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId` and `notes` and no `verdict`
- **THEN** the attempt moves to `rejected` with the notes stored

### Requirement: Implementer packet includes prior rejections
The implementer packet for a work item SHALL include the rejection notes and findings stored on earlier attempts for that same change and task, in attempt order, each with its attempt id. A packet for any other role SHALL NOT include them. When no earlier attempt was rejected, the implementer packet SHALL NOT contain a prior-rejection section. Rejection notes and findings SHALL NOT authorize accept or complete.

#### Scenario: Second attempt sees the rejection
- **WHEN** an earlier attempt for the same work item was rejected with notes and next prints an implementer packet for a new attempt
- **THEN** the packet contains those notes and the rejected attempt id

#### Scenario: Reviewer packet omits the notes
- **WHEN** next prints a reviewer packet for a work item that has a prior rejection
- **THEN** the packet does not contain those rejection notes

#### Scenario: Notes do not authorize completion
- **WHEN** a prior rejection note exists and no scoped approval exists
- **THEN** the note does not authorize accept or complete

#### Scenario: Packet lists each finding
- **WHEN** an earlier attempt was rejected with two findings and the implementer packet for the next attempt is printed
- **THEN** the packet lists both findings under that attempt's id, each with its finding id, severity, location, and required change
- **AND** a finding with severity `blocker` is listed before one with severity `minor`

#### Scenario: Findings do not authorize completion
- **WHEN** a prior rejection holds findings and no scoped approval exists
- **THEN** the findings do not authorize accept or complete

## ADDED Requirements

### Requirement: Rejection findings are structured
A rejection MAY carry `findings`, a list of at most 50 records. Each record SHALL have non-empty string fields `id` (1 to 32 characters from `A-Z a-z 0-9 . _ -`, unique in the list), `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`, and no other field. `findings` SHALL be accepted only when moving to `rejected`, and SHALL be stored with the review verdict.

#### Scenario: Findings are stored
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with two valid findings
- **THEN** the attempt's `evidence.review.findings` holds both records unchanged

#### Scenario: Security rejection findings
- **WHEN** a security reviewer rejects an attempt in `security-checking` with a valid finding
- **THEN** the attempt's `evidence.securityReview.findings` holds it

#### Scenario: Invalid finding is refused
- **WHEN** a rejection has a finding with a missing field, an unknown field, a severity of `high`, or an id that repeats
- **THEN** the command exits with an error that names the finding and the field
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Findings on another transition
- **WHEN** a transition to a state other than `rejected` carries `findings`
- **THEN** the command exits with an error that names `findings`
- **AND** the attempt is not changed

#### Scenario: Notes alone still work
- **WHEN** a reviewer rejects an attempt with `notes` and no `findings`
- **THEN** the attempt moves to `rejected` with the notes stored

### Requirement: Work item rejection count
The rejection count of a work item SHALL be the number of its attempts, for the same change and task, whose state is `rejected`. An abandoned attempt SHALL NOT count. The cap SHALL be the existing review rejection cap of 4, and a rejection that makes the count reach or exceed the cap SHALL be a capping rejection.

#### Scenario: Rejections across attempts
- **WHEN** three attempts of one work item have each been rejected
- **THEN** its rejection count is 3
- **AND** the next rejection of that work item is the capping rejection

#### Scenario: Abandon does not count
- **WHEN** one attempt of a work item was rejected and another was abandoned
- **THEN** its rejection count is 1

### Requirement: A clean rejection is defined
A rejection SHALL be clean when the rejecting identity differs from the attempt's implementer, no stored verification or security record of the attempt is malformed, has an issuer other than `cli` or `import`, or names another attempt, and no lockout is active.

#### Scenario: Failing or stale checks are not integrity violations
- **WHEN** an attempt has a failed or stale verification record that is its own, and a reviewer with another identity rejects it
- **THEN** the rejection is clean

### Requirement: A clean rejection below the cap opens the next attempt
When a clean rejection leaves the work item's rejection count below the cap, the same command SHALL open the next attempt for the work item, with the rejected attempt's role and model profile and a history entry with cause `after-rejection`, and SHALL append one `attempt.corrective-opened` event. No lockout and no resolver SHALL be needed to continue.

#### Scenario: Rejection below the cap continues
- **WHEN** a reviewer with an identity other than the implementer's rejects an attempt, and the work item's rejection count after it is 1
- **THEN** the work item's current attempt is a new attempt in `assigned`
- **AND** the rejected attempt file keeps its state and evidence
- **AND** no lockout exists
- **AND** the next `run` for the change prints an implementer request for the new attempt

#### Scenario: Packet already lists the findings
- **WHEN** the rejection carried two findings and the next implementer packet for the work item is printed
- **THEN** it lists both findings
- **AND** no `lockout` or `lead` command was run in between

#### Scenario: Security rejection continues the same way
- **WHEN** a security reviewer rejects an attempt in `security-checking` below the cap
- **THEN** the next attempt is opened as for a review rejection

#### Scenario: Opening fails
- **WHEN** the rejection is clean and below the cap and the next attempt cannot be started because the work item is held
- **THEN** the rejection stays recorded and the command exits 0
- **AND** its printed result says no attempt was opened and names the reason
- **AND** once the hold is cleared, `attempt start` creates the next attempt with history cause `after-rejection`

#### Scenario: Active lockout wins
- **WHEN** a lockout is active and a reviewer rejects an attempt
- **THEN** the rejection is recorded
- **AND** no new attempt is opened and no new lockout is written

### Requirement: The capping rejection writes a lockout
A rejection that makes the work item's rejection count reach or exceed the cap SHALL be recorded first. The factory SHALL then write a lockout with cause `retry-cap` that names the implementer as the locked agent, SHALL open no attempt, and SHALL close the latest run session for the change with stop reason `retry-cap`. `run` SHALL then stop on the lockout.

#### Scenario: Fourth rejection
- **WHEN** three attempts of a work item have been rejected and a clean rejection of the fourth is recorded
- **THEN** the fourth attempt is `rejected` with its findings stored
- **AND** one active lockout with cause `retry-cap` names its implementer
- **AND** the work item's current attempt is still the fourth attempt
- **AND** the command exits 0 and prints the lockout id and cause

#### Scenario: Rejection after a resolved cap lockout
- **WHEN** the `retry-cap` lockout was resolved, `attempt start` opened a fifth attempt, and a clean rejection of it is recorded
- **THEN** the rejection count is 5 and a new lockout with cause `retry-cap` is written
- **AND** no attempt is opened

#### Scenario: Cap closes the run session
- **WHEN** the capping rejection is recorded
- **THEN** the latest run session for the change is closed with stop reason `retry-cap`

### Requirement: Integrity violations write a lockout
A rejection whose rejecting identity equals the attempt's implementer SHALL write a lockout with cause `identity-conflict`. A rejection of an attempt with a stored check record that is malformed, has an issuer other than `cli` or `import`, or names another attempt SHALL write a lockout with cause `untrusted-evidence`. The rejection SHALL be recorded first, no attempt SHALL be opened, and the lockout SHALL name the implementer as the locked agent.

#### Scenario: Same identity rejects its own attempt
- **WHEN** the reviewer id equals the attempt's implementer id on a rejection below the cap
- **THEN** the rejection is recorded and no attempt is opened
- **AND** one active lockout with cause `identity-conflict` exists

#### Scenario: Untrusted evidence
- **WHEN** an attempt has a verification record whose attestation names another attempt, and a reviewer rejects it
- **THEN** the rejection is recorded and no attempt is opened
- **AND** one active lockout with cause `untrusted-evidence` exists

### Requirement: Distinct-identity review is unchanged
Completion SHALL still fail when the implementer and the reviewer of the accepted attempt are the same identity, including for an attempt opened as a corrective attempt. A rejection SHALL NOT change which identities may review.

#### Scenario: Same identity on a corrective attempt
- **WHEN** a corrective attempt is implemented and accepted by one identity
- **THEN** `complete` fails because the reviewer is not distinct from the implementer

#### Scenario: Different reviewer accepts
- **WHEN** the same corrective attempt is accepted by a different identity
- **THEN** `complete` is not refused for reviewer identity
