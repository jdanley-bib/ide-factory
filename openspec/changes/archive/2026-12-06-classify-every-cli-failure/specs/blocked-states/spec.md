## MODIFIED Requirements

### Requirement: Blocked-state report
When a factory command stops without completing its step, it SHALL be able to report a blocked state containing the change, task, attempt and its state when they exist, the stop reason when one applies, an unmet invariant with a closed `code` and a message, the responsible actor, the recovery options, and a retry classification. A CLI failure SHALL use a documented blocked-state or usage code rather than `unclassified`; historical `unclassified` records SHALL remain readable.

#### Scenario: Human gate
- **WHEN** run stops with `human-gate`
- **THEN** the report names the unmet invariant `approval-missing`
- **AND** the actor is the human

#### Scenario: Unexpected failure
- **WHEN** a CLI command fails unexpectedly without a more specific mapping
- **THEN** its report has a documented failure code, preserves the diagnostic for the caller, and does not claim that a blind retry or unsupported recovery is safe

#### Scenario: Unmapped failure
- **WHEN** a report is built from an older record with code `unclassified`
- **THEN** it remains readable and states that no recovery is known

### Requirement: Machine-readable output
Every non-zero CLI outcome SHALL report its documented code, actor, retry classification, and recovery guidance in text or, when `--json` is requested, in one JSON object. The JSON report SHALL retain the existing report shape where already supported. Zero-exit output SHALL remain unchanged except for successful help output documenting failure codes and audit events. Existing exit codes SHALL remain unchanged.

#### Scenario: Run with json
- **WHEN** run stops with `human-gate` and `--json` is passed
- **THEN** stdout is one JSON object with the report and the stop reason
- **AND** the exit code equals the one without `--json`

#### Scenario: Text includes recovery
- **WHEN** a command exits non-zero without `--json`
- **THEN** its output names the code and a `Next:` line identifying the first supported recovery and who can act, or explicitly says none is supported

#### Scenario: Text unchanged
- **WHEN** run stops with `human-gate` and `--json` is not passed
- **THEN** the output equals the previous text output

#### Scenario: Failing command with json
- **WHEN** complete fails because a requirement is unmet and `--json` is passed
- **THEN** stdout is one JSON object with the report
- **AND** the exit code is non-zero

#### Scenario: Usage failure with json
- **WHEN** a command is invoked with invalid arguments and `--json`
- **THEN** its output has a documented usage code, actor, retry classification, and supported help guidance

#### Scenario: Agent handoff
- **WHEN** `run` returns exit 2 to request an IDE role
- **THEN** its classified output retains that request and identifies the next actor and action without representing the handoff as an unexpected failure

## ADDED Requirements

### Requirement: Existing failure recovery state is preserved
Classification SHALL preserve existing required retry and recovery state changes and existing partial-progress behavior on failed mutating commands and SHALL NOT introduce additional operational-state changes.

#### Scenario: Verification timeout reaches the cap
- **WHEN** a red verification times out for the fourth time for the same attempt and check kind
- **THEN** the existing diagnostic and retry count are recorded and the run session closes with `retry-cap`
- **AND** the failure also receives the classified output and audit event

#### Scenario: Capped review rejection
- **WHEN** a review rejection reaches the existing attempt-level retry cap
- **THEN** the existing retry count is persisted before the refusal
- **AND** classification does not create any additional operational-state record

#### Scenario: Adapter conflicts after partial progress
- **WHEN** init or upgrade exits 3 because adapter conflicts remain
- **THEN** the existing nonconflicting updates and conflict staging remain applied
- **AND** classification adds no further operational-state changes

#### Scenario: Reflection submission fails after earlier success
- **WHEN** a later reflection issue submission fails after an earlier issue was published and recorded
- **THEN** the earlier published issue and its existing local record remain
- **AND** classification adds no further operational-state changes

### Requirement: Failure classification conformance
The test suite SHALL check representative non-zero CLI outcomes against the documented code set and fail if a failure lacks a classified code or its recovery guidance. The inventory SHALL cover thrown failure paths in the CLI entry, dispatch, and library code, including non-throwing non-zero outcomes.

#### Scenario: Missing classification
- **WHEN** a covered command exits non-zero without a documented classified code
- **THEN** the conformance test fails and identifies the command

#### Scenario: Transition refusal
- **WHEN** an attempt transition is refused for an illegal transition or an existing evidence gate
- **THEN** its classified code reflects the actual refusal and its guidance does not bypass the gate
