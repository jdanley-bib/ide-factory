# performance-insights Specification

## Purpose
Reports how long factory work took, how often it retried, where time went, and what a run cost, using only records the factory already writes, so performance can be measured with no human input.

## Requirements

### Requirement: Insights report
`idefactory insights` SHALL print flow, quality, verification, friction, and cost metrics from attempts, events, and sessions (filterable by `--change`, `--since`, `--tool`), or versioned JSON with `--json`, without prompting or mutating state. Success SHALL write nothing; non-zero exit in an initialized project SHALL append only its classified `command.error` event.

#### Scenario: Report from records
- **WHEN** the project holds finalized attempts, verification records, and closed run sessions
- **THEN** the report prints each metric group with its sample size

#### Scenario: Read-only
- **WHEN** the report runs successfully
- **THEN** no file under `.factory/` is created or modified and no event is appended

#### Scenario: Filters
- **WHEN** `--change`, `--since`, or `--tool` is given
- **THEN** only records of that change, at or after that time, or with that tool label are counted
- **AND** a malformed `--since` or an unknown `--tool` exits non-zero, writes no operational state, and records the classified failure event in an initialized project

### Requirement: Existing records only
The report SHALL use only records the factory already writes and SHALL NOT require a person or an agent to record a measurement. A record missing a field the report needs SHALL be counted as incomplete and SHALL NOT stop the report.

#### Scenario: Attempt with no state timestamps
- **WHEN** an attempt file lacks the history needed for a duration
- **THEN** the report counts it as incomplete and still reports the other attempts

#### Scenario: Corrupt file
- **WHEN** an attempt, session, or event line is not valid JSON
- **THEN** the report counts it as unreadable and still prints

### Requirement: Active time excludes idle gaps
The report SHALL state both elapsed and active time for each duration. Active time SHALL be elapsed time minus every gap between consecutive timestamps of one attempt that exceeds the idle-gap limit, except that the time a verification run was running SHALL always count as active. The limit SHALL default to 30 minutes, SHALL be settable as `insights.idleGapMinutes` in `.factory/config.json`, and the report SHALL state the value used.

#### Scenario: Overnight gap
- **WHEN** an attempt has its `verifying` state entered 11 hours after `implementing` with no record between
- **THEN** its elapsed time includes the 11 hours and its active time does not

#### Scenario: Long verification run
- **WHEN** a verification run took 40 minutes between its recorded start and finish
- **THEN** all 40 minutes count as active

#### Scenario: Limit stated
- **WHEN** the report prints
- **THEN** it names the idle-gap limit in minutes

### Requirement: Flow metrics
The report SHALL give, for each attempt state and for the whole span from `planned` to `finalized`, the number of attempts, and the median and 90th percentile of elapsed and of active time. An attempt not yet finalized SHALL be counted as open and SHALL be measured to its last record.

#### Scenario: Time in a state
- **WHEN** five finalized attempts each spent time in `verifying`
- **THEN** the report gives the count, median, and 90th percentile for `verifying`

#### Scenario: Open attempt
- **WHEN** an attempt is still `implementing`
- **THEN** it is counted as open and is not included in the finalized span statistics

### Requirement: Quality metrics
The report SHALL give the number of attempts per task, the share of tasks that needed more than one attempt, the share of reviewed attempts that were rejected, the share of attempts whose first verification run passed, and the median time from the recorded failing test to the first passing verification.

#### Scenario: Rework
- **WHEN** a task has one rejected attempt and one finalized attempt
- **THEN** the task counts as needing more than one attempt
- **AND** the rejection share counts the rejected attempt

#### Scenario: First-pass rate
- **WHEN** four attempts have verification runs that exit 1 then 0, and six have a first run that exits 0
- **THEN** the first-pass share is 6 of 10

### Requirement: Verification metrics
The report SHALL give the number of verification runs, the median runs per attempt, the number of failed and timed-out runs, and the total and median wall time of runs, from the recorded start and finish of each.

