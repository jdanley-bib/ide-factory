# guided-build Specification

## Purpose
Gives the IDE one role-scoped packet for the next factory work item and requires test-first work plus a separate review.

## Requirements

### Requirement: One role per packet
`idefactory next` and `idefactory run` SHALL name exactly one active role and SHALL include only that role's charter and history paths as required role context.

#### Scenario: Engineer packet
- **WHEN** a work item is ready and next runs
- **THEN** the packet names the engineer role and the engineer charter and history paths
- **AND** it does not include other agents' charters as required reading

### Requirement: Method and review
Work packets and factory skills SHALL instruct implementing scenario-satisfying code and validating tests in the same attempt without requiring a failing test first, naming `idefactory verify run --check <kind>` with `--red` optional, and SHALL NOT instruct attaching a pass boolean to transitions. Verification evidence before review and independent review SHALL still be required.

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

### Requirement: No autonomous loop
The CLI SHALL NOT launch an IDE agent, a model process, or a continuous build loop. Human-started orchestration SHALL return one role-scoped request only when the persisted session still has remaining budget and the work state changed since the previous request.

#### Scenario: Next is text only
- **WHEN** next runs
- **THEN** it prints a packet and does not spawn a child process that invokes a model

#### Scenario: Run requests an IDE step
- **WHEN** run reaches a work item stage that needs an IDE role and the persisted session has remaining budget and a changed work state
- **THEN** it exits with the needs-agent code and prints one role-scoped orchestration request
- **AND** it does not spawn a model process

#### Scenario: Budget stops the request
- **WHEN** the persisted session has no remaining agent-step budget
- **THEN** run does not exit with the needs-agent code
- **AND** it prints no orchestration request

#### Scenario: Unchanged work stops the request
- **WHEN** the work state is unchanged since the previous request
- **THEN** run prints no orchestration request
- **AND** it does not spawn a model process

### Requirement: Halt
When a file named `HALT` exists in the project root, next, sync-tasks, run, attempt mutations, and complete SHALL refuse to mutate factory state.

#### Scenario: Halt file
- **WHEN** `HALT` exists and run executes
- **THEN** the command exits with an error and does not emit an agent request

### Requirement: Security review stage
Run SHALL request the security-reviewer role before the reviewer when a work item's `securityProfile` is `security-sensitive` or when its checks include a security-patterned check (for example threat-review, sast, secret, or audit). Run SHALL NOT treat `verificationProfile` alone as that trigger. For that work, a transition from `verifying` to `awaiting-review` SHALL be rejected and SHALL leave the attempt state unchanged.

#### Scenario: Security-sensitive verification
- **WHEN** an attempt whose work item has `securityProfile: security-sensitive` or a security-patterned check reaches verification
- **THEN** the next orchestration request names the security-reviewer role

#### Scenario: Direct review is rejected
- **WHEN** that attempt transitions from `verifying` to `awaiting-review`
- **THEN** the transition is rejected
- **AND** the attempt remains in `verifying`

### Requirement: Separate reviewer
Completion SHALL require recorded implementer and reviewer identifiers and SHALL refuse when the two identifiers are equal. When governance policy version is 2, the reviewer identifier SHALL be a verified principal subject. The implementer identifier SHALL remain a local agent id.

#### Scenario: Same reviewer and implementer
- **WHEN** complete receives an accepted attempt whose reviewer identifier equals its implementer identifier
- **THEN** completion fails and the work item remains unfinished

#### Scenario: Policy version 2 reviewer is not verified
- **WHEN** policy version is 2 and the reviewer identifier is not a verified principal subject
- **THEN** completion fails and the work item remains unfinished

### Requirement: Journaled completion commit
Complete SHALL journal deterministic target contents, idempotently apply every pre-commit target, and atomically mark the work item done as the final correctness-critical write. A failure before that commit point SHALL leave the item not done and recoverable by repeating complete.

#### Scenario: Recover interrupted completion
- **WHEN** complete is repeated for a matching journal whose work item is not done
- **THEN** it resumes remaining journal steps without duplicate finalization records
- **AND** it marks the item done only after every pre-commit target matches the journal
- **AND** the commit uses the journaled commit-target bytes and frozen `finalizedAt`

#### Scenario: Finalize-failed only before journal
- **WHEN** completion fails before the journal is durable
- **THEN** complete MAY record attempt status `finalize-failed`
- **AND** after journal durability it resumes frozen bytes instead of rewriting finalize-failed

#### Scenario: Dirty worktree only for partial finalization
- **WHEN** retry dirt is exactly partial journaled finalization and a valid journal remains bound to unchanged clean source HEAD
- **THEN** complete may proceed
- **AND** unrelated dirt, HEAD drift, or conflict fails closed

### Requirement: Gated completion approval
When the verification profile `humanGate` is true, complete SHALL also require a valid scoped approval whose action is `complete`.

#### Scenario: Gated completion
- **WHEN** `humanGate` is true and no valid `complete` approval exists
- **THEN** complete fails and the work item remains unfinished

