# Design: Strengthen Reviewer Independence

## Context

See `proposal.md` for motivation and observed consumer evidence. Today:
- `src/lib/principal.mjs` already provides `readPolicyVersion(project)`, `confirmPrincipal(project, claim)`, and `configuredPrincipalProvider(project)` for policy version 2.
- `src/lib/authority.mjs` lists `review-attempt` and `resolve-lockout` at level `independent` with enforcement `identity`, without `principalUnderV2: true`.
- `src/lib/attempt.mjs` records `implementerId` on `implementing` and `reviewerId` on `accepted` / `rejected`, but does not verify principals under policy version 2, does not capture adapter session/model-profile metadata for lightweight independence, and does not record an `independenceLevel`.
- `src/lib/govern.mjs` `resolveLockout` checks `resolver === created.agent` and confirms the resolver's principal under policy version 2, but `created.json` does not store `attemptId` or `implementerId` from the rejected attempt, and `resolveLockout` does not compare the resolver against the rejected attempt's implementer identity or verified principal.
- `src/lib/insights.mjs` summarizes attempt flow, quality, verification, friction, and cost metrics, but does not report reviewer independence levels.

## Goals / Non-Goals

**Goals:**
- Enforce distinct verified principals for implementer and reviewer on `accepted` transitions under policy version 2 using the existing `principal.mjs` verifier.
- Classify and persist `independenceLevel` (`principal-independent` | `session-independent` | `identity-only`) on accepted attempts, with an explicit lightweight `session-independent` path via IDE-adapter-recorded session id or model profile.
- Link factory-created lockouts to their triggering `attemptId` and `implementerId` (and implementer principal when present) and refuse lockout resolution by that implementer identity or verified principal.
- Surface per-attempt independence levels and aggregate counts in `idefactory insights` (text and JSON), treating legacy attempts without the field as `unknown`.

**Non-Goals:**
- Introducing new OAuth/OIDC/key-management infrastructure beyond `governance.principalVerifier`.
- Breaking policy version 1 workflows with mandatory principal verification.
- Changing how `idefactory lockout create` works for manual lockouts without an associated attempt (manual lockouts continue to enforce `resolver !== created.agent` and policy v2 principal verification).

## Decisions

### 1. Recording implementer and reviewer principals on attempts
- On `implementing` (under policy v2, or when principal metadata is supplied), confirm and store `attempt.implementerPrincipal = { provider, subject, issuer, verifiedAt }` using `confirmPrincipal(project, { provider, subject })`.
- On `accepted` under policy v2:
  - Require `attempt.implementerPrincipal` (or confirm it from `attempt.implementerId` if not yet stored on an in-flight attempt created before upgrade, failing closed with `verified-principal-required` if unconfirmed).
  - Confirm the reviewer's principal via `confirmPrincipal(project, { provider, subject: reviewerId })` and store it on `attempt.evidence.review.principal`.
  - Compare `(provider, subject)` of implementer and reviewer principals; if equal, throw `ClassifiedError('identity-conflict', ...)`.
- **Alternative considered**: Only verifying the reviewer principal and comparing `reviewerPrincipal.subject === attempt.implementerId`. Rejected because `implementerId` could be a role alias while the verifier maps to a canonical subject; verifying both principals ensures true principal-to-principal comparison.

### 2. Lightweight `session-independent` classification
- Accept optional adapter-supplied metadata on `implementing` and `accepted` transitions:
  - Environment variables (e.g., `IDEFACTORY_SESSION_ID`, `IDEFACTORY_MODEL_PROFILE`) or evidence fields (`sessionId`, `modelProfile`) recorded on `attempt.implementerSession` / `attempt.evidence.review.sessionId` and `attempt.implementerModelProfile` / `attempt.evidence.review.modelProfile`.
- Classification precedence on `accepted`:
  1. `principal-independent`: both implementer and reviewer have confirmed verified principals with distinct `(provider, subject)`.
  2. `session-independent`: not `principal-independent`, and either both sides recorded distinct non-empty session ids OR distinct non-empty model profiles.
  3. `identity-only`: distinct self-asserted `implementerId` and `reviewerId` only.
- Under policy version 2, only `principal-independent` is permitted; `session-independent` and `identity-only` are refused.
- **Alternative considered**: Treating `session-independent` as sufficient under policy v2. Rejected because issue #83 explicitly states: *"flagged as `session-independent`, not `principal-independent`"* and *"WHEN the implementer and reviewer share a verified principal under policy v2 THEN acceptance is refused."*

### 3. Linking lockouts to the rejected attempt's implementer
- In `afterRejection` (`src/lib/attempt.mjs`), pass `attemptId: attempt.id`, `implementerId: attempt.implementerId || null`, and `implementerPrincipal: attempt.implementerPrincipal || null` to `createLockout`.
- `createLockout` (`src/lib/govern.mjs`) persists optional `attemptId`, `implementerId`, and `implementerPrincipal` fields on `created.json` (preserving backwards compatibility with existing `created.json` records that lack them).
- In `resolveLockout` (`src/lib/govern.mjs`):
  - Refuse with `identity-conflict` if `resolver === created.agent` OR (when `created.implementerId` is present) `resolver === created.implementerId`.
  - Also, if `created.attemptId` is present and `created.implementerId` is absent, look up the attempt file if readable to check `attempt.implementerId`.
  - Under policy version 2, after `confirmPrincipal` confirms the resolver's principal, compare `(provider, subject)` against `created.implementerPrincipal` (or the linked attempt's `implementerPrincipal` / `created.agent` subject) and refuse with `identity-conflict` if they match.

### 4. Insights reporting format
- In `describeAttempt` (`src/lib/insights.mjs`), extract `independenceLevel` for attempts whose state is `accepted` or `finalized` (or `evidence.review.verdict === 'ACCEPT'`), defaulting to `'unknown'` for legacy attempts.
- Add an `independence` section to the insights JSON payload:
  - `counts`: `{ 'principal-independent': n, 'session-independent': n, 'identity-only': n, unknown: n }`
  - `attempts`: array of `{ id, change, taskId, independenceLevel }` for each accepted/finalized attempt (codes, ids, and labels only — no notes or secrets).
- Print a compact `Independence` block in text output showing the summary counts and each accepted attempt's id and level.

## Risks / Trade-offs

- **Policy v2 verifier latency on acceptance** → Uses the same `principalVerifier` subprocess and 5s timeout already used by `approve` and `lockout resolve`; no shell invocation (`shell: false`).
- **In-flight attempts created before this change** → Legacy accepted attempts without `independenceLevel` are reported as `unknown` in `insights` rather than marked corrupt; legacy lockouts without `attemptId` / `implementerId` continue to enforce `resolver !== created.agent`.
- **Self-reported session ids under policy v1** → `session-independent` is explicitly labeled as weaker than `principal-independent` so consumers and `insights` readers can distinguish adapter-recorded session separation from cryptographically/externally verified principal separation.
