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

## ADDED Requirements

### Requirement: Upgrade warns on roster drift without overwriting
`idefactory upgrade` SHALL preserve existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` files (matching Governance Rule 7), and SHALL emit a warning naming any missing roles or differing roster files and encouraging `idefactory init --force-roster`.

#### Scenario: Upgrade in project missing product-owner role
- **WHEN** `idefactory upgrade` runs in a project initialized before `product-owner` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `product-owner` role and suggesting `idefactory init --force-roster`
