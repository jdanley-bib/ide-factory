# blocked-states Specification

## Purpose
Reports why factory work is stopped in one machine-readable shape: the unmet invariant, who can unblock it, which recovery commands exist, and whether retrying can help.

## Requirements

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

### Requirement: Responsible actor
The report SHALL name one actor from `human`, `independent-agent`, `implementing-agent`, or `tooling`, derived from the authority level of its first usable option. The actor SHALL be `human` whenever the next step is a human-level gate, and `independent-agent` whenever it needs an identity other than the implementer's. Each option SHALL also carry its authority level and enforcement label.

#### Scenario: Reviewer lockout
- **WHEN** the stop is a reviewer lockout
- **THEN** the actor is `independent-agent`
- **AND** the resolve option's level is `independent`

#### Scenario: Review needed
- **WHEN** the attempt awaits review
- **THEN** the actor is `independent-agent`

#### Scenario: Human gate
- **WHEN** the stop needs approval of a publish action
- **THEN** the actor is `human`

### Requirement: Recovery options
Each recovery option SHALL state an id, whether it is supported, the command to run when it is, the actor that may run it, and what it requires. When no supported option exists the report SHALL say there is no supported recovery, SHALL list the unsupported options with `supported: false` and no command, and SHALL name the human as the actor.

#### Scenario: Supported option
- **WHEN** an attempt was rejected and a new attempt can be started
- **THEN** the report lists the command that starts a new attempt as supported

#### Scenario: No supported recovery
- **WHEN** the stop has no command that resolves it
- **THEN** the report says there is no supported recovery
- **AND** every option has `supported: false` and no command
- **AND** the actor is `human`

### Requirement: Retry classification
The report SHALL classify retrying the same command as `safe` when the condition can clear without a change to any factory record, `only-after-change` when it repeats the same stop unless something recorded changes, or `never` when a repeat is known to be refused.

#### Scenario: Infrastructure failure
- **WHEN** the stop is `infrastructure-failure`
- **THEN** the retry class is `safe`

#### Scenario: Vacuous red
- **WHEN** the stop is `vacuous-red`
- **THEN** the retry class is `only-after-change`

#### Scenario: Retry cap
- **WHEN** the stop is `retry-cap`
- **THEN** the retry class is `never`

#### Scenario: Stale evidence
- **WHEN** the stop is `evidence-stale`
- **THEN** the retry class is `safe`

#### Scenario: Invalid evidence input
- **WHEN** the stop is `invalid-evidence-input`
- **THEN** the retry class is `safe`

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

### Requirement: Durable blocked record
When a blocked state is reported for a work item, the factory SHALL write the latest report to `.factory/blocked/<change>--<task>.json` and append a control event. A later run that finds the condition gone SHALL mark the record resolved with what resolved it. The record SHALL NOT decide whether work may proceed; live state SHALL.

#### Scenario: Record written
- **WHEN** a stop is reported for a work item
- **THEN** the record exists with the report and a time
- **AND** a control event names the invariant code, the actor, the retry class, and whether a supported resolving option for an agent existed

#### Scenario: Resolved by approval
- **WHEN** a human approval is recorded and the next run proceeds
- **THEN** the record is marked resolved and names the approval
- **AND** a control event records the resolution and its kind

#### Scenario: Stale record
- **WHEN** a record is open but live state shows no block
- **THEN** run proceeds and marks the record resolved

### Requirement: Agent guidance
Shipped run/build factory skills SHALL instruct agents to branch on blocked reports: run supported agent options, ask a human only when actor is `human`, stop on `never`, and never re-ask standing decisions. They SHALL also document bounded recovery for `invalid-evidence-input` and unchanged `unclassified` `attempt transition` stops via `attempt preflight`, stopping if state is ambiguous, changed, or human-gated.

#### Scenario: Skill reads the report
- **WHEN** a shipped factory-run skill is read
- **THEN** it names the actor, the supported flag, and the retry classes

