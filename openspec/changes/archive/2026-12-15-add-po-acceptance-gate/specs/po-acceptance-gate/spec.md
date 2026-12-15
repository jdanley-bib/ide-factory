# Spec Delta: po-acceptance-gate

## Purpose

Judges a slice's demo against its value brief before completion: the PO agent records an outcome verdict bound to the demo it judged, a human PO accepts that verdict with final authority, and `complete` refuses a gated slice until both have happened.

## ADDED Requirements

### Requirement: PO agent records an outcome verdict bound to the demo
`idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id>` SHALL append a verdict record to `attempt.evidence.poAcceptance`, bound by CLI-derived digest and source revision to the latest demo record and to the slice outcome and criteria snapshot it judged. Callers SHALL NOT supply digests, revisions, or snapshots.

#### Scenario: ACCEPT verdict recorded against a valid demo
- **WHEN** the attempt is `accepted`, its latest demo record is `valid`, and `accept-outcome` runs with `--verdict ACCEPT --by po-agent-1`
- **THEN** the attempt gains a PO verdict record naming `ACCEPT`, `po-agent-1`, the demo digest and source revision it judged, and the slice outcome and criteria snapshot

#### Scenario: Missing or stale demo is refused
- **WHEN** the attempt has no demo record, or its latest demo record reports `stale`
- **THEN** `accept-outcome` exits non-zero with a classified error naming `idefactory demo status <attemptId>`
- **AND** no verdict record is written

#### Scenario: Wrong attempt state or implementer identity is refused
- **WHEN** the attempt is not `accepted`, or `--by` equals the attempt's `implementerId`
- **THEN** `accept-outcome` exits non-zero with a classified error
- **AND** no verdict record is written

#### Scenario: Unknown attempt is refused
- **WHEN** the attempt id names no attempt file
- **THEN** `accept-outcome` exits non-zero naming `attempt-not-found` and stores nothing

#### Scenario: Caller-supplied binding is refused
- **WHEN** `accept-outcome` runs with a caller-supplied `--digest` or `--source-revision` flag attempting to set the binding
- **THEN** the command exits non-zero naming the flag
- **AND** no verdict record is written

### Requirement: Verdict-specific inputs are required
`REJECT_OUTCOME` SHALL require at least one `--unmet "<criterion>"`; `ACCEPT_WITH_FOLLOWUP` SHALL require `--follow-up "<draft slice text>"` and MAY name partially unmet criteria with `--unmet`. A verdict missing its required input, or a value outside the three verdicts, SHALL write nothing.

#### Scenario: REJECT_OUTCOME without an unmet criterion
- **WHEN** `accept-outcome` runs with `--verdict REJECT_OUTCOME` and no `--unmet`
- **THEN** the command exits non-zero naming `--unmet` and no verdict record is written

#### Scenario: ACCEPT_WITH_FOLLOWUP without follow-up text
- **WHEN** `accept-outcome` runs with `--verdict ACCEPT_WITH_FOLLOWUP` and no `--follow-up`
- **THEN** the command exits non-zero naming `--follow-up` and no verdict record is written

#### Scenario: Unknown verdict value
- **WHEN** `--verdict` names a value outside `ACCEPT`, `ACCEPT_WITH_FOLLOWUP`, and `REJECT_OUTCOME`
- **THEN** the command exits non-zero naming `--verdict` and the allowed values, and nothing is written

### Requirement: ACCEPT_WITH_FOLLOWUP appends a draft follow-up slice to the brief
An `ACCEPT_WITH_FOLLOWUP` verdict SHALL, in the same command, append the follow-up text to `openspec/changes/<change>/value-brief.md` as a draft follow-up slice naming the source change, task, and any `--unmet` criteria. It SHALL NOT add a `tasks.md` entry or a `.factory/work/` item. When the brief is missing, nothing from the verdict SHALL be recorded.

#### Scenario: Follow-up draft appended to the brief
- **WHEN** `accept-outcome` runs with `--verdict ACCEPT_WITH_FOLLOWUP --follow-up "Slice: export audit log"` for a change with `value-brief.md`
- **THEN** the brief gains a draft follow-up slice containing that text and the source task
- **AND** no `tasks.md` entry and no work item are created

#### Scenario: Missing brief refuses atomically
- **WHEN** the change has no `value-brief.md`
- **THEN** `accept-outcome` exits non-zero with a classified error naming the missing brief
- **AND** no verdict record is written

### Requirement: REJECT_OUTCOME returns the work to the implementer
A `REJECT_OUTCOME` verdict SHALL move the attempt from `accepted` to `rejected` with the unmet criteria recorded on the verdict record. The next attempt's work packet for the same item SHALL list those unmet criteria as prior outcome rejections beside any prior review rejections.

