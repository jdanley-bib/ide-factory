# attempt-ownership Specification

## Purpose
Protects active work-item attempts from accidental displacement, records append-only attempt history, and requires digest- and identity-checked repair to repoint a work item.

## Requirements

### Requirement: Start does not displace an active attempt
`attempt start` SHALL refuse without writing when the current attempt is live (not `accepted`, `rejected`, or `abandoned`) and has recorded evidence (red, diagnostic, verification, method, exception, or verdict). It SHALL report blocked invariant `attempt-active` with attempt id, state, and evidence counts. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Start with evidence on the current attempt
- **WHEN** the current attempt has a verification record and `attempt start` runs for the same work item
- **THEN** the command is refused with invariant `attempt-active`
- **AND** the report names the current attempt id and its state
- **AND** the work item file and the attempts directory are unchanged

#### Scenario: Each kind of evidence blocks
- **WHEN** the current attempt has only a red record, only a method proposal, only a red exception, or only a review verdict
- **THEN** `attempt start` is refused for each case

### Requirement: Start reuses an empty live attempt
When the current attempt is live and has no recorded evidence, `attempt start` SHALL return that attempt, report that it was reused, and create no new attempt.

#### Scenario: Retried start
- **WHEN** `attempt start` runs twice in a row for the same work item
- **THEN** both calls return the same attempt id
- **AND** only one attempt file exists
- **AND** the work item file is byte-identical after the second call

### Requirement: Terminal attempts may be replaced with history
When the current attempt is `rejected` or `abandoned`, `attempt start` SHALL create and select a new attempt; a clean rejection below the cap SHALL do the same. Every pointer change SHALL append an entry to the work item's append-only attempt history with previous id (or null), new id, cause (`first`, `after-rejection`, `after-abandon`, or `repair`), and timestamp, retained after completion.

#### Scenario: Start after rejection
- **WHEN** the current attempt is `rejected` and `attempt start` runs
- **THEN** a new attempt is created and becomes current
- **AND** history gains an entry with cause `after-rejection` naming both attempt ids

#### Scenario: Start after abandon
- **WHEN** the current attempt is `abandoned` and has recorded evidence, and `attempt start` runs
- **THEN** a new attempt is created and becomes current
- **AND** history gains an entry with cause `after-abandon` naming both attempt ids
- **AND** the abandoned attempt file is unchanged

#### Scenario: First start
- **WHEN** `attempt start` runs for a work item with no attempt
- **THEN** history gains one entry with cause `first` and a null previous attempt id

#### Scenario: History survives completion
- **WHEN** a work item with history is completed
- **THEN** its history entries are still present

#### Scenario: Automatic replacement after a clean rejection
- **WHEN** a clean rejection below the cap is recorded for the current attempt
- **THEN** a new attempt is created and becomes current without `attempt start`
- **AND** history gains one entry with cause `after-rejection` naming both attempt ids
- **AND** the rejected attempt's evidence is unchanged by the replacement

#### Scenario: No replacement at the cap or on an integrity violation
- **WHEN** a rejection is the capping rejection, or writes a lockout for an integrity violation
- **THEN** the rejected attempt stays the work item's current attempt
- **AND** history gains no entry

### Requirement: Pointer repair is previewed
`attempt repoint <change> <task> --attempt <id>` without `--apply` SHALL print the current and target attempt ids, an evidence summary of each, and a plan digest, and SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Preview writes nothing
- **WHEN** `attempt repoint` succeeds without `--apply`
- **THEN** the output contains the plan digest and both evidence summaries
- **AND** every file under `.factory/` is unchanged

### Requirement: Pointer repair is applied against a digest
With `--apply`, `--plan-digest`, `--decided-by`, and `--reason`, repoint SHALL recompute the digest and refuse on mismatch; otherwise it SHALL update the current attempt, append a `repair` history entry, and record the decision under `.factory/work/repairs/` without modifying attempt files. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Apply moves only the pointer
- **WHEN** repoint is applied with the matching digest, an identity, and a reason
- **THEN** the work item's current attempt is the target
- **AND** history gains a `repair` entry naming the previous and new attempt ids
- **AND** no attempt file changed

#### Scenario: Stale plan
- **WHEN** the work item changes between preview and apply
- **THEN** apply is refused because the digest no longer matches
- **AND** no operational state changes

