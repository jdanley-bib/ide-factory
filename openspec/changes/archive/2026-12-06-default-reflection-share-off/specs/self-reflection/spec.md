# Spec Delta

## ADDED Requirements

### Requirement: Show reflection issue content before publication authorization
Before a warranted reflection is authorized for publication, the system SHALL print the exact issue title and body that would be sent to GitHub. The displayed content SHALL match the payload used by submission.

#### Scenario: Publish authorization shows issue content
- **WHEN** publication authorization is requested for a warranted reflection
- **THEN** the exact issue title and body are printed before the authorization result
- **AND** the displayed title and body match the values that submission would send to GitHub

#### Scenario: Undecided consent sends nothing
- **WHEN** a warranted reflection is submitted while sharing is undecided
- **THEN** its exact issue title and body are displayed before the refusal
- **AND** no issue is sent and the finding remains warranted
