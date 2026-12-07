## ADDED Requirements

### Requirement: Approvals help
`idefactory help approvals pending` SHALL state that the command lists waiting stops and expiring approvals, that it writes nothing unless `--notify` is given, what `--notify` sends and that it sends once per approval and hook, and the `notify` settings. The global usage text SHALL NOT change.

#### Scenario: Help content
- **WHEN** the user runs `idefactory help approvals pending`
- **THEN** the output names `--json`, `--notify`, `reminderWindowMinutes`, `timeoutSeconds`, `urlEnv`, and the once-only rule

#### Scenario: Group help
- **WHEN** the user runs `idefactory help approvals`
- **THEN** the output lists `pending` with a one-line summary

#### Scenario: Global text unchanged
- **WHEN** the user runs `idefactory help`
- **THEN** the output is the existing global usage text
