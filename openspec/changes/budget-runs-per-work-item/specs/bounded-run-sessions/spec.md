## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: Completed-task budget
The run command SHALL count work items finalized during the session against `maxTasks` (default 50). `maxTasks` MAY be configured as uncapped (`"uncapped"` or `null`). When a numeric `maxTasks` limit is reached, the command SHALL emit no request and SHALL persist stop reason `max-tasks`.

#### Scenario: Finalized tasks reach the cap
- **WHEN** the session has finalized its maximum number of tasks
- **THEN** a later run prints no orchestration request
- **AND** the persisted stop reason is `max-tasks`

#### Scenario: Uncapped maxTasks allows healthy work to continue
- **WHEN** `run.defaultMaxTasks` is set to `"uncapped"` and more than 50 tasks are finalized in one session
- **THEN** the run does not stop with `max-tasks`

### Requirement: Agent-step budget
The run command SHALL persist an incremented per-item and session agent-step count before emitting an agent-step request. Only an agent-step request increments those counts. When a work item reaches its per-item agent-step budget, the run SHALL stop that item and continue to the next ready item; when the change-level safety ceiling is reached, the run SHALL emit no request and persist `max-agent-steps`.

#### Scenario: Cap holds across processes
- **WHEN** the per-item maximum is N and N earlier processes each emitted one agent-step request for that work item
- **THEN** the next process stops that work item instead of emitting another request for it

#### Scenario: Complete does not consume an agent step
- **WHEN** the run emits a complete request
- **THEN** neither the per-item nor the session agent-step count increases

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
