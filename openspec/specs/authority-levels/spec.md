# authority-levels Specification

## Purpose
Defines the three factory authority levels (`agent`, `independent`, `human`), their enforcement labels, and the single machine-readable authority table used by CLI gates and guidance.

## Requirements

### Requirement: Three authority levels
Every gated action SHALL have exactly one authority level: `agent`, `independent`, or `human`. `agent` SHALL mean the agent doing the work may take the action. `independent` SHALL mean an identity other than the implementer's is required, which may be an agent. `human` SHALL mean a person must decide.

#### Scenario: Level meanings
- **WHEN** the authority help is read
- **THEN** it defines `agent`, `independent`, and `human` as above

#### Scenario: Actor derives from level
- **WHEN** a blocked-state option has level `independent`
- **THEN** its reported actor is `independent-agent`

### Requirement: One authority table
The levels SHALL be defined in one table that names each gate, its level, and how the CLI enforces it. Every recovery option in the blocked-state table SHALL have an entry in it.

#### Scenario: Table matches the blocked table
- **WHEN** a recovery option exists in the blocked-state table
- **THEN** the authority table has an entry for it

#### Scenario: Waiver level
- **WHEN** the table is read for red waive
- **THEN** its level is `independent`

### Requirement: Human-level gates
The table SHALL assign `human` to approving a publish, deploy, spend, or account action, approving a human gate, removing HALT, raising a cap or ceiling, and `--new-run` after `max-tokens` or `max-cost`.

#### Scenario: Resume level
- **WHEN** the table is read for resume
- **THEN** its level is `human`

#### Scenario: Spend ceiling reset
- **WHEN** the table is read for `--new-run` after `max-cost`
- **THEN** its level is `human`

### Requirement: Independent and agent gates
The table SHALL assign `independent` to resolving a lockout, red waive, red reuse, reconciliation apply, attempt reopen, attempt repoint over evidence, attempt abandon, and method or attempt review. It SHALL assign `agent` to method propose, red invalidate, attempt start, verify run, accepting a baseline with a reason, and `--new-run` within the cap. `review-attempt` and `resolve-lockout` SHALL report enforcement `identity` under policy version 1 and `principal` under policy version 2.

#### Scenario: Lockout resolution
- **WHEN** the table is read for lockout resolve
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Attempt review
- **WHEN** the table is read for review-attempt
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Attempt abandon
- **WHEN** the table is read for attempt abandon
- **THEN** its level is `independent`
- **AND** its enforcement is `identity`, and `principal` under policy version 2

#### Scenario: Method proposal
- **WHEN** the table is read for method propose
- **THEN** its level is `agent`

### Requirement: Enforcement is stated truthfully
Each table entry SHALL carry an enforcement label of `none`, `identity`, or `principal`. `identity` SHALL mean the CLI checks that the supplied identity differs from the implementer's or locked agent's. `principal` SHALL mean the policy version 2 verifier confirms it. Reports SHALL include the label beside the level and SHALL NOT claim that an identity proves a person.

#### Scenario: Report shows enforcement
- **WHEN** a blocked report lists the waiver option
- **THEN** the option shows level `independent` and enforcement `identity` or `principal`

#### Scenario: Human level with identity enforcement
- **WHEN** a report lists approving a publish action
- **THEN** it shows level `human` and says the factory expects a person and cannot verify one

### Requirement: Projects may raise a gate
`.factory/config.json` MAY set `authority.<gate>` to `human` for a gate in the table. A raise SHALL change the reported level and actor to `human` with source `config`. A value other than `human`, an unknown gate, or an entry that would lower a level SHALL be ignored and reported by doctor. A raise SHALL NOT change CLI enforcement.

#### Scenario: Raised gate
- **WHEN** the config sets `authority.red-waive` to `human`
- **THEN** the waive option reports level `human` and source `config`

#### Scenario: Lowering ignored
- **WHEN** the config sets `authority.approve` to `agent`
- **THEN** the gate keeps its table level
- **AND** doctor names the ignored entry

#### Scenario: Enforcement unchanged
- **WHEN** a gate is raised in config
- **THEN** the command still accepts exactly the identities it accepted before