### Requirement: Task class
Each work item SHALL have task class `code` or `lightweight`. An explicit `factory.taskType` of one of those two values SHALL win. When it is omitted, inferred kind `docs` SHALL be `lightweight` and every other inferred kind SHALL be `code`. Any other explicit value SHALL fail sync and SHALL NOT write the work item. A required test kind SHALL be `unit`, `integration`, `playwright`, `contract`, or a kind whose name starts with `unit-`.

#### Scenario: Docs default to lightweight
- **WHEN** a task has no `factory.taskType` and its inferred kind is docs
- **THEN** the work item's task class is `lightweight`

#### Scenario: Explicit class wins
- **WHEN** a task's inferred kind is docs and `factory.taskType` is `code`
- **THEN** the work item's task class is `code`

#### Scenario: Invalid class fails sync
- **WHEN** `factory.taskType` is any value other than `code` or `lightweight`
- **THEN** sync fails and does not write that work item

### Requirement: Baseline before implement
Before the first implement request of a run, the factory SHALL run each mapped test command once.

#### Scenario: Baseline runs before implement
- **WHEN** a run is about to emit its first implement request and has not baselined the current HEAD
- **THEN** it runs each mapped test command before that request

### Requirement: Baseline infrastructure failure
When a baseline command cannot start, times out, or reports that no tests executed, run SHALL stop with reason `infrastructure-failure`, SHALL print no implement request, and SHALL name setup in the output.

#### Scenario: Baseline command cannot start
- **WHEN** the baseline command cannot start
- **THEN** run prints no implement request
- **AND** the stop reason is `infrastructure-failure`
- **AND** the output names setup

### Requirement: Baseline assertion failure
When a baseline command exits non-zero after tests ran, run SHALL stop with reason `baseline` and SHALL NOT store a red record. `--accept-baseline` together with `--reason "<text>"` for that HEAD SHALL record the acceptance, its reason, the HEAD, and the time, and SHALL allow the implement request. `--accept-baseline` without a reason SHALL be refused. A later run whose baseline commands exit zero SHALL continue without `--accept-baseline`.

#### Scenario: Accepted baseline
- **WHEN** the baseline exits non-zero after tests ran and `--accept-baseline` with a reason is passed for that HEAD
- **THEN** the run may emit the implement request
- **AND** no red record is stored for the baseline
- **AND** the acceptance, reason, HEAD, and time are recorded

#### Scenario: Missing reason
- **WHEN** `--accept-baseline` is passed without `--reason`
- **THEN** the run is refused naming `--reason` and no acceptance is recorded

#### Scenario: Green baseline continues
- **WHEN** a later run's baseline commands exit zero
- **THEN** the run continues without `--accept-baseline`

### Requirement: Retry cap
The fourth identical infrastructure failure, the fourth `vacuous-red`, or the fourth review rejection of the same attempt SHALL be refused. Run SHALL then stop with reason `retry-cap` and SHALL emit no further request for that attempt until `--new-run` opens a new session within the new-run cap.

#### Scenario: Fourth identical infrastructure failure
- **WHEN** the same attempt has already recorded three identical infrastructure failures and a fourth is attempted
- **THEN** the fourth result is not stored as red
- **AND** the stop reason is `retry-cap`
- **AND** no orchestration request is printed

### Requirement: Implementer packet includes prior rejections
The implementer packet for a work item SHALL include the rejection notes and findings stored on earlier attempts for that same change and task, in attempt order, each with its attempt id. A packet for any other role SHALL NOT include them. When no earlier attempt was rejected, the implementer packet SHALL NOT contain a prior-rejection section. Rejection notes and findings SHALL NOT authorize accept or complete.

#### Scenario: Second attempt sees the rejection
- **WHEN** an earlier attempt for the same work item was rejected with notes and next prints an implementer packet for a new attempt
- **THEN** the packet contains those notes and the rejected attempt id

#### Scenario: Reviewer packet omits the notes
- **WHEN** next prints a reviewer packet for a work item that has a prior rejection
- **THEN** the packet does not contain those rejection notes

#### Scenario: Notes do not authorize completion
- **WHEN** a prior rejection note exists and no scoped approval exists
- **THEN** the note does not authorize accept or complete

#### Scenario: Packet lists each finding
- **WHEN** an earlier attempt was rejected with two findings and the implementer packet for the next attempt is printed
- **THEN** the packet lists both findings under that attempt's id, each with its finding id, severity, location, and required change
- **AND** a finding with severity `blocker` is listed before one with severity `minor`

#### Scenario: Findings do not authorize completion
- **WHEN** a prior rejection holds findings and no scoped approval exists
- **THEN** the findings do not authorize accept or complete

### Requirement: Transition evidence sources
`idefactory attempt transition` SHALL accept its evidence from exactly one of `--evidence <json>`, which carries inline JSON, or `--evidence-file <path>`, which names a file holding JSON. A relative path SHALL resolve from the current working directory. Evidence from either source SHALL go through the same validation and produce the same attempt result. `--evidence-file` SHALL NOT accept inline JSON, and the command SHALL NOT modify, move, or delete the file.

