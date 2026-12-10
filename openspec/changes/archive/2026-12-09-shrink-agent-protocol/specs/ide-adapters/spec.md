# Spec Delta

## ADDED Requirements

### Requirement: Skill and README size budgets are enforced
Each shipped skill template under `templates/skills/*/SKILL.md` and each agent-relevant section of `README.md` (`## How a change gets built`, `## Gates and stops`, and `## Commands`) SHALL have an explicit UTF-8 byte budget enforced by a guidance test. When any skill file or budgeted README section exceeds its budget, the test SHALL fail naming the file or section, its actual byte count, and its budget.

#### Scenario: Skill exceeds its size budget
- **WHEN** a shipped skill file under `templates/skills/*/SKILL.md` exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that skill file, its actual size, and its budget

#### Scenario: Budgeted README section exceeds its size budget
- **WHEN** a budgeted agent-read section of `README.md` exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that section heading, its actual size, and its budget

#### Scenario: All shipped skills and budgeted README sections fit within budget
- **WHEN** the guidance budget test runs on the repository
- **THEN** every shipped skill template and every budgeted README section is at or below its byte budget

## MODIFIED Requirements

### Requirement: Skills pass transition evidence by file
The installed `factory-build` and `factory-run` skills SHALL instruct using the zero-JSON intent commands (`attempt ready`, `attempt handoff`, `attempt accept`, `attempt reject`) first. When `attempt transition` is used directly, they SHALL instruct passing `--evidence-file` outside the project, removing that file afterward, and giving only one of `--evidence` and `--evidence-file`.

#### Scenario: Skills prefer intent commands
- **WHEN** the installed `factory-build` or `factory-run` skill is read
- **THEN** it instructs using `idefactory attempt ready` and `idefactory attempt handoff` for routine implementer transitions

#### Scenario: Skills name the file option
- **WHEN** the installed factory-build or factory-run skill is read
- **THEN** it names `--evidence-file` for direct `attempt transition` calls
- **AND** it names `--evidence` as the inline alternative and says to give only one

#### Scenario: Skills keep the file out of the project
- **WHEN** the installed factory-build or factory-run skill is read
- **THEN** it tells the session to create any direct evidence file in the operating system temporary directory
- **AND** it tells the session to remove the file after the command whether it succeeds or fails

#### Scenario: Every shipped copy
- **WHEN** the factory skills in `templates/skills` and each shipped IDE skill directory are read
- **THEN** each copy carries the same intent-first and evidence-file guidance

### Requirement: One wording across adapters
The routine-steps block and compact stop-rules pointer SHALL be identical in every shipped rule and target skill in `templates` and each installed adapter path. Full stop rules SHALL live once in generated `.factory/stop-rules.md` (source `templates/factory/stop-rules.md`), installed and upgraded as a factory-owned file. A test SHALL fail on any pointer or reference drift.

#### Scenario: One copy differs
- **WHEN** one shipped copy carries a different routine-steps block or stop-rules pointer
- **THEN** the drift test fails naming that file

#### Scenario: Upgrade preserves an edited file
- **WHEN** upgrade runs and an installed adapter file or `.factory/stop-rules.md` was edited
- **THEN** the edited file is preserved and reported

### Requirement: Blocked-state guidance is generated
`scripts/build-guidance.mjs` SHALL generate one canonical stop-rules reference (`templates/factory/stop-rules.md` → `.factory/stop-rules.md`) from the authority and blocked-state tables, and a compact `## Blocked states and authority` pointer in each target rule and skill linking to it. A test SHALL fail when the reference or any pointer differs from the rendered output.

#### Scenario: Block lists the human gates
- **WHEN** the generated `.factory/stop-rules.md` reference is read
- **THEN** it lists each gate the authority table marks `human`
- **AND** it does not list a gate marked `independent` as human-only

#### Scenario: Table change updates one reference file
- **WHEN** a gate's level or command changes in the authority or blocked-state table and `scripts/build-guidance.mjs` runs
- **THEN** `templates/factory/stop-rules.md` is updated
- **AND** the skill templates pointing to `.factory/stop-rules.md` do not need to change

#### Scenario: Table change without regenerate
- **WHEN** a gate's level changes in the authority table and the reference is not regenerated
- **THEN** the guidance check fails naming `templates/factory/stop-rules.md`

### Requirement: Blocked-state guidance content
The generated `.factory/stop-rules.md` reference SHALL tell the agent to act on the first supported `agent` or `independent` option, use a non-implementer identity for `independent`, ask a person only for `human` gates, stop on `retry: never`, resolve condition stops without `--new-run`, and use `--new-run` only for budget stops within the cap. Target rules and skills SHALL link to `.factory/stop-rules.md`.

#### Scenario: Condition stop guidance
- **WHEN** `.factory/stop-rules.md` is read
- **THEN** it says a `vacuous-red` stop clears when resolved and that the agent runs again without `--new-run`

#### Scenario: Independent identity
- **WHEN** `.factory/stop-rules.md` is read
- **THEN** it says an `independent` option needs an identity other than the implementer's and may be run by an agent

#### Scenario: Skill points to the generated reference
- **WHEN** the installed `factory-run` skill or Cursor rule is read
- **THEN** its `## Blocked states and authority` section directs the agent to `.factory/stop-rules.md` instead of repeating the full tables inline
