## ADDED Requirements

### Requirement: Recording evidence does not need a commit per step
Recording a passing check, a red record, or an acceptance bound to the current revision SHALL NOT require a commit of factory run state. Every required check recorded at one source revision SHALL be accepted without an intermediate commit, and `complete` SHALL still refuse when any required check has no record bound to the current HEAD.

#### Scenario: Two checks on one revision
- **WHEN** two required checks pass at the same HEAD
- **AND** the only uncommitted paths are under `.factory/attempts/` and `.factory/work/`
- **THEN** both results are recorded against that HEAD
- **AND** no commit is created between them

#### Scenario: Missing check still blocks complete
- **WHEN** one required check has no record bound to the current HEAD
- **THEN** `complete` refuses
- **AND** the refusal names the missing check
