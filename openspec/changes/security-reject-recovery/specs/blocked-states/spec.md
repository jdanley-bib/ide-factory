# Spec Delta

## ADDED Requirements

### Requirement: A live attempt with evidence offers abandon
The `attempt-active` stop SHALL list an `abandon-attempt` option after `continue-attempt`, with authority `independent`, naming the attempt id. It SHALL be listed as supported only while the attempt's state is one `attempt abandon` accepts, no HALT file exists, no reviewer lockout is active, and the attempt is below the review-rejection retry cap.

#### Scenario: Stuck security-checking attempt
- **WHEN** `attempt start` is refused with `attempt-active` for an attempt in `security-checking`
- **THEN** the report lists `continue-attempt` first and `abandon-attempt` second
- **AND** `abandon-attempt` is supported and names `attempt abandon <attemptId>` with its authority `independent`

#### Scenario: Lockout, halt, or cap applies
- **WHEN** a reviewer lockout is active, HALT exists, or the attempt is at the retry cap
- **THEN** `abandon-attempt` is listed as not supported

### Requirement: A rejected or abandoned attempt stops the run by its state
When the current attempt is `rejected` or `abandoned`, `run` SHALL stop with the `attempt-rejected` invariant and a message that names the actual state. The report SHALL offer `resolve-lockout` while a lockout is active and `start-new-attempt` as supported only while no lockout is active.

#### Scenario: Abandoned current attempt
- **WHEN** `run` finds the work item's current attempt `abandoned`
- **THEN** it stops with invariant `attempt-rejected`
- **AND** the message says the attempt was abandoned, not rejected

#### Scenario: Start offered after abandon
- **WHEN** the current attempt is `abandoned` and no lockout is active
- **THEN** `start-new-attempt` is listed as supported

#### Scenario: Lockout still active
- **WHEN** the current attempt is `rejected` or `abandoned` and a lockout is active
- **THEN** `resolve-lockout` is listed as supported
- **AND** `start-new-attempt` is listed as not supported
