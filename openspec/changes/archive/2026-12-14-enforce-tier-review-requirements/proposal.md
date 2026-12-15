# Proposal

## Why

Human gates currently attach only to approval tokens (`accept`, `complete`) and a verification profile's boolean `humanGate` flag, rather than the risk tier of the change. As a result, trivial `T0` work can be over-gated by a profile flag while high-risk `T2` and `T3` work can complete with only an agent review or an unverified approval. Enforcing tier-based human review and verified approval aligns human attention with actual risk.

## What Changes

- Add a dedicated `code-review` approval action to `APPROVAL_ACTIONS` (task- and revision-bound, `waivableByProfile: false`) and update the action-list text surfaces so human code review is recorded and audited separately from `complete`.
- Extend `.factory/tiers.json` (and the default scaffold in `templates/factory/tiers.json`) so each tier (`T0`–`T3`) maps to its required human review and approval requirements:
  - `T0`: no human review or human approval required; passing `lint` and `build` checks suffice to complete.
  - `T1`: no human code review required by this change (PO acceptance is handled separately by `add-po-acceptance-gate`).
  - `T2`: requires a valid `code-review` approval (distinct from an agent-only review and from the implementer) bound to the current clean HEAD before `complete` succeeds.
  - `T3`: requires governance policy version 2, a valid `code-review` approval, and a verified-principal `complete` approval before `complete` succeeds.
- Update `complete` (and requirement resolution in `resolveRequirements`) to fail closed when the work item's effective tier requires a `code-review` approval or verified-principal approval that is missing, naming the missing requirement in the blocked report.
- Update `doctor` to surface misconfigured tier review/approval definitions in `.factory/tiers.json` and to flag open `T3` items when policy version 2 or a principal verifier is not configured.
- Update the authority table with `verified-tier-approval` (`human`, enforcement `principal`) while recording `code-review` approvals through the existing `record-approval` gate (`human`, `identity`, `principalUnderV2: true`).

## Out of Scope

- The PO acceptance gate itself for `T1`/`T2` items (covered separately by `add-po-acceptance-gate`).
- Changing the `T0`–`T3` path-rule floor calculation or tier override workflow (already covered by `add-risk-tier-model`).
- Adding new external forge integrations or automated PR-merge behavior.

## Outcome and cost

- **Outcome**: Reduces both under-review of high-risk (`T2`/`T3`) changes and unnecessary human interruptions on trivial (`T0`) changes by tying human code review (`code-review`) and verified-principal approval directly to the effective risk tier.
- **Cost**: Adds a dedicated `code-review` row to `APPROVAL_ACTIONS` (requiring updates to the five action-list text surfaces enforced by the consistency test) and a fail-closed check in `complete` for `T2` (`code-review`) and `T3` (policy v2 + verified-principal approval), plus schema validation in `readTiersConfig` and `doctor`. Projects without `.factory/tiers.json` retain existing `profiles.json` `humanGate` behavior with zero added friction; `T0` items with `.factory/tiers.json` have less friction than profile-gated items because they require no human gate.

## Capabilities

### New Capabilities
<!-- None; this change extends existing risk, governance, and authority capabilities. -->

### Modified Capabilities
- `risk-tiers`: Extend `.factory/tiers.json` tier definitions and default template to declare required human review and verified-approval settings per tier (`T0`–`T3`).
- `risk-gates`: Add `code-review` to `APPROVAL_ACTIONS`, enforce tier-based `code-review` (`T2`) and policy-v2 verified-principal approval (`T3`) on `complete`, and allow `T0` items to complete without a human gate when `lint` and `build` pass.
- `human-governance`: Validate tier review/approval config and report missing policy v2 / principal verifier for open `T3` work in `doctor`, and list `code-review` in approve help and action-list texts.
- `authority-levels`: Add `verified-tier-approval` to the authority table so blocked reports show level `human` and enforcement `principal`.

## Impact

- `src/lib/approval-actions.mjs` and the five action-list text surfaces (governance rule text, README gates section, governance skill, command help, and approve error message)
- `templates/factory/tiers.json` and `src/lib/risk-tiers.mjs` (tier review/approval schema and validation)
- `src/lib/risk-gates.mjs`, `src/lib/complete.mjs`, and `src/lib/required-checks.mjs` (fail-closed tier review/approval enforcement and requirement disclosure)
- `src/lib/authority.mjs` and blocked-state reporting (authority entries and refusal messages naming missing review/approval)
- `src/lib/doctor.mjs` (validation of tier review config and `T3` policy v2 readiness)
- Unit and integration tests covering `T0`, `T2`, and `T3` completion, action-list consistency, and `doctor` diagnostics
