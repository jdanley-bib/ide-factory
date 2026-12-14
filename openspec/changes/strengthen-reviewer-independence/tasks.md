# Tasks

## 1. Authority Table Alignment

- [ ] 1.1 Mark `review-attempt` and `resolve-lockout` with `principalUnderV2: true` in `src/lib/authority.mjs` and verify with unit tests in `test/` that `describeGate` reports enforcement `identity` under policy version 1 and `principal` under policy version 2.

## 2. Attempt Principal Separation and Independence Levels

- [ ] 2.1 Record verified `implementerPrincipal` on `implementing` (under policy version 2) and optional adapter-supplied session id / model profile metadata (`IDEFACTORY_SESSION_ID`, `IDEFACTORY_MODEL_PROFILE`, or evidence fields `sessionId`, `modelProfile`) on `implementing` and `accepted` transitions in `src/lib/attempt.mjs`; verify with unit tests that metadata is stored without mutating legacy attempts.
- [ ] 2.2 Enforce distinct verified principals on `accepted` transitions under policy version 2 in `src/lib/attempt.mjs` (refusing with `identity-conflict` when implementer and reviewer share a verified principal and `verified-principal-required` when unverified) and record `independenceLevel` (`principal-independent`, `session-independent`, or `identity-only`) on accepted review evidence; verify with unit tests covering policy v2 refusal, policy v2 distinct-principal acceptance, policy v1 `session-independent` classification, policy v1 `identity-only` classification, and confirming `session-independent` does not bypass policy v2.

## 3. Lockout Resolution Against Rejected Attempt Implementer

- [ ] 3.1 Pass `attemptId`, `implementerId`, and `implementerPrincipal` from `afterRejection` in `src/lib/attempt.mjs` into `createLockout` in `src/lib/govern.mjs` and persist them as optional fields on `created.json`; verify with unit tests that factory-created lockouts record the link while manual and legacy lockouts remain valid.
- [ ] 3.2 Update `resolveLockout` in `src/lib/govern.mjs` to refuse resolution with `identity-conflict` when the resolver matches the linked rejected attempt's `implementerId` (or, under policy version 2, when the resolver's verified principal matches the implementer's verified principal); verify with unit tests covering refusal for the rejected attempt's implementer under policy v1 and v2 and successful resolution by a distinct verified principal.

## 4. Insights Independence Reporting

- [ ] 4.1 Extend `describeAttempt` and report formatting in `src/lib/insights.mjs` to report each accepted/finalized attempt's `independenceLevel` (`principal-independent`, `session-independent`, `identity-only`, or `unknown` for older attempts) and aggregate counts in both text and JSON output without leaking notes or secrets; verify with unit tests covering mixed levels and legacy attempts.

## 5. Full Suite Verification

- [ ] 5.1 Run the full test suite (`npm test`) and `npx -y @fission-ai/openspec validate strengthen-reviewer-independence --strict` and verify both exit 0 with no regressions.