#### Scenario: Skill does not re-ask
- **WHEN** a shipped factory-build skill is read
- **THEN** it says not to ask for a decision listed under standing decisions

#### Scenario: Skill names the evidence recovery
- **WHEN** a shipped factory-review skill is read
- **THEN** it names `invalid-evidence-input`, the preflight command, and the evidence file outside the project
- **AND** it says to stop when the attempt state changed or another gate applies

#### Scenario: Skill names the route for an existing stop
- **WHEN** a shipped factory-run skill is read
- **THEN** it says that an `unclassified` `attempt transition` stop with an unchanged attempt is handled by running the preflight and following the report it prints

### Requirement: Red-run stops are classified
A `verify run --red` that stops for `vacuous-red` or `retry-cap` SHALL fail with a blocked-state error carrying the matching invariant and the same message text as before, so that its stop is reportable and recordable.

#### Scenario: Vacuous red is a blocked error
- **WHEN** a red run exits zero
- **THEN** the command fails with invariant `vacuous-red`
- **AND** the message text is unchanged

#### Scenario: Retry cap is a blocked error
- **WHEN** the fourth identical red failure occurs
- **THEN** the command fails with invariant `retry-cap` and the message begins with `retry-cap:`

### Requirement: Vacuous red offers its matching method
The `vacuous-red` blocked report SHALL list a method proposal with reason class `already-satisfied` as its first recovery option, with the flags `--test-path` and `--kind`, available when the attempt is in a state that accepts proposals and holds a vacuous entry. The report's `propose-method` option SHALL state the attempt states the command accepts, matching the command's own refusal rules.

#### Scenario: Option order
- **WHEN** a `vacuous-red` report is built for an attempt in `implementing` with a vacuous entry
- **THEN** its first option is the `already-satisfied` proposal with the exact command and flags

#### Scenario: State text matches the command
- **WHEN** the report lists the `propose-method` option
- **THEN** its availability text names `planned`, `assigned`, and `implementing`

### Requirement: Advertised options are accepted
A recovery option that names an attempt state SHALL be accepted by its command in every state it names, and a test SHALL drive each such option in an allowed and a disallowed state to check it. An option SHALL NOT name a state its command refuses for a state reason.

#### Scenario: Method proposal states
- **WHEN** a `vacuous-red` report lists the method option for an attempt in `implementing`
- **THEN** running the listed command does not refuse for the attempt state

#### Scenario: Disallowed state
- **WHEN** the attempt is in `verifying`
- **THEN** the report does not list the method option and the command refuses for the state

#### Scenario: Table change without a command change
- **WHEN** an option names a state its command refuses
- **THEN** the conformance test fails naming the option and the state

### Requirement: Setup-incomplete stop
The `setup-incomplete` report SHALL have retry class `only-after-change`, SHALL list recording the setup decision first with authority `human`, and SHALL list `idefactory setup --detect` second with authority `agent`. Its actor SHALL be `human`.

#### Scenario: Option order
- **WHEN** a `setup-incomplete` report is built
- **THEN** its first option is recording the setup decision and its second is `idefactory setup --detect`

#### Scenario: Actor
- **WHEN** the report is printed
- **THEN** the actor is `human`

### Requirement: Text stops name the next step
When `run` or `next` stops with a blocked report, the text output SHALL print a `Next:` line naming the first supported option's command and who may run it: an agent, an identity other than the implementer, or a person. When no option is supported it SHALL say so and name a person. The JSON output SHALL be unchanged.

#### Scenario: Rejected attempt
- **WHEN** run stops with `rejected` and the first supported option starts a new attempt
- **THEN** the text output contains `Next: idefactory attempt start` with the change and task
- **AND** it says an agent may run it

#### Scenario: No supported option
- **WHEN** a stop has no supported option
- **THEN** the text says there is no supported recovery and names a person

#### Scenario: Text and JSON agree
- **WHEN** the same stop is printed in text and JSON
- **THEN** both name the same first option