#### Scenario: Evidence from a file
- **WHEN** a transition is run with `--evidence-file` naming a file that holds a JSON object with a reviewer id and verdict
- **THEN** the attempt moves to the requested state with that evidence
- **AND** the stored attempt equals the one the same evidence passed inline would produce

#### Scenario: Evidence file with spaces and escaped quotes
- **WHEN** the evidence file holds a note containing spaces and escaped quotation marks
- **THEN** the stored note equals the file content character for character

#### Scenario: Inline evidence is unchanged
- **WHEN** a transition is run with `--evidence` and valid inline JSON
- **THEN** it behaves as it did before this requirement

#### Scenario: File is left in place
- **WHEN** a transition with `--evidence-file` succeeds or fails
- **THEN** the named file still exists with its original content

#### Scenario: Both sources given
- **WHEN** a transition is run with both `--evidence` and `--evidence-file`
- **THEN** the command exits with an error that tells the user to include only one of them
- **AND** the attempt is not changed

#### Scenario: Inline JSON passed as the file value
- **WHEN** `--evidence-file` is given a value that is JSON text rather than the path of an existing file
- **THEN** the command exits with an error that names the missing file
- **AND** it does not parse the value as evidence

### Requirement: Transition evidence file encoding
The evidence file SHALL be read as UTF-8 and its content SHALL otherwise be parsed unchanged. The reader SHALL accept a leading UTF-8 byte-order mark and SHALL decode UTF-16LE content that begins with a UTF-16LE byte-order mark, because Windows PowerShell 5.1 writes both.

#### Scenario: UTF-8 with a byte-order mark
- **WHEN** the evidence file is UTF-8 with a leading byte-order mark
- **THEN** the transition accepts its JSON object

#### Scenario: UTF-16LE file
- **WHEN** the evidence file is UTF-16LE with a byte-order mark
- **THEN** the transition accepts its JSON object

#### Scenario: Non-ASCII text
- **WHEN** the evidence file is UTF-8 and the note contains non-ASCII characters
- **THEN** the stored note equals the file content

### Requirement: Transition evidence input errors
A transition that cannot obtain evidence SHALL fail before it changes the attempt and SHALL name the cause. A missing path, an unreadable file, a directory, an empty file, content that is not valid JSON, and JSON that is not an object SHALL each fail with a message that names the evidence file path. A flag given without a value SHALL fail with the transition usage. Inline JSON that does not parse SHALL fail with a message that names `--evidence-file` as the alternative.

#### Scenario: Missing file
- **WHEN** `--evidence-file` names a path that does not exist
- **THEN** the command exits with an error that names that path
- **AND** the attempt is not changed

#### Scenario: Directory
- **WHEN** `--evidence-file` names a directory
- **THEN** the command exits with an error that names that path

#### Scenario: Empty file
- **WHEN** the evidence file is empty
- **THEN** the command exits with an error that says the file is empty and names its path

#### Scenario: Malformed JSON in the file
- **WHEN** the evidence file holds text that is not valid JSON
- **THEN** the command exits with a parse error that names the file path

#### Scenario: JSON that is not an object
- **WHEN** the evidence file holds a JSON array, string, number, boolean, or null
- **THEN** the command exits with an error that says evidence must be a JSON object and names the file path

#### Scenario: Flag without a value
- **WHEN** `--evidence` or `--evidence-file` is given with no value
- **THEN** the command exits with the transition usage

#### Scenario: Malformed inline JSON
- **WHEN** `--evidence` holds text that is not valid JSON
- **THEN** the command exits with an error that names `--evidence-file` as an alternative
- **AND** the attempt is not changed

#### Scenario: Existing validation still applies
- **WHEN** the evidence file holds a caller-supplied verification result
- **THEN** the transition is rejected as it is for inline evidence

### Requirement: Packet names the evidence file option
The work packet SHALL instruct the implementing role to advance the attempt with the zero-JSON intent commands (`idefactory attempt ready`, `idefactory attempt handoff`, `idefactory attempt accept`, `idefactory attempt reject`) and SHALL name `idefactory attempt transition` with `--evidence-file` only as the structured-evidence alternative.

#### Scenario: Engineer packet
- **WHEN** a work packet is rendered for the engineer role
- **THEN** it names `idefactory attempt ready` and `idefactory attempt handoff`
- **AND** it does not require the agent to construct JSON for routine transitions

### Requirement: Charters match the review guidance
The engineer, reviewer, and security-reviewer charters that init writes for a new project, plus the shipped `factory-review` skill, SHALL match the build and review guidance: the engineer satisfies scenarios with validating tests; the reviewer checks the diff against the slice outcome, brief non-goals, scenarios, and tier-proportional verification and records `outcome` and `proportionality`; and the security reviewer checks security scope against the slice outcome, brief non-goals, and tier.

