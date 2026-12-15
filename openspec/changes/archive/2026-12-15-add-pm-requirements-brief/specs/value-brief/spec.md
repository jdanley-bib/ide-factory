## MODIFIED Requirements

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
