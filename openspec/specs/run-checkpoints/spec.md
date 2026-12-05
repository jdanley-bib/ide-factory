# run-checkpoints Specification

## Purpose
Defines how a bounded run records where it stood when it asked for work or paused, how a paused run resumes in place against live state, and when an idle run is abandoned and continued by a successor session. Checkpoints hold ids and codes only and live with the run state.

## Requirements

### Requirement: Checkpoint at every request
The run command SHALL write a checkpoint into the run session in the same write that persists the counters for an emitted agent-step or complete request, and at a pause. The trigger SHALL be recorded as `request` or `pause`.

#### Scenario: Request writes a checkpoint
- **WHEN** a run emits an agent-step request for a work item
- **THEN** the session file holds a checkpoint naming that work item, attempt, and role
- **AND** the checkpoint agent-step count equals the session agent-step count

#### Scenario: Handoff to another role
- **WHEN** a run emits a request for a different role than the previous request
- **THEN** the checkpoint names the new role

### Requirement: Checkpoint contents
A checkpoint SHALL record the write time, the change, work item id, attempt id and attempt state, the role of the last request, the last request fingerprint, the agent steps, completed tasks, and failures used, and the git branch and commit when git is available. It SHALL NOT hold notes, check output, file contents, or environment values.

#### Scenario: Checkpoint holds ids and counts only
- **WHEN** a checkpoint is written after a failed check with output
- **THEN** the checkpoint contains no check output or notes

#### Scenario: No git
- **WHEN** the project is not in a git repository under `state.location` `project`
- **THEN** the checkpoint omits the branch and commit and is still written

### Requirement: Checkpoint stored with run state
The checkpoint SHALL be a field of the run session record, stored wherever the project's run state lives. It SHALL NOT be written to a tracked path and SHALL NOT add a path to the working tree under `state.location` `local`.

#### Scenario: Local location leaves the tree clean
- **WHEN** `state.location` is `local` and a run pauses
- **THEN** the checkpoint is in the session file under the local store
- **AND** `git status` shows no change caused by the checkpoint

#### Scenario: Linked worktree sees the checkpoint
- **WHEN** `state.location` is `local` and a run pauses in one linked worktree
- **THEN** a `run` in another linked worktree of the same repository resumes that session

#### Scenario: Project location
- **WHEN** `state.location` is `project`
- **THEN** the checkpoint is in the session file under `.factory/orchestration/runs/`

### Requirement: Paused session resumes in place
A `run` for a change whose latest session is paused SHALL reopen that session without `--new-run`, keeping its run id, counters, budgets, and clearedStops. It SHALL start a new working segment, add one to the resume count, and continue from the live state. A closed session with stop reason `wall-clock` written before this change SHALL resume the same way.

#### Scenario: Fresh chat continues a pause
- **WHEN** a run paused for `wall-clock` and `run` is invoked from a new process without `--new-run`
- **THEN** the same run id continues with its agent-step count unchanged
- **AND** the resume count is one

#### Scenario: Legacy wall-clock session
- **WHEN** the latest session is closed with stop reason `wall-clock` and has no checkpoint
- **THEN** `run` reopens it and no new session file is created

#### Scenario: Other budgets stay lifetime
- **WHEN** a resumed session reaches its agent-step budget
- **THEN** the run stops with `max-agent-steps`

### Requirement: Resume follows live state
A resume SHALL take its next request from the live queue and attempt state. It SHALL compare that state to the checkpoint and report a difference as drift. It SHALL NOT fail because the checkpoint is missing, stale, or names a work item or attempt that no longer exists.

#### Scenario: State advanced while paused
- **WHEN** the checkpoint names an attempt that has since moved to another state
- **THEN** the run continues from the current state and reports drift

#### Scenario: Missing checkpoint
- **WHEN** a paused session has no checkpoint
- **THEN** the run resumes and writes a checkpoint at its next request

### Requirement: Explicit resume
`idefactory run --change <name> --resume` SHALL continue the latest session when plain `run` would continue it: an open, paused, or abandoned session, a legacy `wall-clock` session, or a session closed for a stop that clears. Otherwise it SHALL exit with the error exit code, name the latest stop, and create no session. It SHALL NOT be combined with `--new-run`.

#### Scenario: Nothing to resume
- **WHEN** the change has no session and `--resume` is passed
- **THEN** the command exits with the error exit code and creates no session

#### Scenario: Resume after a budget stop
- **WHEN** the latest session is closed with `max-agent-steps` and `--resume` is passed
- **THEN** the command refuses, names `max-agent-steps`, and points to `--new-run`

