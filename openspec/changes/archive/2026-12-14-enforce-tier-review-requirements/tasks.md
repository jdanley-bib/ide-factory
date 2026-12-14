# Tasks

## 1. Tier review configuration and validation

- [x] 1.1 Update `templates/factory/tiers.json` to add `review` objects for `T0`–`T3` (`T0`/`T1`: `humanCodeReview: false`, `T2`: `humanCodeReview: true`, `T3`: `humanCodeReview: true`, `verifiedApproval: true`, `requirePolicyV2: true`) and verify with a unit test that `idefactory install` scaffolds the expected `review` fields while preserving existing `.factory/tiers.json` files.
- [x] 1.2 Extend `readTiersConfig` and `resolveEffectiveTier` in `src/lib/risk-tiers.mjs` to validate boolean `review` fields and apply tier defaults when `review` is omitted, and verify with unit tests covering valid configs, omitted `review` defaults, and non-boolean `review` errors.

## 2. Dedicated `code-review` action, authority table, and tier gate enforcement

- [x] 2.1 Add `code-review` (`kind: 'gate'`, `binding: 'task and revision'`, `waivableByProfile: false`) to `APPROVAL_ACTIONS` in `src/lib/approval-actions.mjs` and update the five action-list text surfaces (governance rule text, README gates section, governance skill, command help, approve help/error message); verify with the action-list consistency test and `idefactory help approve`.
- [x] 2.2 Add `verified-tier-approval` (`level: 'human'`, `enforcement: 'principal'`) to `AUTHORITY` in `src/lib/authority.mjs` and verify with authority table unit tests that level and enforcement match.
- [x] 2.3 Implement tier-based completion gate checks in `src/lib/risk-gates.mjs` and `src/lib/complete.mjs` so `T0` completes without a human gate once `lint` and `build` pass, `T2` fails closed when a valid `code-review` approval is missing (even with an agent review or a `complete` approval alone), and `T3` fails closed unless policy version is 2, a valid `code-review` approval exists, and a verified-principal `complete` approval authorizes completion; verify with unit and integration tests for `T0`, `T2`, and `T3`.
- [x] 2.4 Update `resolveRequirements` in `src/lib/required-checks.mjs` to surface tier-required `code-review` and `T3` verified-principal approval in requirement disclosure, and verify with unit tests on `idefactory requirements`.

## 3. Doctor diagnostics

- [x] 3.1 Update `src/lib/doctor.mjs` to validate tier `review` configuration in `.factory/tiers.json` and fail when an open `T3` work item exists under policy version 1 or without a configured principal verifier, while keeping policy version 1 installs with no open `T3` items healthy; verify with `doctor` unit tests.
- [x] 3.2 Run `npm test`, `npm run secretlint`, and `npx -y @fission-ai/openspec validate enforce-tier-review-requirements --strict`, and verify all pass with zero regressions.
