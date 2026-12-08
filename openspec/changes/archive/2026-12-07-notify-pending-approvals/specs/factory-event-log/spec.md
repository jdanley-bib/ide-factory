## ADDED Requirements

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
