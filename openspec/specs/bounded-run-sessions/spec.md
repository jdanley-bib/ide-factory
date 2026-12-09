# bounded-run-sessions Specification

## Purpose
Persists one bounded factory run so agent-step, task, wall-clock, and failure limits survive process re-entry and stop the run when they are exhausted.

## Requirements

### Requirement: Persisted run session
The run command SHALL resume the latest session for the named change across processes. The session file SHALL record schema version, run id, change name, start time, budgets, agent-step count, completed-task count, failure count, last request fingerprint, and stop reason.

#### Scenario: Re-entry keeps the same counters
- **WHEN** a session has recorded agent steps for a change and a new process runs that change
- **THEN** those agent steps are still recorded before any new request
- **AND** the run id is unchanged

#### Scenario: Session file location
- **WHEN** the first run for a change creates a session
- **THEN** the file is under `.factory/orchestration/runs/` and names that change

### Requirement: Agent-step budget
The run command SHALL persist an incremented per-item and session agent-step count before emitting an agent-step request. Only an agent-step request increments those counts. When a work item reaches its per-item agent-step budget, the run SHALL stop that item and continue to the next ready item; when the change-level safety ceiling is reached, the run SHALL emit no request and persist `max-agent-steps`.

#### Scenario: Cap holds across processes
- **WHEN** the per-item maximum is N and N earlier processes each emitted one agent-step request for that work item
- **THEN** the next process stops that work item instead of emitting another request for it

#### Scenario: Complete does not consume an agent step
- **WHEN** the run emits a complete request
- **THEN** neither the per-item nor the session agent-step count increases

### Requirement: Completed-task budget
The run command SHALL count work items finalized during the session against `maxTasks` (default 50). `maxTasks` MAY be configured as uncapped (`"uncapped"` or `null`). When a numeric `maxTasks` limit is reached, the command SHALL emit no request and SHALL persist stop reason `max-tasks`.

#### Scenario: Finalized tasks reach the cap
- **WHEN** the session has finalized its maximum number of tasks
- **THEN** a later run prints no orchestration request
- **AND** the persisted stop reason is `max-tasks`

#### Scenario: Uncapped maxTasks allows healthy work to continue
- **WHEN** `run.defaultMaxTasks` is set to `"uncapped"` and more than 50 tasks are finalized in one session
- **THEN** the run does not stop with `max-tasks`

### Requirement: Wall-clock budget
The run command SHALL measure elapsed time for the active work item from when the current working segment began working on that item. When that elapsed time reaches the per-item wall-clock budget, the run SHALL stop that item and continue to the next ready item; when the session segment reaches the change-level wall-clock ceiling, the run SHALL persist `paused` with pause cause `wall-clock` and write a checkpoint.

#### Scenario: Deadline reached
- **WHEN** the current time is at or after the segment start plus the change-level wall-clock ceiling
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `paused` with pause cause `wall-clock`
- **AND** the session carries a checkpoint

#### Scenario: Item deadline reached with other ready work
- **WHEN** the active work item's elapsed time reaches the per-item wall-clock budget and another item is ready
- **THEN** the active item is stopped and the run continues to the next ready item

#### Scenario: Resumed segment gets a fresh clock
- **WHEN** a paused session resumes after a change-level wall-clock pause
- **THEN** the resumed segment starts with a fresh wall-clock timer

### Requirement: Failure budget
The run command SHALL count distinct timed-out or non-passing verification results per work item after the session's failure baseline. A recorded red result SHALL NOT increment that count. When a work item reaches its per-item failure maximum, the run SHALL stop that item and continue to the next ready item; when rolled-up failures reach the change-level ceiling, the run SHALL close with `max-failures`.

#### Scenario: Red result is not a failure
- **WHEN** the only new check result for a work item is a recorded red result
- **THEN** that work item's failure count does not increase

#### Scenario: Timeouts reach the cap
- **WHEN** timed-out checks have already put the change-level failure count at its maximum
- **THEN** the next run prints no orchestration request
- **AND** the persisted stop reason is `max-failures`

