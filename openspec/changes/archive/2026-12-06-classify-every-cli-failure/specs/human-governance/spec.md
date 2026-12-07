## MODIFIED Requirements

### Requirement: Verified approval principal
When governance policy version is 2, the file SHALL also contain a verified principal and the approver SHALL equal that principal's subject. Without a confirmed principal, policy version 2 SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Policy version 2 requires a verified principal
- **WHEN** policy version is 2 and approve runs with every scope field but no confirmed principal
- **THEN** no approval file is written
- **AND** `decisions.md` gains no entry

#### Scenario: Confirmed principal is stored
- **WHEN** policy version is 2 and the configured verifier confirms the principal
- **THEN** the approval file contains that provider, subject, issuer, and verifiedAt
- **AND** the approver equals the subject
