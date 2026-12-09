# defect-triage Specification

## Purpose

Defines a first-class, cloud-ready defect triage lifecycle distinct from implementation, producing a schema-validated triage packet and stopping at a human gate before implementation can begin.

## Requirements

### Requirement: Triage claim validates tracker state
`idefactory triage claim [<change>] --work-item <id>` (with `--snapshot <file>` for `mcp`) SHALL validate the factory tag and revision without requiring `openspec/changes/<change>/` to exist, deriving `triage-wi-<id>` when both `<change>` and `Custom.OpenSpecChange` are blank. It SHALL decide `not-triage` outside the triage state, `duplicate` for a claimed revision, `halted` under `HALT`, `skip` if active or approved, `resume` if waiting or needing reinvestigation, and `start` otherwise.

#### Scenario: Work item in triage state starts triage
- **WHEN** a tagged work item in the configured triage state is claimed for the first time
- **THEN** the decision is `start`
- **AND** the planned update moves the work item to the configured triage-in-progress state and does not print `idefactory run`

#### Scenario: Blank change field derives triage-wi-id
- **WHEN** `idefactory triage claim --work-item 4821` runs for a work item in the triage state with a blank `Custom.OpenSpecChange`
- **THEN** the derived change name is `triage-wi-4821`
- **AND** the claim plan writes `triage-wi-4821` to `Custom.OpenSpecChange` under `comment-and-transition` or `transition-only`

#### Scenario: Work item in Ready state is not claimed by triage
- **WHEN** `idefactory triage claim` runs for a work item in `board.states.ready`
- **THEN** the decision is `not-triage`
- **AND** no board write is planned or sent

#### Scenario: Revision-guarded triage claim under MCP
- **WHEN** `idefactory triage claim` decides `start` from a snapshot at revision 4 with transport `mcp`
- **THEN** the first update operation in the plan tests `/rev` equal to 4 before changing the work item state

### Requirement: Triage start begins a read-only investigation
`idefactory triage start <change>` SHALL create or resume a triage record under `.factory/triage/<change>.json` in state `investigating`, SHALL refuse when `HALT` exists or when triage is already approved without reopening, and SHALL NOT create `.factory/work/` items, start `idefactory run`, or open a pull request.

#### Scenario: Local triage start
- **WHEN** `idefactory triage start fix-billing-dup` runs in an initialized project without `HALT`
- **THEN** `.factory/triage/fix-billing-dup.json` records state `investigating`
- **AND** no `.factory/work/` item or run session is created

#### Scenario: HALT refuses triage start
- **WHEN** `HALT` exists and `idefactory triage start` runs
- **THEN** the command exits non-zero with code `halted`
- **AND** no triage record is written

### Requirement: Triage packet schema is validated on record
`idefactory triage record <change> --packet-file <file>` SHALL validate the supplied JSON packet against the fixed triage schema requiring: root cause analysis with `proven`, `assumed`, and `suspected` arrays; `reproSteps` and `whyNaiveReproMisses`; `introducingCandidates` entries each carrying an explicit `confidence` (`high`, `medium`, or `low`) and evidence; `recommendation` (`fix`, `no-fix`, or `needs-more-info`) with minimal `fixScopeOptions`; `openQuestions`; and `outOfScope`.

#### Scenario: Valid triage packet is recorded
- **WHEN** `idefactory triage record` receives a schema-valid packet file outside the project
- **THEN** `openspec/changes/<change>/triage-packet.json` and `openspec/changes/<change>/triage-packet.md` are written
- **AND** `.factory/triage/<change>.json` transitions to `awaiting-human-approval`

#### Scenario: Missing required RCA or confidence fields fail closed
- **WHEN** `idefactory triage record` receives a packet omitting `whyNaiveReproMisses` or an introducing candidate's `confidence`
- **THEN** the command exits non-zero with code `triage-packet-invalid`
- **AND** no triage packet artifact is written and triage state is unchanged

### Requirement: Triage stops at a human gate by default
Recording a valid triage packet SHALL stop the triage flow at a human gate (`triage-approval-required`, actor `human`) and SHALL NOT start `idefactory run`, create `.factory/work/` items, move the board story to `ready`, or open a pull request. When `board` is configured, board updates SHALL follow `triage.boardWritePolicy` (`comment-and-transition`, `transition-only`, `comment-only`, or `read-only`).