#### Scenario: Retries
- **WHEN** an attempt has three verification runs with exit codes 1, 1, and 0
- **THEN** it contributes three runs and two failed runs

### Requirement: Friction metrics
The report SHALL give stops by invariant code and by run-session stop reason, red exceptions by type, red invalidations, lockouts created, lockouts per completed item, corrective attempts opened, attempt repoints, attempt reopens, and failures with no blocked-state code by command name, from the control event log, the attempt records, and the run sessions, and SHALL include the human-intervention counts that `idefactory autonomy report` gives for the same range.

#### Scenario: Stops by code
- **WHEN** the log holds three `blocked.recorded` events with code `vacuous-red` and one with `approval-missing`
- **THEN** the report lists `vacuous-red` 3 and `approval-missing` 1

#### Scenario: Unclassified failures by command
- **WHEN** the log holds three `command.error` events for `attempt transition` and one for `complete`
- **THEN** the report lists `attempt transition` 3 and `complete` 1 as unclassified failures

#### Scenario: Intervention counts agree
- **WHEN** both reports run over the same range
- **THEN** the intervention counts match

#### Scenario: Lockouts per completed item
- **WHEN** the range holds two `lockout.created` events and four work items with a finalized attempt
- **THEN** the report gives 2 lockouts, 4 completed items, and 0.5 lockouts per completed item

#### Scenario: No completed item
- **WHEN** the range holds a lockout and no finalized attempt
- **THEN** the report gives 1 lockout, 0 completed items, and no per-item value

#### Scenario: Corrective attempts
- **WHEN** the log holds three `attempt.corrective-opened` events in the range
- **THEN** the report lists 3 corrective attempts

### Requirement: Cost metrics and tokens
The report SHALL give agent steps and completed tasks per run session and in total. It SHALL report tokens as `observable: false` unless a run session recorded host token usage, in which case it SHALL report the total with `source: host` and the number of sessions it came from. It SHALL NOT estimate tokens or cost.

#### Scenario: No host usage
- **WHEN** no run session recorded host token usage
- **THEN** the report says tokens are not observable and gives no number

#### Scenario: Host usage recorded
- **WHEN** two sessions recorded host token usage
- **THEN** the report gives the sum, names the source `host`, and says it covers two sessions

### Requirement: Sample size guard
Every statistic the report prints SHALL show its sample size. A 90th percentile SHALL be withheld, and shown as null, when the sample has fewer than five values.

#### Scenario: Small sample
- **WHEN** three attempts reached `verifying`
- **THEN** the median is given and the 90th percentile is null

### Requirement: Tool label on records
Each attempt and each run session created after this requirement applies SHALL record the runtime tool label. A record without the label SHALL be counted under `unknown`. With `--by tool` the report SHALL group every metric by the label.

#### Scenario: Label recorded
- **WHEN** an attempt is created while `IDEFACTORY_TOOL=copilot` is set
- **THEN** the attempt records the tool `copilot`

#### Scenario: Older record
- **WHEN** an attempt file has no tool label
- **THEN** it is grouped under `unknown`

#### Scenario: Grouping
- **WHEN** `--by tool` is given and attempts carry two different labels
- **THEN** each metric appears once per label

### Requirement: Grouping and trends
With `--by week` the report SHALL group attempts by the ISO week of their creation time, and with `--by change` by change, listing each group in sorted order. Without `--by` it SHALL give one overall group.

#### Scenario: Weekly groups
- **WHEN** attempts were created in two different ISO weeks and `--by week` is given
- **THEN** the report lists two groups in week order

### Requirement: Codes, ids, and numbers only
The report SHALL contain codes, ids, change and task names, tool labels, times, durations, and counts only. It SHALL NOT contain review notes, approval notes, exception reasons, check output, argv, or environment values.

#### Scenario: Secret-like note
- **WHEN** a review note and an approval note contain a secret-like string
- **THEN** neither the text nor the JSON report contains it

### Requirement: Coverage and scope are stated
The report SHALL state the number of attempts, events, and sessions read, the number unreadable, the number incomplete, the idle-gap limit, and that it covers what the factory recorded and not time spent in an IDE chat. When nothing matched the filters it SHALL say so with zero counts.

