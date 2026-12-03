# Spec Delta

## ADDED Requirements

### Requirement: Abandon events carry ids only
An applied attempt abandon SHALL append one `attempt.abandoned` event naming the change, task, attempt id, previous state, and the identity that abandoned it. The event SHALL NOT include the reason text or evidence contents, and a refused abandon SHALL append no event.

#### Scenario: Abandon event content
- **WHEN** an attempt is abandoned with a reason
- **THEN** the log gains one `attempt.abandoned` event with the change, task, attempt id, previous state, and identity
- **AND** the event omits the reason text

#### Scenario: Refused abandon
- **WHEN** `attempt abandon` is refused for any reason
- **THEN** no `attempt.abandoned` event is appended

#### Scenario: Event records its authority gate
- **WHEN** an `attempt.abandoned` event is read for its authority decision
- **THEN** it maps to the `abandon-attempt` gate
