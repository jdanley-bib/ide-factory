## ADDED Requirements

### Requirement: Governance baseline names the IDE session as the model budget

The installed governance baseline SHALL state in rule 2 that the IDE session the human opened is the only model budget, and the shipped template SHALL read "The IDE session the human opened is the only model budget." A test SHALL fail when the template's rule 2 reads otherwise.

#### Scenario: Rule 2 reads correctly
- **WHEN** a project is initialized from the shipped template
- **THEN** rule 2 of `.factory/governance.md` begins "IDE models only. The IDE session the human opened"

#### Scenario: Existing installs are not rewritten
- **WHEN** a project that already has `.factory/governance.md` is upgraded
- **THEN** the file is not rewritten by this requirement

### Requirement: Proposal rule asks for an outcome and a cost

The repository's OpenSpec configuration SHALL carry a proposal rule telling the author that a proposal which adds a gate, a check, or a lockout states the observed friction or outcome it serves and the cost it adds, under a `## Outcome and cost` section.

#### Scenario: Authoring instructions include the rule
- **WHEN** the proposal instructions are requested for a change in this repository
- **THEN** they include the outcome-and-cost rule from `openspec/config.yaml`

### Requirement: New proposals carry an outcome-and-cost section

Every active proposal created on or after 2026-12-05 SHALL contain a `## Outcome and cost` section that either states an outcome and a cost or states that the change adds no gate, check, or lockout. A proposal whose creation date is missing or unreadable SHALL be treated as created after that date, and proposals created earlier SHALL NOT be required to have the section. A test SHALL fail, naming the change, when a proposal that must have the section lacks it.

#### Scenario: New proposal without the section
- **WHEN** an active proposal created on or after 2026-12-05 has no `## Outcome and cost` section
- **THEN** the test fails and names the change

#### Scenario: New proposal with the section
- **WHEN** an active proposal has the section with an outcome and a cost, or states that it adds no gate, check, or lockout
- **THEN** the test does not fail for that proposal

#### Scenario: Earlier proposals are exempt
- **WHEN** an active proposal was created before 2026-12-05 and has no such section
- **THEN** the test does not fail for that proposal

#### Scenario: Missing creation date
- **WHEN** an active proposal's `.openspec.yaml` has no readable `created` date and no section
- **THEN** the test fails and names the change

### Requirement: Gate freeze is recorded for agents

The repository's `AGENTS.md` SHALL record, outside the managed factory block, that no new gate, check, or lockout machinery is added without the outcome and cost statement of the preceding requirement. Upgrading the factory's managed block SHALL preserve it.

#### Scenario: Freeze survives upgrade
- **WHEN** `idefactory upgrade` rewrites the managed block of `AGENTS.md`
- **THEN** the gate-freeze section outside the markers is unchanged
