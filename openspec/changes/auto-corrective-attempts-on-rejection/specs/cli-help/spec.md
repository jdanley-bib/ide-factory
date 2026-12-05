## ADDED Requirements

### Requirement: Findings help
Help for `attempt transition` SHALL describe the `findings` evidence key: that it is accepted only for `rejected`, its record fields and the allowed severities, and that a clean rejection below the cap opens the next attempt without a lockout while the capping rejection and integrity violations write one. The `--json` help document SHALL list `findings` with its type.

#### Scenario: Findings in help
- **WHEN** the user reads help for `attempt transition`
- **THEN** it names `findings`, the fields `id`, `location`, `severity`, `evidence`, and `requiredChange`, and the severities `blocker`, `major`, and `minor`

#### Scenario: Consequences in help
- **WHEN** the user reads help for `attempt transition`
- **THEN** it says a clean rejection below the cap opens the next attempt
- **AND** it says the capping rejection writes a lockout