#### Scenario: New session ignores historical failures
- **WHEN** countable non-passing verification results already exist and a new run starts
- **THEN** the new session failure count is zero
- **AND** a non-passing verification result recorded during that session increments the count

#### Scenario: Failures on one item do not penalize another
- **WHEN** item A records four countable failures and item B begins
- **THEN** item B starts with failure count zero

### Requirement: Invalid budget
When the resolved agent-step, completed-task, wall-clock, or failure budget is missing, non-integer, or non-positive, the run command SHALL exit with an error, emit no request, and SHALL NOT create a session whose counters start at zero.

#### Scenario: Zero agent-step budget
- **WHEN** the configured maximum agent steps is zero
- **THEN** the run exits with an error
- **AND** it prints no orchestration request
- **AND** it does not leave an open session with a zero agent-step count

### Requirement: Corrupt session
When the latest session file is not valid JSON, uses an unsupported schema version, or lacks a required counter, the run command SHALL exit with an error, leave that file unchanged, and emit no request.

#### Scenario: Unreadable session file
- **WHEN** the latest session file is not valid JSON
- **THEN** the process exits with an error
- **AND** the file bytes are unchanged
- **AND** the output contains no orchestration request

### Requirement: Clock integrity
When the current time is earlier than the session start time, the run command SHALL exit with an error, persist stop reason `invalid-session`, and emit no request.

#### Scenario: Clock moves backward
- **WHEN** the current time is earlier than the session start time
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `invalid-session`

### Requirement: Unchanged state
When the next request would name the same attempt, role, and work-item status as the previous request in the current working segment, and that attempt state is unchanged, the run command SHALL emit no request and SHALL persist stop reason `unchanged-state`. This stop SHALL be evaluated again on each run and SHALL NOT require `--new-run`.

#### Scenario: Repeated request
- **WHEN** a previous run emitted a request and the attempt state and work-item status are unchanged
- **THEN** the next run prints no orchestration request
- **AND** the persisted stop reason is `unchanged-state`

#### Scenario: State changed after the stop
- **WHEN** the latest session stopped for `unchanged-state` and the attempt state has since changed
- **THEN** the next run without `--new-run` proceeds in the same session
- **AND** the run id and agent-step count are unchanged

#### Scenario: Request before a resume is not a previous request
- **WHEN** a session resumes after a pause and the next request matches the last request before the pause
- **THEN** the run emits that request instead of stopping with `unchanged-state`

### Requirement: Exhausted session stays exhausted
A later process SHALL NOT open a zeroed session when the latest session stopped for `max-agent-steps`, `max-tasks`, `max-failures`, `retry-cap`, `max-tokens`, `max-cost`, or `invalid-session`. A new session SHALL be opened only when the invocation passes `--new-run` and the new-run rules allow it, and the closed session file SHALL remain. A stop for `infrastructure-failure` or `baseline` SHALL NOT by itself keep the next run from retrying that check.

#### Scenario: Next process does not reset
- **WHEN** the latest session stop reason is `max-agent-steps` and the invocation omits `--new-run`
- **THEN** the run does not create a session with a zero agent-step count
- **AND** it prints no orchestration request

#### Scenario: Human opens a new session
- **WHEN** `--new-run` is passed after a budget stop and the new-run cap has not been reached
- **THEN** a new run id is stored with an agent-step count of zero
- **AND** the previous session file remains

#### Scenario: Retry cap stays stopped
- **WHEN** the latest session stop reason is `retry-cap` and the invocation omits `--new-run`
- **THEN** the run prints no orchestration request

#### Scenario: Infrastructure failure can be retried
- **WHEN** the latest session stop reason is `infrastructure-failure` and run starts again without `--new-run`
- **THEN** the run retries the failed check instead of keeping the previous stop

### Requirement: Optional host usage
The run command SHALL enforce a token ceiling or a cost ceiling only when that ceiling is configured and the invocation exposes the matching host metric. A configured ceiling without its metric SHALL persist stop reason `host-usage-unavailable` and emit no request, and that stop SHALL clear on a later run that exposes the metric or whose configuration removes the ceiling. An unconfigured ceiling SHALL NOT store a fabricated token or cost value.

