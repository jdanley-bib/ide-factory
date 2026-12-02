# Spec Delta

## ADDED Requirements

### Requirement: Reflection events carry codes and counts only
A finding that becomes `warranted` SHALL append one `reflection.warranted` event, and a submission SHALL append one `reflection.submitted` event. Each SHALL name the fingerprint, the detector id, and the invariant code or command name when present; a submission event SHALL also name the issue number and whether it created an issue or a comment. Neither SHALL carry the body, a project name, a path, or any text.

#### Scenario: Warranted event
- **WHEN** `reflect run` sets a finding to `warranted`
- **THEN** the log gains one `reflection.warranted` event naming the fingerprint and detector
- **AND** the event omits any text field

#### Scenario: Submitted event
- **WHEN** `submit` creates an issue
- **THEN** the log gains one `reflection.submitted` event naming the fingerprint and the issue number
- **AND** the event omits the body