#### Scenario: Scope line
- **WHEN** the report prints
- **THEN** it includes the scope statement and the read counts

#### Scenario: Empty project
- **WHEN** the project has no attempts, events, or sessions
- **THEN** the report prints zero counts and states that no records were found

### Requirement: Abandoned attempts are terminal
The insights report SHALL treat an `abandoned` attempt as terminal and SHALL count it under `attempts.abandoned`, not under `attempts.open`. An abandoned attempt SHALL count in `attempts.total`, and SHALL NOT count as a review rejection or as reviewed unless it holds a stored verdict.

#### Scenario: Abandoned is not open
- **WHEN** the records hold one finalized, one rejected, and one abandoned attempt
- **THEN** `attempts.total` is 3 and `attempts.abandoned` is 1
- **AND** `attempts.open` is 0

#### Scenario: Abandoned is not a rejection
- **WHEN** an attempt is abandoned without a stored `REJECT` verdict
- **THEN** it is not counted in the review rejection share

#### Scenario: Stored rejection still counts
- **WHEN** an attempt holds a security-review `REJECT` and is then abandoned
- **THEN** it still counts as a review rejection

### Requirement: Per-work-item budget metrics
The insights report SHALL include per-work-item budget usage derived from run-session records: agent steps per item, failures per item, elapsed time per item, and the count of items stopped by a per-item budget. Sessions written before per-item tracking existed SHALL be ignored for per-item distributions without failing the report.

#### Scenario: Per-item budget summary
- **WHEN** run sessions record per-item step, failure, and elapsed-time counters for completed and budget-stopped items
- **THEN** `idefactory insights` reports the per-item summaries and the count of budget-stopped items in both text and JSON output

#### Scenario: Legacy sessions without per-item records
- **WHEN** older run session files lack per-item budget counters
- **THEN** `idefactory insights` still succeeds and reports zero per-item samples for those sessions

### Requirement: Accepted attempt independence level reporting
`idefactory insights` SHALL report the independence level (`principal-independent`, `session-independent`, `identity-only`, or `unknown` for older attempts lacking the field) for every accepted or finalized attempt, along with summary counts by level, in both text and JSON output.

#### Scenario: Insights lists independence level per accepted attempt
- **WHEN** the project holds accepted or finalized attempts with `principal-independent`, `session-independent`, and `identity-only` levels
- **THEN** `idefactory insights` reports each accepted attempt's id and independence level and the count for each level in both text and JSON output

#### Scenario: Older accepted attempts without independence level
- **WHEN** an accepted or finalized attempt written before this change has no recorded `independenceLevel`
- **THEN** `idefactory insights` reports its independence level as `unknown` without failing or marking the attempt corrupt

### Requirement: Proportionality verdict share reporting
`idefactory insights` SHALL report the share of reviewed attempts with `proportionality` equal to `excessive` (among attempts that recorded a `proportionality` verdict), along with counts by `proportionality` (`fine`, `excessive`, `insufficient`) and `outcome` (`met`, `partly`, `not met`), in both text and JSON output. Older attempts without `outcome` or `proportionality` fields SHALL NOT fail the report or be counted in the proportionality-share denominator.

#### Scenario: Excessive proportionality share is reported
- **WHEN** the project holds four reviewed attempts with `proportionality` verdicts `excessive`, `fine`, `fine`, and `insufficient`
- **THEN** `idefactory insights` reports an excessive-proportionality share of 1 of 4 (25%) in both text and JSON output
- **AND** it reports the counts for `fine`, `excessive`, and `insufficient`

#### Scenario: Older attempts without proportionality verdicts
- **WHEN** the project holds older reviewed attempts that have no `proportionality` or `outcome` field alongside newer attempts that do
- **THEN** `idefactory insights` computes the excessive-proportionality share over only the attempts that recorded `proportionality`
- **AND** older attempts do not cause errors or count as corrupt
