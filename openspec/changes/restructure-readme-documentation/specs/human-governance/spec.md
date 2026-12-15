# Spec Delta

## MODIFIED Requirements

### Requirement: Documented approve example names principal flags

The approve example in the living documentation SHALL include `--principal-provider` and `--principal-subject`.

#### Scenario: README example names the flags

- **WHEN** the gates documentation is read
- **THEN** its approve command example includes `--principal-provider`
- **AND** its approve command example includes `--principal-subject`

### Requirement: Action lists agree

The governance rule text, the gates documentation, the governance skill, command help, and the approve error message SHALL each list exactly the actions in the action table, and a test SHALL fail when any of them differs.

#### Scenario: A new action is added to the table only

- **WHEN** an action is added to the table and one text is not updated
- **THEN** the consistency test fails naming that text

### Requirement: Notification recipes are documented

The living documentation and the factory-governance skill SHALL document a desktop notification recipe for macOS, Linux, and Windows, a Teams webhook recipe that keeps the URL in an environment variable, and the scheduled `approvals pending --notify` command for reminders.

#### Scenario: Recipes present

- **WHEN** the gates documentation and the shipped governance skill are read
- **THEN** each names the `notify` setting, a desktop recipe, a Teams recipe, and the scheduled reminder command
