## MODIFIED Requirements

### Requirement: Method and review
The work packet and factory skills SHALL tell the engineer to write the code that satisfies the packet's scenarios and to add or update tests that validate them in the same attempt, and SHALL NOT require a failing test before production code. They SHALL name `idefactory verify run --check <kind>` for the passing run and SHALL describe `--red` as optional evidence. They SHALL NOT tell the session to attach a pass boolean to an attempt transition. Verification evidence SHALL still be produced by the verification command before review, and review SHALL still be a role other than the implementer.

#### Scenario: Build skill
- **WHEN** the factory-build skill is read for a `code` work item whose profile includes a test check
- **THEN** it tells the engineer to write code and validating tests together, to run `idefactory verify run` for the passing run, and to use a different role for review
- **AND** it does not require `--red` or a failing test before production code

#### Scenario: Build skill for a lightweight item
- **WHEN** the factory-build skill is read for a `lightweight` work item
- **THEN** it does not require a failing test before production code

#### Scenario: Packet with a recorded method
- **WHEN** a packet is rendered for an attempt that has a `no-red` method
- **THEN** it states the method and that a method review is required before acceptance

### Requirement: Charters match the review guidance
The engineer and reviewer charters that init writes for a new project SHALL state the same conditions as the build and review guidance: the engineer writes code that satisfies the packet's scenarios with validating tests, and the reviewer checks each scenario against the diff and its tests.

#### Scenario: New project charters
- **WHEN** init runs in a directory with no `.factory/`
- **THEN** the engineer charter tells the engineer to satisfy the scenarios and add validating tests
- **AND** the reviewer charter tells the reviewer to reject work whose scenarios are unmet or unvalidated

### Requirement: One resolved requirement set
Each work item SHALL have one resolved requirement set made of its required checks with their sources, the kinds for which a red may optionally be recorded, the human decisions it needs, and its dependencies. The packet, reviewer packet, status, run request, review handoff, and completion SHALL use the required checks from that set.

#### Scenario: Consumers agree
- **WHEN** a profile adds `contract` to an item that lists only `unit`
- **THEN** the packet, the run request, the review handoff, and completion each require a passing `contract` check

#### Scenario: Print the set
- **WHEN** the user runs `idefactory requirements <change> <task> --json`
- **THEN** stdout is one JSON document with `schemaVersion` 1
- **AND** it lists each required check with its source, `redKinds` as the kinds for which a red may be recorded, each human decision, and any problems
- **AND** nothing is written

## ADDED Requirements

### Requirement: Attempt states and transitions
Each started work item SHALL have a persisted attempt whose state transitions reject illegal stage changes. Review notes are accepted from the reviewer. Red, verification, and security check records SHALL be retained only when the verification command wrote them. An attempt SHALL NOT be refused entry into `verifying` for lacking a red record, a red exception, or a `no-red` method.

#### Scenario: Illegal transition
- **WHEN** an attempt transition skips from assigned directly to accepted
- **THEN** the command exits with an illegal-transition error

#### Scenario: Caller-supplied check result
- **WHEN** an attempt transition includes a caller-supplied red, verification, or security result
- **THEN** the transition is rejected and the attempt does not store that result

#### Scenario: Code attempt without red
- **WHEN** a `code` attempt requires `unit` and `integration` and has no red record, exception, or method
- **THEN** the transition into `verifying` is accepted

#### Scenario: Lightweight attempt without red
- **WHEN** a `lightweight` attempt transitions from `implementing` to `verifying` with no red record
- **THEN** the transition is accepted

### Requirement: Complete requires an accepted attempt and passing checks
Complete SHALL require an accepted attempt, or a matching recoverable finalization journal, and, for every required check, a schema-valid passing attestation whose exit code is zero and whose source revision equals the current clean HEAD. Complete SHALL NOT require a red record, a red exception, or a `no-red` method.

