## MODIFIED Requirements

### Requirement: Preflight has no effects
The preflight SHALL NOT change operational state, post any comment, or record any verdict, approval, or reviewer identity. A successful preflight SHALL NOT write any file or append any event. A non-zero preflight in an initialized project SHALL append only its classified `command.error` event.

#### Scenario: Nothing is written
- **WHEN** the preflight succeeds
- **THEN** the files under `.factory`, including the attempt, are byte for byte unchanged
- **AND** no control event is appended

#### Scenario: Passing preflight records nothing
- **WHEN** the preflight reports `ok` true for a rejection
- **THEN** the attempt still has no review verdict and no reviewer identity from it

#### Scenario: Refused preflight
- **WHEN** the preflight exits non-zero in an initialized project
- **THEN** operational state including the attempt is unchanged
- **AND** the only appended event is its classified `command.error`
