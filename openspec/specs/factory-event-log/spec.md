# factory-event-log Specification

## Purpose
Records successful control-plane actions in an append-only local log that cannot authorize work or replace verification evidence.

## Requirements

### Requirement: Append control-plane events
A successful approve, reject, lockout creation, lockout resolution, run stop, verification record, red exception record, or completion SHALL append one JSON event to `.factory/observability/events.jsonl`. The event SHALL name its type, time, and related ids. It SHALL NOT include approval notes, exception reasons, environment values, or raw check logs.

#### Scenario: Completion is recorded
- **WHEN** complete succeeds for a work item
- **THEN** the log gains one completion event naming that work item
- **AND** the event omits raw check output

#### Scenario: Verification event keeps the digest
- **WHEN** a verification record is stored
- **THEN** the appended event includes the command digest and exit code
- **AND** the event omits the check log text

#### Scenario: Red exception is recorded
- **WHEN** a reuse or waiver exception is recorded
- **THEN** the log gains one event naming the exception type, exception id, attempt id, change, and task
- **AND** the event omits the reason text

### Requirement: Event failure does not undo the action
When the event append fails after the action has succeeded, the command SHALL leave that action in place and SHALL report an event-log warning.

#### Scenario: Completion survives a log failure
- **WHEN** complete has marked the work item done and the event append then fails
- **THEN** the work item stays done
- **AND** the command reports an event-log warning

### Requirement: Events are not evidence or a queue
The factory SHALL NOT treat an event log entry as verification evidence, a gate approval, or a work item. Successful status reads SHALL NOT append an event. A non-zero status outcome in an initialized project SHALL append only its classified `command.error` event and SHALL NOT change operational state.

#### Scenario: Event file is not a pass
- **WHEN** a caller presents an event log entry as a check result
- **THEN** verification does not store it as passing evidence

#### Scenario: Status does not write events
- **WHEN** status runs successfully with `--json`
- **THEN** the event log is unchanged

### Requirement: Stop events carry codes only
Events that record a reported blocked state or its resolution SHALL carry the invariant code, the actor, the retry class, whether a supported resolving option for an agent existed, and the resolution kind. They SHALL NOT carry error text, approval notes, exception reasons, environment values, or check output.

#### Scenario: Blocked event content
- **WHEN** a stop is reported for a work item
- **THEN** the appended event names the invariant code, actor, retry class, and agent-option flag
- **AND** the event omits error text

#### Scenario: Resolution event content
- **WHEN** a later run resolves a recorded stop
- **THEN** the appended event names the resolution kind and the related ids
- **AND** the event omits notes and reasons

### Requirement: Pointer events carry ids only
An applied attempt repair SHALL append one `attempt.repointed` event naming the change, task, previous attempt id, new attempt id, and resolver. The event SHALL NOT include the reason text, the plan digest inputs, or evidence contents.

#### Scenario: Repair event content
- **WHEN** a repair is applied with a reason
- **THEN** the log gains one `attempt.repointed` event with the two attempt ids
- **AND** the event omits the reason text

### Requirement: Session stop events carry codes only
A cleared condition stop SHALL append one `run.stop-cleared` event naming the run id, the cleared stop reason, and a resolution code. An accepted `--new-run` SHALL append one `run.new-run` event naming the new run id and the previous stop reason. Neither event SHALL carry error text, notes, or check output.

#### Scenario: Stop cleared event
- **WHEN** a run reopens a session whose `vacuous-red` stop was resolved by a method proposal
- **THEN** the log gains one `run.stop-cleared` event with resolution `method`
- **AND** the event omits any text field

#### Scenario: New run event
- **WHEN** `--new-run` opens a session after `max-agent-steps`
- **THEN** the log gains one `run.new-run` event naming the previous stop reason

### Requirement: Invalidation events carry codes only
A recorded red invalidation SHALL append one `red.invalidated` event naming the change, task, attempt id, kind, class, and the identity as resolver. The event SHALL NOT include the note, the invalidated red's log, or the red digest inputs.

#### Scenario: Invalidation event content
- **WHEN** a red invalidation is recorded with a note
- **THEN** the log gains one `red.invalidated` event naming the class
- **AND** the event omits the note

### Requirement: Every stop is recorded
A run session closed with a stop reason, and a command failing with a blocked-state error, SHALL append one `blocked.recorded` event through the same deduplicating path regardless of which command produced it. A stop already recorded for the same invariant, attempt, and attempt state SHALL NOT be recorded again.

