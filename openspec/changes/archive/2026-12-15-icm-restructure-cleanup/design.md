# Design

## Context

See proposal.md for motivation. The 2026-12-15 ICM Restructure audit (read-only; inventory, classification, referrer search, proposed migration map) found: `feedback1.md` and root `argv-seen.json` have zero in-tree referrers; the shared instruction section routes to rules/governance but never to `.factory/product/`; `docs/cloud-acceptance.md` reaches its two records only by naming pattern; `.factory/product/codebase-map.md` (last touched 2026-12-08) omits everything added since, and `glossary.md` omits attempt states that exist in `src/lib/attempt.mjs`. Outside-tree consumers (IDE host configs, scheduled automations, the deployed ado-bridge endpoint) cannot be enumerated from this tree; the human approved the low-risk set with that caveat noted, and held `backlog/` out of scope.

## Goals / Non-Goals

**Goals:**

- Remove or archive only files verified to have no in-tree referrer.
- Give a cold session a one-hop route from the instruction section to product context.
- Make the acceptance records findable from their runbook by name.
- Refresh self-hosted product files in place, without moving any path that code hardcodes.

**Non-Goals:**

- No new folder contracts, System-map shelf, adapter renames, or pointer-file scheme (see proposal Out of scope).
- No new gate, check, or lockout of any kind.

## Decisions

- **Edit the template source, never the rendered copies.** The routing bullet goes into `templates/fragments/instructions.md`; this repository's `AGENTS.md`, `CLAUDE.md`, and `.github/copilot-instructions.md` are then re-rendered through the normal upgrade path and `templates/adapter-history.json` is rebuilt with `scripts/build-adapter-history.mjs`. Alternative rejected: hand-editing the three copies, which the adapter-render tests would (correctly) reject and which would drift from the shipped template.
- **Archive `feedback1.md`; delete `argv-seen.json`.** ICM Restructure sends dead prose to an archive rather than deleting history, so the 2026-10-20 assessment moves to `docs/archive/feedback1.md`. `argv-seen.json` is different: its entire content is `[]`, it is written by `test/fixtures/print-argv.mjs` into temporary project directories during `test/argv-input.test.mjs`, and no code reads the root copy — so it is deleted and the filename added to `.gitignore` to keep a stray run from recommitting it.
- **Refresh product files in place; move nothing under `.factory/product/`.** `src/lib/product-context.mjs` hardcodes the five product filenames and packets excerpt them by path, so path stability is a contract. The refresh adds the post-2026-12-08 modules and areas (attempt intents, plan review, risk tiers, value brief, demo evidence, stop-rules, tiers, `docs/`, `tools/`) and the missing attempt states; every cited path must exist at verification time.
- **Index acceptance records by name; do not move them.** `docs/acceptance/<provider>-<transport>.md` is the record contract enforced by `test/cloud-acceptance-records.test.mjs`; the runbook gains explicit names, the records stay put.

## Risks / Trade-offs

- [Template change alters every consumer's marked instruction section] → Upgrade preserves edited sections and reports them, per existing adapter rules; the delta spec scenarios cover init, upgrade, and preservation. Cost is a few coincident lines in the section plus an adapter-history rebuild here.
- [A file judged dead is referenced from outside this tree] → In-tree referrer search found none for either file; the human approved this set knowing outside consumers (host configs, automations) cannot be enumerated from the tree. Rollback is a plain git revert, since both files are tracked.
- [`.gitignore` entry for `argv-seen.json` masks a future intentional fixture] → No in-tree fixture lives at that path (the argv fixture writes into temp dirs and reads them there); if a future test needs an in-tree copy, it can force-add or rename.

## Migration Plan

1. Content moves first: delete root `argv-seen.json` (+ `.gitignore`), `git mv feedback1.md docs/archive/feedback1.md`.
2. Template + render as one atomic step: edit `templates/fragments/instructions.md`, re-render this repo's marked sections, rebuild `templates/adapter-history.json` and `.factory/adapters.json`; adapter-render/history/guidance tests must pass before proceeding.
3. Docs and product refresh: `docs/cloud-acceptance.md` index, `.factory/product/codebase-map.md`, `.factory/product/glossary.md`.
4. Verify with `openspec validate icm-restructure-cleanup` locally and the full suite (`npm test`) in the GitHub CI `baseline` job on the pull request opened with `idefactory pr open icm-restructure-cleanup`; local full-suite runs on this Windows machine are slow and environment-sensitive and are not the gate.

Rollback at any point is `git revert` of the implementing commit(s); no consumer-side state is migrated, and `idefactory upgrade` on consumer projects is opt-in as usual.
