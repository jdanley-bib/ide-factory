# value-brief Specification

## Purpose
Defines the `/factory-intake` workflow and the `value-brief.md` artifact (problem with evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 slices, and at most 3 open questions with defaults).

## Requirements

### Requirement: Intake produces a structured value brief
The `factory-intake` skill SHALL produce `openspec/changes/<change>/value-brief.md` from a tracker item or prose request. The written `value-brief.md` SHALL contain:
- a problem with cited evidence or `ASSUMPTION` flags,
- one outcome metric with baseline and target,
- explicit non-goals,
- 1 to 5 vertical slices, and
- at most 3 open questions with proposed defaults.

With a `requirements.md`, the brief SHALL link relied-on requirement ids and reuse its outcome metric, baseline, and target.

#### Scenario: Intake from a prose request or tracker item
- **WHEN** `/factory-intake` runs on a tracker item or a prose request
- **THEN** `openspec/changes/<change>/value-brief.md` is written with a problem statement, one outcome metric with baseline and target, non-goals, 1 to 5 slices, and at most 3 open questions with defaults

#### Scenario: Product context informs intake
- **WHEN** `.factory/product/` files are filled and `/factory-intake` runs
- **THEN** the skill reads `.factory/product/` context to ground the problem statement, personas, and constraints

#### Scenario: Requirements brief informs intake
- **WHEN** `/factory-intake` runs for a change that has a `requirements.md` with requirement ids and an outcome metric
- **THEN** the value brief links the ids it relies on
- **AND** the value brief's outcome metric, baseline, and target match those in `requirements.md`

### Requirement: Unevidenced claims are marked as assumptions
When a claim in `value-brief.md` lacks direct evidence from the repository, tracker item, or `.factory/product/` files, the `factory-intake` skill SHALL mark that claim with `ASSUMPTION`.

#### Scenario: Unevidenced claim in a value brief
- **WHEN** `/factory-intake` drafts a brief containing a claim that is not backed by observed evidence
- **THEN** that claim is explicitly marked `ASSUMPTION`

### Requirement: Intake does not approve or expand scope
The `factory-intake` skill SHALL mark the drafted `value-brief.md` as awaiting human approval, SHALL NOT approve the brief itself, SHALL NOT edit project code, and SHALL NOT start implementation or `idefactory run`.

#### Scenario: Drafted brief waits for human approval
- **WHEN** `/factory-intake` finishes writing `value-brief.md`
- **THEN** the brief is presented as a draft awaiting human approval
- **AND** no product code is edited and no `idefactory run` is started
