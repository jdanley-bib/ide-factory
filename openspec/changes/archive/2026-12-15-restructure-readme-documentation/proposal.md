# Proposal

## Why

Jason Danley asked for a review of `README.md` for accuracy and usefulness, and a split into separate documents if that makes sense. It does: the file is 370 lines, 5,775 words, and 40,926 bytes, with `## Gates and stops` alone at 10,972 bytes (27% of the file, 12 subsections) and the command table at line 273 of 370, so a newcomer meets adapter-upgrade internals and stop rules before the quickstart pays off. Several changes that landed in code, specs, and tests in December 2026 never reached the README at all:

- The 10-role roster (`lead`, `product-owner`, `analyst`, `product-manager`, `architect`, `engineer`, `test-engineer`, `security-reviewer`, `reviewer`, `scribe` in `src/lib/layout.mjs` `ROLES`, `.factory/team.md`, and `.factory/routing.md`) appears nowhere in the README: `analyst`, `product-manager`, "discovery brief", "requirements brief", and "value brief" each occur zero times, and "How a change gets built" jumps from authoring straight to plan/build with no intake, discovery, or requirements step.
- Risk tiers exist as one sentence (`code-review` required by `T2`/`T3`). There is no `T0`/`T1`, no `.factory/tiers.json` table (per-tier checks, `planReview`, `outcomeAcceptance`, `humanCodeReview`/`verifiedApproval`/`requirePolicyV2`, `pathRules`), no `idefactory tier set` or lowering-decision rule, and no `plan approve` (the plan-review gate).
- Definition-of-done is absent (`definition-of-done` and `confirm-done` occur zero times), although `init` scaffolds `.factory/definition-of-done.json` and `complete`/`doctor` enforce its per-tier manual and derived items. The completion conditions in step 5 are therefore incomplete.
- The PO acceptance chain is absent: `idefactory accept-outcome` (PO agent verdict), `idefactory accept` (human PO), and how `demo record`/`demo status` feed them occur zero times as commands; the demo has only two command-table rows and no workflow.
- Whole command families are missing: `triage`, `scrap`, `watchdog`, `work unpark`, `verify import`, `attempt repoint`, `attempt recover`, `pr comment`, `plan approve`, and `tier set` each occur zero times. `authorize`/`revoke`, `autonomy report`, `insights`, `checks`, `requirements`, and `method` appear only in prose, never in the command table, which has 29 rows against 114 entries in `idefactory help --json`. The `run --accept-baseline` flag is also absent.
- Counts are stale: the README twice lists eleven slash commands, missing `factory-triage` and `factory-scrap`. The actual inventory is 13 commands (`COMMANDS` in `src/lib/adapters.mjs`, `templates/commands/`) and 20 skills (7 of them skill-only: `factory-cloud`, `factory-coordinator`, `factory-debug`, `factory-governance`, `factory-openspec`, `factory-tdd`, `factory-verify`).
- The five existing files under `docs/` are orphaned: the README links no `docs/` file at all (its only outbound file link is `tools/ado-bridge/README.md`), so `docs/cloud-acceptance.md`, the `docs/acceptance/` records, and `docs/watchdog-automation.md` are undiscoverable from the hub a reader lands on.

What is accurate today should stay accurate: the CI section (Node 24, Python 3.14, pinned Semgrep, `npx openspec validate --all`), the tool-selection/legacy/shared-skill-directory terms, the `code-review` T2/T3 claim, the setup governance flags, and the upgrade-migration flags including the `--force-roster` boundary are all test-pinned and correct.

## What Changes

