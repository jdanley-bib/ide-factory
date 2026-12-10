# Spec Delta

## ADDED Requirements

### Requirement: Implementer intent commands move attempts without JSON
The CLI SHALL provide `idefactory attempt begin`, `idefactory attempt ready`, and `idefactory attempt handoff` so each command performs one explicit transition without JSON. `attempt begin` SHALL move `assigned` to `implementing`. `attempt ready` SHALL move `implementing` or `red-confirmed` to `verifying` and refuse other states including `verifying`. `attempt handoff` SHALL move `verifying` to `security-checking` or `awaiting-review`.

#### Scenario: Implementer begins from assigned with identity
- **WHEN** an attempt is in `assigned` and the implementer runs `idefactory attempt begin <attemptId> --by engineer-1`
- **THEN** `implementerId` is recorded as `engineer-1`
- **AND** the attempt moves to `implementing` without writing JSON

#### Scenario: Implementer moves attempt to verification in one command
- **WHEN** an attempt is in `implementing` and the implementer runs `idefactory attempt ready <attemptId>` without `--evidence` or `--evidence-file`
- **THEN** the attempt moves to `verifying`
- **AND** its stored `evidence.baseRev` and `evidence.changedFiles` are populated from repository state

#### Scenario: Re-calling ready from verifying is refused
- **WHEN** an attempt is already in `verifying` and the implementer runs `idefactory attempt ready <attemptId>`
- **THEN** the command fails with a clear error directing the caller to `idefactory attempt handoff`
- **AND** the attempt remains in `verifying` unchanged

#### Scenario: Implementer hands off to review or security stage
- **WHEN** an attempt is in `verifying` with valid passing records for every required check and the implementer runs `idefactory attempt handoff <attemptId>`
- **THEN** the attempt moves to `security-checking` if the work item requires the security stage, and to `awaiting-review` otherwise

#### Scenario: Handoff refuses when a required check is unmet
- **WHEN** an attempt is in `verifying` with a missing or stale required check and the implementer runs `idefactory attempt handoff <attemptId>`
- **THEN** the command fails with the same blocked-state error as `attempt transition` naming the unmet checks
- **AND** the attempt remains in `verifying`

### Requirement: Reviewer intent commands record verdicts without JSON
The CLI SHALL provide `idefactory attempt accept <attemptId> --by <id> [--note <text>]` and `idefactory attempt reject <attemptId> --by <id> --note <text>` so a reviewer or security reviewer records a verdict without JSON. In `security-checking`, they SHALL set `securityReviewerId` and move to `awaiting-review` or `rejected`. In `awaiting-review`, they SHALL set `reviewerId` and move to `accepted` or `rejected`.

#### Scenario: Reviewer accepts without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --note "Scenarios verified"`
- **THEN** the attempt moves to `accepted` with `reviewerId` `reviewer-1` and the stored review note

#### Scenario: Reviewer rejects without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt reject <attemptId> --by reviewer-1 --note "Missing edge case"`
- **THEN** the attempt moves to `rejected` with `reviewerId` `reviewer-1` and the stored review note
- **AND** corrective-attempt and lockout rules apply identically to `attempt transition`

#### Scenario: Security reviewer approves security stage
- **WHEN** an attempt is in `security-checking` with passing security checks and a distinct reviewer runs `idefactory attempt accept <attemptId> --by sec-1`
- **THEN** the attempt moves to `awaiting-review` with `evidence.securityReview.reviewerId` set to `sec-1` and verdict `ACCEPT`

### Requirement: Intent commands preserve transition validation and audit evidence
Every intent command SHALL run the same pre-write checks, identity validation, security-stage rules, clean-HEAD check validity, HALT guard, and audit ledger recording as `idefactory attempt transition`. `idefactory attempt transition` with `--evidence-file` and `--evidence` SHALL remain supported unchanged for auditability and structured `findings` payloads.

#### Scenario: Same identity rejected on security handoff
- **WHEN** `idefactory attempt accept <attemptId> --by <implementerId>` runs on an attempt in `security-checking` with the implementer's own identity
- **THEN** the command fails with `identity-conflict`
- **AND** the attempt file is unchanged

#### Scenario: Strict transition command still works
- **WHEN** a caller runs `idefactory attempt transition <attemptId> rejected --evidence-file <path>` with structured `findings`
- **THEN** the command behaves identically to before this change

## MODIFIED Requirements

### Requirement: Packet names the evidence file option
The work packet SHALL instruct the implementing role to advance the attempt with the zero-JSON intent commands (`idefactory attempt ready`, `idefactory attempt handoff`, `idefactory attempt accept`, `idefactory attempt reject`) and SHALL name `idefactory attempt transition` with `--evidence-file` only as the structured-evidence alternative.

#### Scenario: Engineer packet
- **WHEN** a work packet is rendered for the engineer role
- **THEN** it names `idefactory attempt ready` and `idefactory attempt handoff`
- **AND** it does not require the agent to construct JSON for routine transitions
