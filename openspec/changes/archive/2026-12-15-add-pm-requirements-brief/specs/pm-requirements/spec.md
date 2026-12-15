# pm-requirements Specification

## Purpose

Defines the Product Manager (`product-manager`) role and the `/factory-requirements` workflow that turn a discovery brief into a short `requirements.md` — goals, one outcome metric, functional and non-functional requirements with stable ids, and compliance constraints — for the Product Owner to slice and the Architect to design from.

## ADDED Requirements

### Requirement: Product Manager charter and boundaries
`idefactory init` SHALL install `.factory/agents/product-manager/charter.md` and `history.md` from `templates/factory/agents/product-manager/`. The charter SHALL define the `requirements.md` structure and state that the role does not score or slice, design architecture, implement code, approve scope or its own brief, merge, or deploy.

#### Scenario: Init installs the Product Manager charter
- **WHEN** `idefactory init` runs in a new project
- **THEN** `.factory/agents/product-manager/charter.md` and `.factory/agents/product-manager/history.md` exist
- **AND** the charter specifies goals, an outcome metric with baseline and target, functional and non-functional requirements, regulatory and privacy constraints, and non-goals

#### Scenario: Charter states role boundaries
- **WHEN** `.factory/agents/product-manager/charter.md` is read
- **THEN** it states that the Product Manager does not score or slice work, design architecture, implement product code, approve scope or its own brief, merge, or deploy

### Requirement: Requirements produces a structured brief
The `factory-requirements` skill SHALL produce `openspec/changes/<change>/requirements.md`. The written brief SHALL contain goals, one outcome metric with baseline and target, functional requirements, non-functional requirements, regulatory and privacy constraints, and non-goals.

#### Scenario: Requirements after discovery
- **WHEN** `/factory-requirements` runs after discovery produced `discovery-brief.md` for the change
- **THEN** `requirements.md` exists with goals, an outcome metric with baseline and target, functional and non-functional requirements, regulatory and privacy constraints, and non-goals

#### Scenario: No change folder exists yet
- **WHEN** `/factory-requirements` runs on a request with no `openspec/changes/<change>/` folder
- **THEN** the skill derives a kebab-case change id, states it clearly, and writes `openspec/changes/<change>/requirements.md`

### Requirement: Requirements carry stable ids
Every functional requirement in `requirements.md` SHALL carry a stable `REQ-<nnn>` id and every non-functional requirement SHALL carry a stable `NFR-<nnn>` id, assigned in document order. OpenSpec scenarios cite requirements by these ids.

#### Scenario: Every requirement is identified
- **WHEN** `requirements.md` is read
- **THEN** each functional requirement carries a `REQ-` id and each non-functional requirement carries an `NFR-` id

#### Scenario: Scenario cites a requirement id
- **WHEN** a delta-spec scenario cites a requirement
- **THEN** it names the requirement's `REQ-` or `NFR-` id from `requirements.md`

### Requirement: Discovery brief comes first
When `discovery-brief.md` exists for the change, the `factory-requirements` skill SHALL read it as the primary input. When no discovery brief exists, the skill SHALL ask the human for one or for confirmation to proceed without it, and SHALL record the choice in `requirements.md`.

#### Scenario: Discovery present
- **WHEN** `/factory-requirements` runs and `openspec/changes/<change>/discovery-brief.md` exists
- **THEN** the skill drafts `requirements.md` from the discovery brief

#### Scenario: No discovery brief exists
- **WHEN** `/factory-requirements` runs and no discovery brief exists for the change
- **THEN** the skill asks the human for a discovery brief or for confirmation to proceed, and records the answer or confirmation in `requirements.md`

### Requirement: Human-provided sources only, no network
The Product Manager charter and `factory-requirements` skill SHALL limit inputs to the discovery brief, the tracker item and its comments, filled `.factory/product/` files, and the human's answers. They SHALL prohibit web and market research and network calls, and the CLI SHALL NOT launch a model for requirements drafting.

#### Scenario: No network calls
- **WHEN** the Product Manager role is configured and `.factory/agents/product-manager/charter.md` and the `factory-requirements` skill are read
- **THEN** they limit the role to human-provided sources and prohibit network calls and web or market research
- **AND** neither instructs the CLI to launch a model process

### Requirement: sync-tasks warns on unknown requirement ids
When a change folder contains `requirements.md`, `sync-tasks` SHALL collect its `REQ-`/`NFR-` ids, scan the change's delta-spec scenarios for cited ids, and warn for each cited id the brief does not define. The warning SHALL NOT block sync, work-item creation, or a run. When no `requirements.md` exists, `sync-tasks` SHALL NOT emit this warning.

#### Scenario: Scenario cites a known id
- **WHEN** a scenario cites `REQ-001` and `requirements.md` defines `REQ-001`
- **THEN** `sync-tasks` succeeds with no unknown-requirement warning for that citation

#### Scenario: Scenario cites an unknown id
- **WHEN** a scenario cites `REQ-099` and `requirements.md` defines no `REQ-099`
- **THEN** `sync-tasks` warns naming `REQ-099` and the citing scenario
- **AND** sync still succeeds and creates work items as it would without the warning

#### Scenario: No requirements brief
- **WHEN** `sync-tasks` runs for a change with no `requirements.md`
- **THEN** it emits no unknown-requirement warning

### Requirement: PM drafts only; PO slices, Architect designs
The `factory-requirements` skill SHALL present `requirements.md` as a draft for the human, Product Owner, and Architect. It SHALL NOT approve its own brief or any scope, score or slice work, design architecture, edit project code, start implementation or `idefactory run`, merge, or deploy.

#### Scenario: Drafted brief waits for human, PO, and Architect use
- **WHEN** `/factory-requirements` finishes writing `requirements.md`
- **THEN** the brief is presented as a draft and no scope is approved
- **AND** no work is scored or sliced, no architecture is designed, and no product code is edited

### Requirement: Personas reflect the Product Manager role
`.factory/product/personas.md` SHALL document the Product Manager role and the boundary between the human who approves requirements and the Product Manager agent, which drafts `requirements.md` from the discovery brief without scoring, slicing, or approving scope.

#### Scenario: Personas file documents the PM boundary
- **WHEN** `.factory/product/personas.md` is read
- **THEN** it describes the human's approval role and the Product Manager agent's drafting role, distinct from the Product Owner's slicing and the Architect's design work
