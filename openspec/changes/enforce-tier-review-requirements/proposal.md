# Proposal

## Why

Human gates currently attach only to approval tokens (`accept`, `complete`) and a verification profile's boolean `humanGate` flag, rather than the risk tier of the change. As a result, trivial `T0` work can be over-gated by a profile flag while high-risk `T2` and `T3` work can complete with only an agent review or an unverified approval. Enforcing tier-based human review and verified approval aligns human attention with actual risk.

## What Changes

- Extend `.factory/tiers.json` (and the default scaffold in `templates/factory/tiers.json`) so each tier (`T0`–`T3`) maps to its required human review and approval requirements:
  - `T0`: no human review or human approval required; passing `lint` and `build` checks suffice to complete.
  - `T1`: no human code review required by this change (PO acceptance is handled separately by `add-po-acceptance-gate`).
  - `T2`: requires a recorded human code review (distinct from an agent-only review and from the implementer) before `complete` succeeds.
  - `T3`: requires governance policy version 2 and a verified-principal approval before `complete` succeeds.
- Update `complete` (and requirement resolution in `resolveRequirements`) to fail closed when the work item's effective tier requires a human code review or verified-principal approval that is missing, naming the missing requirement in the blocked report.
- Update `doctor` to surface misconfigured tier review/approval definitions in `.factory/tiers.json` and to flag open `T3` items when policy version 2 or a principal verifier is not configured.
- Update the authority table so tier-required human code review and `T3` verified approval report level `human` with truthful enforcement labels (`identity` for `T2` human review under policy v1, `principal` for `T3` and policy v2).

## Out of Scope

- The PO acceptance gate itself for `T1`/`T2` items (covered separately by `add-po-acceptance-gate`).
- Changing the `T0`–`T3` path-rule floor calculation or tier override workflow (already covered by `add-risk-tier-model`).
- Adding new external forge integrations or automated PR-merge behavior.

## Outcome and cost

- **Outcome**: Reduces both under-review of high-risk (`T2`/`T3`) changes and unnecessary human interruptions on trivial (`T0`) changes by tying human code review and verified-principal approval directly to the effective risk tier.
- **Cost**: Adds a fail-closed check in `complete` for `T2` (human code review) and `T3` (policy v2 + verified-principal approval), plus schema validation in `readTiersConfig` and `doctor`. Projects without `.factory/tiers.json` retain existing `profiles.json` `humanGate` behavior with zero added friction; `T0` items with `.factory/tiers.json` have less friction than profile-gated items because they require no human gate.

## Capabilities

### New Capabilities
<!-- None; this change extends existing risk, governance, and authority capabilities. -->

### Modified Capabilities
- `risk-tiers`: Extend `.factory/tiers.json` tier definitions and default template to declare required human review and verified-approval settings per tier (`T0`–`T3`).
- `risk-gates`: Enforce tier-based human code review (`T2`) and policy-v2 verified-principal approval (`T3`) on `complete`, and allow `T0` items to complete without a human gate when `lint` and `build` pass.
- `human-governance`: Validate tier review/approval config and report missing policy v2 / principal verifier for open `T3` work in `doctor`.
- `authority-levels`: Add/align authority table entries for tier-required human code review and `T3` verified approval so blocked reports show level `human` and accurate enforcement (`identity` or `principal`).

## Impact

- `templates/factory/tiers.json` and `src/lib/risk-tiers.mjs` (tier review/approval schema and validation)
- `src/lib/risk-gates.mjs`, `src/lib/complete.mjs`, and `src/lib/required-checks.mjs` (fail-closed tier review/approval enforcement and requirement disclosure)
- `src/lib/authority.mjs` and blocked-state reporting (authority entries and refusal messages naming missing review/approval)
- `src/lib/doctor.mjs` (validation of tier review config and `T3` policy v2 readiness)
- Unit and integration tests covering `T0`, `T2`, and `T3` completion and `doctor` diagnostics