#### Scenario: Host tokens reach the ceiling
- **WHEN** a token ceiling is configured and the invocation exposes a token count at or above it
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `max-tokens`

#### Scenario: Cost ceiling without a metric
- **WHEN** a cost ceiling is configured and the invocation exposes no cost
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `host-usage-unavailable`

#### Scenario: Metric becomes available
- **WHEN** the latest session stopped for `host-usage-unavailable` and a later run exposes the cost metric below the ceiling
- **THEN** the run proceeds in the same session without `--new-run`

#### Scenario: No ceiling and no metric
- **WHEN** neither a token ceiling nor a cost ceiling is configured and the invocation exposes neither metric
- **THEN** the session stores neither a token count nor a cost value
- **AND** the missing metrics do not stop the run

### Requirement: Explicit stop reason
Every run result SHALL persist and print exactly one stop reason. The reason SHALL be one of `all-done`, `blocked`, `rejected`, `lockout`, `needs-complete`, `needs-agent`, `human-gate`, `max-tasks`, `max-agent-steps`, `paused`, `max-failures`, `unchanged-state`, `loop-detected`, `invalid-budget`, `invalid-session`, `host-usage-unavailable`, `max-tokens`, `max-cost`, `vacuous-red`, `infrastructure-failure`, `baseline`, or `retry-cap`.

#### Scenario: Wall-clock stop is named
- **WHEN** a run stops because the wall-clock budget is exhausted
- **THEN** the command output contains `paused` and `wall-clock`
- **AND** the session file stores `paused`

#### Scenario: Vacuous red is named
- **WHEN** a run stops because a red run exited zero
- **THEN** the command output contains `vacuous-red`
- **AND** the session file stores `vacuous-red`

#### Scenario: Loop detected is named
- **WHEN** a run stops because the same step fingerprint repeated at the threshold
- **THEN** the command output contains `loop-detected`
- **AND** the session file stores `loop-detected`

### Requirement: Run exit codes
An emitted agent-step or complete request SHALL use the needs-agent exit code. A budget stop, `paused`, `unchanged-state`, `vacuous-red`, `infrastructure-failure`, `baseline`, or `retry-cap` SHALL use the success exit code and SHALL NOT print an orchestration request. An invalid budget, corrupt session, clock regression, missing required host metric, or HALT SHALL use the error exit code and SHALL NOT print an orchestration request.

#### Scenario: Exhausted budget exits success
- **WHEN** the agent-step budget is already exhausted
- **THEN** the process exits with code 0
- **AND** the output contains no orchestration request

#### Scenario: Invalid budget exits error
- **WHEN** the failure budget is not a positive integer
- **THEN** the process exits with code 1
- **AND** the output contains no orchestration request

#### Scenario: Vacuous red exits success
- **WHEN** a run stops with `vacuous-red`
- **THEN** the process exits with code 0
- **AND** the output contains no orchestration request

#### Scenario: Pause exits success
- **WHEN** a run stops with `paused`
- **THEN** the process exits with code 0
- **AND** the output contains no orchestration request

### Requirement: Halt does not touch the session
When a file named `HALT` exists in the project root, the run command SHALL exit with an error before creating or modifying a session file and SHALL emit no request.

#### Scenario: Halt before session write
- **WHEN** `HALT` exists and run executes
- **THEN** no session file is created or modified
- **AND** the output contains no orchestration request

### Requirement: Skill re-entry preserves the session
Every factory-run skill shipped in this repository SHALL tell the IDE to invoke the run command again without `--new-run` after a stop that can clear. Each copy SHALL name `max-agent-steps`, `max-tasks`, `paused`, `max-failures`, `unchanged-state`, `vacuous-red`, `infrastructure-failure`, `baseline`, and `retry-cap` as stop conditions. It SHALL say that `paused` continues with a later run without `--new-run`, and that `--new-run` is for budget stops and `retry-cap`, is limited by the new-run cap, and is never passed after `vacuous-red`.

