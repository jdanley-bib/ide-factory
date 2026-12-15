# Spec Delta

## ADDED Requirements

### Requirement: Living documentation is a README hub and linked docs

`README.md` SHALL be a concise hub (overview, quickstart, lifecycle summary, and pointers), and each living topic's detail SHALL live in exactly one `docs/` file the hub links. The hub SHALL link every living file under `docs/`.

#### Scenario: Hub links each living doc

- **WHEN** `README.md` is read
- **THEN** it links `docs/install-and-tools.md`, `docs/team-and-workflow.md`, `docs/gates-tiers-and-done.md`, `docs/attempts-evidence-and-recovery.md`, `docs/commands.md`, and `docs/cloud-and-board.md`
- **AND** it links the existing `docs/cloud-acceptance.md` and `docs/watchdog-automation.md`

#### Scenario: Detail has one home

- **WHEN** a reader needs the normative detail for one topic, such as risk tiers or transition evidence
- **THEN** that detail lives in a single linked `docs/` file
- **AND** the hub carries only a short summary and a link to it

## MODIFIED Requirements

### Requirement: Guidance states who resolves a lockout

Every shipped copy of the factory-governance skill, and the living documentation (the `README.md` hub and its linked `docs/` files), SHALL state that a lockout is resolved by any identity other than the locked agent, that policy version 2 requires a verified principal, and that the factory does not verify that the resolver is a person.

#### Scenario: Resolver rule in the governance skill

- **WHEN** the factory-governance skill copies are read
- **THEN** each states the distinct-identity rule and the policy version 2 principal rule

#### Scenario: Resolver rule in the README

- **WHEN** the documentation section on reviewer lockouts is read
- **THEN** it states the same rule and does not call the resolver a human

### Requirement: Skill and README size budgets are enforced

Each shipped skill template under `templates/skills/*/SKILL.md` and each agent-relevant budgeted section of the living documentation (`README.md` or a linked `docs/` file, as named in the guidance test's budget table) SHALL have an explicit UTF-8 byte budget enforced by a guidance test. When any skill file or budgeted documentation section exceeds its budget, the test SHALL fail naming the file or section, its actual byte count, and its budget.

#### Scenario: Skill exceeds its size budget

- **WHEN** a shipped skill file under `templates/skills/*/SKILL.md` exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that skill file, its actual size, and its budget

#### Scenario: Budgeted README section exceeds its size budget

- **WHEN** a budgeted agent-read section of the living documentation exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that section heading, its actual size, and its budget

#### Scenario: All shipped skills and budgeted README sections fit within budget

- **WHEN** the guidance budget test runs on the repository
- **THEN** every shipped skill template and every budgeted documentation section is at or below its byte budget