#### Scenario: New project charters
- **WHEN** init runs in a directory with no `.factory/`
- **THEN** the engineer charter tells the engineer to satisfy the scenarios and add validating tests
- **AND** the reviewer charter tells the reviewer to check the diff against the slice outcome, brief non-goals, scenarios, and tier proportionality, and to record `outcome` and `proportionality` verdicts
- **AND** the security-reviewer charter instructs checking security scope against the slice outcome, brief non-goals, and tier
- **AND** the shipped `factory-review` skill matches the reviewer charter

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

### Requirement: Transition evidence keys and shapes
`idefactory attempt transition` SHALL accept only the evidence keys `reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `outcome`, `proportionality`, `notes`, `findings`, `changedFiles`, and `baseRev`. Any other key, or a supported key with a value of the wrong type or outside its allowed enum, SHALL fail before the attempt changes and name the key or value. A `verdict` that conflicts with the transition SHALL be refused.

#### Scenario: Nested review shape is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with evidence that nests the notes under a `review` key
- **THEN** the command exits with an error that names `review` and points to the top-level `notes` key
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Documented top-level notes are stored
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId`, `verdict` of `REJECT`, and top-level `notes` containing review findings
- **THEN** the attempt moves to `rejected`
- **AND** its stored `evidence.review.notes` equals those findings

#### Scenario: Misspelled key is refused
- **WHEN** a transition is given evidence with a key such as `note` that the command does not support
- **THEN** the command exits with an error that names `note`
- **AND** the attempt is not changed

#### Scenario: Wrong value type is refused
- **WHEN** `notes` is an object, `changedFiles` is not an array of strings, or `outcome` is not one of `met`, `partly`, `not met`
- **THEN** the command exits with an error that names that key
- **AND** the attempt is not changed

#### Scenario: Conflicting verdict is refused
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with a `verdict` of `ACCEPT`
- **THEN** the transition is refused with an error that names the conflicting verdict
- **AND** the attempt is not changed

#### Scenario: Rejection without a verdict is accepted
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with `reviewerId` and `notes` and no `verdict`
- **THEN** the attempt moves to `rejected` with the notes stored

### Requirement: Supplied identities are validated
`idefactory attempt transition` SHALL refuse a supplied `implementerId`, `reviewerId`, or `securityReviewerId` that is empty or outside the shared identity format, before it changes the attempt. The error SHALL name the evidence key, the value, and the allowed characters. Identities already stored on an attempt SHALL NOT be re-validated.

#### Scenario: Dotted implementer id
- **WHEN** a transition to `implementing` supplies `implementerId` `engineer-5.1-abc123`
- **THEN** the attempt moves to `implementing` with that implementer id stored

#### Scenario: Invalid reviewer id
- **WHEN** a reviewer transition supplies `reviewerId` `"bad id"`
- **THEN** the command exits with an error naming `reviewerId` and the allowed characters
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Stored identity is not re-checked
- **WHEN** an attempt already stores an `implementerId` outside the format and a later transition supplies only a valid `reviewerId`
- **THEN** the transition succeeds and the stored implementer id is unchanged

### Requirement: One resolved requirement set
Each work item SHALL have one resolved requirement set (required checks with sources, optional red kinds, needed human decisions, and dependencies) used consistently by packets, status, run, review handoff, and completion. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

#### Scenario: Consumers agree
- **WHEN** a profile adds `contract` to an item that lists only `unit`
- **THEN** the packet, the run request, the review handoff, and completion each require a passing `contract` check

#### Scenario: Print the set
- **WHEN** the user runs `idefactory requirements <change> <task> --json`
- **THEN** stdout is one JSON document with `schemaVersion` 1
- **AND** it lists each required check with its source, `redKinds` as the kinds for which a red may be recorded, each human decision, and any problems
- **AND** nothing is written

### Requirement: Requirements are validated before an attempt starts
An attempt SHALL NOT start while its requirement set has a problem. A problem is an undefined verification profile, a required check kind with no registered argv, a human gate that the configured policy cannot satisfy, or a dependency that does not exist. Each problem SHALL name the unmet invariant and the file or setting that fixes it.

#### Scenario: Unmapped required kind
- **WHEN** a profile requires `contract` and the check registry has no `contract` argv
- **AND** a run reaches the point of starting an attempt for that item
- **THEN** no attempt is created
- **AND** the output names `contract` and the registry

#### Scenario: Unsatisfiable human gate
- **WHEN** an item's profile requires a human gate and the configured policy has no way to verify an approver
- **THEN** no attempt is created
- **AND** the output names the gate and the policy setting

#### Scenario: Valid set starts normally
- **WHEN** every required kind is registered and no problem exists
- **THEN** the attempt starts as before

### Requirement: Packets carry standing decisions
The work packet and the run request for a work item SHALL include a standing-decisions section listing each decision still valid for that item: approvals and standing authorizations with their action, expiry, and approver; red exceptions with kind and reason; and reconciliation decisions. A decision that has expired, been revoked, or no longer matches the current revision SHALL NOT be listed. The section SHALL be omitted when there are none. Listing a decision SHALL NOT authorize anything.