#### Scenario: Skill does not reset the budget
- **WHEN** a shipped factory-run skill is read
- **THEN** it does not instruct the IDE to pass `--new-run` as the first response to a stop
- **AND** it names `max-agent-steps` and `unchanged-state` as stop conditions

#### Scenario: Skill names the red stops
- **WHEN** a shipped factory-run skill is read
- **THEN** it names `vacuous-red` and `retry-cap`
- **AND** it says a `vacuous-red` stop clears when the red is resolved and run is invoked again

#### Scenario: Skill continues a pause
- **WHEN** a shipped factory-run skill is read
- **THEN** it names `paused` as a stop that a later run continues without `--new-run`

### Requirement: Condition stops clear when the condition clears
A closed session whose stop reason is `vacuous-red`, `unchanged-state`, `host-usage-unavailable`, or `invalid-budget` SHALL be re-evaluated by the next run. When the condition no longer holds, the run SHALL reopen the same session with the same run id and counters, append the cleared stop to the session's `clearedStops`, and continue. When it still holds, the run SHALL print the same stop and exit code as before.

#### Scenario: Cleared stop keeps counters
- **WHEN** a session with agent-step count 7 stopped for a condition that is now resolved
- **THEN** the next run continues in that session
- **AND** the run id and the agent-step count of 7 are unchanged
- **AND** `clearedStops` names the stop reason

#### Scenario: Unresolved stop stays
- **WHEN** the condition behind the stop still holds
- **THEN** the run prints no orchestration request and persists the same stop reason

### Requirement: Vacuous-red stops name what they wait for
A `vacuous-red` stop SHALL record the attempt id and the red kinds whose latest red outcome was vacuous. The stop SHALL NOT hold: red is not required, so the next run SHALL reopen the session with resolution `red-not-required`, for a stop recorded before or after this change.

#### Scenario: Method resolves the stop
- **WHEN** a method proposal covering the recorded kind is stored after the vacuous result
- **THEN** the next run reopens the session

#### Scenario: One of two kinds resolved
- **WHEN** two kinds were vacuous and only one has a resolution
- **THEN** the next run reopens the session with resolution `red-not-required`

#### Scenario: Older session without context
- **WHEN** the closed session has no recorded context and nothing is recorded after the stop
- **THEN** the next run reopens the session

#### Scenario: Unresolved vacuous red
- **WHEN** a `vacuous-red` stop has recorded kinds and no method, exception, invalidation, or genuine red
- **THEN** the next run reopens the session with resolution `red-not-required`
- **AND** the run prints an orchestration request for the attempt

### Requirement: New runs are bounded
Passing `--new-run` after a stop for `max-agent-steps`, `max-tasks`, `max-failures`, or `retry-cap` SHALL open a new session only while the number of non-resume session files for the change started on the current UTC calendar day is at most `run.maxNewRunsPerDay`. The default SHALL be 3, the valid range 1 to 20, and any other value SHALL use 3.

#### Scenario: Within the cap
- **WHEN** the change has two non-resume session files today and `--new-run` follows `max-agent-steps`
- **THEN** a third session is created with zero counters

#### Scenario: Out-of-range config
- **WHEN** `run.maxNewRunsPerDay` is 0
- **THEN** the cap used is 3

#### Scenario: Long healthy change does not hit new-run-cap
- **WHEN** a change has 30 healthy work items completed across normal runs
- **THEN** no `new-run-cap` stop occurs

#### Scenario: Daily cap resets on a new UTC day
- **WHEN** a change had four non-resume sessions yesterday and `--new-run` runs today
- **THEN** a new session is created with zero counters

#### Scenario: Resumed sessions are not counted
- **WHEN** the change has four session files started today, three of them opened by a resume, and `run.maxNewRunsPerDay` is 3
- **THEN** `--new-run` after `max-agent-steps` creates a session

### Requirement: Refused new runs are reported
Past the new-run cap the run SHALL stop with a blocked report with invariant `new-run-cap` whose resolver is a human. `--new-run` after `max-tokens` or `max-cost` SHALL remain refused with a report whose resolver is a human.

