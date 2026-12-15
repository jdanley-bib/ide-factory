# Design: Rebalance Reviewer for Value

## Context

Issue #91 builds on two completed dependencies:
- `#81` (`add-product-owner-role`, archived `2026-12-09`): introduces the Product Owner role and `openspec/changes/<change>/value-brief.md` with problem statement, outcome metric, non-goals, and slices.
- `#82` (`add-risk-tier-model`, archived `2026-12-14`): introduces `.factory/tiers.json` with risk tiers `T0`–`T3` and tier-driven check requirements.

Currently, `src/lib/attempt.mjs` validates a closed set of evidence keys (`reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `notes`, `findings`, `changedFiles`, `baseRev`) and persists `attempt.evidence.review` with `{ verdict, reviewerId, notes, findings, independenceLevel, recordedAt }`. Neither `attempt transition` nor `attempt accept` / `attempt reject` captures whether the diff achieved the slice's outcome or whether verification was proportional to the risk tier. `src/lib/insights.mjs` computes quality metrics (attempts per task, rejection share, first-pass verification) but has no visibility into over-testing (`excessive` proportionality).

## Goals / Non-Goals

**Goals:**
- Require `outcome` (`met`, `partly`, `not met`) and `proportionality` (`fine`, `excessive`, `insufficient`) on reviewer acceptance (`awaiting-review` → `accepted`), and fail closed when `outcome` is `not met`.
- Allow `outcome` and `proportionality` to be recorded optionally on rejections and security-stage transitions so `insights` can track excessive proportionality across both accepted and rejected reviews.
- Expose `--outcome` and `--proportionality` on `idefactory attempt accept` and `idefactory attempt reject` so reviewers can record them without hand-writing JSON.
- Update Reviewer and Security Reviewer charters and the `factory-review` skill (templates and installed copies) to evaluate the diff against the slice outcome, brief non-goals, and tier proportionality.
- Report the share of `excessive` proportionality verdicts (and outcome/proportionality counts) in `idefactory insights` text and JSON output.

**Non-Goals:**
- Changing reviewer identity/independence rules or human code-review tier gates.
- Blocking acceptance when `proportionality` is `excessive` or `insufficient` (only `outcome: "not met"` blocks acceptance).
- Backfilling historical attempts that predate this change.

## Decisions

1. **Closed enum constants in `src/lib/attempt.mjs`**:
   - `OUTCOME_VERDICTS = ['met', 'partly', 'not met']`
   - `PROPORTIONALITY_VERDICTS = ['fine', 'excessive', 'insufficient']`
   - Normalize by trimming string values before checking membership; reject any non-string or unknown value before mutating the attempt file.
2. **Where fields are required vs. optional**:
   - Required on `awaiting-review` → `accepted`: both `outcome` and `proportionality` must be present, and `outcome === 'not met'` is refused.
   - Optional on `rejected` and `security-checking` → `awaiting-review`: if supplied, validated and stored on `attempt.evidence.review` or `attempt.evidence.securityReview`.
   - `attempt preflight` runs the same validation path so reviewers see missing/invalid `outcome` or `proportionality` before mutating state.
3. **Storage shape on attempt records**:
   - Store `outcome` and `proportionality` directly on `attempt.evidence.review` (and `attempt.evidence.securityReview` when supplied) alongside `verdict`, `reviewerId`, and `notes`.
4. **Insights aggregation in `src/lib/insights.mjs`**:
   - Read `evidence.review.proportionality` and `evidence.review.outcome` (falling back to `evidence.securityReview` only if `evidence.review` is absent and the attempt was rejected at security review).
   - Compute `excessiveProportionality: share(excessiveCount, proportionalityTotal)` under `quality` (or a dedicated `reviewValue` sub-object under `quality`) plus `proportionalityCounts` and `outcomeCounts`.
   - Older attempts lacking these fields are omitted from the denominator and never counted as corrupt.

## Risks / Trade-offs

- **Existing tests and scripts calling `attempt accept` or `attempt transition ... accepted` without `outcome`/`proportionality`**: Those fixtures/tests will need to supply `--outcome` and `--proportionality` (or `outcome`/`proportionality` in evidence JSON). Updating them is part of the implementation tasks.
- **No `value-brief.md` on legacy or lightweight changes**: When a change has no `value-brief.md`, the reviewer evaluates `outcome` against the OpenSpec proposal's Why and the work packet's Scenarios/Slice outcome; charters and `factory-review` skill should state this fallback explicitly.

## Open Questions

1. **Should `outcome: "partly"` require a non-empty `notes` explanation on acceptance, or is `partly` allowed with or without notes?** (Current draft allows `partly` without requiring `notes`, while charters encourage noting what remains partial.)
2. **Should `security-checking` → `awaiting-review` (`attempt accept` by the security reviewer) also require `outcome` and `proportionality`, or keep them optional for the security stage and required only for product review (`awaiting-review` → `accepted`)?** (Current draft keeps them optional for `security-checking` and required for `awaiting-review` → `accepted`.)
3. **Should `proportionality: "insufficient"` remain advisory (recorded for `insights`, with the reviewer deciding whether to reject), or should it also block acceptance?** (Current draft keeps it advisory, matching issue #91's acceptance criteria which only block on `outcome: "not met"`.)
