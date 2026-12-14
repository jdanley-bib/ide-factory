# Tasks

## 1. Tier review configuration and validation

- [ ] 1.1 Update `templates/factory/tiers.json` to add `review` objects for `T0`–`T3` (`T0`/`T1`: `humanCodeReview: false`, `T2`: `humanCodeReview: true`, `T3`: `humanCodeReview: true`, `verifiedApproval: true`, `requirePolicyV2: true`) and verify with a unit test that `idefactory install` scaffolds the expected `review` fields while preserving existing `.factory/tiers.json` files.
- [ ] 1.2 Extend `readTiersConfig` and `resolveEffectiveTier` in `src/lib/risk-tiers.mjs` to validate boolean `review` fields and apply tier defaults when `review` is omitted, and verify with unit tests covering valid configs, omitted `review` defaults, and non-boolean `review` errors.

## 2. Authority table and tier gate enforcement

- [ ] 2.1 Add `human-code-review` (`level: 'human'`, `enforcement: 'identity'`, `principalUnderV2: true`) and `verified-tier-approval` (`level: 'human'`, `enforcement: 'principal'`) to `AUTHORITY` in `src/lib/authority.mjs` and verify with authority table unit tests that levels and enforcement labels match under policy v1 and v2.
- [ ] 2.2 Implement tier-based completion gate checks in `src/lib/risk-gates.mjs` and `src/lib/complete.mjs` so `T0` completes without a human gate once `lint` and `build` pass, `T2` fails closed when human code review is missing (even with an agent review), and `T3` fails closed unless policy version is 2 and a verified-principal approval authorizes completion; verify with unit and integration tests for `T0`, `T2`, and `T3`.
- [ ] 2.3 Update `resolveRequirements` in `src/lib/required-checks.mjs` to surface tier-required human code review and `T3` verified-principal approval in requirement disclosure, and verify with unit tests on `idefactory requirements`.

## 3. Doctor diagnostics

- [ ] 3.1 Update `src/lib/doctor.mjs` to validate tier `review` configuration in `.factory/tiers.json` and fail when an open `T3` work item exists under policy version 1 or without a configured principal verifier, while keeping policy version 1 installs with no open `T3` items healthy; verify with `doctor` unit tests.
- [ ] 3.2 Run the full test suite (`npm test`) and verify all existing and new tests pass with zero regressions.