### Requirement: Stale evidence stop
The `evidence-stale` stop SHALL offer a read-only option to show verification status, an option to repeat the same transition, and an option to run `verify run` for a check, each with the actor and requirement the table already states. Repeating the transition SHALL be listed as supported while the attempt is in `verifying` or `security-checking`. No option SHALL create, edit, copy, or reuse evidence outside `verify run`, and no option SHALL record an approval or accept the attempt.

#### Scenario: Agent recovers from a stray file
- **WHEN** the stop is `evidence-stale`, the attempt is in `verifying`, and the stray file is removed
- **THEN** repeating the transition succeeds without a new `verify run`
- **AND** the recorded check results are the ones from before the refusal

#### Scenario: Revision moved
- **WHEN** the stop is `evidence-stale` because the revision changed
- **THEN** the report lists the `verify run` option as supported

#### Scenario: Report names an agent actor
- **WHEN** the report is built for `evidence-stale`
- **THEN** the first supported resolving option is the transition repeat
- **AND** its actor is an agent, not the human

#### Scenario: Retry does not approve
- **WHEN** a repeated transition succeeds
- **THEN** the attempt is in `awaiting-review`
- **AND** no approval, acceptance, or completion is recorded

### Requirement: Unmet checks stop
The `checks-unmet` stop SHALL have retry class `only-after-change` and SHALL offer the read-only verification status option and the `verify run` option.

#### Scenario: Unmet checks report
- **WHEN** the report is built for `checks-unmet`
- **THEN** its retry class is `only-after-change`
- **AND** the `verify run` option is supported while the attempt is in `verifying`

### Requirement: Evidence stops resolve from live evaluation
An open `evidence-stale` or `checks-unmet` record SHALL be marked resolved when live evaluation shows every required check valid, in addition to the existing rules for a changed attempt or state. The resolution SHALL not run a check and SHALL NOT change any evidence.

#### Scenario: Cleared stale stop
- **WHEN** an `evidence-stale` record is open, the stray file is removed, and the next run finds every required check valid
- **THEN** the record is marked resolved
- **AND** a control event records the resolution

#### Scenario: Still stale
- **WHEN** the record is open and the worktree is still dirty
- **THEN** the record stays open

### Requirement: Evidence input refusals are classified
An `attempt transition` that is refused because its supplied evidence cannot be used SHALL fail with a blocked-state error that has code `invalid-evidence-input` and the same message text as before, and SHALL NOT change the attempt. The refusals covered are those listed in the scenarios below.

#### Scenario: Malformed inline JSON
- **WHEN** `--evidence` holds text that does not parse as JSON
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the message is the one the refusal printed before
- **AND** the attempt file is unchanged

#### Scenario: Quotes mangled by the shell
- **WHEN** `--evidence` holds `{reviewerId:alice,verdict:REJECT}` because the shell removed the quotation marks
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the attempt state and evidence are unchanged

#### Scenario: Evidence file that is not an object
- **WHEN** `--evidence-file` names a file that holds a JSON array
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Missing, empty, or unreadable file
- **WHEN** `--evidence-file` names a path that does not exist, is empty, is a directory, or cannot be read
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Flag misuse
- **WHEN** an evidence flag is given without a value, or both sources are given
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Evidence file inside the worktree
- **WHEN** `--evidence-file` names an untracked, non-ignored file inside the project
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the file still exists

#### Scenario: Unsupported key or contradicting verdict
- **WHEN** the evidence holds an unsupported key, a value of the wrong type, or a verdict that conflicts with the requested state
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the attempt is unchanged

#### Scenario: Caller-supplied check results
- **WHEN** the evidence holds a `red` or `verification` check result
- **THEN** the transition fails with code `invalid-evidence-input`

#### Scenario: Reviewer evidence left out
- **WHEN** a review transition has no `reviewerId` in the evidence and none on the attempt, or a security-stage transition has no `securityReviewerId` or the wrong verdict
- **THEN** the transition fails with code `invalid-evidence-input`
- **AND** the message is the one the refusal printed before