#### Scenario: Valid approval listed
- **WHEN** a valid approval exists for the item and a packet is printed
- **THEN** the packet lists its action, expiry, and approver

#### Scenario: Expired approval omitted
- **WHEN** the only approval for the item has expired
- **THEN** the packet has no standing-decisions section

#### Scenario: Handoff keeps the decision
- **WHEN** the implementer packet and the reviewer packet are printed for the same item
- **THEN** both list the same valid decisions

#### Scenario: Listing is not authority
- **WHEN** a decision is listed in a packet
- **THEN** authorization still depends on the approval check

### Requirement: Evidence file inside the worktree
`attempt transition` SHALL refuse an `--evidence-file` path that the verification gate would report as an uncommitted change, before it parses the file or changes the attempt. The error SHALL name the path and the cause and SHALL say to write the file outside the project or under an ignored path. The command SHALL NOT move or delete the file.

#### Scenario: Untracked file in the worktree
- **WHEN** `--evidence-file` names an untracked, non-ignored file inside the project
- **THEN** the command exits with an error that names the path and says it would leave the worktree dirty
- **AND** the attempt is not changed
- **AND** the file still exists

### Requirement: Early refusal is limited to dirty paths
The early refusal SHALL NOT apply to a path outside the project, an ignored path, a factory run-state path, or any path in a project that is not a git worktree.

#### Scenario: Not refused
- **WHEN** the evidence file is outside the project, ignored, under factory run-state, or the project is not a git worktree
- **THEN** the transition proceeds as before

### Requirement: Next selects ready work only
`idefactory next` SHALL build a packet only for a work item that is ready: status `todo`, not held, and every dependency done and not held. It SHALL apply the same rule with and without `--change`, and the same rule as `idefactory run`. When no item is ready it SHALL build no packet, SHALL return the `no-ready-work` blocked-state report with its existing exit code, and SHALL NOT fall back to a `todo` item that is not ready.

#### Scenario: Dependency not finished
- **WHEN** a change has a `todo` item that depends on an item that is not done, and no other item is ready
- **THEN** next with `--change` builds no packet
- **AND** the output is the `no-ready-work` report

#### Scenario: Ready item chosen over a waiting one
- **WHEN** an earlier `todo` item waits on an unfinished dependency and a later `todo` item has none
- **THEN** next builds the packet for the later item

#### Scenario: Across changes
- **WHEN** next runs with no `--change` and only one change has a ready item
- **THEN** the packet is for that item
- **AND** an item with an unfinished dependency in another change is not chosen

#### Scenario: Held item
- **WHEN** the only `todo` item is deferred or dropped
- **THEN** next builds no packet

#### Scenario: Run and next agree
- **WHEN** run stops with `no-ready-work` for a change
- **THEN** next for the same change builds no packet

### Requirement: Empty next names what waits
When next builds no packet and `todo` items that are not held remain, its text SHALL give the count and, for the first three, the dependency ids each waits on. With `--json` the result SHALL carry the same facts as `waiting`, a list of change, task, and unfinished dependency ids. Existing keys and the exit code SHALL be unchanged.

#### Scenario: Waiting list
- **WHEN** next builds no packet and two `todo` items wait on unfinished dependencies
- **THEN** the text states two items wait and names the dependency ids
- **AND** `--json` has `waiting` with two entries and `empty: true`

#### Scenario: Nothing to do
- **WHEN** every item is done or held
- **THEN** `waiting` is empty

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
Packets, run requests, and `idefactory requirements` SHALL list advisory checks separately from required ones with reason and promotion path. `idefactory requirements --json` SHALL keep `schemaVersion` 1 and include `advisory` and per-check `basis`. On non-zero exit in an initialized project, only classified `command.error`, deduplicated blocked-stop events, and per-item reports may be written.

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
- **AND** each required check has a `basis` of `explicit` or `registered`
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

### Requirement: Rejection findings are structured
A rejection MAY carry `findings`, a list of at most 50 records. Each record SHALL have non-empty string fields `id` (1 to 32 characters from `A-Z a-z 0-9 . _ -`, unique in the list), `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`, and no other field. `findings` SHALL be accepted only when moving to `rejected`, and SHALL be stored with the review verdict.

#### Scenario: Findings are stored
- **WHEN** a reviewer rejects an attempt in `awaiting-review` with two valid findings
- **THEN** the attempt's `evidence.review.findings` holds both records unchanged

#### Scenario: Security rejection findings
- **WHEN** a security reviewer rejects an attempt in `security-checking` with a valid finding
- **THEN** the attempt's `evidence.securityReview.findings` holds it

#### Scenario: Invalid finding is refused
- **WHEN** a rejection has a finding with a missing field, an unknown field, a severity of `high`, or an id that repeats
- **THEN** the command exits with an error that names the finding and the field
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Findings on another transition
- **WHEN** a transition to a state other than `rejected` carries `findings`
- **THEN** the command exits with an error that names `findings`
- **AND** the attempt is not changed

