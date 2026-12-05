## MODIFIED Requirements

### Requirement: Unmapped check kind
Doctor SHALL name every profile check kind with no `checks.json` entry. That SHALL be a warning unless an open work item requires the kind, in which case it SHALL be an error that names the item, the kind, and the `checks add` command that registers it. An advisory kind SHALL only be a warning.

#### Scenario: Unmapped check kind
- **WHEN** a profile requires a check kind that `checks.json` does not map and no open work item requires it
- **THEN** doctor names that kind
- **AND** the exit code remains zero when the install is otherwise healthy

#### Scenario: Open item needs the kind
- **WHEN** an open work item requires a check kind that `checks.json` does not map
- **THEN** doctor reports an error that names the item, the kind, and the `checks add` command
- **AND** the exit code is non-zero

#### Scenario: Advisory kind
- **WHEN** an open work item has only an inferred check with no registered command
- **THEN** doctor names the kind as a warning
- **AND** the exit code remains zero when the install is otherwise healthy
