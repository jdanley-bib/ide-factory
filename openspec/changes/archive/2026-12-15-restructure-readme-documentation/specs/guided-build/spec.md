# Spec Delta

## MODIFIED Requirements

### Requirement: Shipped documentation agrees that red is optional

While the governance baseline states that red is optional evidence, the living documentation (the `README.md` hub and its linked `docs/` files), the shipped skills, charters, command templates, and rule templates, and the installed copies of the skills and rules SHALL NOT state that a red, a recorded failing test, or a failing test before production code is required for any step. A test SHALL fail, naming the file and line, when a scanned file states otherwise.

#### Scenario: README completion step does not require red

- **WHEN** the documentation describes finalizing an accepted attempt with `idefactory complete`
- **THEN** it lists the passing check records at the current clean HEAD and the distinct reviewer as the conditions
- **AND** it does not say a recorded red failure is required

#### Scenario: A document says red is required

- **WHEN** the living documentation or a shipped skill says test checks need a recorded red failure while governance says red is optional
- **THEN** the test fails and names the file and the line

#### Scenario: A document says red is optional

- **WHEN** a document says a failing test is optional or that nothing requires a red
- **THEN** the test does not fail

### Requirement: README lists only live blocked-state codes

The living documentation SHALL NOT name a blocked-state code that the product no longer emits as an invariant a stopped command can report.

#### Scenario: Retired code is not listed as live

- **WHEN** the documentation lists the invariants a stopped command can report
- **THEN** it does not list `red-missing` among them