#### Scenario: Missing decision fields
- **WHEN** apply is run without `--decided-by`, `--plan-digest`, or `--reason`
- **THEN** it is refused and no operational state changes

### Requirement: Repair identity is checked
When the displaced attempt has recorded evidence, repair SHALL require `--decided-by` to differ from its implementer and, under policy version 2, be confirmed by the principal verifier. Without evidence, any recorded identity SHALL be accepted. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Implementer repairs own displaced attempt
- **WHEN** the displaced attempt has evidence and `--decided-by` equals its implementer
- **THEN** apply is refused and no operational state changes

#### Scenario: Empty displaced attempt
- **WHEN** the displaced attempt has no evidence
- **THEN** any recorded identity is accepted

### Requirement: Repair targets are checked
The target attempt SHALL exist, belong to the same change and task, differ from the current attempt, and be neither `rejected` nor `abandoned`. Repair SHALL be refused while HALT is set. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Wrong target
- **WHEN** the target belongs to another task, equals the current attempt, or is rejected
- **THEN** repair is refused with a message naming which rule failed

#### Scenario: Abandoned target
- **WHEN** the target attempt is `abandoned`
- **THEN** repair is refused with a message that names the state and says to start a new attempt
- **AND** no operational state changes

#### Scenario: Halted
- **WHEN** HALT is set
- **THEN** repair is refused

### Requirement: Orphan attempts are reported
`run` and `status` SHALL report any attempt file that matches a work item's change and task but is neither the item's current attempt nor in its history. The notice SHALL name the attempt id and the `attempt repoint` command and SHALL NOT stop the run.

#### Scenario: Orphan present
- **WHEN** an attempt file for a work item is not referenced by that item
- **THEN** `status` and `run` print a notice naming it and the repair command
- **AND** `run` continues as it would without the notice

#### Scenario: Repaired orphan
- **WHEN** a repair appends the displaced attempt to history
- **THEN** that attempt is no longer reported as an orphan

### Requirement: Policy version 2 requires distinct verified principals on acceptance
When governance policy version is 2, transitioning an attempt to `accepted` SHALL require a confirmed verified principal for the reviewer that differs from the implementer's verified principal. If either principal is unverified or both principals share the same provider and subject, acceptance SHALL be refused without mutating the attempt.

#### Scenario: Same verified principal under policy version 2
- **WHEN** governance policy version is 2 and the implementer and reviewer share the same verified principal subject
- **THEN** transitioning the attempt to `accepted` is refused with `identity-conflict`
- **AND** the attempt remains in `awaiting-review`

#### Scenario: Unverified reviewer principal under policy version 2
- **WHEN** governance policy version is 2 and the reviewer's principal is not confirmed by the configured verifier
- **THEN** transitioning the attempt to `accepted` is refused with `verified-principal-required`
- **AND** the attempt remains in `awaiting-review`

#### Scenario: Distinct verified principals under policy version 2
- **WHEN** governance policy version is 2 and the implementer and reviewer have distinct confirmed verified principals
- **THEN** the attempt transitions to `accepted`
- **AND** the attempt records independence level `principal-independent`

### Requirement: Accepted attempts record reviewer independence level
Every accepted attempt SHALL record an `independenceLevel` on its review evidence: `principal-independent` when distinct verified principals were confirmed, `session-independent` when distinct IDE-adapter-recorded session identifiers or model profiles were recorded without distinct verified principals, or `identity-only` when only distinct self-asserted identities were supplied. `session-independent` SHALL NOT satisfy policy version 2 principal separation.

#### Scenario: Separate session or model profile under policy version 1
- **WHEN** governance policy version is 1 and the IDE adapter records a reviewer session id or model profile distinct from the implementer's
- **THEN** the accepted attempt records `independenceLevel` as `session-independent`

#### Scenario: Distinct self-asserted identities only under policy version 1
- **WHEN** governance policy version is 1 and only distinct `implementerId` and `reviewerId` strings are supplied without distinct session ids, model profiles, or verified principals
- **THEN** the accepted attempt records `independenceLevel` as `identity-only`

#### Scenario: Session-independent does not bypass policy version 2
- **WHEN** governance policy version is 2 and the reviewer supplies a distinct session id but shares the implementer's verified principal
- **THEN** acceptance is refused