### Requirement: Other transition refusals keep their handling
A refusal of a gate precondition, an illegal state transition, a halt, a retry cap, or a security reviewer identity conflict SHALL keep its existing code and handling and SHALL NOT become `invalid-evidence-input`.

#### Scenario: Gate refusals keep their codes
- **WHEN** a transition to `awaiting-review` is refused for a stale check or an unrecorded check
- **THEN** its code is `evidence-stale` or `checks-unmet`

#### Scenario: Illegal transition stays unclassified
- **WHEN** the requested state is not allowed from the attempt's current state
- **THEN** the refusal is not `invalid-evidence-input`

### Requirement: Invalid evidence input stop
The `invalid-evidence-input` stop SHALL list a read-only option that runs `attempt preflight` for the same attempt and target state, which does not resolve the stop, and an option that repeats the transition with `--evidence-file`. The repeat SHALL have authority `independent` when the target state is `accepted` or `rejected`, and authority `agent` otherwise. No option SHALL create, edit, copy, or reuse evidence, record an approval, or accept the attempt.

#### Scenario: Reviewer rejection
- **WHEN** the stop is `invalid-evidence-input`, the target state is `rejected`, and the attempt is in `awaiting-review`
- **THEN** the first supported resolving option is the transition with `--evidence-file`
- **AND** its authority level is `independent` and its actor is not the implementing agent

#### Scenario: Implementer handoff
- **WHEN** the stop is `invalid-evidence-input`, the target state is `awaiting-review`, and the attempt is in `verifying`
- **THEN** the first supported resolving option is the transition with `--evidence-file`
- **AND** its authority level is `agent`

#### Scenario: Preflight listed
- **WHEN** the report is built for `invalid-evidence-input`
- **THEN** the preflight option is listed and does not resolve the stop

#### Scenario: A retry does not approve
- **WHEN** a repeated transition with a valid evidence file succeeds
- **THEN** the attempt is in the requested state
- **AND** no approval and no completion is recorded by the retry

### Requirement: The evidence retry is supported only while nothing else applies
The transition option of an `invalid-evidence-input` stop SHALL be listed as supported only while the attempt's current state allows the target state, no HALT file exists, and no reviewer lockout is active. No option SHALL name a transition when the target state is unknown.

#### Scenario: State no longer allows the target
- **WHEN** the attempt has already left the state that allows the target state
- **THEN** the transition option is not supported
- **AND** the report says there is no supported recovery and names a person

#### Scenario: Active lockout or halt
- **WHEN** a reviewer lockout is active or the HALT file exists
- **THEN** the transition option is not supported

#### Scenario: Unknown target state
- **WHEN** the report is built without a target state
- **THEN** no option names a transition

### Requirement: Evidence content is not persisted by a stop
A recorded stop for `invalid-evidence-input` SHALL write the control event and the per-item record with the table message and without the thrown message. Neither SHALL contain evidence text or any part of the evidence JSON. The text printed to the caller SHALL stay as it was.

#### Scenario: Secret-like text in bad evidence
- **WHEN** a transition fails with inline JSON that holds a secret-like token and does not parse
- **THEN** the token appears in no control event and no file under `.factory/blocked`
- **AND** the printed error is the one the refusal printed before

### Requirement: Evidence input stops are recorded
An `invalid-evidence-input` stop SHALL be recorded as a durable control event and as the per-item record for the attempt's work item. An open record SHALL be marked resolved by the existing rule when the attempt's state changes or a new attempt starts. Two identical refusals SHALL record one stop.

#### Scenario: Recorded
- **WHEN** a transition fails with `invalid-evidence-input`
- **THEN** a `blocked.recorded` event names the code, the actor, the retry class, and whether a supported agent option existed
- **AND** the per-item record exists for the attempt's change and task

#### Scenario: Resolved by the recovery
- **WHEN** the same transition later succeeds with a valid evidence file
- **THEN** the record is marked resolved by the state change

#### Scenario: Repeated refusal
- **WHEN** the same refusal happens twice with the attempt state unchanged
- **THEN** one `blocked.recorded` event exists

