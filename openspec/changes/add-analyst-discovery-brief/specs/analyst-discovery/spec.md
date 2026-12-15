# analyst-discovery Specification

## Purpose

Defines the Analyst (`analyst`) role and the `/factory-discover` workflow that turn a human-provided request into a tagged `discovery-brief.md` — problem evidence, users, assumptions, and open questions — for the Product Owner and PM to build on, with no web research.

## ADDED Requirements

### Requirement: Analyst charter and boundaries
`idefactory init` SHALL install `.factory/agents/analyst/charter.md` and `history.md` from `templates/factory/agents/analyst/`. The charter SHALL define the `discovery-brief.md` structure and state that the role does not implement code, approve scope or its own brief, merge, or deploy.

#### Scenario: Init installs the Analyst charter
- **WHEN** `idefactory init` runs in a new project
- **THEN** `.factory/agents/analyst/charter.md` and `.factory/agents/analyst/history.md` exist
- **AND** the charter specifies the request summary, problem evidence, users, assumptions, and at most 3 open questions with defaults

#### Scenario: Charter states non-implementation and scope boundaries
- **WHEN** `.factory/agents/analyst/charter.md` is read
- **THEN** it states that the Analyst does not implement product code, approve scope or its own brief, merge, or deploy

### Requirement: Discovery produces a structured brief
The `factory-discover` skill SHALL produce `openspec/changes/<change>/discovery-brief.md` from a tracker item or prose request. The written brief SHALL contain a request summary, problem evidence, users, assumptions, and at most 3 open questions, each with a proposed default.

#### Scenario: Discover from a one-line request with filled product files
- **WHEN** `/factory-discover` runs on a one-line request and filled `.factory/product/` files
- **THEN** `discovery-brief.md` exists with a request summary, problem evidence, users, assumptions, and at most 3 open questions with defaults
- **AND** each claim in the brief is tagged

#### Scenario: No change folder exists yet
- **WHEN** `/factory-discover` runs on a request with no `openspec/changes/<change>/` folder
- **THEN** the skill derives a kebab-case change id, states it clearly, and writes `openspec/changes/<change>/discovery-brief.md`

### Requirement: Every claim is tagged evidenced or ASSUMPTION
The `factory-discover` skill SHALL tag every claim in `discovery-brief.md` as evidenced (source cited) or `ASSUMPTION`. A claim with no supporting source in the tracker item, its comments, or filled `.factory/product/` files SHALL be marked `ASSUMPTION`.

#### Scenario: Evidenced claim cites its source
- **WHEN** a claim in the brief is supported by the tracker item or a filled `.factory/product/` file
- **THEN** the claim is tagged evidenced and cites that source

#### Scenario: Unsupported claim is an assumption
- **WHEN** no source supports a claim in the brief
- **THEN** the claim is marked `ASSUMPTION`

#### Scenario: Unfilled templates are not evidence
- **WHEN** a `.factory/product/` file still carries the unfilled template marker
- **THEN** claims drawn only from that file are not tagged evidenced

### Requirement: Human-provided sources only, no network
The Analyst charter and `factory-discover` skill SHALL limit inputs to the tracker item, its comments, filled `.factory/product/` files, and the human's facilitation answers. They SHALL prohibit web and market research and network calls, and the CLI SHALL NOT launch a model for discovery.

#### Scenario: No network calls
- **WHEN** the Analyst role is configured and `.factory/agents/analyst/charter.md` and the `factory-discover` skill are read
- **THEN** they limit the role to human-provided sources and prohibit network calls and web or market research
- **AND** neither instructs the CLI to launch a model process

### Requirement: Facilitation mode for thin input
When the request and filled `.factory/product/` files do not supply problem evidence or users, the `factory-discover` skill SHALL ask the human questions one at a time, at most 3 questions in total, each with a proposed default, and SHALL record each answer or applied default in the brief.

#### Scenario: Thin input asks one question at a time
- **WHEN** `/factory-discover` runs on a one-line request with no filled product files
- **THEN** the skill asks the human one question at a time before drafting, instead of inventing problem evidence or users

#### Scenario: Questions are capped with defaults
- **WHEN** facilitation mode runs
- **THEN** at most 3 open questions are asked, each stated with a proposed default
- **AND** an unanswered question's default is recorded in the brief tagged `ASSUMPTION`

### Requirement: Discovery does not approve or implement
The `factory-discover` skill SHALL present `discovery-brief.md` as a draft for the human, Product Owner, and PM to build on. It SHALL NOT approve its own brief or any scope, edit project code, start implementation or `idefactory run`, merge, or deploy.

#### Scenario: Drafted brief waits for human and PO use
- **WHEN** `/factory-discover` finishes writing `discovery-brief.md`
- **THEN** the brief is presented as a draft and no scope is approved
- **AND** no product code is edited and no `idefactory run` is started

### Requirement: Personas reflect the Analyst role
`.factory/product/personas.md` SHALL document the Analyst role and the boundary between the human providing the request, comments, and facilitation answers and the Analyst agent, which drafts `discovery-brief.md` from that material without approving scope.

#### Scenario: Personas file documents the Analyst boundary
- **WHEN** `.factory/product/personas.md` is read
- **THEN** it describes the human's part in discovery (providing material and answers) and the Analyst agent's drafting role
