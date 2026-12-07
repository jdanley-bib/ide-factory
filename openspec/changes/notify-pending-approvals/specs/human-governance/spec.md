## ADDED Requirements

### Requirement: Pending approvals are listed
`idefactory approvals pending` SHALL list what is waiting on a person, in a waiting group and an expiring group. It SHALL write no file and no event, SHALL exit zero when nothing is waiting, and SHALL support `--json` with a `schemaVersion`.

#### Scenario: Waiting approval
- **WHEN** an `approval-missing` stop is open for a work item
- **THEN** the waiting group lists it with the change, task, invariant code, the resolving command, when it was recorded, and its age

#### Scenario: Waiting decision
- **WHEN** another stop with level `human` is open, such as one that needs `resume`
- **THEN** the waiting group lists it the same way

#### Scenario: Resolved stop is not listed
- **WHEN** the approval that a recorded `approval-missing` stop needed has since been issued
- **THEN** the waiting group does not list it

#### Scenario: Agent-level stop is not listed
- **WHEN** an open stop has level `agent` or `independent`
- **THEN** the waiting group does not list it

#### Scenario: Nothing waiting
- **WHEN** no stop is waiting and no approval is expiring
- **THEN** the command exits zero, says nothing is waiting, and writes nothing

### Requirement: Expiring approvals are listed with time left
The expiring group SHALL list each issued approval that is not revoked, not expired, and bound to a work item that is not done, or that is a standing authorization. Each entry SHALL give the approval id, action, approver, issuance, expiry, and the seconds left.

#### Scenario: Active approval
- **WHEN** an unrevoked approval for a not-done work item expires in 90 minutes
- **THEN** the expiring group lists it with about 5400 seconds left

#### Scenario: Expired, revoked, or finished
- **WHEN** an approval is expired, is revoked, or is bound to a done work item
- **THEN** the expiring group does not list it

### Requirement: Notifier hooks are optional and configured in the project
`.factory/config.json` MAY hold a `notify` object with at most 8 `hooks`, each with a unique `id` and a `kind` of `command` or `webhook`, an optional `on` list drawn from `blocked` and `reminder`, and optional `reminderWindowMinutes` (5 to 1440, default 120) and `timeoutSeconds` (1 to 60, default 5). A `command` hook SHALL hold a non-empty `argv` array. A `webhook` hook SHALL name an environment variable in `urlEnv` and SHALL NOT hold a URL.

#### Scenario: No notify setting
- **WHEN** `.factory/config.json` has no `notify` object
- **THEN** no hook is read or run, no notification event is written, and every command behaves as it did before

#### Scenario: Valid hooks
- **WHEN** `notify.hooks` holds one `command` hook and one `webhook` hook with distinct ids
- **THEN** `doctor` passes the setting

#### Scenario: Invalid hook
- **WHEN** a hook has an unknown kind, an `argv` that is not a non-empty array of strings, a literal `url`, a duplicate id, or an `on` value outside `blocked` and `reminder`
- **THEN** `doctor` exits non-zero and names the hook and the problem

### Requirement: A recorded human-level stop runs the hooks once
When a stop with level `human` is recorded as a new `blocked.recorded` event, each hook that listens for `blocked` SHALL run once with the work item, the invariant code, and the command that resolves the stop. A stop that repeats an identical open stop SHALL NOT run a hook again.

#### Scenario: Approval stop runs the hook
- **WHEN** `run` stops on `approval-missing` and a command hook is configured
- **THEN** the hook runs once with the change, task, `approval-missing`, and the `record-approval` command

#### Scenario: Repeated stop
- **WHEN** the same stop is reached again while the first is still open
- **THEN** no hook runs a second time

#### Scenario: Agent-level stop
- **WHEN** a stop with level `agent` or `independent` is recorded
- **THEN** no hook runs

#### Scenario: Stop recurs after it was resolved
- **WHEN** a stop is resolved and later recorded again
- **THEN** the hooks run again for the new stop

### Requirement: A reminder fires once before an approval expires
`idefactory approvals pending --notify` SHALL, for each approval in the expiring group that is not a standing authorization and is within `reminderWindowMinutes` of its expiry, run each hook that listens for `reminder` once. It SHALL NOT send a second reminder for the same approval and hook. Without `--notify`, no hook runs.

#### Scenario: Reminder inside the window
- **WHEN** an approval has 60 minutes left, the window is 120, and `approvals pending --notify` runs
- **THEN** each reminder hook runs once with the approval id, action, expiry, and minutes left

#### Scenario: Second run
- **WHEN** `approvals pending --notify` runs again for the same approval
- **THEN** no hook runs for it

#### Scenario: Outside the window
- **WHEN** an approval has 300 minutes left and the window is 120
- **THEN** no reminder fires

#### Scenario: Listing without notify
- **WHEN** `approvals pending` runs without `--notify`
- **THEN** no hook runs and no event is written

### Requirement: Hooks carry codes and ids only
A hook SHALL receive the event name, time, change and task ids, attempt id, invariant code, actor, level, the resolving command text, and for a reminder the approval id, action, expiry, and minutes left. It SHALL NOT receive a note, finding, message, file path, or evidence content. A webhook SHALL be sent over https, or over http only to a loopback host, SHALL NOT follow a redirect, and its URL SHALL come from the named environment variable only.

#### Scenario: Payload content
- **WHEN** a hook runs for a stop whose report carries a free-text message
- **THEN** the payload has the invariant code and no message text

#### Scenario: Non-loopback http
- **WHEN** the environment variable holds an `http` URL for a host that is not loopback
- **THEN** nothing is sent and one `notification.failed` event records the code `url-refused`

#### Scenario: Missing variable
- **WHEN** the named environment variable is unset
- **THEN** nothing is sent and one `notification.failed` event records the code `url-env-missing`

### Requirement: A hook cannot change what the factory does
A hook that fails, times out, or exits non-zero SHALL NOT change the exit code of the command, the recorded stop, the run, or any gate, and SHALL NOT be retried. A hook SHALL NOT be run for any transition other than recording a stop or a reminder.

#### Scenario: Failing command hook
- **WHEN** a command hook exits non-zero while `run` records a stop
- **THEN** `run` prints and exits as it would without the hook
- **AND** one `notification.failed` event records the code `exit-nonzero`

#### Scenario: Slow hook
- **WHEN** a hook runs longer than `timeoutSeconds`
- **THEN** it is stopped and one `notification.failed` event records the code `timeout`

### Requirement: Notification recipes are documented
The README and the factory-governance skill SHALL document a desktop notification recipe for macOS, Linux, and Windows, a Teams webhook recipe that keeps the URL in an environment variable, and the scheduled `approvals pending --notify` command for reminders.

#### Scenario: Recipes present
- **WHEN** the README and the shipped governance skill are read
- **THEN** each names the `notify` setting, a desktop recipe, a Teams recipe, and the scheduled reminder command