#### Scenario: Cap reached
- **WHEN** the change already has four session files and `--new-run` follows `max-tasks`
- **THEN** no session is created
- **AND** the report names invariant `new-run-cap`

#### Scenario: Spend ceiling
- **WHEN** the latest stop is `max-cost` and `--new-run` is passed
- **THEN** no session is created and the report's resolver is a human

### Requirement: Low agent-step budgets are advised
When a session is created with fewer agent steps than four times the change's pending work items, the run SHALL print one advisory line naming the budget, the pending count, and a suggested minimum, and SHALL continue. The advisory SHALL NOT be written to the event log.

#### Scenario: Low budget
- **WHEN** a session is created with 20 agent steps for 10 pending work items
- **THEN** the output contains the advisory line and the run continues

#### Scenario: Sufficient budget
- **WHEN** a session is created with 120 agent steps for 10 pending work items
- **THEN** no advisory is printed

### Requirement: Per-work-item budget isolation
When a work item reaches its per-item agent-step, failure, or wall-clock budget, the run command SHALL mark that work item as stopped for that budget reason, record the item's budget counters on the session, and continue selecting the next ready work item in the change.

#### Scenario: Failing item stops while ready items continue
- **WHEN** one work item records five countable verification failures and another work item in the change is ready
- **THEN** the failing work item is marked blocked with its failure-budget stop reason
- **AND** the run continues to the next ready work item without closing the session

#### Scenario: All remaining items are stopped
- **WHEN** the active work item reaches its per-item budget and no other work item in the change is ready
- **THEN** the run stops with `blocked` and prints no orchestration request

### Requirement: Change-level safety ceiling
The run session SHALL track rolled-up agent steps and failures across the change against an optional change-level safety ceiling. When the change-level ceiling is reached, the run command SHALL emit no request and SHALL close the session with `max-agent-steps` or `max-failures`.

#### Scenario: Change-level safety ceiling stops a runaway change
- **WHEN** rolled-up agent steps across work items reach the change-level safety ceiling
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `max-agent-steps`

### Requirement: Deprecated maxNewRuns alias
When `.factory/config.json` sets `run.maxNewRuns` and omits `run.maxNewRunsPerDay`, the run command SHALL use that value as the daily new-run cap and SHALL print a notice naming `run.maxNewRunsPerDay` as the replacement. `idefactory doctor` SHALL also warn when `run.maxNewRuns` is present. When both keys are set, `run.maxNewRunsPerDay` SHALL take precedence.

#### Scenario: Legacy key still works with notice
- **WHEN** `.factory/config.json` sets `run.maxNewRuns` to 5 and omits `run.maxNewRunsPerDay`
- **THEN** the effective daily new-run cap is 5
- **AND** the command output includes a notice naming `run.maxNewRunsPerDay`
- **AND** `idefactory doctor` warns about `run.maxNewRuns`

#### Scenario: New key takes precedence
- **WHEN** `.factory/config.json` sets both `run.maxNewRuns` and `run.maxNewRunsPerDay`
- **THEN** the effective daily new-run cap is `run.maxNewRunsPerDay`

### Requirement: Step fingerprint history
The run session SHALL persist recent step fingerprints per work item in schema version 1 so loop detection survives process re-entry. Sessions created before fingerprint tracking existed SHALL remain valid.

#### Scenario: Fingerprints survive process re-entry
- **WHEN** two processes each record the same failing fingerprint for a work item
- **THEN** a third process sees both prior fingerprints on the session before evaluating the next step

### Requirement: Watchdog acknowledgement clears stall status
When a `watchdog.acked` event is recorded for a run session at or after its latest activity timestamp, `idefactory watchdog scan` SHALL treat that stall as acknowledged and SHALL NOT list the session again unless new activity is followed by another stall exceeding the threshold.

#### Scenario: Acknowledged stall does not repeat
- **WHEN** a stalled session is acknowledged with `idefactory watchdog ack`
- **THEN** `idefactory watchdog scan` omits that session while no new stall has occurred