- Restructure `README.md` into a concise hub: what the factory is, a short quickstart (`init`/`setup`/`doctor`/`upgrade`), a short "how a change gets built" lifecycle that includes the intake/discovery/requirements steps and the 10-role roster, a document map linking every living doc, and short pointers for this repository's CI and `Develop`. Detail moves out; the hub carries one-line summaries and links, not duplicated normative prose.
- Add `docs/install-and-tools.md`: full `init`/`setup` flags and argv encodings, tool selection and the shared skill directory (with the corrected 13-command / 20-skill counts per adapter), retirement and legacy layout, adapter upgrade (manifest, statuses, flags, extensions, `--plan-migrations`/`--apply-migrations` and the `--force-roster` boundary), the full installed-file tree, and where run state lives.
- Add `docs/team-and-workflow.md`: the 10-role roster and routing, intake → discovery → requirements → plan (including `plan approve`), product-context files, `sync-tasks` and task reconciliation, `next`/`run` packets and budgets, the build/review/security stages, `triage`, `scrap`, `work unpark`, and a pointer to `docs/watchdog-automation.md`.
- Add `docs/gates-tiers-and-done.md`: risk tiers `T0`–`T3` (checks, review configuration, `pathRules`, `tier set` and the lowering decision, `profiles.json` fallback), profile human gates, scoped and standing approvals with `authorize`/`revoke`/`reject` examples, notification recipes, definition-of-done (per-tier manual/derived items, `confirm-done`, `complete`/`doctor` enforcement), and the demo → PO verdict (`accept-outcome`) → human acceptance (`accept`) chain that gated tiers require before `complete`.
- Add `docs/attempts-evidence-and-recovery.md`: the attempt lifecycle including the zero-JSON intent commands, `repoint` and `recover`, transition evidence and every JSON-file flag with accepted encodings, `attempt preflight` recovery, verify reuse/import, optional red (method, exceptions, `red invalidate`, reopen, abandon), blocked states, autonomy report and insights, lockouts, and reflection/sharing.
- Add `docs/commands.md`: the complete command table reconciled entry-by-entry against `idefactory help --json`, plus contextual help.
- Add `docs/cloud-and-board.md`: the Azure DevOps board/cloud-run flow (`board`, `forge`, `pr open`/`comment`/`capture`, `mcp ack`/`record`/`pending`), linking the existing `docs/cloud-acceptance.md` runbook, the `docs/acceptance/` records, and `tools/ado-bridge/README.md`.
- Link the existing `docs/` files from the hub and from the topical docs. Their content does not move: `docs/acceptance/azure-devops-mcp.md` and `docs/acceptance/github-automation.md` keep their test-enforced front-matter format, `docs/cloud-acceptance.md` stays the acceptance runbook, `docs/watchdog-automation.md` stays the watchdog recipe, and `docs/archive/feedback1.md` stays archived prose.
- Fold the accuracy fixes above into the moved text rather than appending a second, contradicting layer: roster and lifecycle steps, tier table, definition-of-done, PO/demo acceptance, `plan approve`, the missing command families, the corrected 13/20 counts, and a complete installed-file tree (including `.factory/stop-rules.md`, `tiers.json`, `definition-of-done.json`, `checks.json`, and `.factory/README.md`). One nuance the rewrite must state correctly: upgrade migrations create absent agent charters/histories, product templates, and `tiers.json`, add missing `profiles.json` keys (or the whole file), and add `reflection.share` only as `undecided`; they deliberately do not rewrite `team.md`/`routing.md` (that stays `init --force-roster`), and the current migration catalog in `src/lib/install.mjs` does not create `definition-of-done.json` — the implementation must re-verify that catalog before writing the sentence, not assume it.
- Repoint, do not drop, every assertion the test suite makes on `README.md`: adjust the 16 test files that read the repository README (listed in `design.md`) to read the hub or the linked doc that now owns each statement, move the three section byte budgets with their sections, and extend the red-optional and Grok Build naming scans to the new docs. Update the four capabilities whose main specs name the README so their clauses name the documentation set instead.

This is not a CLI breaking change: no command, flag, file format, or gate changes. README section anchors do move, so external deep links to old README headings may break; that is accepted and called out in `design.md`.

## Capabilities

### New Capabilities

