## 1. Attempt Evidence and Outcome Gate

- [x] 1.1 Add `outcome` (`met`, `partly`, `not met`) and `proportionality` (`fine`, `excessive`, `insufficient`) to the allowed evidence keys, validation, and storage in `src/lib/attempt.mjs`, requiring both on `awaiting-review` → `accepted`, refusing acceptance when `outcome` is `not met` or when `outcome` is `partly` without non-empty `notes` (including in `attempt preflight`). Verify with unit tests in `test/` covering valid acceptance, missing `outcome`, missing `proportionality`, invalid enum values, `outcome: "not met"` refusal, `outcome: "partly"` without `notes` refusal, and optional storage on `rejected` and `security-checking`.
- [x] 1.2 Add `--outcome` and `--proportionality` flags to `idefactory attempt accept` and `idefactory attempt reject` in `src/lib/attempt-intent.mjs`, `src/cli.mjs`, and `src/lib/command-help.mjs`, updating existing test fixtures that call `attempt accept` or `attempt transition ... accepted`. Verify with CLI tests for `attempt accept`, `attempt reject`, and `idefactory help attempt accept`.

## 2. Insights Reporting

- [x] 2.1 Extend `src/lib/insights.mjs` to aggregate `proportionality` and `outcome` verdicts from attempt records and report the share of `excessive` proportionality verdicts (plus counts by `proportionality` and `outcome`) in both text and `--json` output, skipping older attempts without those fields. Verify with unit tests in `test/` covering mixed proportionality verdicts, zero-sample/legacy attempts, and `--json` output shape.

## 3. Charters and Review Skill Guidance

- [x] 3.1 Update `templates/factory/agents/reviewer/charter.md`, `templates/factory/agents/security-reviewer/charter.md`, `.factory/agents/reviewer/charter.md`, `.factory/agents/security-reviewer/charter.md`, and `templates/skills/factory-review/SKILL.md` (and sync installed copies under `.cursor/`, `.cline/`, `.claude/`, `.github/`, `.agents/`) so reviewers check the diff against the slice outcome, the value brief's non-goals, and tier-proportional verification, and record `outcome` and `proportionality` verdicts. Verify with charter/skill tests and `npm test`.
