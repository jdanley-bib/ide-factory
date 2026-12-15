## ADDED Requirements

### Requirement: Outcome verdict gate on acceptance
When an attempt transitions from `awaiting-review` to `accepted` and the supplied `outcome` verdict is `not met`, the factory SHALL refuse the transition before mutating the attempt and SHALL exit with an error stating that an attempt with `outcome` `not met` cannot be accepted.

#### Scenario: Outcome not met blocks acceptance via transition
- **WHEN** a reviewer runs `idefactory attempt transition <attemptId> accepted` with `outcome` of `not met` and `proportionality` of `fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome not met blocks acceptance via intent command
- **WHEN** a reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --outcome "not met" --proportionality fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome met or partly allows acceptance
- **WHEN** a reviewer accepts an attempt in `awaiting-review` with `outcome` of `met` or `partly` and a valid `proportionality` value
- **THEN** the outcome gate does not refuse the transition