None. There is no documentation capability among the 62 capabilities in `openspec/specs/`, and repo precedent for documentation-only changes (`2026-12-15-icm-restructure-cleanup`, `2026-12-05-align-docs-with-optional-red`, `2026-10-23-document-approve-principal-flags`) declares no new capability and instead modifies the existing capabilities whose requirements name the documentation surface. This change follows that precedent; it does not use `skip_specs`, because main specs contain normative, test-enforced README clauses that genuinely change when sections move.

### Modified Capabilities

- `ide-adapters`: "Guidance states who resolves a lockout" and "Skill and README size budgets are enforced" now name the documentation set (hub plus linked `docs/` files) instead of `README.md` alone, and an added requirement pins the hub-and-linked-docs map itself.
- `human-governance`: "Documented approve example names principal flags", "Action lists agree", and "Notification recipes are documented" now point at the gates documentation that owns those texts.
- `guided-build`: "Shipped documentation agrees that red is optional" and "README lists only live blocked-state codes" now cover the linked docs as shipped documentation.
- `red-evidence-exceptions`: "Guidance matches the waiver rules" now names the documentation that owns the red-exception prose.

## Impact

- `README.md` shrinks from 40,926 bytes to a hub (target roughly 120–160 lines; the design records the exact budget decision). New files: `docs/install-and-tools.md`, `docs/team-and-workflow.md`, `docs/gates-tiers-and-done.md`, `docs/attempts-evidence-and-recovery.md`, `docs/commands.md`, `docs/cloud-and-board.md`.
- Tests: `test/guidance-budget.test.mjs`, `test/readme-adapters.test.mjs`, `test/readme-approve-example.test.mjs`, `test/install.test.mjs`, `test/authorize.test.mjs`, `test/notify-guidance.test.mjs`, `test/evidence-file.test.mjs`, `test/evidence-recovery-guidance.test.mjs`, `test/recovery-guidance.test.mjs`, `test/red-exceptions.test.mjs`, `test/docs-agree-on-red.test.mjs`, `test/guidance-wording.test.mjs`, `test/help-guidance.test.mjs`, `test/json-input-files.test.mjs`, `test/upgrade-migrations.test.mjs`, and `test/grok-build-naming.test.mjs` are repointed to the new homes; no assertion is deleted without an equivalent assertion on the moved text. Fixture-only `README.md` writes in `test/scrap.test.mjs`, `test/tier-review-requirements.test.mjs`, and `test/verification-evidence.test.mjs` are unaffected.
- Specs: delta specs under this change for the four modified capabilities; main specs are updated only when the change is archived. `.factory/product/codebase-map.md` gets its `docs/` area refreshed to name the new files.
- No `src/` behavior change, no new dependency, no `.factory/work/` queue change, and no change to the installed consumer layout: consumer projects still receive `.factory/README.md` and the same adapters from `idefactory init`/`upgrade`. This change documents this repository's own README/docs only.

## Out of scope

- Any CLI, gate, check, lockout, profile, tier, or template behavior change, including fixing the stale skill/command lists inside `templates/fragments/instructions.md` (the generated instruction section) and the 7-role `roles` map in `templates/factory/config.json`. Both are noted in `design.md` as adjacent inconsistencies for Jason to schedule separately; this change documents the roster and counts from `src/lib/layout.mjs` `ROLES` and `src/lib/adapters.mjs` `COMMANDS`, which are correct.
- Rewriting `src/lib/command-help.mjs` help prose. `docs/commands.md` reconciles against `idefactory help --json` output; where help itself is wrong, the task is to note it, not to fix help in this change.
- Adding a generator for the command table or a link checker to CI. The reconciliation is a one-time manual pass verified by test assertions, per the design decision below.
- Moving, renaming, or editing the substance of `docs/acceptance/*.md`, `docs/cloud-acceptance.md`, `docs/watchdog-automation.md`, or `docs/archive/feedback1.md`.
- Archiving this change or syncing its delta specs into `openspec/specs/`. Those remain separate human requests after implementation.

## Outcome and cost

This proposal adds no gate, check, or lockout.
