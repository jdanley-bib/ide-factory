# Spec Delta

## ADDED Requirements

### Requirement: Abandoned attempts are terminal
The insights report SHALL treat an `abandoned` attempt as terminal and SHALL count it under `attempts.abandoned`, not under `attempts.open`. An abandoned attempt SHALL count in `attempts.total`, and SHALL NOT count as a review rejection or as reviewed unless it holds a stored verdict.

#### Scenario: Abandoned is not open
- **WHEN** the records hold one finalized, one rejected, and one abandoned attempt
- **THEN** `attempts.total` is 3 and `attempts.abandoned` is 1
- **AND** `attempts.open` is 0

#### Scenario: Abandoned is not a rejection
- **WHEN** an attempt is abandoned without a stored `REJECT` verdict
- **THEN** it is not counted in the review rejection share

#### Scenario: Stored rejection still counts
- **WHEN** an attempt holds a security-review `REJECT` and is then abandoned
- **THEN** it still counts as a review rejection