### Requirement: Parking blocked work items
When an active work item stops on a human or external decision and another work item in the change is ready, `idefactory run` SHALL set that item's status to `parked` with its reason, question, and unpark condition (`human-decision`, `approval`, or `dependency-change`), append a `work-item.parked` event, and continue to the next ready, unparked item in the same session. Project-level `HALT` and change-level budget ceilings SHALL still stop the run immediately.

#### Scenario: Human-blocked item is parked and ready item continues
- **WHEN** item A is blocked on a human decision and item B in the same change is ready
- **THEN** the run sets item A's status to `parked` with its reason, question, and unpark condition
- **AND** the run continues with item B without closing the session

#### Scenario: Ready selection skips parked items
- **WHEN** item A has status `parked` and item B has status `todo` with all dependencies satisfied
- **THEN** `idefactory run` and `idefactory next` skip item A and select item B

#### Scenario: Project HALT is not parked
- **WHEN** a `HALT` file exists in the project root
- **THEN** `idefactory run` exits with an error immediately and does not park any work item

### Requirement: Automatic unparking on cleared condition
At the start of a run (before selecting the next work item), `idefactory run` SHALL evaluate every `parked` work item in the change against live state. When a parked item's unpark condition is satisfied — a matching approval is recorded, the required human decision is recorded, or the blocking dependency is `done` — the run SHALL clear the park metadata, transition the item back to `todo`, append a `work-item.unparked` event, and allow the run to pick it up.

#### Scenario: Recorded decision unparks item for next run
- **WHEN** item A is `parked` waiting on a human decision and that decision is recorded
- **THEN** the next `idefactory run` transitions item A back to `todo`
- **AND** item A is eligible for selection and picked up when ready

#### Scenario: Recorded approval unparks item
- **WHEN** item A is `parked` with unpark condition `approval` and a matching valid approval is recorded
- **THEN** the next `idefactory run` unparks item A and resumes work on it

#### Scenario: Completed dependency unparks item
- **WHEN** item A is `parked` with unpark condition `dependency-change` waiting on item B and item B is `done`
- **THEN** the next `idefactory run` unparks item A

### Requirement: All-parked run stop summary
When no ready, unparked work item remains while parked items exist, `idefactory run` SHALL stop once, emit no request, and print a summary listing parked items first (id, reason, question, unpark condition). A single pending item stopping on a human gate SHALL preserve stop reason `human-gate`; mixed or multiple parked blockers SHALL use stop reason `blocked`.

#### Scenario: Every remaining item is parked
- **WHEN** item A and item B are both `parked` and no other ready items remain
- **THEN** `idefactory run` stops once with stop reason `blocked` and emits no orchestration request
- **AND** the run report lists item A and item B first with each item's question and unpark condition

#### Scenario: Single pending item stops on a human gate
- **WHEN** only one pending item remains in the change and it stops on a human gate
- **THEN** `idefactory run` stops with stop reason `human-gate`
- **AND** the run report includes the parked-first summary for that item

### Requirement: Guarded manual unpark for human decisions
`idefactory work unpark <taskId> --reason "<decision>"` SHALL run under the writer lease and SHALL unpark a `parked` work item whose unpark condition is `human-decision`, recording the decision, clearing park metadata, resolving the open blocked record, and appending `work-item.unparked`. It SHALL refuse to unpark an item whose unpark condition is `approval` or `dependency-change`, or whose work item has an active reviewer lockout.

#### Scenario: Manual unpark succeeds for ad-hoc human decision
- **WHEN** item A is `parked` with unpark condition `human-decision` and no active lockout, and `idefactory work unpark A --reason "Use option B"` runs
- **THEN** item A transitions to `todo`, its park metadata is cleared, and `work-item.unparked` is recorded

#### Scenario: Manual unpark refuses to bypass approval, lockout, or dependency
- **WHEN** item A is `parked` with unpark condition `approval` (or `dependency-change`, or has an active lockout) and `idefactory work unpark A --reason "override"` runs
- **THEN** the command exits non-zero and leaves item A `parked`
