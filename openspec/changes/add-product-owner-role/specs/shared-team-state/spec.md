## MODIFIED Requirements

### Requirement: Default roster
The system SHALL record Lead, Product Owner, Architect, Engineer, Test Engineer, Security Reviewer, Reviewer, and Scribe in `.factory/team.md`. Scribe SHALL be marked as not implementing product code, and Product Owner SHALL be marked as drafting value briefs and not implementing product code or approving its own brief. `.factory/routing.md` SHALL route intake / value-brief requests to Product Owner as primary and Lead as supporting.

#### Scenario: Default team file
- **WHEN** init finishes with the default preset
- **THEN** `team.md` names all eight roles including Product Owner (`product-owner`)
- **AND** Scribe is marked as not implementing product code
- **AND** Product Owner is marked as not implementing product code or approving its own brief

#### Scenario: Default routing file
- **WHEN** init finishes with the default preset
- **THEN** `routing.md` includes an intake / value-brief row with Product Owner as primary