#### Scenario: Vacuous red from verify
- **WHEN** `verify run --red` closes the session with `vacuous-red`
- **THEN** the log gains one `blocked.recorded` event with invariant `vacuous-red`

#### Scenario: Same stop through two paths
- **WHEN** the same stop is reached by `verify run --red` and then by `run`
- **THEN** the log holds one event for it

### Requirement: Halt resume and command errors are recorded
`idefactory resume` SHALL append one `halt.resumed` event with the time. A non-zero CLI outcome in an initialized project SHALL append one `command.error` event naming the command and its documented classified code. Neither event SHALL carry error text, notes, or paths. If the event cannot be appended, the command SHALL report an event-log warning without masking the original failure.

#### Scenario: Resume event
- **WHEN** `idefactory resume` removes HALT
- **THEN** the log gains one `halt.resumed` event

#### Scenario: Unmapped failure
- **WHEN** a command fails in an initialized project
- **THEN** the log gains one `command.error` event with the same classified code as its output
- **AND** the event omits the error text

#### Scenario: Event log unavailable
- **WHEN** a command fails and the event cannot be appended
- **THEN** the original failure and an event-log warning are reported
- **AND** the command remains non-zero

#### Scenario: Agent handoff event
- **WHEN** `run` returns exit 2 for an IDE role request
- **THEN** the classified event identifies the handoff rather than an unexpected error

#### Scenario: Existing blocked-stop records
- **WHEN** a refusal requires an existing blocked-stop event and per-item report
- **THEN** those records retain their existing deduplication and recovery-state behavior alongside the classified `command.error`
- **AND** repeating the same stop does not add another `blocked.recorded` event

### Requirement: Reflection events carry codes and counts only
A finding that becomes `warranted` SHALL append one `reflection.warranted` event, and a submission SHALL append one `reflection.submitted` event. Each SHALL name the fingerprint, the detector id, and the invariant code or command name when present; a submission event SHALL also name the issue number and whether it created an issue or a comment. Neither SHALL carry the body, a project name, a path, or any text.

#### Scenario: Warranted event
- **WHEN** `reflect run` sets a finding to `warranted`
- **THEN** the log gains one `reflection.warranted` event naming the fingerprint and detector
- **AND** the event omits any text field

#### Scenario: Submitted event
- **WHEN** `submit` creates an issue
- **THEN** the log gains one `reflection.submitted` event naming the fingerprint and the issue number
- **AND** the event omits the body

### Requirement: Abandon events carry ids only
An applied attempt abandon SHALL append one `attempt.abandoned` event naming the change, task, attempt id, previous state, and the identity that abandoned it. The event SHALL NOT include the reason text or evidence contents, and a refused abandon SHALL append no event.

#### Scenario: Abandon event content
- **WHEN** an attempt is abandoned with a reason
- **THEN** the log gains one `attempt.abandoned` event with the change, task, attempt id, previous state, and identity
- **AND** the event omits the reason text

#### Scenario: Refused abandon
- **WHEN** `attempt abandon` is refused for any reason
- **THEN** no `attempt.abandoned` event is appended

#### Scenario: Event records its authority gate
- **WHEN** an `attempt.abandoned` event is read for its authority decision
- **THEN** it maps to the `abandon-attempt` gate

### Requirement: Pause and resume events carry codes only
A paused session SHALL append one `run.paused` event naming the run id, change, and pause cause. A resume of a paused session SHALL append one `run.resumed` event naming the run id, change, resume count, and the previous status. An abandoned session SHALL append one `run.abandoned` event naming the run id, the successor run id, change, and idle duration. These events SHALL NOT carry error text, notes, check output, or checkpoint contents.

#### Scenario: Pause event
- **WHEN** the wall-clock budget pauses a session
- **THEN** the log gains one `run.paused` event with pause cause `wall-clock`
- **AND** the event omits any text field

#### Scenario: Resume event
- **WHEN** a run continues a paused session
- **THEN** the log gains one `run.resumed` event with the new resume count

#### Scenario: Abandon event
- **WHEN** a run abandons an idle open session and opens a successor
- **THEN** the log gains one `run.abandoned` event naming both run ids

### Requirement: Corrective attempt events carry ids only
A corrective attempt opened by a rejection SHALL append one `attempt.corrective-opened` event naming the change, task, previous attempt id, and new attempt id. The event SHALL NOT include notes, findings, or evidence contents. A `lockout.created` event for a lockout the factory wrote SHALL also name its `cause` code.

