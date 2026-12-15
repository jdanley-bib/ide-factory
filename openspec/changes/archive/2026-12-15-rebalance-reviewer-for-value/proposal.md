# Proposal

## Why

The Reviewer charter currently accepts an attempt whenever every required check is valid and each scenario is validated by a test, without asking whether the diff actually achieves the change's Why, satisfies the slice's outcome, respects the value brief's non-goals, or uses verification proportional to the work item's risk tier. In the consumer repository `trader`, tests and hardening account for about 19% of commits and the decision log holds about 56 corrective, lockout, or recovery entries against about 17 product or policy decisions — a skew toward process and over-testing rather than product value.

Now that the Product Owner role and value brief (`add-product-owner-role`, #81) and risk tiers T0–T3 (`add-risk-tier-model`, #82) are in place, the reviewer can judge both outcome delivery and tier-proportional verification directly.

## What Changes

- Update the Reviewer charter, Security Reviewer charter, and `factory-review` skill (templates and installed copies) to check the diff against the slice outcome and the value brief's non-goals, and to judge whether verification is proportional to the work item's risk tier.
- Add two structured verdict fields to reviewer transition evidence:
  - `outcome`: `"met"` | `"partly"` | `"not met"`
  - `proportionality`: `"fine"` | `"excessive"` | `"insufficient"`
- Require both `outcome` and `proportionality` when accepting an attempt (`awaiting-review` → `accepted`), refuse acceptance whenever `outcome` is `"not met"`, and require a non-empty `notes` explanation when accepting with `outcome` `"partly"`.
- Extend `idefactory attempt accept` and `idefactory attempt reject` with `--outcome` and `--proportionality` flags, and extend `idefactory attempt transition` evidence validation and persistence to store both fields on `evidence.review` (and optionally on `evidence.securityReview` when supplied).
- Extend `idefactory insights` (text and `--json`) to report the share of `excessive` proportionality verdicts (and outcome/proportionality distributions) across reviewed attempts that carry those fields, while remaining backward-compatible with older attempts that lack them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `guided-build`: Add `outcome` and `proportionality` to allowed transition evidence keys and reviewer intent commands (`attempt accept`, `attempt reject`), require both fields on reviewer acceptance, and update Reviewer/Security Reviewer charters and `factory-review` skill guidance to evaluate slice outcomes, brief non-goals, and tier-proportional verification.
- `risk-gates`: Add an outcome gate on reviewer acceptance so an attempt whose `outcome` verdict is `not met` cannot transition to `accepted`.
- `performance-insights`: Report the share of `excessive` proportionality verdicts (and outcome/proportionality breakdown) in `idefactory insights` text and JSON output.

## Outcome and cost

- **Gate added**: Reviewer acceptance (`awaiting-review` → `accepted`) requires `outcome` (`met`, `partly`, `not met`) and `proportionality` (`fine`, `excessive`, `insufficient`), and fails closed when `outcome` is `not met`.
- **Observed friction / outcome served**: Addresses the skew toward test/hardening churn (~19% of commits and ~56 corrective/lockout/recovery entries vs. ~17 product/policy decisions in `trader`) by making the reviewer explicitly judge whether the diff achieves the slice outcome and respects brief non-goals, and by surfacing excessive-proportionality verdicts in `insights`.
- **Cost added**: Two short closed-enum fields on each reviewer acceptance (two CLI flags on `attempt accept` or two JSON keys in `--evidence-file`) and one additional validation check in `attempt transition` / `attempt preflight`. No extra model turn, no new external command, and no extra human approval step.

## Out of scope

- Changing who may review, reviewer independence rules, or human code-review tier requirements (covered by `enforce-tier-review-requirements` and `strengthen-reviewer-independence`).
- Blocking acceptance automatically on `proportionality: "excessive"` or `proportionality: "insufficient"` (proportionality is recorded and surfaced in `insights`; reviewers may still reject with findings when verification is insufficient).
- Adding a separate Product Owner acceptance gate after review.

## Impact

- `src/lib/attempt.mjs`: Evidence key allowlist, validation of `outcome` and `proportionality`, refusal of `accepted` when `outcome` is missing or `not met` or `proportionality` is missing, and persistence on `attempt.evidence.review` / `attempt.evidence.securityReview`.
- `src/lib/attempt-intent.mjs` and `src/cli.mjs` / `src/lib/command-help.mjs`: `--outcome` and `--proportionality` flags on `attempt accept` and `attempt reject`, plus help text.
- `src/lib/insights.mjs`: Aggregation and rendering (text and JSON) of `excessive` proportionality share and verdict counts, with safe handling for historical attempts lacking the fields.
- `templates/factory/agents/reviewer/charter.md`, `templates/factory/agents/security-reviewer/charter.md`, `.factory/agents/reviewer/charter.md`, `.factory/agents/security-reviewer/charter.md`, and `templates/skills/factory-review/SKILL.md` (plus installed skill copies under `.cursor/`, `.cline/`, `.claude/`, `.github/`, `.agents/`).
- Unit and CLI tests covering transition validation, intent commands, `insights`, and charter/skill sync.
