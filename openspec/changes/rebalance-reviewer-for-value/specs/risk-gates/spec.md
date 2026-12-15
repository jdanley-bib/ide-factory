## ADDED Requirements

### Requirement: Outcome verdict gate on acceptance
When an attempt transitions from `awaiting-review` to `accepted`, the factory SHALL refuse the transition before mutating the attempt if `outcome` is `not met` (stating that an attempt with `outcome` `not met` cannot be accepted) or if `outcome` is `partly` without non-empty `notes` (stating that `outcome` `partly` requires `notes`).

#### Scenario: Outcome not met blocks acceptance via transition
- **WHEN** a reviewer runs `idefactory attempt transition <attemptId> accepted` with `outcome` of `not met` and `proportionality` of `fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome not met blocks acceptance via intent command
- **WHEN** a reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --outcome "not met" --proportionality fine`
- **THEN** the command exits non-zero stating that an attempt with `outcome` `not met` cannot be accepted
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome partly without notes blocks acceptance
- **WHEN** a reviewer accepts an attempt in `awaiting-review` with `outcome` of `partly`, `proportionality` of `fine`, and empty or omitted `notes`
- **THEN** the command exits non-zero stating that `outcome` `partly` requires non-empty `notes`
- **AND** the attempt remains in `awaiting-review` unchanged

#### Scenario: Outcome met or partly with notes allows acceptance
- **WHEN** a reviewer accepts an attempt in `awaiting-review` with `outcome` of `met` (with or without `notes`) or `outcome` of `partly` with non-empty `notes`, and a valid `proportionality` value
- **THEN** the outcome gate does not refuse the transition