#### Scenario: Notes alone still work
- **WHEN** a reviewer rejects an attempt with `notes` and no `findings`
- **THEN** the attempt moves to `rejected` with the notes stored

### Requirement: Work item rejection count
The rejection count of a work item SHALL be the number of its attempts, for the same change and task, whose state is `rejected`. An abandoned attempt SHALL NOT count. The cap SHALL be the existing review rejection cap of 4, and a rejection that makes the count reach or exceed the cap SHALL be a capping rejection.

#### Scenario: Rejections across attempts
- **WHEN** three attempts of one work item have each been rejected
- **THEN** its rejection count is 3
- **AND** the next rejection of that work item is the capping rejection

#### Scenario: Abandon does not count
- **WHEN** one attempt of a work item was rejected and another was abandoned
- **THEN** its rejection count is 1

### Requirement: A clean rejection is defined
A rejection SHALL be clean when the rejecting identity differs from the attempt's implementer, no stored verification or security record of the attempt is malformed, has an issuer other than `cli` or `import`, or names another attempt, and no lockout is active.

#### Scenario: Failing or stale checks are not integrity violations
- **WHEN** an attempt has a failed or stale verification record that is its own, and a reviewer with another identity rejects it
- **THEN** the rejection is clean

### Requirement: A clean rejection below the cap opens the next attempt
When a clean rejection leaves the work item's rejection count below the cap, the same command SHALL open the next attempt for the work item, with the rejected attempt's role and model profile and a history entry with cause `after-rejection`, and SHALL append one `attempt.corrective-opened` event. No lockout and no resolver SHALL be needed to continue.

#### Scenario: Rejection below the cap continues
- **WHEN** a reviewer with an identity other than the implementer's rejects an attempt, and the work item's rejection count after it is 1
- **THEN** the work item's current attempt is a new attempt in `assigned`
- **AND** the rejected attempt file keeps its state and evidence
- **AND** no lockout exists
- **AND** the next `run` for the change prints an implementer request for the new attempt

#### Scenario: Packet already lists the findings
- **WHEN** the rejection carried two findings and the next implementer packet for the work item is printed
- **THEN** it lists both findings
- **AND** no `lockout` or `lead` command was run in between

#### Scenario: Security rejection continues the same way
- **WHEN** a security reviewer rejects an attempt in `security-checking` below the cap
- **THEN** the next attempt is opened as for a review rejection

#### Scenario: Opening fails
- **WHEN** the rejection is clean and below the cap and the next attempt cannot be started because the work item is held
- **THEN** the rejection stays recorded and the command exits 0
- **AND** its printed result says no attempt was opened and names the reason
- **AND** once the hold is cleared, `attempt start` creates the next attempt with history cause `after-rejection`

#### Scenario: Active lockout wins
- **WHEN** a lockout is active and a reviewer rejects an attempt
- **THEN** the rejection is recorded
- **AND** no new attempt is opened and no new lockout is written

### Requirement: The capping rejection writes a lockout
A rejection that makes the work item's rejection count reach or exceed the cap SHALL be recorded first. The factory SHALL then write a lockout with cause `retry-cap` that names the implementer as the locked agent, SHALL open no attempt, and SHALL close the latest run session for the change with stop reason `retry-cap`. `run` SHALL then stop on the lockout.

#### Scenario: Fourth rejection
- **WHEN** three attempts of a work item have been rejected and a clean rejection of the fourth is recorded
- **THEN** the fourth attempt is `rejected` with its findings stored
- **AND** one active lockout with cause `retry-cap` names its implementer
- **AND** the work item's current attempt is still the fourth attempt
- **AND** the command exits 0 and prints the lockout id and cause

#### Scenario: Rejection after a resolved cap lockout
- **WHEN** the `retry-cap` lockout was resolved, `attempt start` opened a fifth attempt, and a clean rejection of it is recorded
- **THEN** the rejection count is 5 and a new lockout with cause `retry-cap` is written
- **AND** no attempt is opened

#### Scenario: Cap closes the run session
- **WHEN** the capping rejection is recorded
- **THEN** the latest run session for the change is closed with stop reason `retry-cap`

### Requirement: Integrity violations write a lockout
A rejection whose rejecting identity equals the attempt's implementer SHALL write a lockout with cause `identity-conflict`. A rejection of an attempt with a stored check record that is malformed, has an issuer other than `cli` or `import`, or names another attempt SHALL write a lockout with cause `untrusted-evidence`. The rejection SHALL be recorded first, no attempt SHALL be opened, and the lockout SHALL name the implementer as the locked agent.

#### Scenario: Same identity rejects its own attempt
- **WHEN** the reviewer id equals the attempt's implementer id on a rejection below the cap
- **THEN** the rejection is recorded and no attempt is opened
- **AND** one active lockout with cause `identity-conflict` exists

#### Scenario: Untrusted evidence
- **WHEN** an attempt has a verification record whose attestation names another attempt, and a reviewer rejects it
- **THEN** the rejection is recorded and no attempt is opened
- **AND** one active lockout with cause `untrusted-evidence` exists

