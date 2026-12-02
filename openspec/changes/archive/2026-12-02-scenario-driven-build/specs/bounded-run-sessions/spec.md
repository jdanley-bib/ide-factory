## MODIFIED Requirements

### Requirement: Vacuous-red stops name what they wait for
A `vacuous-red` stop SHALL record the attempt id and the red kinds whose latest red outcome was vacuous. The stop SHALL NOT hold: red is not required, so the next run SHALL reopen the session with resolution `red-not-required`, for a stop recorded before or after this change.

#### Scenario: Method resolves the stop
- **WHEN** a method proposal covering the recorded kind is stored after the vacuous result
- **THEN** the next run reopens the session

#### Scenario: One of two kinds resolved
- **WHEN** two kinds were vacuous and only one has a resolution
- **THEN** the next run reopens the session with resolution `red-not-required`

#### Scenario: Older session without context
- **WHEN** the closed session has no recorded context and nothing is recorded after the stop
- **THEN** the next run reopens the session

#### Scenario: Unresolved vacuous red
- **WHEN** a `vacuous-red` stop has recorded kinds and no method, exception, invalidation, or genuine red
- **THEN** the next run reopens the session with resolution `red-not-required`
- **AND** the run prints an orchestration request for the attempt
