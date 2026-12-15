# Proposal

## Why

A read-only ICM Restructure audit of this repository (2026-12-15, after pulling origin) found low-cost legibility debt: a dead root file with no referrers, a leaked test-fixture artifact tracked at the root, an instruction section that never routes a cold session to `.factory/product/`, a cloud-acceptance runbook that names its records only by pattern, and self-hosted product files (`codebase-map.md`, `glossary.md`) stale by omission since 2026-12-08. The audit's larger ideas (System-map shelf, `backlog/` removal) were explicitly not approved.

## What Changes

- Delete `argv-seen.json` at the repository root (content `[]`; a fixture artifact that `test/fixtures/print-argv.mjs` writes into temp project dirs) and add `argv-seen.json` to `.gitignore` so it cannot be re-committed from a stray run.
- Move `feedback1.md` (2026-10-20 prose assessment, superseded, zero referrers) to `docs/archive/feedback1.md`. Nothing is deleted that has a referrer.
- Add one routing bullet to the shared instruction section in `templates/fragments/instructions.md` pointing at `.factory/product/` (vision, personas, glossary, constraints, codebase map), then re-render this repository's copies (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`) and rebuild `templates/adapter-history.json` through the normal adapter machinery.
- Name the two acceptance records explicitly in `docs/cloud-acceptance.md` (instead of only the `<provider>-<transport>.md` pattern), keeping `docs/acceptance/azure-devops-mcp.md` and `docs/acceptance/github-automation.md` in place because `test/cloud-acceptance-records.test.mjs` enforces their format.
- Refresh `.factory/product/codebase-map.md` in place for the 2026-12-09..15 work (attempt intents, plan review, risk tiers, value brief, stop-rules, tiers; `docs/` and `tools/` areas) without changing any cited path.
- Add the missing `planned` and `red-confirmed` attempt states to `.factory/product/glossary.md` so it matches `src/lib/attempt.mjs`.

## Capabilities

### New Capabilities
<!-- No new capability. -->

### Modified Capabilities
- `ide-adapters`: the shared instruction section written by init/upgrade additionally routes the session to `.factory/product/` product context.

## Impact

- Affected files: `templates/fragments/instructions.md`, rendered instruction sections in `AGENTS.md` / `CLAUDE.md` / `.github/copilot-instructions.md`, `templates/adapter-history.json`, `.factory/adapters.json` (via upgrade), `.gitignore`, `docs/cloud-acceptance.md`, new `docs/archive/feedback1.md`, deleted `argv-seen.json`, `.factory/product/codebase-map.md`, `.factory/product/glossary.md`.
- Tests that must pass: adapter-render and adapter-history tests (rendered copies match templates), guidance tests (instruction-section wording), product-context tests (paths/excerpts unchanged), cloud-acceptance-records test, and the full `npm test` suite as run by the GitHub CI `baseline` job on the pull request (local full-suite runs on this Windows machine are slow and environment-sensitive, so CI is the gate).
- Consumer installs receive the extra routing bullet on their next `idefactory upgrade` only when their marked section is unmodified; edited sections are preserved and reported as today.

## Out of scope

- No System-map shelf under `.factory/product/map/` and no `CONTEXT.md` contracts (considered in the audit; not approved here).
- No removal of `backlog/` or the `backlog.md` devDependency (leftover, held for a separate owner decision).
- No renames of adapter directories, no pointer-file replacement for `AGENTS.md`/`CLAUDE.md`, and no new `doctor` walk-test check or other gate.

## Outcome and cost

This proposal adds no gate, check, or lockout.