### Requirement: Handoff refusals are classified by check evidence
An `attempt transition` to `awaiting-review` that is refused for check evidence SHALL fail with a blocked-state error and the same message text as before. The code SHALL be `checks-unmet` when a required check has no passing record, else `evidence-stale`. The attempt SHALL NOT be changed. A missing red SHALL NOT refuse the transition.

#### Scenario: Stale check
- **WHEN** every required check has a passing record that is no longer valid because the worktree has an uncommitted change outside factory run-state
- **THEN** the transition fails with code `evidence-stale`
- **AND** the message is the one the refusal printed before
- **AND** the attempt state and history are unchanged

#### Scenario: Missing check
- **WHEN** a required check has no record
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Failed check
- **WHEN** the newest record for a required check failed
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Mixed causes
- **WHEN** one required check is stale and another has no record
- **THEN** the transition fails with code `checks-unmet`

#### Scenario: Stale gate still enforced
- **WHEN** the worktree is dirty and the transition is repeated
- **THEN** it is refused again with `evidence-stale`

#### Scenario: No red does not refuse
- **WHEN** every required check is valid and the attempt has no red record, exception, or method
- **THEN** the transition is accepted

### Requirement: The red-missing code is retired but readable
No command SHALL raise the blocked code `red-missing`. The blocked-state table SHALL keep its row so a stored record with that code still reads, and live evaluation SHALL mark an open `red-missing` record resolved with resolution `red-not-required`.

#### Scenario: Stored record is readable
- **WHEN** a record written before this change has the code `red-missing`
- **THEN** reading it, listing it, and printing its report succeed

#### Scenario: Open record resolves
- **WHEN** a `red-missing` record is open and the next run evaluates its change
- **THEN** the record is marked resolved with resolution `red-not-required`
- **AND** a control event records the resolution

#### Scenario: Nothing raises it
- **WHEN** a transition to `verifying` or `awaiting-review`, or completion, is refused
- **THEN** the code is not `red-missing`

### Requirement: A live attempt with evidence offers abandon
The `attempt-active` stop SHALL list an `abandon-attempt` option after `continue-attempt`, with authority `independent`, naming the attempt id. It SHALL be listed as supported only while the attempt's state is one `attempt abandon` accepts, no HALT file exists, no reviewer lockout is active, and the attempt is below the review-rejection retry cap.

#### Scenario: Stuck security-checking attempt
- **WHEN** `attempt start` is refused with `attempt-active` for an attempt in `security-checking`
- **THEN** the report lists `continue-attempt` first and `abandon-attempt` second
- **AND** `abandon-attempt` is supported and names `attempt abandon <attemptId>` with its authority `independent`

#### Scenario: Lockout, halt, or cap applies
- **WHEN** a reviewer lockout is active, HALT exists, or the attempt is at the retry cap
- **THEN** `abandon-attempt` is listed as not supported

### Requirement: A rejected or abandoned attempt stops the run by its state
When the current attempt is `rejected` or `abandoned`, `run` SHALL stop with the `attempt-rejected` invariant and a message that names the actual state. The report SHALL offer `resolve-lockout` while a lockout is active and `start-new-attempt` as supported only while no lockout is active.

#### Scenario: Abandoned current attempt
- **WHEN** `run` finds the work item's current attempt `abandoned`
- **THEN** it stops with invariant `attempt-rejected`
- **AND** the message says the attempt was abandoned, not rejected

#### Scenario: Start offered after abandon
- **WHEN** the current attempt is `abandoned` and no lockout is active
- **THEN** `start-new-attempt` is listed as supported

#### Scenario: Lockout still active
- **WHEN** the current attempt is `rejected` or `abandoned` and a lockout is active
- **THEN** `resolve-lockout` is listed as supported
- **AND** `start-new-attempt` is listed as not supported