#### Scenario: Rejected outcome reaches the next attempt
- **WHEN** a `REJECT_OUTCOME` verdict names criterion "user can export a report"
- **THEN** the attempt is `rejected` and its verdict record names that criterion
- **AND** the next work packet for the item lists it as a prior outcome rejection

### Requirement: Human PO acceptance binds to the latest PO verdict
`idefactory accept <attemptId> --by <human-id>` SHALL append a human acceptance record to the attempt holding the identity, note, time, and the digest of the latest PO verdict record it accepts. It SHALL refuse when there is no PO verdict or the latest verdict is `REJECT_OUTCOME`. Only a human acceptance whose digest matches the latest PO verdict satisfies the gate.

#### Scenario: Human accepts an ACCEPT verdict
- **WHEN** the latest PO verdict is `ACCEPT` and `idefactory accept <attemptId> --by human-po` runs
- **THEN** the attempt gains a human acceptance record naming `human-po` and that verdict's digest

#### Scenario: Human acceptance refused after REJECT_OUTCOME
- **WHEN** the latest PO verdict is `REJECT_OUTCOME` and `idefactory accept` runs
- **THEN** the command exits non-zero and no human acceptance record is written

#### Scenario: A newer PO verdict supersedes a human acceptance
- **WHEN** a human accepted verdict V1 and a new PO verdict V2 is later recorded on the same attempt
- **THEN** the human acceptance of V1 does not satisfy the gate for V2
- **AND** `complete` is refused until a human accepts V2

### Requirement: PO verdicts and human acceptances are append-only
Every PO verdict and human acceptance SHALL be kept on the attempt in order and SHALL NOT be replaced, edited, or deleted by a later recording. Readers SHALL use the latest PO verdict record, and only a human acceptance bound to that record's digest.

#### Scenario: Second verdict appends
- **WHEN** a second `accept-outcome` verdict is recorded on an attempt that already holds one
- **THEN** both records are kept in order and the gate evaluates the later one

### Requirement: Outcome gate is configurable per tier
Each tier in `.factory/tiers.json` MAY declare a boolean `outcomeAcceptance` field, defaulting to `false` for `T0` and `true` for `T1`–`T3`. The gate SHALL be enabled for a work item when its effective tier sets `outcomeAcceptance: true`, and disabled when the tier sets `false` or when `.factory/tiers.json` is absent.

#### Scenario: T0 requires no outcome acceptance
- **WHEN** a work item's effective tier is `T0` and `.factory/tiers.json` sets `T0.outcomeAcceptance` to `false`
- **THEN** `complete` requires no PO verdict and no human acceptance for that item

#### Scenario: No tiers file disables the gate
- **WHEN** `.factory/tiers.json` does not exist in a project
- **THEN** `complete` requires no outcome acceptance, exactly as before this change

### Requirement: Complete requires an accepted outcome for gated tiers
When the outcome gate is enabled for a work item, `complete` SHALL refuse unless the latest PO verdict is `ACCEPT` or `ACCEPT_WITH_FOLLOWUP`, a human acceptance bound to that verdict exists, and the verdict is not stale. The refusal SHALL be classified and name the resolving `accept-outcome` or `accept` command.

#### Scenario: Passing checks without an accepted outcome
- **WHEN** a T1 attempt is `accepted` with all required checks passing and no PO verdict recorded
- **THEN** `complete` exits non-zero naming `idefactory accept-outcome <attemptId>`
- **AND** the work item is not marked done

#### Scenario: PO ACCEPT without human acceptance
- **WHEN** the latest PO verdict is `ACCEPT` and no human acceptance bound to it exists
- **THEN** `complete` exits non-zero naming `idefactory accept <attemptId>`
- **AND** the work item is not marked done

#### Scenario: Both judgments present allow completion
- **WHEN** the latest PO verdict is `ACCEPT`, a human acceptance bound to it exists, and the verdict is not stale
- **THEN** `complete` proceeds on its existing criteria, including this gate

### Requirement: A stale PO verdict does not satisfy the gate
The latest PO verdict SHALL be stale when the demo it judged reports `stale` under `demo-evidence`, or when the work item's slice outcome or acceptance criteria no longer match the verdict's snapshot. `complete` SHALL refuse a stale verdict like a missing one, naming the commands to re-record the demo and re-judge.

#### Scenario: Demo goes stale after the verdict
- **WHEN** a product source file changes after a PO verdict was recorded so `demo status` reports `stale`
- **THEN** `complete` exits non-zero naming `idefactory demo record` and `idefactory accept-outcome`
- **AND** the work item is not marked done

#### Scenario: Criteria change after the verdict
- **WHEN** the work item's acceptance criteria change after a PO verdict snapshot was taken
- **THEN** `complete` exits non-zero naming `idefactory accept-outcome <attemptId>` to re-judge
