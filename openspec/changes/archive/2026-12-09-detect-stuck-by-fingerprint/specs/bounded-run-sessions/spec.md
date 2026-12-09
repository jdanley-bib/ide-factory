## ADDED Requirements

### Requirement: Step fingerprint history
The run session SHALL persist recent step fingerprints per work item in schema version 1 so loop detection survives process re-entry. Sessions created before fingerprint tracking existed SHALL remain valid.

#### Scenario: Fingerprints survive process re-entry
- **WHEN** two processes each record the same failing fingerprint for a work item
- **THEN** a third process sees both prior fingerprints on the session before evaluating the next step

## MODIFIED Requirements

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
