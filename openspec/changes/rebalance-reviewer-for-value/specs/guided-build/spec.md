## ADDED Requirements

### Requirement: Reviewer acceptance records outcome and proportionality
Moving an attempt from `awaiting-review` to `accepted` SHALL require both `outcome` (one of `met`, `partly`, `not met`) and `proportionality` (one of `fine`, `excessive`, `insufficient`) in the transition evidence. Both values SHALL be persisted on `attempt.evidence.review`. A rejection or security-stage transition MAY include `outcome` and `proportionality`, and when supplied they SHALL be validated against the same closed sets and stored on the corresponding review record.

#### Scenario: Reviewer accepts with outcome and proportionality
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` with a distinct `reviewerId`, `outcome` of `met`, and `proportionality` of `fine`
- **THEN** the attempt moves to `accepted`
- **AND** `attempt.evidence.review.outcome` is `met` and `attempt.evidence.review.proportionality` is `fine`

#### Scenario: Acceptance without outcome is refused
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` without `outcome`
- **THEN** the command exits with an error naming `outcome` and its allowed values (`met`, `partly`, `not met`)
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Acceptance without proportionality is refused
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` without `proportionality`
- **THEN** the command exits with an error naming `proportionality` and its allowed values (`fine`, `excessive`, `insufficient`)
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Invalid outcome or proportionality value is refused
- **WHEN** a transition supplies `outcome` of `partial` or `proportionality` of `high`
- **THEN** the command exits with an error naming the invalid field and allowed values
- **AND** the attempt file is byte-for-byte unchanged

## MODIFIED Requirements

### Requirement: Transition evidence keys and shapes
`idefactory attempt transition` SHALL accept only the evidence keys `reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `outcome`, `proportionality`, `notes`, `findings`, `changedFiles`, and `baseRev`. Any other key, or a supported key with a value of the wrong type or outside its allowed enum, SHALL fail before the attempt changes and name the key or value. A `verdict` that conflicts with the transition SHALL be refused.

#### Scenario: Nested review shape is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with evidence that nests the notes under a `review` key
- **THEN** the command exits with an error that names `review` and points to the top-level `notes` key
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Documented top-level notes are stored
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId`, `verdict` of `REJECT`, and top-level `notes` containing review findings
- **THEN** the attempt moves to `rejected`
- **AND** its stored `evidence.review.notes` equals those findings

#### Scenario: Misspelled key is refused
- **WHEN** a transition is given evidence with a key such as `note` that the command does not support
- **THEN** the command exits with an error that names `note`
- **AND** the attempt is not changed

#### Scenario: Wrong value type is refused
- **WHEN** `notes` is an object, `changedFiles` is not an array of strings, or `outcome` is not one of `met`, `partly`, `not met`
- **THEN** the command exits with an error that names that key
- **AND** the attempt is not changed

#### Scenario: Conflicting verdict is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with a `verdict` of `ACCEPT`
- **THEN** the transition is refused with an error that names the conflicting verdict
- **AND** the attempt is not changed

#### Scenario: Rejection without a verdict is accepted
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId` and `notes` and no `verdict`
- **THEN** the attempt moves to `rejected` with the notes stored

### Requirement: Reviewer intent commands record verdicts without JSON
The CLI SHALL provide `idefactory attempt accept` and `idefactory attempt reject` with `--by <id>`, `--note <text>`, `--outcome <met|partly|not met>`, and `--proportionality <fine|excessive|insufficient>` so reviewers record verdicts without JSON. In `security-checking`, they SHALL set `securityReviewerId` (`--outcome` and `--proportionality` optional). In `awaiting-review`, `attempt accept` SHALL require `--outcome` and `--proportionality` and move to `accepted` when `outcome` is not `not met`.

#### Scenario: Reviewer accepts without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --outcome met --proportionality fine --note "Slice outcome verified"`
- **THEN** the attempt moves to `accepted` with `reviewerId` `reviewer-1`, `outcome` `met`, `proportionality` `fine`, and the stored review note

#### Scenario: Reviewer rejects without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt reject <attemptId> --by reviewer-1 --outcome "not met" --proportionality excessive --note "Does not satisfy slice outcome"`
- **THEN** the attempt moves to `rejected` with `reviewerId` `reviewer-1`, `outcome` `not met`, `proportionality` `excessive`, and the stored review note
- **AND** corrective-attempt and lockout rules apply identically to `attempt transition`

#### Scenario: Security reviewer approves security stage
- **WHEN** an attempt is in `security-checking` with passing security checks and a distinct reviewer runs `idefactory attempt accept <attemptId> --by sec-1`
- **THEN** the attempt moves to `awaiting-review` with `evidence.securityReview.reviewerId` set to `sec-1` and verdict `ACCEPT`

### Requirement: Charters match the review guidance
The engineer, reviewer, and security-reviewer charters that init writes for a new project, plus the shipped `factory-review` skill, SHALL match the build and review guidance: the engineer satisfies scenarios with validating tests; the reviewer checks the diff against the slice outcome, brief non-goals, scenarios, and tier-proportional verification and records `outcome` and `proportionality`; and the security reviewer checks security scope against the slice outcome, brief non-goals, and tier.

#### Scenario: New project charters
- **WHEN** init runs in a directory with no `.factory/`
- **THEN** the engineer charter tells the engineer to satisfy the scenarios and add validating tests
- **AND** the reviewer charter tells the reviewer to check the diff against the slice outcome, brief non-goals, scenarios, and tier proportionality, and to record `outcome` and `proportionality` verdicts
- **AND** the security-reviewer charter instructs checking security scope against the slice outcome, brief non-goals, and tier
- **AND** the shipped `factory-review` skill matches the reviewer charter
