## MODIFIED Requirements

### Requirement: Start does not displace an active attempt
`attempt start` SHALL refuse when the work item's current attempt is live and has recorded evidence. A live attempt is one whose state is not `accepted`, `rejected`, or `abandoned`. Evidence is any red record or diagnostic, verification record, method proposal or review, red exception, or review verdict. The refusal SHALL be reported as a blocked state with invariant `attempt-active` that names the attempt id, its state, and a count of each kind of evidence, and SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Start with evidence on the current attempt
- **WHEN** the current attempt has a verification record and `attempt start` runs for the same work item
- **THEN** the command is refused with invariant `attempt-active`
- **AND** the report names the current attempt id and its state
- **AND** the work item file and the attempts directory are unchanged

#### Scenario: Each kind of evidence blocks
- **WHEN** the current attempt has only a red record, only a method proposal, only a red exception, or only a review verdict
- **THEN** `attempt start` is refused for each case

### Requirement: Pointer repair is previewed
`attempt repoint <change> <task> --attempt <id>` without `--apply` SHALL print the current and target attempt ids, an evidence summary of each, and a plan digest, and SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Preview writes nothing
- **WHEN** `attempt repoint` succeeds without `--apply`
- **THEN** the output contains the plan digest and both evidence summaries
- **AND** every file under `.factory/` is unchanged

### Requirement: Pointer repair is applied against a digest
With `--apply`, `--plan-digest <digest>`, `--decided-by <identity>`, and `--reason <text>`, repoint SHALL recompute the digest and refuse if it differs. Otherwise it SHALL set the work item's current attempt to the target, append a history entry with cause `repair`, and record the decision under `.factory/work/repairs/`. It SHALL NOT modify any attempt file. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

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
When the attempt being displaced has recorded evidence, repair SHALL require a `--decided-by` identity that differs from that attempt's implementer, and under policy version 2 SHALL require the project's principal verifier to confirm it. When the displaced attempt has no evidence, any recorded identity SHALL be accepted. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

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
