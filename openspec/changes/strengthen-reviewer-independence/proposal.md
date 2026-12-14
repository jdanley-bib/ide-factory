# Proposal: Strengthen Reviewer Independence

## Why

Under governance policy version 1, reviewer and resolver identities are self-asserted strings, so the same model session can act as both implementer and "independent" reviewer by passing a different id. Observed evidence from consumer usage (`trader`: 59 of 63 lockouts resolved by an agent id such as `lead` in a median of 1.7 minutes) shows that separation of duties becomes nominal when identities are unverified, even though genuine independent review catches real defects (such as concurrent-writer races). Strengthening reviewer independence under policy version 2, blocking lockout self-resolution by the rejected attempt's implementer, and surfacing independence levels in `insights` makes separation of duties enforceable where strict governance is enabled and transparent everywhere else.

## What Changes

- **Policy v2 principal separation on acceptance**: When governance policy version is 2, transitioning an attempt to `accepted` verifies the reviewer's principal through the configured principal verifier and refuses acceptance when the reviewer's verified principal matches the implementer's verified principal (or when the required verified principal is missing).
- **Lightweight session-independent path**: Support recording an IDE-adapter-supplied session identifier or distinct model profile on implementation and review transitions so a separate model session or profile can be classified as `session-independent` (explicitly distinct from `principal-independent`, never treated as satisfying policy v2 principal separation).
- **Lockout resolution refuses the rejected attempt's implementer**: `idefactory lockout resolve` refuses resolution not only when the resolver matches the lockout's `agent`, but also when the resolver matches the `implementerId` (or verified principal under policy v2) of the rejected attempt associated with the lockout.
- **Authority table alignment**: Mark `review-attempt` and `resolve-lockout` with `principalUnderV2: true` in `src/lib/authority.mjs` so reported enforcement truthfully reflects `principal` under policy version 2.
- **Independence reporting in `insights`**: Record the resolved independence level (`principal-independent`, `session-independent`, or `identity-only`) on accepted attempts and report the independence level of every accepted attempt (and summary counts) in `idefactory insights` text and JSON output.

## Out of Scope

- New identity or authentication infrastructure beyond the project-configured `governance.principalVerifier` that policy version 2 already verifies.
- Changing policy version 1 acceptance into a hard principal-verification failure (policy v1 continues to enforce distinct self-asserted identities and reports `session-independent` or `identity-only`).
- Modifying `.squad/` or shipping `GOLDEN_RULES.md`.

## Outcome and cost

- **Observed friction / outcome**: In consumer usage (`trader`), 59 of 63 lockouts were resolved by a self-asserted agent id (such as `lead`) in a median of 1.7 minutes, eroding separation of duties even though genuine independent review catches real defects (e.g., a concurrent-writer race on item 3.6). Enforcing distinct verified principals on policy v2 acceptance, blocking lockout resolution by the rejected attempt's implementer, and reporting independence levels in `insights` makes reviewer independence real under policy v2 and observable under policy v1.
- **Cost added**: Under policy version 2, `attempt transition ... accepted` invokes the configured `principalVerifier` (same 5s default timeout and fail-closed behavior already used by `approve` and `lockout resolve`) and refuses acceptance when implementer and reviewer share a verified principal. Under policy version 1, no new blocking gate is added for acceptance; lockout resolution performs one additional lookup of the associated rejected attempt's `implementerId` (if linked) before accepting a resolver.

## Capabilities

### New Capabilities
<!-- None; this change modifies existing governance, authority, attempt, and insights capabilities. -->

### Modified Capabilities
- `authority-levels`: Mark `review-attempt` and `resolve-lockout` as `principal` enforcement under policy version 2.
- `human-governance`: Refuse lockout resolution when the resolver matches the identity (or verified principal under policy v2) that implemented the rejected attempt.
- `attempt-ownership`: Require distinct verified principals for implementer and reviewer on acceptance under policy version 2, support adapter-recorded session/model-profile metadata for `session-independent` classification, and record the independence level on accepted attempts.
- `performance-insights`: Report the independence level of every accepted attempt in `idefactory insights` text and JSON output.

## Impact

- `src/lib/authority.mjs`: `AUTHORITY['review-attempt']` and `AUTHORITY['resolve-lockout']` gain `principalUnderV2: true`.
- `src/lib/attempt.mjs`: Implementer/reviewer principal verification under policy v2, optional adapter session/model-profile capture, independence level classification on `accepted`, and storing `attemptId` / `implementerId` context on factory-created lockouts.
- `src/lib/govern.mjs`: `createLockout` optional `attemptId` / `implementerId` link and `resolveLockout` refusal when resolver matches the rejected attempt's implementer (or verified principal under policy v2).
- `src/lib/insights.mjs`: Extract and report independence level per accepted attempt (and counts by level) in text and JSON output without leaking notes or secrets.
- Tests under `test/`: Unit and integration tests covering policy v2 acceptance refusal, `session-independent` vs `principal-independent` vs `identity-only` classification, lockout resolution refusal for the rejected attempt's implementer, authority table enforcement labels, and `insights` reporting.
