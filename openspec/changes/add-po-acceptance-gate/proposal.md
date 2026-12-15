# Proposal: Add a PO acceptance gate that judges the demo against the brief

## Why

Completion checks evidence, red where required, and reviewer identity — it never asks whether the outcome was met. A slice can pass every check and be marked done without anyone comparing what was demoed to the value brief's outcome and acceptance criteria (in the consumer repository `trader`, no demo or acceptance step exists at all). Now that demo evidence is recordable per slice (`add-demo-evidence`, #95) and each work item carries a tier (`add-risk-tier-model`, #82), a Product Owner judgment at acceptance has something durable to judge: record the PO agent's verdict against the brief for each attempt, require a human PO to accept that verdict for T1 and above, and only then let `complete` finalize the slice.

## What Changes

- New `idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-agent-id>` command that records the PO agent's verdict on the attempt, bound to the work item's slice outcome and acceptance criteria and to the latest demo record it judged (its digest and source revision). `REJECT_OUTCOME` requires at least one `--unmet "<criterion>"` naming the unmet criterion; `ACCEPT_WITH_FOLLOWUP` requires the follow-up draft text and appends it as a draft follow-up slice to the change's `value-brief.md` in the same command.
- New `idefactory accept <attemptId> --by <human-po-id>` command that records the human PO's acceptance of the latest PO-agent verdict. The human holds final authority: no PO-agent verdict, however positive, completes a gated slice without it.
- **BREAKING** `idefactory complete` refuses (classified, naming the resolving command) for a work item whose effective tier requires outcome acceptance when the latest PO verdict is missing or stale, is `REJECT_OUTCOME`, or has no matching human acceptance. The refusal happens before any finalization journal or target is written, so the work item stays unfinished and recoverable.
- `REJECT_OUTCOME` returns the work to the implementer: the attempt is rejected with the unmet criteria recorded on it, and the next attempt's work packet for the same item carries those unmet criteria as prior outcome rejections.
- Per-tier gate configuration in `.factory/tiers.json` (boolean `outcomeAcceptance`, default `false` for `T0` and `true` for `T1`–`T3`, gate disabled when `.factory/tiers.json` is absent), validated by `idefactory doctor`, following the `planReview` precedent from `add-plan-review-gate` (#94).
- CLI help, failure-catalog and blocked-state entries, authority gates, and Product Owner guidance updates for the two new commands.

## Capabilities

### New Capabilities

- `po-acceptance-gate`: the PO agent's outcome verdict (`ACCEPT`, `ACCEPT_WITH_FOLLOWUP`, `REJECT_OUTCOME`) recorded on an attempt bound to the demo record and brief slice it judged, the human PO's acceptance of that verdict, per-tier gate configuration, follow-up slice drafting in the brief, and `complete` refusing a gated slice without an accepted outcome.

### Modified Capabilities

- `human-governance`: `idefactory accept` — identity rules for the human PO (never the implementer, the PO agent who judged, or the `product-owner` agent identity), verified-principal enforcement under governance policy version 2, `doctor` validation of the tier `outcomeAcceptance` setting, and CLI help for both new commands.
- `recoverable-finalization`: `complete` evaluates the outcome-acceptance gate before persisting its finalization journal, so a refusal writes no journal, changes no finalization target, and leaves the item resumable by the existing recovery rules once the outcome is accepted.

Confirmed against `openspec/specs/`: no `po-acceptance-gate` capability exists yet; `human-governance` already owns scoped human approvals, identity format, and choice of approver rules (with `plan-approve` as the precedent for a digest-bound human record outside the `approve` action table); `recoverable-finalization` already owns the rule that `complete` fails closed before the journal/commit point. `demo-evidence` is not modified — it records and reports the demo and explicitly makes no acceptance judgment; this change consumes its latest valid record. `risk-tiers` is not modified — the gate reads the effective tier it already resolves, as `plan-review-gate` does for `planReview`.

## Outcome and cost

- **Gate added**: a PO acceptance gate on completion. For tiers that require it (default `T1` and above), a slice is complete only after the PO agent compares the demo to the brief (`idefactory accept-outcome`) and a human PO accepts that verdict (`idefactory accept`); `REJECT_OUTCOME` sends the work back to the implementer with the unmet criterion attached.
- **Observed friction / outcome served**: today "done" means verified, not valuable — checks, red, and reviewer identity can all pass while the slice outcome in the brief is unmet, and nothing in the run records that anyone asked. Judging the demo against the brief before `complete` is the last point where an unmet outcome can be sent back cheaply, instead of surfacing as a post-release surprise.
- **Cost added**: one PO-agent judgment and one human CLI invocation per gated (T1+) attempt — plus a re-judgment and re-acceptance only when the demo, criteria, or verdict changes afterwards. A false `REJECT_OUTCOME` costs a rework loop, and `ACCEPT_WITH_FOLLOWUP` costs a brief edit that later slicing must pick up. Zero cost for `T0` items and for projects without `.factory/tiers.json`; no model turn is spent by the CLI itself (the PO agent's judgment is recorded, not performed, by `accept-outcome`).

## Out of scope

- Post-release outcome checks (see `record-release-outcomes`): this gate judges the demo at acceptance time only.
- Recording the demo itself (`add-demo-evidence`, merged): producing demo artifacts, executing the demo script, and judging artifact content beyond the PO agent reading them.
- Plan review (`add-plan-review-gate`, merged) and tier review/approval rules from `add-risk-tier-model`: the gate consumes the effective tier; it does not redefine tiers or their check kinds.
- Turning a follow-up draft into work: `ACCEPT_WITH_FOLLOWUP` appends a draft slice to the brief only — no `tasks.md` entry, no `.factory/work/` item, and no `sync-tasks` change in this change.
- Replacing the reviewer verdict: `attempt accept`/`attempt transition` reviewer acceptance is unchanged; the PO outcome verdict is an additional, later judgment.

## Impact

- New module `src/lib/po-acceptance.mjs` (verdict and human-acceptance records under `attempt.evidence`, demo/criteria binding and staleness, tier gate resolution, follow-up brief append), wired into `src/lib/run.mjs` (`accept-outcome`, `accept`), `src/lib/attempt.mjs` (the `accepted -> rejected` edge for `REJECT_OUTCOME` via `accept-outcome` only), `src/lib/complete.mjs` (gate evaluated before journaling), `src/lib/command-help.mjs`, `src/lib/failure-catalog.mjs`, `src/lib/blocked-states.mjs`, and `src/lib/authority.mjs`.
- `src/lib/risk-tiers.mjs` and `templates/factory/tiers.json`: optional boolean `outcomeAcceptance` per tier (default `false` for `T0`, `true` for `T1`–`T3`) and `doctor` validation, mirroring `planReview`.
- `src/lib/queue.mjs`: the implementer packet for a follow-up attempt names prior outcome rejections and their unmet criteria, beside the existing prior-rejection block.
- Templates and guidance: `templates/factory/governance.md`, the Product Owner charter (`templates/factory/agents/product-owner/charter.md`), and the `factory-review`/`factory-governance` skills describe who records which verdict.
- Tests: unit and CLI tests for verdict recording (all three verdicts), demo binding/staleness, human acceptance identity and policy-v2 rules, follow-up brief append, `REJECT_OUTCOME` return-to-implementer, `complete` refusal for T1+ without an accepted outcome (and no journal written), and `T0`/no-tiers bypass.
- Depends on #94 (`add-plan-review-gate`), #95 (`add-demo-evidence`), and #82 (`add-risk-tier-model`), all closed and present on `main` at authoring time (archived changes and specs merged; `#95` implemented in PR #139, `#94` in PR #138, `#82` archived in PR #133).
