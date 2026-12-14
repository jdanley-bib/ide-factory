# Design

## Context

See `proposal.md` for motivation. Today, `.factory/tiers.json` maps `T0`–`T3` to required check kinds (`src/lib/risk-tiers.mjs`, `templates/factory/tiers.json`), while human gates in `complete` (`src/lib/complete.mjs`) and `risk-gates` (`src/lib/risk-gates.mjs`) still read only `profiles.json` `humanGate` and `governance.policyVersion`. `complete` also checks `attempt.reviewerId !== attempt.implementerId`, which enforces an independent reviewer (agent or human) rather than a human code review for `T2` or a verified-principal approval under policy v2 for `T3`.

## Goals / Non-Goals

**Goals:**
- Add a dedicated `code-review` action to `APPROVAL_ACTIONS` (`src/lib/approval-actions.mjs`) with `kind: 'gate'`, `binding: 'task and revision'`, and `waivableByProfile: false`, and update all five action-list text surfaces enforced by the consistency test.
- Declare per-tier review and approval requirements (`review.humanCodeReview`, `review.verifiedApproval`, `review.requirePolicyV2`) in `.factory/tiers.json` with safe defaults in `templates/factory/tiers.json`.
- Fail closed in `completeWorkItem` (`src/lib/complete.mjs`) when a tier's `code-review` (`T2`/`T3`) or policy-v2 verified-principal `complete` approval (`T3`) is missing, with clear blocked-state reporting naming the missing requirement.
- Allow `T0` work items (when `.factory/tiers.json` is active) to complete once `lint` and `build` pass without requiring a human gate.
- Surface invalid `review` config and open `T3` policy-v2 readiness gaps in `resolveRequirements` and `doctor`.

**Non-Goals:**
- Implementing PO acceptance for `T1`/`T2` (owned by `add-po-acceptance-gate`).
- Changing how `idefactory approve` verifies principals or how `tiers.json` path-rule floors are computed.
- Breaking projects that do not have `.factory/tiers.json` (they continue to use `profiles.json` `humanGate`).

## Decisions

### 1. Tier review schema in `.factory/tiers.json`
Each tier entry in `.factory/tiers.json` gains an optional `review` object:
```json
"review": {
  "humanCodeReview": false,
  "verifiedApproval": false,
  "requirePolicyV2": false
}
```
Defaults when `review` is omitted on an existing `.factory/tiers.json` entry: `T0`/`T1` default to all `false`; `T2` defaults to `humanCodeReview: true`; `T3` defaults to `humanCodeReview: true, verifiedApproval: true, requirePolicyV2: true`.
- *Alternative considered*: Hardcoding tier review rules in `risk-gates.mjs` without exposing them in `.factory/tiers.json`. Rejected because issue #90 explicitly requires mapping each tier to required reviewers and approvals in `.factory/tiers.json`, and making them declarative keeps `tiers.json` the single source of truth.

### 2. Dedicated `code-review` action in `APPROVAL_ACTIONS`
A `T2` (or `T3`) `humanCodeReview` requirement is satisfied by a valid scoped `code-review` approval bound to the attempt's change, task, and current clean HEAD with an approver distinct from `attempt.implementerId`. `code-review` is added to `APPROVAL_ACTIONS` with `kind: 'gate'`, `binding: 'task and revision'`, and `waivableByProfile: false` so a profile `humanGate: false` cannot waive it. An agent-only `attempt.reviewerId` or a `complete` approval alone does not satisfy `humanCodeReview`.
- *Alternative considered*: Reusing `complete` for `T2` human code review. Rejected because `complete` already means "profile completion gate cleared"; reusing it would blur audit records in `.factory/approvals/` and let a profile gate approval stand in for a human code review.

### 3. `T3` enforcement under policy version 2
When `requirePolicyV2` or `verifiedApproval` is true on the effective tier:
1. `complete` checks `readPolicyVersion(project) >= 2`. If policy version is 1, `complete` fails closed with a blocked error naming the `T3` policy version 2 requirement.
2. `complete` requires `evaluateAuthorization` for `complete` to succeed with a schema version 2 approval whose `principal.subject === approver` (already enforced by `evaluateAuthorization` at policy version 2). An unverified principal (schema v1 or missing/mismatched principal) is refused.

### 4. `T0` ungated completion
When `.factory/tiers.json` is present and the effective tier is `T0` with `humanCodeReview: false` and `verifiedApproval: false`, tier-driven gate evaluation in `complete` waives the legacy profile `humanGate` so `T0` items complete with only `lint` and `build` passing. Projects without `.factory/tiers.json` keep the existing `humanGateAllows` behavior unchanged.

## Risks / Trade-offs

- **Action-list text surface churn** → Adding `code-review` to `APPROVAL_ACTIONS` requires updating the governance rule text, README gates section, governance skill, command help, and approve error message; the existing action-list consistency test verifies all five stay in sync.
- **Existing `.factory/tiers.json` files without a `review` block** → Defaulting `T0`–`T3` review settings when `review` is omitted ensures existing installs get the intended tier protections without breaking JSON parsing, while explicit boolean fields override defaults.
- **Policy v1 projects with `T3` in `tiers.json`** → `doctor` only errors on missing policy v2 / verifier when an *open* work item has effective tier `T3`, so policy v1 projects without open `T3` items stay healthy.
