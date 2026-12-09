# scenario-driven-build Specification

## Purpose
Defines scenario-driven task packets and build behavior so implementation and review are anchored to concrete OpenSpec scenarios.

## Requirements

### Requirement: Red is not a gate
No attempt transition, review handoff, acceptance, completion, work packet, run request, skill, or charter SHALL require a failing test, a red record, a red exception, or a `no-red` method. The red commands and records SHALL stay accepted, with their existing behavior, as optional evidence.

#### Scenario: Entering verifying without red
- **WHEN** a `code` attempt whose checks include `unit` and `integration` moves from `implementing` to `verifying` with no red record, exception, or method
- **THEN** the transition is accepted

#### Scenario: Review handoff without red
- **WHEN** every required check has a valid passing record at the current clean HEAD and the attempt has no red record, exception, or method
- **THEN** the transition to `awaiting-review` is accepted

#### Scenario: Completion without red
- **WHEN** complete receives an accepted `code` attempt whose required checks all have passing attestations at the current clean HEAD and which has no red record, exception, or method
- **THEN** complete succeeds

#### Scenario: Optional red is still recorded
- **WHEN** an engineer runs `idefactory verify run <attemptId> --check unit --red` and the check fails on an assertion
- **THEN** the red record is stored as before and shown in status

#### Scenario: A proposed method keeps its review
- **WHEN** an engineer proposes a `no-red` method on an attempt and a reviewer moves the attempt to `accepted` with no method review
- **THEN** the transition is refused naming the missing method review

#### Scenario: Status does not report a missing red as unmet
- **WHEN** `idefactory verify status <attemptId>` or `idefactory status` is printed for an attempt with no red, exception, or method for a test kind
- **THEN** the text output has no line that reports that kind's red as missing
- **AND** `allValid` depends only on the required checks

### Requirement: Packet carries the change's scenarios
The work packet SHALL include a Scenarios section holding each requirement and scenario from the ADDED and MODIFIED sections of the delta specs under `openspec/changes/<change>/specs/`, narrowed to the capabilities named in the task's `specs` factory key when it has one.

#### Scenario: Whole change
- **WHEN** a packet is rendered for a task with no `specs` key in a change whose delta specs hold two ADDED requirements and one MODIFIED requirement
- **THEN** the Scenarios section holds the full text of all three, with their scenarios
- **AND** it names the spec file each came from

#### Scenario: Narrowed by the task
- **WHEN** the task's factory block lists `specs: [cli-help]`
- **THEN** the Scenarios section holds only requirements from the `cli-help` delta spec

#### Scenario: Removed requirements are left out
- **WHEN** a delta spec has a REMOVED or RENAMED section
- **THEN** the Scenarios section does not include that section

#### Scenario: Reviewer sees the same scenarios
- **WHEN** a packet is rendered for the reviewer role
- **THEN** it holds the same Scenarios section as the engineer's packet

#### Scenario: No delta specs
- **WHEN** the change has no delta spec files or the change directory is absent
- **THEN** the packet says no delta specs were found and names the proposal and design as the source of the requirement

#### Scenario: Unknown capability in the specs key
- **WHEN** the task's `specs` key names a capability with no delta spec
- **THEN** the packet says the named capability has no delta spec

### Requirement: Packet states why the change exists
The work packet SHALL include the text of the `## Why` section of the change's `proposal.md`, limited to 1500 characters, so the engineer and reviewer can read the business problem the scenarios serve.

#### Scenario: Why section included
- **WHEN** a packet is rendered for a task whose change has a proposal with a `## Why` section
- **THEN** the packet includes that section's text

#### Scenario: Long section is cut
- **WHEN** the `## Why` section is longer than 1500 characters
- **THEN** the packet includes its first 1500 characters and names `proposal.md` as the full source

#### Scenario: No proposal
- **WHEN** the change has no `proposal.md` or it has no `## Why` section
- **THEN** the packet omits the section and renders without error

### Requirement: Long scenario sections fall back to names
When the Scenarios section would exceed 12000 characters, the packet SHALL list each requirement name and each scenario name with its spec path instead of the full text, and SHALL tell the reader to open the spec file.

#### Scenario: Section over the limit
- **WHEN** the full text of the included requirements is longer than 12000 characters
- **THEN** the packet lists requirement and scenario names with the spec path
- **AND** it does not include their WHEN and THEN lines

#### Scenario: Section at the limit
- **WHEN** the full text is exactly 12000 characters
- **THEN** the packet includes the full text

### Requirement: Engineer writes code and validating tests together
The work packet, the implementing run request, the factory-build and factory-tdd skills, and the engineer charter SHALL tell the engineer to write the code that satisfies the packet's scenarios, to add or update tests that validate those scenarios in the same attempt, and to run the verification checks. They SHALL say that red evidence is optional and SHALL NOT tell the engineer to write a failing test first or to propose a method.

#### Scenario: Packet method section
- **WHEN** a packet is rendered for a `code` item whose checks include `unit`
- **THEN** its method section tells the engineer to satisfy the scenarios and to add or update tests that validate them
- **AND** it has no instruction to write a failing test first

#### Scenario: Implementing run request
- **WHEN** run reaches the implementing stage for a `code` attempt whose checks include `unit` and no red is recorded
- **THEN** the request tells the engineer to implement the scenarios, add or update validating tests, run the verification profile checks, and move to `verifying`
- **AND** its next state is `verifying`

#### Scenario: Build and test skills
- **WHEN** the factory-build and factory-tdd skills are read
- **THEN** each tells the engineer to write the code and its validating tests in the same attempt
- **AND** neither requires a failing test before production code
- **AND** neither redirects to a separately installed test-driven-development skill

#### Scenario: Engineer charter
- **WHEN** the engineer charter that init writes is read
- **THEN** it tells the engineer to satisfy the scenarios and add validating tests
- **AND** it does not tell the engineer to write a failing test first

### Requirement: Reviewer checks each scenario
The factory-review command, the Review section of the factory-build skill, and the reviewer charter SHALL tell the reviewer to accept only when every required verification check is valid at the current clean HEAD and each scenario in the packet is satisfied by the diff and validated by a test. They SHALL tell the reviewer to reject otherwise, naming the unmet scenarios, and review SHALL stay with a role other than the implementer.

#### Scenario: Review command
- **WHEN** the factory-review command is read
- **THEN** it tells the reviewer to check each packet scenario against the diff and its tests
- **AND** it tells the reviewer to reject, naming the scenarios, when one is unmet or unvalidated

#### Scenario: Scenario with no applicable test
- **WHEN** a scenario concerns documentation or configuration that no test can validate
- **THEN** the review guidance allows acceptance only when the reviewer's note says why no test applies

#### Scenario: Independent review remains
- **WHEN** the review command, the build skill, and the reviewer charter are read
- **THEN** each says the reviewer is a different role from the implementer
- **AND** each says clean-revision verification must pass

#### Scenario: Reviewer charter
- **WHEN** the reviewer charter that init writes is read
- **THEN** it tells the reviewer to reject work whose scenarios are unmet or unvalidated
- **AND** it does not make a missing failing test a reason to reject
