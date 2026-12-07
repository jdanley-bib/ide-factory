# attempt-abandonment Specification

## Purpose
Lets an independent identity conclude a live attempt that cannot reach a review verdict, so a replacement can start, without faking an acceptance, deleting evidence, or weakening review, lockout, or retry-cap rules.

## Requirements

### Requirement: Abandon concludes a live attempt
`idefactory attempt abandon <attemptId> --by <id> --reason "<text>"` SHALL move an attempt in `planned`, `assigned`, `implementing`, `red-confirmed`, `verifying`, `security-checking`, or `awaiting-review` to `abandoned`. `abandoned` is a terminal state that no transition leaves. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Abandon from security-checking
- **WHEN** an attempt in `security-checking` is abandoned with a distinct identity and a reason
- **THEN** the attempt is `abandoned`
- **AND** the command prints the attempt

#### Scenario: Every live state may be abandoned
- **WHEN** an attempt in any of `planned`, `assigned`, `implementing`, `red-confirmed`, `verifying`, or `awaiting-review` is abandoned with a distinct identity and a reason
- **THEN** the attempt is `abandoned`

#### Scenario: Abandoned is not a transition target
- **WHEN** `attempt transition <attemptId> abandoned` runs
- **THEN** it is refused as an illegal transition and no operational state changes
- **AND** the message names `attempt abandon`

#### Scenario: Nothing leaves abandoned
- **WHEN** any `attempt transition` targets an `abandoned` attempt
- **THEN** it is refused and no operational state changes

### Requirement: Other states are refused
`attempt abandon` SHALL refuse an attempt in `accepted`, `finalized`, `finalize-failed`, `rejected`, or `abandoned`, SHALL name the state in the message, and SHALL write nothing. An accepted attempt keeps its reopen and finalization-recovery paths. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Accepted attempt
- **WHEN** `attempt abandon` runs for an `accepted` attempt
- **THEN** it is refused naming the state `accepted`
- **AND** no operational state under `.factory/` changes

#### Scenario: Already terminal
- **WHEN** `attempt abandon` runs for a `rejected` or an `abandoned` attempt
- **THEN** it is refused naming the state
- **AND** the abandonment record of an already abandoned attempt is unchanged

#### Scenario: Unknown attempt
- **WHEN** `attempt abandon` names an attempt that does not exist
- **THEN** it is refused and no operational state changes

### Requirement: Abandon keeps all evidence
`attempt abandon` SHALL NOT delete, edit, or add any red, verification, security, method, exception, review, or security-review record. It SHALL change only the attempt's state, history, update time, and its abandonment record, and SHALL NOT change any other attempt or the work item.

#### Scenario: Recorded rejection survives
- **WHEN** an attempt that holds a security-review `REJECT` is abandoned
- **THEN** that security-review record is unchanged
- **AND** every other evidence record equals what it was before

#### Scenario: Work item pointer is unchanged
- **WHEN** an attempt is abandoned
- **THEN** the work item still names it as the current attempt
- **AND** the work item's attempt history gains no entry

### Requirement: Abandon grants nothing
An abandoned attempt SHALL NOT carry a review or security-review verdict it did not have before, SHALL NOT count as accepted, and SHALL NOT make its work item completable. `attempt abandon` SHALL NOT change the work item's status.

#### Scenario: No verdict is added
- **WHEN** an attempt with no review verdict is abandoned
- **THEN** the attempt has no review verdict afterwards

#### Scenario: Completion stays refused
- **WHEN** `complete` runs for a work item whose current attempt is `abandoned`
- **THEN** it is refused and the work item stays not done

### Requirement: Abandonment is recorded
`attempt abandon` SHALL store on the attempt one abandonment record with the identity, the reason text, the time, and the state the attempt left, and SHALL append a history entry for `abandoned`. A second abandonment record SHALL NOT be written.

#### Scenario: Record contents
- **WHEN** an attempt in `awaiting-review` is abandoned by `reviewer-2` with a reason
- **THEN** the abandonment record names `reviewer-2`, the reason, the time, and the previous state `awaiting-review`
- **AND** the attempt history ends with an `abandoned` entry

### Requirement: Abandon needs an independent identity
`attempt abandon` SHALL require `--by` and `--reason`, SHALL accept only an identity in the shared identity format, and SHALL refuse an identity equal to the attempt's recorded implementer. Under policy version 2 the identity SHALL equal the verified principal subject. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Missing flags
- **WHEN** `--by` or `--reason` is missing or empty
- **THEN** the command is refused with its usage and no operational state changes

#### Scenario: Implementer abandons own attempt
- **WHEN** `--by` equals the attempt's implementer
- **THEN** it is refused and no operational state changes

#### Scenario: Policy version 2 principal
- **WHEN** policy version is 2 and `--by` is not the verified principal subject
- **THEN** it is refused and no operational state changes

#### Scenario: Distinct identity
- **WHEN** `--by` is a valid identity that differs from the implementer and any policy version 2 principal check passes
- **THEN** the attempt is abandoned

### Requirement: Abandon does not bypass a stop
`attempt abandon` SHALL be refused while HALT is set and while a reviewer lockout is active, as a blocked state naming `halted` or `reviewer-lockout`, and SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Active lockout
- **WHEN** a reviewer lockout is active and `attempt abandon` runs with a distinct identity
- **THEN** it is refused with invariant `reviewer-lockout`
- **AND** the attempt is unchanged

#### Scenario: Halted
- **WHEN** HALT is set and `attempt abandon` runs
- **THEN** it is refused and no operational state changes

#### Scenario: Lockout resolved
- **WHEN** the lockout is resolved by an identity other than the locked agent and `attempt abandon` runs again
- **THEN** the attempt is abandoned

### Requirement: Abandon does not bypass the retry cap
`attempt abandon` SHALL be refused for an attempt whose review-rejection count has reached the retry cap, with a message that begins `retry-cap`, and SHALL write nothing and close no run session. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: At the cap
- **WHEN** an attempt's recorded review-rejection count has reached the cap and `attempt abandon` runs
- **THEN** it is refused with a message that begins `retry-cap`
- **AND** the attempt and the run session are unchanged

#### Scenario: Below the cap
- **WHEN** the count is below the cap
- **THEN** the cap does not affect `attempt abandon`