### Requirement: A capped lockout stops for a person
When the active lockout has cause `retry-cap`, the `reviewer-lockout` report SHALL name the actor `human`, SHALL list the option `resolve-capped-lockout` with authority level `human` as its first usable option, and SHALL list `resolve-lockout` as not supported, and SHALL say the work item reached the rejection cap. A lockout with any other cause, or with no cause, SHALL keep `resolve-lockout` with authority level `independent`.

#### Scenario: Capped lockout report
- **WHEN** `run` stops on an active lockout with cause `retry-cap`
- **THEN** the report's actor and level are `human`
- **AND** `resolve-capped-lockout` is listed as supported and names `lockout resolve <id>`
- **AND** `resolve-lockout` is listed as not supported

#### Scenario: Integrity lockout report
- **WHEN** `run` stops on an active lockout with cause `identity-conflict` or `untrusted-evidence`
- **THEN** the report's first usable option is `resolve-lockout` with level `independent`

#### Scenario: Manual lockout report
- **WHEN** `run` stops on a lockout made with `idefactory lockout create`
- **THEN** the report is as it was before this change

### Requirement: Corrective continuation is reported
When a rejection opened a corrective attempt, `run` SHALL NOT stop with the `attempt-rejected` invariant for it, and the work item's current attempt SHALL be the new attempt.

#### Scenario: Run continues after a rejection
- **WHEN** a clean rejection below the cap opened the next attempt and `run` is called
- **THEN** `run` prints an implementer request for the new attempt
- **AND** it does not stop with `attempt-rejected`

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

### Requirement: Loop-detected blocked state
When the stuck detector fires, the blocked-state report SHALL use invariant code `loop-detected`, SHALL name the repeated check kind and diff hash, SHALL classify retry as `only-after-change`, and SHALL list supported recovery-ladder options when present with a human option last.

#### Scenario: Human option is last
- **WHEN** a `loop-detected` blocked state is built with supported recovery-ladder options available
- **THEN** the supported recovery-ladder options appear before the human option
- **AND** the human option is listed last

#### Scenario: No recovery ladder installed
- **WHEN** a `loop-detected` blocked state is built without recovery-ladder options
- **THEN** the report names the repeated check kind and diff hash and lists the human option

### Requirement: Self-recovery ladder for stuck steps
`src/lib/blocked-states.mjs` SHALL define an ordered self-recovery ladder as data containing the rungs `reread-spec-and-packet`, `shrink-item`, `fresh-context-role`, `stronger-model-profile` (with a `modelProfile` hint only, never choosing a model automatically), and `ask-reviewer-patch`. When a step stops with `loop-detected` or `unchanged-state`, the blocked-state report SHALL offer the next untried rung whose required authority the current actor holds, along with its recovery command.

#### Scenario: Next untried rung offered on loop-detected
- **WHEN** a step stops with `loop-detected` and no recovery rung has been tried yet
- **THEN** the blocked-state report lists the first eligible untried rung and its command
- **AND** the responsible actor is `implementing-agent`

#### Scenario: Tried rung is not repeated
- **WHEN** a rung has already been recorded as tried for the current stuck incident
- **THEN** the blocked-state report skips that rung and offers the next eligible untried rung

#### Scenario: Rung requiring higher authority is skipped
- **WHEN** the next untried rung requires `independent` authority and the current actor has `agent` authority
- **THEN** that rung is not offered to that actor

### Requirement: Exhausted ladder escalates to human with history
When all eligible rungs in the self-recovery ladder have been tried for the current stuck incident, the blocked-state report SHALL escalate to a `human`-level stop and SHALL include `rungsTried` listing the rungs attempted in order.

#### Scenario: All rungs tried produces human stop with rungsTried
- **WHEN** every eligible rung has been recorded as tried and the step stops again with `loop-detected`
- **THEN** the blocked-state report has responsible actor `human`
- **AND** the report lists all tried rungs in `rungsTried`

### Requirement: Parked work-item metadata and reporting
When a work item is parked for a human or external decision, its blocked-state record and run report SHALL include the park reason code, the human-facing question, and the structured unpark condition (`kind` of `human-decision`, `approval`, or `dependency-change`, plus its target reference). Run reports SHALL list parked items first ahead of other blocked or waiting details.