#### Scenario: Corrective event content
- **WHEN** a clean rejection below the cap opens the next attempt
- **THEN** the log gains one `attempt.corrective-opened` event with both attempt ids
- **AND** the event omits the notes and the findings

#### Scenario: Lockout cause code
- **WHEN** the factory writes a lockout for the capping rejection
- **THEN** the log gains one `lockout.created` event with cause `retry-cap`

### Requirement: Operation decision events carry codes only
A recorded operation decision SHALL append an event naming the plan id, operation number, outcome, cause, decision, and read-back result. The event SHALL NOT carry error text, tool responses, notes, or tokens.

#### Scenario: Decision event content
- **WHEN** the agent records a decision for an operation
- **THEN** the appended event names the plan, operation, cause, and decision
- **AND** the event omits error text and notes

### Requirement: Insights distinguishes historical unclassified failures
Insights SHALL count only `command.error` events with missing or `unclassified` codes as unclassified, retaining historical events without rewriting them.

#### Scenario: Mixed event history
- **WHEN** the event log contains a classified failure and a historical unclassified failure
- **THEN** insights counts only the historical failure as unclassified

#### Scenario: Classified fixture
- **WHEN** insights reads a fixture whose command failures are all classified
- **THEN** its unclassified failure count is zero

### Requirement: Notification events carry codes and ids only
Each hook run SHALL append one `notification.sent` or one `notification.failed` event naming the hook id, the trigger (`blocked` or `reminder`), the change and task, the invariant code or approval id, and for a failure a code of `timeout`, `exit-nonzero`, `spawn-failed`, `http-error`, `url-env-missing`, or `url-refused`. An event SHALL NOT include hook output, a response body, a URL, an argv, or a message.

#### Scenario: Sent event
- **WHEN** a command hook exits zero for a recorded stop
- **THEN** the log gains one `notification.sent` event with the hook id, trigger `blocked`, change, task, and invariant code
- **AND** the event omits the hook's output and argv

#### Scenario: Failed event
- **WHEN** a webhook returns an error status
- **THEN** the log gains one `notification.failed` event with code `http-error`
- **AND** the event omits the URL and the response body

#### Scenario: Event write failure
- **WHEN** the event log cannot be written after a hook ran
- **THEN** the command still finishes as it would, with the usual event-log warning

### Requirement: Loop-detected events carry codes only
When the stuck detector fires, the factory SHALL append one `loop-detected` event to `.factory/observability/events.jsonl` carrying the change, task, attempt id, run id, check kind, failure code, diff hash, command digest, and repeat count. The event SHALL NOT carry raw check output, error messages, or notes.

#### Scenario: Loop event omits output text
- **WHEN** the stuck detector fires after three identical failing checks whose stderr contains diagnostic text
- **THEN** the event log gains one `loop-detected` event with codes and hashes only
- **AND** the event omits the stderr output text

### Requirement: Change scrap events carry codes, ids, and boolean flags only
A successful mutating `idefactory scrap` SHALL append `blocked.resolved` control events (with `resolution: "scrapped"`) for open stops on `<change>`, and one `change.scrapped` control event naming `type`, `time`, `change`, `by`, plus `activeLockout: true` when a lockout is active and `branchRetained: true` when local `factory/<change>` was kept. It SHALL NOT include `--reason` text, paths, or file contents.

#### Scenario: Scrap event omits reason text and records active lockout and retained branch flags
- **WHEN** `idefactory scrap <change> --by alice --reason "secret rationale" --confirm` succeeds while an active lockout and local `factory/<change>` branch both exist
- **THEN** `.factory/observability/events.jsonl` gains one `change.scrapped` event with `change`, `by: "alice"`, `activeLockout: true`, and `branchRetained: true`
- **AND** the event omits the reason text and file contents

#### Scenario: Open blocked stops are marked resolved as scrapped
- **WHEN** `<change>` has an open blocked stop in `.factory/observability/events.jsonl` and is scrapped
- **THEN** the event log gains a `blocked.resolved` event for `<change>` with `resolution: "scrapped"`

### Requirement: Cleared scrapped branch is recorded
When `board claim`, `sync-tasks`, or `run` observes that a previously retained local `factory/<change>` branch no longer exists, it SHALL append one `scrap.branch-cleared` control event naming `type`, `time`, and `change` only.

#### Scenario: Branch cleared event content
- **WHEN** a retained `factory/<change>` branch is deleted and `sync-tasks <change>` runs
- **THEN** `.factory/observability/events.jsonl` gains one `scrap.branch-cleared` event naming `change` and omits git output or paths