#### Scenario: Resume after a condition stop
- **WHEN** the latest session is closed with `unchanged-state` and `--resume` is passed
- **THEN** the command is not refused and continues as plain `run` does

#### Scenario: Flags combined
- **WHEN** both `--resume` and `--new-run` are passed
- **THEN** the command exits with the error exit code and changes no session

### Requirement: Idle sessions are abandoned
When the latest session is open and has had no activity for longer than the idle period, the next `run` SHALL mark it `abandoned`, keep its file and checkpoint, and open a successor from the checkpoint without `--new-run`. Activity is a recorded change to the attempt state of the change, or the start of the session's current segment. A `run` invocation, a request emission, or a stop that changes no state SHALL NOT be activity.

#### Scenario: Idle session abandoned
- **WHEN** an open session has had no attempt state change for longer than the idle period and `run` is invoked without `--new-run`
- **THEN** the old session file is `abandoned` and keeps its checkpoint
- **AND** a successor session names it and continues from the checkpoint

#### Scenario: State change keeps the session
- **WHEN** an open session had an attempt state change inside the idle period
- **THEN** `run` continues that session and abandons nothing

#### Scenario: Long step ending in a state write
- **WHEN** a request was emitted three hours ago, the agent recorded an attempt transition a minute ago, and `run` is invoked
- **THEN** `run` continues the same session and abandons nothing

#### Scenario: Runs without state change are not activity
- **WHEN** repeated `run` invocations stop at `human-gate` with no attempt state change for longer than the idle period
- **THEN** the next `run` abandons the session

#### Scenario: Interrupted abandonment
- **WHEN** the latest session is `abandoned` and no successor exists
- **THEN** the next `run` opens the successor from its checkpoint

### Requirement: Idle period setting
The idle period SHALL be `run.idleAbandonAfterMs`. The default SHALL be 7200000, the valid range 60000 to 604800000, and any other value SHALL use the default.

#### Scenario: Out-of-range idle period
- **WHEN** `run.idleAbandonAfterMs` is 10
- **THEN** the idle period used is 7200000

### Requirement: Successor continues the abandoned session
A successor session SHALL name the abandoned run id, carry its counters, budgets, and baselines, clear the request fingerprint, and start a new working segment.

#### Scenario: Successor carries counters
- **WHEN** a session with five agent steps is abandoned
- **THEN** the successor starts with five agent steps and names the abandoned run id

### Requirement: Resume re-emits the pending request
The first request after a resume or an abandonment SHALL be emitted even when it matches the last request before it. The unchanged-state check SHALL apply again within the resumed segment. The checkpoint SHALL keep the last request fingerprint so the run can report drift.

#### Scenario: Pending request re-emitted
- **WHEN** a request was emitted, the chat ended with no state change, and the session is later resumed
- **THEN** the resume emits that request again and counts one agent step

#### Scenario: Repeat in the same segment still stops
- **WHEN** a resumed segment emits a request and the next `run` finds no state change
- **THEN** the run stops with `unchanged-state`

#### Scenario: Repeated resumes stay bounded
- **WHEN** a session is resumed repeatedly and each resume re-emits the same request
- **THEN** the run stops with `max-agent-steps` when the lifetime step budget is reached

### Requirement: Resumes are counted, not capped
The session SHALL record the number of resumes, and `run` SHALL report it when it resumes. A session opened by a resume or abandonment SHALL NOT count toward `run.maxNewRuns`, and `new-run-cap` SHALL NOT be reported for a resume.

#### Scenario: Five resumes
- **WHEN** a session pauses and resumes five times with `run.maxNewRuns` at 3
- **THEN** the resume count is five and each resume is reported
- **AND** no `new-run-cap` stop is reported

#### Scenario: Abandonment does not spend the cap
- **WHEN** three sessions for the change were opened by `--new-run` and an idle session is abandoned
- **THEN** the successor opens without `--new-run`

### Requirement: A pause is not a blocked stop
A `paused` stop SHALL NOT produce a blocked report or a `blocked.recorded` event and SHALL NOT be counted as an intervention by the autonomy report. A paused or abandoned session SHALL NOT count as an open run in the read model.

#### Scenario: Autonomy report ignores a pause
- **WHEN** a session paused for `wall-clock` and was resumed by a plain `run`
- **THEN** the autonomy report lists no intervention for the pause

#### Scenario: Open runs exclude paused and abandoned
- **WHEN** one session is open, one paused, and one abandoned
- **THEN** the read model reports one open run