#### Scenario: Parked item report includes question and unpark condition
- **WHEN** a work item is parked on a `human-gate` stop
- **THEN** the blocked-state record and run report include the item id, reason code, question, and `approval` unpark condition

#### Scenario: Run report lists parked items first
- **WHEN** a run report summarizes a change that has both parked items and other status details
- **THEN** the parked items section appears before other status details in the report

### Requirement: Live-state unpark resolution
An open blocked-state record for a parked work item SHALL be marked resolved when live evaluation shows its unpark condition is satisfied (matching approval recorded, human decision recorded, or blocking dependency completed), consistent with live-state blocked-record resolution.

#### Scenario: Unpark resolves the blocked record
- **WHEN** a parked work item's unpark condition is satisfied on a subsequent run
- **THEN** its open blocked record under `.factory/blocked/` is marked resolved with the resolution kind
- **AND** a control event records the resolution

### Requirement: Triage approval stop
The `triage-approval-required` stop SHALL have retry class `only-after-change`, actor `human`, and level `human`. Its first recovery option SHALL be `triage-approve` (`idefactory triage approve {change} --approver <id> --decision <fix|no-fix> --note "<why>"`) with authority `human`, followed by the read-only `triage-status` option with authority `agent` and `resolves: false`.

#### Scenario: Triage approval report
- **WHEN** a `triage-approval-required` report is built for a triaged change
- **THEN** the actor and level are `human` and the retry class is `only-after-change`
- **AND** the first supported resolving option is `triage-approve`

#### Scenario: Live resolution after human triage approval
- **WHEN** an open `triage-approval-required` stop exists and a human runs `idefactory triage approve` for that change
- **THEN** the open stop is marked resolved with resolution kind `triage-approval`

### Requirement: Triage failure codes are classified
`triage-packet-invalid`, `triage-state-conflict`, and `triage-record-missing` SHALL be documented codes in the failure catalog with retry class `only-after-change`, so triage CLI failures report a classified code, actor, retry class, and recovery guidance in both text and `--json` output.

#### Scenario: Invalid triage packet error with json
- **WHEN** `idefactory triage record` fails schema validation with `--json`
- **THEN** stdout is one JSON object with invariant code `triage-packet-invalid` and retry class `only-after-change`

### Requirement: Scrap branch conflict is classified
`scrap-branch-in-use` SHALL be a documented code in the failure catalog with retry class `only-after-change`, so `idefactory scrap --delete-branch` failures when `factory/<change>` is checked out report a classified code, actor, retry class, and recovery guidance in both text and `--json` output.

#### Scenario: Branch in use error with json
- **WHEN** `idefactory scrap <change> --by alice --reason "restart" --confirm --delete-branch --json` fails because `factory/<change>` is checked out
- **THEN** stdout is one JSON object with invariant code `scrap-branch-in-use` and retry class `only-after-change`

### Requirement: Retained scrapped branch stop
The `scrapped-branch-present` stop SHALL be documented in the blocked-state table and failure catalog with retry class `only-after-change`, actor `human`, and level `human`. Its recovery option SHALL be `clear-scrapped-branch` (authority `human`, `supported: false`), instructing a person to delete or rename `factory/<change>` before restarting `<change>`.

#### Scenario: Retained scrapped branch report
- **WHEN** a `scrapped-branch-present` report is built for a change whose retained local `factory/<change>` branch still exists
- **THEN** the actor and level are `human` and the retry class is `only-after-change`
- **AND** the report names `clear-scrapped-branch` with delete or rename remediation for `factory/<change>`

#### Scenario: Live resolution after branch deletion or rename
- **WHEN** an open `scrapped-branch-present` stop exists and a human deletes or renames `factory/<change>` before running `sync-tasks`, `run`, or `board claim`
- **THEN** the open stop is marked resolved with resolution kind `branch-cleared`
