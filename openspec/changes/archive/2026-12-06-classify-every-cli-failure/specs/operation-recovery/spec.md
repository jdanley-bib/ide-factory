## MODIFIED Requirements

### Requirement: Decisions are recorded
`idefactory mcp record <planId>` SHALL append one record naming the operation, the outcome (`applied`, `failed`, or `unknown`), the cause, the decision, and, when relevant, the read-back result. Causes SHALL be `transient`, `conflict`, `permission`, `invalid-request`, `not-found`, or `unknown`. Decisions SHALL be `retry`, `retry-after-readback`, `skip-applied`, `replan`, `abandon`, or `escalate`. A record SHALL NOT change the plan. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Record a retry
- **WHEN** the agent records a transient failure of operation 2 with decision `retry`
- **THEN** one record is appended with those codes and a time
- **AND** the plan file is unchanged

#### Scenario: Unknown code
- **WHEN** a cause or decision is not in the set
- **THEN** the command exits non-zero and writes no operational state

### Requirement: A check-first operation is not repeated blind
The factory SHALL refuse to record `retry` or `retry-after-readback` for a `check-first` operation unless the record carries a read-back result of `absent`. When the read-back is `present` the only accepted decision is `skip-applied`, and when it is `unavailable` the only accepted decision is `escalate`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Retry a create after absent read-back
- **WHEN** the agent records `retry-after-readback` for a create with read-back `absent`
- **THEN** the record is stored

#### Scenario: Retry a create without read-back
- **WHEN** the agent records `retry` for a create with no read-back
- **THEN** the command exits non-zero and writes no operational state
- **AND** it names the `verify` read to run

#### Scenario: Effect already landed
- **WHEN** the read-back is `present`
- **THEN** only `skip-applied` is accepted

### Requirement: Retries are bounded
Each operation SHALL have at most the configured number of recorded retry decisions, with a default of 3 and a permitted range of 1 to 10. A further retry SHALL be refused, and the stop SHALL be reported as a blocked state with the invariant `operation-retry-cap`. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Cap reached
- **WHEN** an operation has three recorded retries and the agent records a fourth
- **THEN** the command exits non-zero and writes no operational state
- **AND** a blocked-state report names `operation-retry-cap`

#### Scenario: Out-of-range cap
- **WHEN** the configured cap is outside 1 to 10
- **THEN** the default of 3 applies