### Requirement: Distinct-identity review is unchanged
Completion SHALL still fail when the implementer and the reviewer of the accepted attempt are the same identity, including for an attempt opened as a corrective attempt. A rejection SHALL NOT change which identities may review.

#### Scenario: Same identity on a corrective attempt
- **WHEN** a corrective attempt is implemented and accepted by one identity
- **THEN** `complete` fails because the reviewer is not distinct from the implementer

#### Scenario: Different reviewer accepts
- **WHEN** the same corrective attempt is accepted by a different identity
- **THEN** `complete` is not refused for reviewer identity

### Requirement: Role packets include product context
Every role packet rendered by `idefactory next` and every role-scoped orchestration request rendered by `idefactory run` SHALL include a Product context section that lists the `.factory/product/` file paths and includes bounded excerpts for each filled file. Including `.factory/product/` SHALL NOT weaken single-role charter and history isolation.

#### Scenario: Next packet with filled product context
- **WHEN** `.factory/product/vision.md` and `.factory/product/constraints.md` are filled and `idefactory next` renders a work packet
- **THEN** the packet includes a Product context section with bounded excerpts of `vision.md` and `constraints.md`
- **AND** the packet names the `.factory/product/` file paths so the role can read more
- **AND** the packet still names only the active role's charter and history

#### Scenario: Run orchestration request with filled product context
- **WHEN** `.factory/product/glossary.md` is filled and `idefactory run` prints a role-scoped orchestration request
- **THEN** the request includes the Product context section with the bounded excerpt of `glossary.md` and the `.factory/product/` file paths

#### Scenario: Packet when no product context files are filled
- **WHEN** all `.factory/product/` files are unfilled templates or absent and `idefactory next` renders a work packet
- **THEN** the packet does not fail
- **AND** it does not include template placeholder text as product context

### Requirement: Implementer intent commands move attempts without JSON
The CLI SHALL provide `idefactory attempt begin`, `idefactory attempt ready`, and `idefactory attempt handoff` so each command performs one explicit transition without JSON. `attempt begin` SHALL move `assigned` to `implementing`. `attempt ready` SHALL move `implementing` or `red-confirmed` to `verifying` and refuse other states including `verifying`. `attempt handoff` SHALL move `verifying` to `security-checking` or `awaiting-review`.

#### Scenario: Implementer begins from assigned with identity
- **WHEN** an attempt is in `assigned` and the implementer runs `idefactory attempt begin <attemptId> --by engineer-1`
- **THEN** `implementerId` is recorded as `engineer-1`
- **AND** the attempt moves to `implementing` without writing JSON

#### Scenario: Implementer moves attempt to verification in one command
- **WHEN** an attempt is in `implementing` and the implementer runs `idefactory attempt ready <attemptId>` without `--evidence` or `--evidence-file`
- **THEN** the attempt moves to `verifying`
- **AND** its stored `evidence.baseRev` and `evidence.changedFiles` are populated from repository state

#### Scenario: Re-calling ready from verifying is refused
- **WHEN** an attempt is already in `verifying` and the implementer runs `idefactory attempt ready <attemptId>`
- **THEN** the command fails with a clear error directing the caller to `idefactory attempt handoff`
- **AND** the attempt remains in `verifying` unchanged

#### Scenario: Implementer hands off to review or security stage
- **WHEN** an attempt is in `verifying` with valid passing records for every required check and the implementer runs `idefactory attempt handoff <attemptId>`
- **THEN** the attempt moves to `security-checking` if the work item requires the security stage, and to `awaiting-review` otherwise

#### Scenario: Handoff refuses when a required check is unmet
- **WHEN** an attempt is in `verifying` with a missing or stale required check and the implementer runs `idefactory attempt handoff <attemptId>`
- **THEN** the command fails with the same blocked-state error as `attempt transition` naming the unmet checks
- **AND** the attempt remains in `verifying`

### Requirement: Reviewer intent commands record verdicts without JSON
The CLI SHALL provide `idefactory attempt accept` and `idefactory attempt reject` with `--by <id>`, `--note <text>`, `--outcome <met|partly|not met>`, and `--proportionality <fine|excessive|insufficient>` so reviewers record verdicts without JSON. In `security-checking`, they SHALL set `securityReviewerId` (`--outcome` and `--proportionality` optional). In `awaiting-review`, `attempt accept` SHALL require `--outcome` and `--proportionality` and move to `accepted` when `outcome` is not `not met`.

#### Scenario: Reviewer accepts without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt accept <attemptId> --by reviewer-1 --outcome met --proportionality fine --note "Slice outcome verified"`
- **THEN** the attempt moves to `accepted` with `reviewerId` `reviewer-1`, `outcome` `met`, `proportionality` `fine`, and the stored review note

#### Scenario: Reviewer rejects without JSON
- **WHEN** an attempt is in `awaiting-review` and a distinct reviewer runs `idefactory attempt reject <attemptId> --by reviewer-1 --outcome "not met" --proportionality excessive --note "Does not satisfy slice outcome"`
- **THEN** the attempt moves to `rejected` with `reviewerId` `reviewer-1`, `outcome` `not met`, `proportionality` `excessive`, and the stored review note
- **AND** corrective-attempt and lockout rules apply identically to `attempt transition`