#### Scenario: Recorded packet produces human-gate stop
- **WHEN** `idefactory triage record <change> --packet-file <file> --json` succeeds
- **THEN** the JSON output reports state `awaiting-human-approval` and a `triage-approval-required` blocked report with actor `human`
- **AND** the first supported recovery option is `idefactory triage approve`

#### Scenario: Board write policy comment-only suppresses state transitions
- **WHEN** `triage.boardWritePolicy` is `comment-only` and `idefactory triage record` runs
- **THEN** only a summary comment operation is planned and no work item state transition is sent

#### Scenario: Board write policy read-only suppresses board writes
- **WHEN** `triage.boardWritePolicy` is `read-only` and `idefactory triage record` runs
- **THEN** no board transition or comment operation is planned or sent

### Requirement: Unapproved triage blocks implementation
`idefactory sync-tasks` and `idefactory run` SHALL refuse to implement a change that has a triage record in state `investigating`, `awaiting-human-approval`, `needs-reinvestigation`, or `closed-no-fix`, reporting blocked code `triage-approval-required` (or `triage-state-conflict` for `closed-no-fix`). Changes with no triage record SHALL NOT be affected.

#### Scenario: Run refused before triage approval
- **WHEN** `.factory/triage/<change>.json` is in `awaiting-human-approval` and `idefactory run --change <change>` runs
- **THEN** the command exits non-zero with invariant `triage-approval-required` and actor `human`
- **AND** no run session or work item attempt starts

#### Scenario: Greenfield change without triage record proceeds normally
- **WHEN** no `.factory/triage/<change>.json` exists and `idefactory sync-tasks <change>` or `idefactory run --change <change>` runs
- **THEN** neither command requires triage approval

### Requirement: Human approval unlocks the implement pipeline
`idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>"` SHALL require an approver distinct from the triaging agent (and a verified principal under policy version 2), append to `.factory/decisions.md`, and set state to `approved-for-implement` (`fix`) or `closed-no-fix` (`no-fix`). After `fix` approval, the same change MAY be staffed with `tasks.md` and claimed via `sync-tasks` -> `run` / `factory-cloud`.

#### Scenario: Human approves fix scope
- **WHEN** a distinct human approver runs `idefactory triage approve <change> --approver lead-human --decision fix --note "Approved minimal option A"`
- **THEN** `.factory/triage/<change>.json` transitions to `approved-for-implement` and `.factory/decisions.md` records the decision
- **AND** the open `triage-approval-required` stop is marked resolved
- **AND** subsequent `idefactory sync-tasks <change>` and `idefactory board claim <change>` are permitted

#### Scenario: Self-approval by triaging agent is refused
- **WHEN** `idefactory triage approve` is called with `--approver` equal to the recorded triaging agent identity
- **THEN** the command exits non-zero with code `identity-conflict`
- **AND** triage state remains `awaiting-human-approval`

#### Scenario: Human closes defect as no-fix
- **WHEN** a distinct human approver runs `idefactory triage approve <change> --approver lead-human --decision no-fix --note "Working as designed"`
- **THEN** `.factory/triage/<change>.json` transitions to `closed-no-fix`
- **AND** `idefactory run --change <change>` refuses implementation with `triage-state-conflict`

### Requirement: Human rejection returns triage for reinvestigation
`idefactory triage reject <change> --approver <id> --note "<why>"` SHALL require an approver distinct from the triaging agent (and a verified principal under policy version 2), SHALL append the rejection to `.factory/decisions.md`, and SHALL transition triage state to `needs-reinvestigation` so a follow-up triage session can record an updated packet.

#### Scenario: Rejected triage can be re-investigated
- **WHEN** a human runs `idefactory triage reject <change> --approver lead-human --note "Repro misses retry path"`
- **THEN** `.factory/triage/<change>.json` transitions to `needs-reinvestigation`
- **AND** a subsequent `idefactory triage claim` decides `resume`

### Requirement: Triage status is read-only
`idefactory triage status [<change>] [--json]` SHALL report triage session state, packet presence, and human-gate status using `schemaVersion: 1` with codes, ids, timestamps, and counts only, and SHALL write no files or events.

#### Scenario: Read-only triage status JSON
- **WHEN** `idefactory triage status <change> --json` runs
- **THEN** stdout is one JSON object with `schemaVersion: 1`, `change`, `state`, and `packetRecorded`
- **AND** no files or control events are written
