## MODIFIED Requirements

### Requirement: Human authorization
Reuse and waive SHALL require a non-empty approver and reason. The approver SHALL differ from the target attempt's implementer. When governance policy version is 2, the approver SHALL equal a verified principal subject, and the record SHALL store that principal. When the check fails, the command SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Approver is the implementer
- **WHEN** the approver equals the target attempt's implementer identifier
- **THEN** the command fails and records no exception

#### Scenario: Policy version 2 without a verified principal
- **WHEN** policy version is 2 and no verified principal confirms the approver
- **THEN** the command fails and records no exception
