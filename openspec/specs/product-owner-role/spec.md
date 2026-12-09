# product-owner-role Specification

## Purpose
Defines the Product Owner (`product-owner`) role, its charter responsibilities, and its refusal to approve its own value brief, expand scope silently, merge, or deploy.

## Requirements

### Requirement: Product Owner charter and boundaries
`idefactory init` SHALL install `.factory/agents/product-owner/charter.md` and `history.md` from `templates/factory/agents/product-owner/`. The charter SHALL define the `value-brief.md` structure (evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 slices, at most 3 open questions with defaults) and state that the role does not implement code, expand scope silently, merge, or deploy.

#### Scenario: Init installs the Product Owner charter
- **WHEN** `idefactory init` runs in a new project
- **THEN** `.factory/agents/product-owner/charter.md` and `.factory/agents/product-owner/history.md` exist
- **AND** the charter specifies problem statement with evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1 to 5 slices, and at most 3 open questions with defaults

#### Scenario: Charter states non-implementation and scope boundaries
- **WHEN** `.factory/agents/product-owner/charter.md` is read
- **THEN** it states that the Product Owner does not implement product code, does not expand scope silently, and does not merge or deploy

### Requirement: Refusal of self-approval
The Product Owner charter and the `factory-intake` skill SHALL state that the Product Owner role MUST NOT approve its own `value-brief.md` or any OpenSpec change, and SHALL refuse when asked to approve its own brief, directing the session to wait for a human decision.

#### Scenario: PO role is asked to approve its own brief
- **WHEN** the Product Owner role is asked to approve its own `value-brief.md`
- **THEN** the factory guidance instructs the role to refuse and require human approval

### Requirement: Personas reflect the Product Owner role
`.factory/product/personas.md` SHALL document the Product Owner role and the boundary between the human Product Owner (who owns scope and approves briefs and OpenSpec changes) and the Product Owner agent (who drafts `value-brief.md` and proposes slices without self-approving).

#### Scenario: Personas file documents the PO boundary
- **WHEN** `.factory/product/personas.md` is read
- **THEN** it describes both the human Product Owner's approval authority and the Product Owner agent's drafting role