#### Scenario: Security reviewer approves security stage
- **WHEN** an attempt is in `security-checking` with passing security checks and a distinct reviewer runs `idefactory attempt accept <attemptId> --by sec-1`
- **THEN** the attempt moves to `awaiting-review` with `evidence.securityReview.reviewerId` set to `sec-1` and verdict `ACCEPT`

### Requirement: Intent commands preserve transition validation and audit evidence
Every intent command SHALL run the same pre-write checks, identity validation, security-stage rules, clean-HEAD check validity, HALT guard, and audit ledger recording as `idefactory attempt transition`. `idefactory attempt transition` with `--evidence-file` and `--evidence` SHALL remain supported unchanged for auditability and structured `findings` payloads.

#### Scenario: Same identity rejected on security handoff
- **WHEN** `idefactory attempt accept <attemptId> --by <implementerId>` runs on an attempt in `security-checking` with the implementer's own identity
- **THEN** the command fails with `identity-conflict`
- **AND** the attempt file is unchanged

#### Scenario: Strict transition command still works
- **WHEN** a caller runs `idefactory attempt transition <attemptId> rejected --evidence-file <path>` with structured `findings`
- **THEN** the command behaves identically to before this change

### Requirement: Ready work is ordered by priority score
Among ready work items (status `todo`, not held, and every dependency done and not held), `idefactory next` and `idefactory run` SHALL select the item with the highest numeric `slice.priority` first (prioritized items before unprioritized ones), breaking ties by descending unfinished dependent count and then dotted task id. The same rule SHALL apply with and without `--change`.

#### Scenario: Higher-priority ready item is selected first
- **WHEN** two items are ready and the later task id has a higher numeric `slice.priority` than the earlier task id
- **THEN** `next` builds the packet for the higher-priority item
- **AND** `run` selects that same item

#### Scenario: Prioritized item ranks ahead of unprioritized item
- **WHEN** one ready item has a numeric `slice.priority` and another ready item has no priority
- **THEN** `next` selects the item with a numeric `slice.priority`

#### Scenario: Equal priority breaks ties by dependents then dotted task id
- **WHEN** two ready items have the same `slice.priority` (or neither has a priority) and one unblocks more unfinished dependents
- **THEN** `next` selects the item that unblocks more dependents, falling back to dotted task id order when tied

#### Scenario: Unready high-priority item is not selected
- **WHEN** a higher-priority item waits on an unfinished dependency while a lower-priority item is ready
- **THEN** `next` builds the packet for the lower-priority ready item

### Requirement: Work packet includes slice metadata
When a work item has `slice` metadata, `idefactory next` and `idefactory run` SHALL render a `Slice` section in the work packet showing the slice's `outcome`, `demo` script, `priority`, and `riskTier` when present. When a work item has no `slice` metadata, the packet SHALL omit the `Slice` section.

#### Scenario: Packet for a sliced work item
- **WHEN** `idefactory next` renders a packet for a work item carrying `slice.outcome`, `slice.demo`, `slice.priority`, and `slice.riskTier`
- **THEN** the packet includes a `Slice` section displaying those values

#### Scenario: Packet for an unsliced work item
- **WHEN** `idefactory next` renders a packet for a work item with no `slice` metadata
- **THEN** the packet omits the `Slice` section

### Requirement: Reviewer acceptance records outcome and proportionality
Moving an attempt from `awaiting-review` to `accepted` SHALL require `outcome` (`met`, `partly`, or `not met`) and `proportionality` (`fine`, `excessive`, or `insufficient`), and non-empty `notes` when `outcome` is `partly`. Both SHALL be stored on `attempt.evidence.review`. Rejections and security-stage transitions MAY supply them; when supplied, they SHALL be validated and stored on the corresponding review record.

#### Scenario: Reviewer accepts with outcome and proportionality
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` with a distinct `reviewerId`, `outcome` of `met`, and `proportionality` of `fine`
- **THEN** the attempt moves to `accepted`
- **AND** `attempt.evidence.review.outcome` is `met` and `attempt.evidence.review.proportionality` is `fine`

#### Scenario: Acceptance without outcome is refused
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` without `outcome`
- **THEN** the command exits with an error naming `outcome` and its allowed values (`met`, `partly`, `not met`)
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Acceptance without proportionality is refused
- **WHEN** an attempt in `awaiting-review` transitions to `accepted` without `proportionality`
- **THEN** the command exits with an error naming `proportionality` and its allowed values (`fine`, `excessive`, `insufficient`)
- **AND** the attempt file is byte-for-byte unchanged

#### Scenario: Invalid outcome or proportionality value is refused
- **WHEN** a transition supplies `outcome` of `partial` or `proportionality` of `high`
- **THEN** the command exits with an error naming the invalid field and allowed values
- **AND** the attempt file is byte-for-byte unchanged
