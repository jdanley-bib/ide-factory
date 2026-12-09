## ADDED Requirements

### Requirement: Governance baseline rule 1 permits PO-drafted briefs
Rule 1 of `templates/factory/governance.md` and `.factory/governance.md` SHALL state that the human owns product scope and approves OpenSpec changes, while the Product Owner role may draft `value-brief.md` and propose slices inside the human's request (marking unevidenced claims `ASSUMPTION`) and may not approve its own brief, expand scope silently, merge, or deploy. A test SHALL fail if the template omits these boundaries.

#### Scenario: Rule 1 in initialized project
- **WHEN** a project is initialized from the shipped template
- **THEN** rule 1 of `.factory/governance.md` states that the human owns product scope, that the Product Owner role may draft a value brief and propose scope inside the human's request, and that it may not approve its own brief, expand scope silently, merge, or deploy

#### Scenario: Template omits PO self-approval prohibition
- **WHEN** the template's rule 1 does not prohibit the Product Owner role from approving its own brief
- **THEN** the governance baseline test fails