#### Scenario: Successful completion
- **WHEN** complete receives an accepted `code` attempt with distinct role identifiers, a schema-valid passing attestation for every required check at the current clean HEAD, and a verification profile whose `humanGate` is false
- **THEN** the matching journal is ready to commit, the OpenSpec checkbox is checked, scribe and identity records are current, the attempt is finalized, and the work item is done
- **AND** the atomic work-item done update was the final correctness-critical write
- **AND** the journal includes the durable commit target and frozen `finalizedAt` applied last, not as a pre-commit target

#### Scenario: Missing evidence
- **WHEN** required verification evidence is absent
- **THEN** complete fails and does not claim the work item is finalized

#### Scenario: Forged pass boolean
- **WHEN** an attempt carries a caller-supplied check object whose pass boolean is true and no verification-command attestation
- **THEN** complete fails and the work item remains unfinished

#### Scenario: Unknown or unmapped check
- **WHEN** a required check kind is absent from the registry or has no argv mapping
- **THEN** complete fails and the work item remains unfinished

#### Scenario: Stale source revision
- **WHEN** a required attestation names a source revision other than the current clean HEAD
- **THEN** complete fails and the work item remains unfinished

#### Scenario: Completion without red
- **WHEN** complete receives an accepted `code` or `lightweight` attempt that meets every passing-attestation requirement and has no red record, exception, or method
- **THEN** the missing red does not fail completion

#### Scenario: Altered method at completion
- **WHEN** the attempt has a `no-red` method whose file no longer matches its stored digest
- **THEN** complete fails and the work item remains unfinished

### Requirement: Unmet checks are reported together
The review handoff and completion SHALL name every unmet required check in one message, not only the first.

#### Scenario: Two checks missing
- **WHEN** completion is requested and both `build` and `contract` have no passing record
- **THEN** the failure names both

### Requirement: Packet states the task class and required checks
The work packet SHALL state the work item's task class and every required check with its source (profile or item), derived from the full required set. It SHALL NOT state a red requirement.

#### Scenario: Code item with a test check
- **WHEN** a packet is rendered for a `code` item whose checks are `unit` and `build`
- **THEN** it states task class `code` and lists `unit` and `build` as item checks
- **AND** it has no `Red required for` line

#### Scenario: Lightweight item
- **WHEN** a packet is rendered for a `lightweight` item whose checks include `unit`
- **THEN** it states task class `lightweight`

#### Scenario: Profile adds a test kind
- **WHEN** a packet is rendered for a `code` item that lists only `unit` and whose profile also requires `contract`
- **THEN** it lists `unit` as an item check and `contract` as a profile check

## REMOVED Requirements

### Requirement: Attempt lifecycle
**Reason**: The red-gated lifecycle is replaced by one that does not require a red.
**Migration**: Use `Attempt states and transitions`.

### Requirement: Finalize accepted work
**Reason**: Completion no longer requires a red record, exception, or method.
**Migration**: Use `Complete requires an accepted attempt and passing checks`.

### Requirement: Unmet requirements are reported together
**Reason**: Completion and the handoff no longer report a missing red.
**Migration**: Use `Unmet checks are reported together`.

### Requirement: Packet states the red requirement
**Reason**: The packet no longer states a red requirement.
**Migration**: Use `Packet states the task class and required checks`.

### Requirement: Review requires what the red gate requires
**Reason**: Review no longer depends on a red. The scenario-driven-build capability states what the reviewer checks.
**Migration**: Use the reviewer requirement in `scenario-driven-build`: valid checks at the clean HEAD, and each packet scenario satisfied and validated.

### Requirement: Review guidance names the cases that need no red
**Reason**: No case needs a red, so there are no cases to name. Independent review and clean-revision verification are stated by the reviewer requirement in `scenario-driven-build`.
**Migration**: None. The reviewer is still a different role from the implementer.

### Requirement: Run request matches the red gate
**Reason**: The implementing run request no longer asks for a red or names `red-confirmed` as the next state.
**Migration**: Use the implementing run request scenario in `scenario-driven-build`.
