## MODIFIED Requirements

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

### Requirement: Wall-clock budget
The run command SHALL measure elapsed time from the start of the current working segment, which is the session start or the latest resume. When that elapsed time reaches the configured maximum, the command SHALL emit no request, SHALL persist the session as `paused` with stop reason `paused` and pause cause `wall-clock`, and SHALL write a checkpoint.

#### Scenario: Deadline reached
- **WHEN** the current time is at or after the segment start plus the wall-clock budget
- **THEN** the run prints no orchestration request
- **AND** the persisted stop reason is `paused` with pause cause `wall-clock`
- **AND** the session carries a checkpoint

#### Scenario: Resumed segment gets a fresh clock
- **WHEN** a paused session resumes and the resume time is later than the original session start plus the wall-clock budget
- **THEN** the run does not pause again for the wall-clock budget until the resumed segment itself reaches the budget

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

### Requirement: Explicit stop reason
Every run result SHALL persist and print exactly one stop reason. The reason SHALL be one of `all-done`, `blocked`, `rejected`, `lockout`, `needs-complete`, `needs-agent`, `human-gate`, `max-tasks`, `max-agent-steps`, `paused`, `max-failures`, `unchanged-state`, `invalid-budget`, `invalid-session`, `host-usage-unavailable`, `max-tokens`, `max-cost`, `vacuous-red`, `infrastructure-failure`, `baseline`, or `retry-cap`.

#### Scenario: Wall-clock stop is named
- **WHEN** a run stops because the wall-clock budget is exhausted
- **THEN** the command output contains `paused` and `wall-clock`
- **AND** the session file stores `paused`

#### Scenario: Vacuous red is named
- **WHEN** a run stops because a red run exited zero
- **THEN** the command output contains `vacuous-red`
- **AND** the session file stores `vacuous-red`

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

### Requirement: New runs are bounded
Passing `--new-run` after a stop for `max-agent-steps`, `max-tasks`, `max-failures`, or `retry-cap` SHALL open a new session only while the number of session files for the change that were not opened by a resume is at most the configured `run.maxNewRuns`. The default SHALL be 3, the valid range 1 to 20, and any other value SHALL use 3.

#### Scenario: Within the cap
- **WHEN** the change has two session files and `--new-run` follows `max-agent-steps`
- **THEN** a third session is created with zero counters

#### Scenario: Out-of-range config
- **WHEN** `run.maxNewRuns` is 0
- **THEN** the cap used is 3

#### Scenario: Resumed sessions are not counted
- **WHEN** the change has four session files, three of them opened by a resume, and `run.maxNewRuns` is 3
- **THEN** `--new-run` after `max-agent-steps` creates a session