### Requirement: Messages name what is needed
A refusal for an independent-level gate SHALL say that an identity other than the implementer's, or the locked agent's, is required. A refusal for a human-level gate SHALL say that a person is required. A message SHALL NOT call an independent-level gate a human action.

#### Scenario: Waiver refused for the implementer
- **WHEN** red waive is refused because the approver equals the implementer
- **THEN** the message says an identity other than the implementer's is required
- **AND** it does not say a human is required

#### Scenario: Approval refused
- **WHEN** a publish approval is refused for a missing approver
- **THEN** the message says a person is required

### Requirement: Capped lockout resolution is a human gate
The authority table SHALL contain the gate `resolve-capped-lockout` with level `human` and enforcement `none`, for resolving a lockout whose cause is `retry-cap`. The gate for resolving any other lockout SHALL stay `resolve-lockout` at level `independent`.

#### Scenario: Gate levels
- **WHEN** the table is read for `resolve-capped-lockout` and for `resolve-lockout`
- **THEN** the first is `human` with enforcement `none`
- **AND** the second is `independent` with enforcement `identity`

#### Scenario: Resolution event gate
- **WHEN** a lockout with cause `retry-cap` is resolved
- **THEN** the `lockout.resolved` event is recorded under `resolve-capped-lockout`
- **AND** a lockout with another cause is recorded under `resolve-lockout`

### Requirement: A notification carries no authority
A notifier hook SHALL NOT approve, resolve, waive, or record anything, and the authority table SHALL NOT gain a gate for configuring or running one. Whether a stop is human-level for notification SHALL be read from the same effective level that the blocked-state report shows, including a gate a project raised to `human` in its config.

#### Scenario: No new gate
- **WHEN** the authority table is read after this change
- **THEN** it has no entry for notifier hooks

#### Scenario: Raised gate notifies
- **WHEN** a project raised a gate to `human` in its config and a stop on that gate is recorded
- **THEN** the hooks that listen for `blocked` run for it

#### Scenario: Hook output is not a decision
- **WHEN** a hook prints text that looks like an approval or exits zero
- **THEN** no approval, resolution, or transition is recorded

### Requirement: Triage approval and rejection are human gates
The authority table SHALL contain `triage-approve` and `triage-reject` with level `human`, enforcement `identity`, and `principalUnderV2: true`, plus `triage-status` with level `agent`, enforcement `none`, and actor `tooling`. `EVENT_GATES` SHALL map `triage.approved` to `triage-approve` and `triage.rejected` to `triage-reject`.

#### Scenario: Triage gate levels
- **WHEN** the authority table is read for `triage-approve`, `triage-reject`, and `triage-status`
- **THEN** `triage-approve` and `triage-reject` are `human` with enforcement `identity` (and `principal` under policy version 2)
- **AND** `triage-status` is `agent` with enforcement `none`

#### Scenario: Triage approval event gate
- **WHEN** a `triage.approved` control event is evaluated by `gateForEvent`
- **THEN** it maps to `triage-approve`

### Requirement: Change scrapping and retained branch cleanup are human gates
The authority table SHALL contain `scrap-change` with level `human`, enforcement `identity`, and `principalUnderV2: true`, plus `clear-scrapped-branch` with level `human` and enforcement `none`. `EVENT_GATES` SHALL map `change.scrapped` to `scrap-change`.

#### Scenario: Scrap gate levels and enforcement
- **WHEN** the authority table is read for `scrap-change` and `clear-scrapped-branch`
- **THEN** `scrap-change` is `human` with enforcement `identity` (and `principal` under policy version 2)
- **AND** `clear-scrapped-branch` is `human` with enforcement `none`

#### Scenario: Scrap event gate mapping
- **WHEN** a `change.scrapped` control event is evaluated by `gateForEvent`
- **THEN** it maps to `scrap-change`

### Requirement: Verified tier approval gate
The authority table SHALL include `verified-tier-approval` with level `human` and enforcement `principal`. Recording a `code-review` approval SHALL use the existing `record-approval` gate (`human`, `identity`, `principalUnderV2: true`).

#### Scenario: Verified tier approval gate in authority table
- **WHEN** the authority table is read for `verified-tier-approval`
- **THEN** its level is `human`
- **AND** its enforcement is `principal`
