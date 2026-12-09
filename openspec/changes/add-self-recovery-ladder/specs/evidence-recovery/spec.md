## ADDED Requirements

### Requirement: Recovery rung markers preserve attempt evidence
Recording a self-recovery rung attempt SHALL persist the rung marker without modifying any stored red, verification, or review evidence on the attempt.

#### Scenario: Recording a rung leaves evidence untouched
- **WHEN** a self-recovery rung marker is recorded for a stuck attempt
- **THEN** every stored red, verification, and review record on the attempt remains byte-for-byte unchanged
