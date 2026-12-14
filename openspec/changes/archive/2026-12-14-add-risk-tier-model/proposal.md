# Proposal

## Why

Required verification checks currently follow keyword-inferred profiles in `.factory/profiles.json`, which spreads verification effort unevenly rather than concentrating it where risk actually lives. In consumer repos such as `trader` (where tests are 0.6x the size of product code and the domain is risk-heavy around money, fencing, and reconciliation), trivial changes can incur unnecessary verification overhead while sensitive paths rely on brittle keyword inference. Introducing a four-level risk tier model (`T0`–`T3`) driven by the value brief and touched file paths aligns required checks with actual risk and flags low-signal acceptance evidence.

## What Changes

- Add `.factory/tiers.json` (scaffolded on install when absent, preserved on upgrade) defining tiers `T0`–`T3`, their required check kinds (`T0`: lint and build; `T1`: unit and acceptance; `T2`: integration/contract, SAST, secret-scan, dependency-audit; `T3`: full suite and change record), and glob-based path rules (for example `**/payments/**` -> `T2`).
- Resolve each work item's effective tier from the PO-proposed tier (from `value-brief.md` / `factory.slice.riskTier` or item metadata), the task classifier fallback, and path rules matching files touched by the work item or diff, taking the highest applicable tier as the floor.
- Allow a human to raise a work item's tier freely, and allow lowering a tier below a matching path rule only when accompanied by a recorded decision entry in `.factory/decisions.md` capturing who lowered it and why.
- Drive required check resolution from the work item's effective tier when `.factory/tiers.json` is configured (so `T0` requires only lint and build, `T2` requires T2 checks, etc.), integrating with `risk-gates` so security-sensitive tiers (`T2`+) trigger the security stage when security-patterned checks are required.
- Detect and flag acceptance tests that only assert a file exists (e.g., `existsSync` / `stat` / `access` with no behavioral assertion) in the reviewer packet, and include a test-effort cap guideline for `T0` and `T1` in the work/reviewer packet.

## Capabilities

### New Capabilities
- `risk-tiers`: Defines `.factory/tiers.json` schema and defaults (`T0`–`T3`), path-rule tier floor calculation, PO/classifier tier proposal, human tier raising and decision-recorded lowering, tier-driven required check resolution, file-existence-only acceptance evidence detection in the reviewer packet, and `T0`/`T1` test-effort cap guidelines.

### Modified Capabilities
- `risk-gates`: Aligns `risk-gates` security-stage and required-check evaluation with tier-resolved checks so that work items assigned a tier requiring security-patterned checks (such as `T2` or `T3`) enter `security-checking` and require matching passing security evidence, while `T0` items require only lint and build without spurious security or test gates.

## Out of scope

- Per-tier review and approval rules (e.g., reviewer count, independent-review mandates, or human-gate overrides per tier) — tracked separately in `enforce-tier-review-requirements`.
- Changing existing approval schemas, standing authorizations, or revocation semantics in `risk-gates`.
- Automatically rewriting or deleting existing consumer `.factory/profiles.json` files; projects without `.factory/tiers.json` continue using `profiles.json` as before.

## Outcome and cost

- **Observed friction / outcome served**: Keyword-inferred verification profiles either over-test trivial changes or miss sensitive paths (money, auth, PII, rating/claims) when task titles omit keywords, and file-existence-only tests pass verification without validating behavior. Tier-based check selection with path-rule floors concentrates verification where risk is highest, keeps `T0` fast (lint + build only), and surfaces vacuous file-existence-only tests to the reviewer.
- **Cost added**:
  - One new config file (`.factory/tiers.json`) per project, with a small default template shipped by `idefactory install`.
  - Path-rule matching during requirement resolution and diff inspection (fast in-process glob matching over touched files).
  - Lowering a tier below a path rule requires recording a human decision in `.factory/decisions.md` (adds one explicit CLI/decision step only on intentional overrides).
  - Reviewer packet generation runs a lightweight static scan on changed test files to flag file-existence-only tests (advisory flag in the reviewer packet, not a hard lockout).

## Impact

- New module `src/lib/risk-tiers.mjs` for loading `.factory/tiers.json`, matching path rules, resolving effective tiers, validating tier-lowering decisions, and scanning test diffs for file-existence-only assertions.
- Updates to `src/lib/required-checks.mjs` and `src/lib/risk-gates.mjs` to resolve required checks from the effective tier when `.factory/tiers.json` is present.
- Updates to `src/lib/classify.mjs` and `src/lib/value-brief.mjs` to normalize and propagate `T0`–`T3` tier proposals.
- Updates to `src/lib/orchestrate.mjs` (and packet builders) to include the effective tier, `T0`/`T1` test-effort cap guideline, and file-existence-only test flags in the work and reviewer packets.
- Updates to `src/lib/install.mjs` and `templates/` to scaffold default `.factory/tiers.json` without overwriting existing files.
- CLI support (e.g., `idefactory tier set` / `requirements` output) for inspecting effective tiers and recording tier overrides with decisions.
