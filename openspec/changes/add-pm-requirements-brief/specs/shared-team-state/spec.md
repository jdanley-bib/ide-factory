## MODIFIED Requirements

### Requirement: Default roster
The system SHALL record Lead, Product Owner, Analyst, Product Manager, Architect, Engineer, Test Engineer, Security Reviewer, Reviewer, and Scribe in `.factory/team.md`. Scribe SHALL be marked as not implementing product code, and Product Owner, Analyst, and Product Manager SHALL be listed as active. `.factory/routing.md` SHALL route intake / value-brief requests to Product Owner as primary and Lead as supporting, discovery requests to Analyst as primary, Lead as supporting, and Human PO as review, and requirements requests to Product Manager as primary, Lead as supporting, and Human PO as review.

#### Scenario: Default team file
- **WHEN** init finishes with the default preset
- **THEN** `team.md` names all ten roles including Product Owner (`product-owner`), Analyst (`analyst`), and Product Manager (`product-manager`) as `active`
- **AND** Scribe is marked as not implementing product code

#### Scenario: Default routing file
- **WHEN** init finishes with the default preset
- **THEN** `routing.md` includes an intake / value-brief row with Product Owner as primary
- **AND** `routing.md` includes a discovery row with Analyst as primary, Lead as supporting, and Human PO as review
- **AND** `routing.md` includes a requirements row with Product Manager as primary, Lead as supporting, and Human PO as review

### Requirement: Upgrade warns on roster drift without overwriting
`idefactory upgrade` SHALL preserve existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` files (matching Governance Rule 7), and SHALL emit a warning naming any missing roles or differing roster files and encouraging `idefactory init --force-roster`.

#### Scenario: Upgrade in project missing product-owner role
- **WHEN** `idefactory upgrade` runs in a project initialized before `product-owner` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `product-owner` role and suggesting `idefactory init --force-roster`

#### Scenario: Upgrade in project missing analyst role
- **WHEN** `idefactory upgrade` runs in a project initialized before `analyst` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `analyst` role and suggesting `idefactory init --force-roster`

#### Scenario: Upgrade in project missing product-manager role
- **WHEN** `idefactory upgrade` runs in a project initialized before `product-manager` was added
- **THEN** existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` are not overwritten
- **AND** upgrade emits a warning naming the missing `product-manager` role and suggesting `idefactory init --force-roster`
