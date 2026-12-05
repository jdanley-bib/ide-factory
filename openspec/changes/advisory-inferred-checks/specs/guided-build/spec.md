## MODIFIED Requirements

### Requirement: Required checks are the profile and item checks together
The required checks for a work item's attempt SHALL be the kinds in its own `checks` and its `verificationProfile`, with duplicates removed. A kind that comes only from inferred values and has no registered command SHALL be advisory, not required. The review handoff and completion SHALL use the required set. An explicitly named `verificationProfile` that is not defined in `.factory/profiles.json` SHALL refuse the handoff and completion with an error that names it.

#### Scenario: Profile check missing from the item
- **WHEN** a `code` item lists only `unit` and its `verificationProfile` also requires `build`, and the attempt has a passing `unit` record but no `build` record
- **THEN** the attempt is not handed to the reviewer
- **AND** the request names `build` as missing and tells the engineer to record it with `idefactory verify run`

#### Scenario: Completion uses the profile too
- **WHEN** complete receives an accepted attempt whose item lists only `unit` and whose profile also requires `build`, and no passing `build` record exists at the current clean HEAD
- **THEN** completion fails naming `build`
- **AND** the work item remains unfinished

#### Scenario: Review entry is refused while a check is missing
- **WHEN** a transition from `verifying` or `security-checking` to `awaiting-review` is requested and a required check has no passing record at the current clean HEAD
- **THEN** the transition is refused
- **AND** the attempt state is unchanged

#### Scenario: Unknown profile
- **WHEN** an item's explicitly named `verificationProfile` is not defined in `.factory/profiles.json`
- **THEN** the handoff and completion are refused with an error that names the profile
- **AND** the factory does not fall back to `unit`

#### Scenario: Unit-only profile
- **WHEN** an item's `verificationProfile` is `cli` with checks `["unit"]` and its only check has a passing record at the current clean HEAD
- **THEN** the attempt may be handed to review and completed

## ADDED Requirements

### Requirement: Inferred checks are advisory until registered or listed
A kind taken only from inferred values SHALL be required when the check registry maps it to an argv, and advisory otherwise. A kind from the task's explicit `checks` or an explicit `verificationProfile` SHALL always be required. An advisory check SHALL NOT block an attempt, the review handoff, or completion.

#### Scenario: Security title with nothing registered
- **WHEN** a task title contains "security", its `factory` block lists no checks and no profile, and no security check kind is registered
- **THEN** the work item's attempt starts
- **AND** the packet lists the suggested security checks as advisory

#### Scenario: Registered kind stays required
- **WHEN** a task title contains "security", `dependency-audit` is registered, and the task lists no checks
- **THEN** `dependency-audit` is a required check for that item
- **AND** completion fails while it has no passing record

#### Scenario: Listing a check promotes it
- **WHEN** a task's `factory` block lists `threat-review` and no `threat-review` command is registered
- **THEN** `threat-review` is required
- **AND** the requirement set reports a problem that names it, and no attempt starts

#### Scenario: Explicit profile is required
- **WHEN** a task's `factory` block names the `security-sensitive` profile and a kind in that profile has no registered command
- **THEN** that kind is required and the requirement set reports it as a problem

#### Scenario: Completion still fails closed
- **WHEN** complete runs for an item with a required check that has no passing record or a failing record at the current clean HEAD
- **THEN** completion fails naming that check
- **AND** an advisory check with no record does not fail completion

### Requirement: Inferred values are tracked per item
A work item SHALL record which of `checks`, `verificationProfile`, and `securityProfile` came from keyword inference. A stored item with no such record SHALL be treated as explicit. An inferred profile that `.factory/profiles.json` does not define SHALL contribute no checks and SHALL NOT be a requirement problem.

#### Scenario: Stored item without a record
- **WHEN** a work item stored before this change has no inferred record and lists a kind with no registered command
- **THEN** the kind is required and the attempt does not start, as before

#### Scenario: Inferred profile that does not exist
- **WHEN** keyword inference picks a profile name that `.factory/profiles.json` does not define and the task names no profile
- **THEN** the item has no requirement problem for the profile
- **AND** it contributes no checks

### Requirement: Advisory checks are disclosed
The work packet, the reviewer packet, the run request, and `idefactory requirements` SHALL list advisory checks apart from required ones, each with its reason and how to promote it. `idefactory requirements --json` SHALL keep `schemaVersion` 1 and add an `advisory` list and a per-check `basis`.

#### Scenario: Packet lists advisory checks
- **WHEN** a packet is rendered for an item with advisory checks
- **THEN** it has an `Advisory checks` line that names each kind and says it is not enforced
- **AND** it says a human promotes a check by listing it in the task's `factory` block

#### Scenario: Run request separates the lists
- **WHEN** run requests an agent step for an item with advisory checks
- **THEN** the request's `checks` holds the required kinds only
- **AND** a separate field holds the advisory kinds

#### Scenario: Requirements document
- **WHEN** the user runs `idefactory requirements <change> <task> --json` for an item with advisory checks
- **THEN** the document lists them under `advisory` with `basis` `inferred`
- **AND** each required check has a `basis` of `explicit`, `inferred`, or `registered`
- **AND** nothing is written

### Requirement: Blocking problems name the registering command
A requirement problem for a required kind with no registered command SHALL name the kind and the exact `idefactory checks add <kind> --argv <part>...` command that registers it. The same problem SHALL be reported by `sync-tasks`, `checks preview`, and `doctor` and SHALL NOT first appear when an attempt starts.

#### Scenario: Reported while planning
- **WHEN** `sync-tasks` creates an item whose task lists a kind with no registered command
- **THEN** its output names the kind and the `checks add` command
- **AND** no attempt exists

#### Scenario: Reported at attempt start
- **WHEN** an attempt is started for an item with that problem anyway
- **THEN** no attempt is created
- **AND** the error names the same command
