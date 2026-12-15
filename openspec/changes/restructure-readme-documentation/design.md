# Design

See `proposal.md` for motivation and the headline accuracy findings. This document records the current-state inventory the rewrite must preserve, the concrete document map, and the decisions that bind the implementation tasks.

## Context

### README size and structure today

`README.md` is 370 lines, 5,775 words, 40,926 bytes. Section sizes (top-level `##`):

| Section | Bytes | Lines |
| --- | ---: | ---: |
| Add it to a project | 3,229 | 49 |
| Choosing tools | 4,135 | 35 |
| Upgrading adapters | 5,346 | 44 |
| How a change gets built | 3,064 | 38 |
| Product context | 1,375 | 8 |
| Where run state lives | 1,587 | 11 |
| Gates and stops | 10,972 | 83 |
| Commands | 4,497 | 40 |
| Cloud runs from an Azure DevOps board | 3,655 | 18 |
| What gets installed | 1,546 | 22 |
| This repository's CI | 942 | 10 |
| Develop | 248 | 8 |

Only three sections carry byte budgets (`test/guidance-budget.test.mjs` `README_SECTION_BUDGETS`): `## How a change gets built` 3,064/3,500 bytes, `## Gates and stops` 10,972/16,000, `## Commands` 4,497/5,000 (90% of budget). The command table starts at line 273 of 370.

### Existing docs/

Five files, none linked from `README.md`:

| File | What it is |
| --- | --- |
| `docs/cloud-acceptance.md` | Acceptance runbook: seven required behaviors, record format. Living doc. |
| `docs/acceptance/azure-devops-mcp.md` | Acceptance record, every behavior `not-run`. Format enforced by `test/cloud-acceptance-records.test.mjs`. |
| `docs/acceptance/github-automation.md` | Acceptance record, `not-available` (no supported transport). |
| `docs/watchdog-automation.md` | Watchdog scan/ack schedule recipe (every 15 minutes). Living doc. |
| `docs/archive/feedback1.md` | Superseded 2026-10-20 assessment prose (296 lines). Archived. |

### Specs that name the README

`openspec/specs/` holds 62 capabilities; none is a documentation capability. Four main specs contain normative, test-enforced clauses about `README.md` text, and those clauses — not a new capability — are what this change modifies (precedent: `2026-12-15-icm-restructure-cleanup`, `2026-12-05-align-docs-with-optional-red`, `2026-10-23-document-approve-principal-flags`, none of which used `skip_specs`):

- `ide-adapters`: "Guidance states who resolves a lockout" (lockout resolver rule in the README) and "Skill and README size budgets are enforced" (budgets for `## How a change gets built`, `## Gates and stops`, `## Commands`).
- `human-governance`: "Documented approve example names principal flags", "Action lists agree" (README gates section lists exactly the action table), "Notification recipes are documented".
- `guided-build`: "Shipped documentation agrees that red is optional" (README completion step), "README lists only live blocked-state codes".
- `red-evidence-exceptions`: "Guidance matches the waiver rules" (README names `--invalid-red`/`red invalidate` and the waiver limits).

### Tests that assert on the repository README

16 test files read the repo `README.md` (three more files only write a scratch README inside temp projects and are unaffected). Every assertion below must survive the restructure, repointed to the file that now owns the text; none may be deleted without an equivalent assertion on the moved text:

| Test file | Pins in README today | New home |
| --- | --- | --- |
| `test/guidance-budget.test.mjs` | The three budgeted headings exist and fit 3,500/16,000/5,000 bytes | Budgets follow their sections into the linked docs; hub gets its own budget |
| `test/readme-adapters.test.mjs` | `## Upgrading adapters` contains 16 terms (manifest, history, `code 3`, flags, pin/unpin, extensions, 8 statuses) and the migration sentence; `## Choosing tools` contains 22 terms (tool ids, selection order, retirement, legacy); command-table row regexes for `upgrade`, `tools`, and `verify status`; absence of two stale sentences | `docs/install-and-tools.md`; row regexes to `docs/commands.md` |
| `test/readme-approve-example.test.mjs` | `## Gates and stops` slice contains `--principal-provider`/`--principal-subject` | `docs/gates-tiers-and-done.md` approve example |
| `test/install.test.mjs` | Whole-file terms (`idefactory init`, model sentence, `.factory/work/`, three `.cline/` paths, Node 24, Python 3.14; never `--skip-semgrep`); `## Add it to a project`→`## How a change gets built` slice documents `setup`, `--governance`, `lightweight`, `--verifier-argv`, `--no-test` | Quickstart/CI terms stay in hub; `.cline/` tree terms and setup slice to `docs/install-and-tools.md` |
| `test/authorize.test.mjs` | README lists exactly the approval action table and names `authorize` | `docs/gates-tiers-and-done.md` |
| `test/notify-guidance.test.mjs` | `"notify"`, `notify-send`, `osascript`, `BurntToast`, `IDEFACTORY_TEAMS_WEBHOOK`, `approvals pending --notify`, `cron` | `docs/gates-tiers-and-done.md` (governance skill copies unchanged) |
| `test/evidence-file.test.mjs` | `--evidence-file`, `` `--evidence <json>` ``, "only one", `UTF-16LE`, `Remove-Item`; `### Transition evidence` names every key in `SUPPLIED_EVIDENCE_TYPES` as `` `key` `` plus `"notes"` and `unsupported evidence key` | `docs/attempts-evidence-and-recovery.md` |
| `test/evidence-recovery-guidance.test.mjs` | `` `invalid-evidence-input` ``, `attempt preflight` usage, "Recovering from a refused transition", "never an approval" | `docs/attempts-evidence-and-recovery.md` |
| `test/recovery-guidance.test.mjs` | Paragraph starting "A lockout is an immutable record" states the resolver rule without calling the resolver a human; `### Abandoning a live attempt` heading and abandon usage | `docs/attempts-evidence-and-recovery.md` |
| `test/red-exceptions.test.mjs` | `red reuse`/`waive`, `--acknowledge-not-stuck`, waiver warning sentence, table-row regex; `--invalid-red`, "not test-first evidence", "does not replace passing verification, independent review, or lockouts" | `docs/attempts-evidence-and-recovery.md`; row regex to `docs/commands.md` |
| `test/docs-agree-on-red.test.mjs` | Whole-README red-required scan; the "Completion fails closed" line | Scan the living documentation set; completion sentence lives in hub lifecycle summary and/or gates doc |
| `test/guidance-wording.test.mjs` | `### Blocked states` slice names `safe`/`only-after-change`/`never` and `` `agent` ``/`` `independent` ``/`` `human` `` | `docs/attempts-evidence-and-recovery.md` |
| `test/help-guidance.test.mjs` | `idefactory help <command>`, `idefactory help --json`, `idefactory <command> --help` | `docs/commands.md` contextual help |
| `test/json-input-files.test.mjs` | Paragraph anchor "Every flag that names a JSON file reads it the same way" lists all seven JSON-file flags and the encodings | `docs/attempts-evidence-and-recovery.md` (keep the anchor sentence verbatim) |
| `test/upgrade-migrations.test.mjs` | `--plan-migrations`, `--apply-migrations`, `idefactory tools set <tool>... | none`, "deliberate roster rewrite remains `idefactory init --force-roster`" | `docs/install-and-tools.md` migrations |
| `test/grok-build-naming.test.mjs` | README (and templates) say Grok Build, never Cursor except the `cursor` alias, `.cursor/` paths, and the OpenSpec tool id | Extend the scan to the new living docs |

Several tests slice a section by heading and read to the next `\n## `. Repointed sections that tests slice must keep `##` headings, or the slicers must be updated to the new heading level in the same task.

### Code-derived facts the rewrite must use

- Roles (10): `ROLES` in `src/lib/layout.mjs` — lead, product-owner, analyst, product-manager, architect, engineer, test-engineer, security-reviewer, reviewer, scribe. Routing: product-owner → intake/value brief, analyst → discovery brief, product-manager → requirements brief (`.factory/routing.md`, `templates/factory/routing.md`).
- Commands and skills: `COMMANDS` in `src/lib/adapters.mjs` lists 13 slash commands; `templates/skills/` holds 20 skills, 7 without a slash command (`factory-cloud`, `factory-coordinator`, `factory-debug`, `factory-governance`, `factory-openspec`, `factory-tdd`, `factory-verify`). A selected Copilot install gets skills and no `.github/prompts/` files; the legacy layout (no recorded `tools` selection) writes all four command destinations and five skill directories — this repository's own `.factory/adapters.json` manifest lists 160 generated files (100 skill copies, 52 command files, 3 rule/agent files, `governance.md`, `stop-rules.md`, 3 instruction sections).
- Tools (4): `grok-build` (alias `cursor`), `copilot`, `claude`, `cline` in `src/lib/tools.mjs`; command destinations are `.cursor/commands`, `.claude/commands`, `.cline/workflows` (13 each when selected), and Copilot skills only.
- Risk tiers: `templates/factory/tiers.json` — T0 trivial (`lint`, `build`; no plan review, no outcome acceptance, no human code review), T1 standard (`unit`, `acceptance`; plan review + outcome acceptance), T2 sensitive (adds `integration`, `contract`, `sast`, `secret-scan`, `dependency-audit`; human code review), T3 release-or-regulatory (adds `build`, `change-record`; human code review + verified approval + policy v2). `pathRules` floor payments/auth/pii paths at T2. `idefactory tier set` raises freely; lowering below a path-rule floor needs `--by`/`--reason` and records a decision. Without `tiers.json`, resolution falls back to `profiles.json`.
- Definition-of-done: `templates/factory/definition-of-done.json` (scaffolded by `init`, absent-file means no items enforced) declares per-tier manual items (confirmed via `idefactory confirm-done`, never by the implementer) and derived items (`po-acceptance`, `path`, `change-archived`) the CLI evaluates; `complete` checks `when: complete` items and `doctor` validates the file.
- PO acceptance: `idefactory demo record`/`demo status` → `idefactory accept-outcome` (PO agent verdict `ACCEPT`/`ACCEPT_WITH_FOLLOWUP`/`REJECT_OUTCOME`, bound to the demo) → `idefactory accept` (human PO, final authority) → `complete`, required for tiers with `outcomeAcceptance` (T1–T3 in the shipped template).
- Plan review: `idefactory plan approve` records human approval bound to the `value-brief.md` + `tasks.md` digest (tiers with `planReview`).
- Upgrade migrations: `planMigrations` in `src/lib/install.mjs` catalogs absent agent charter/history files for all 10 roles, absent `product/` templates, absent `tiers.json`, absent-or-missing-key `profiles.json`, and the absent `reflection.share` config key (added only as `undecided`). It does not create `definition-of-done.json` and does not rewrite `team.md`/`routing.md` (that remains `idefactory init --force-roster`).
- CLI surface: `idefactory help --json` lists 114 entries. Currently undocumented in the README at all: `triage` family, `scrap`, `watchdog scan`/`ack`, `work unpark`, `verify import`, `attempt repoint`/`recover`, `pr comment`, `plan approve`, `tier set`, `accept-outcome`, `accept`, `confirm-done`.

## Goals / Non-Goals

**Goals:**

- A first-time reader can install the factory and understand the lifecycle, roster, and gates from the hub in minutes, then follow one link per topic.
- Every test-pinned statement survives at its new single home, with budgets following their sections.
- The accuracy gaps above (roster, tiers, definition-of-done, PO/demo chain, plan approve, missing command families, 13/20 counts, installed tree) are fixed in the moved text.
- The five existing `docs/` files become discoverable from the hub without moving their substance.

**Non-Goals:**

- No behavior change in `src/`, templates, the consumer install layout, or `.factory/` state.
- No new documentation generator, link checker, or capability.
- No fix in this change for the stale lists in `templates/fragments/instructions.md` or the 7-role map in `templates/factory/config.json` (see Open Questions).

## Decisions

### D1. Document map: hub plus six topic docs

`README.md` becomes a hub containing: title and one-paragraph overview; short quickstart (`npm install`, `npm link`, `init`, `setup`, `doctor`); a short "How a change gets built" lifecycle including intake/discovery/requirements and completion conditions; a 10-role roster table (one line per role); a document-map link list; and short "This repository's CI" / "Develop" pointers. Detail moves as follows:

| Current README section | New home |
| --- | --- |
| Add it to a project (full setup/argv/governance detail) | Hub quickstart (short) + `docs/install-and-tools.md` (full) |
| Choosing tools, shared skill directory, changing/retirement, legacy projects | `docs/install-and-tools.md` |
| Upgrading adapters, project extensions, upgrade migrations | `docs/install-and-tools.md` |
| What gets installed (expanded tree with counts) | `docs/install-and-tools.md` |
| Where run state lives | `docs/install-and-tools.md` |
| How a change gets built (steps, mermaid) | Hub summary + full flow in `docs/team-and-workflow.md` |
| Product context | `docs/team-and-workflow.md` |
| Gates and stops: gates, approvals, run-request cover, notify | `docs/gates-tiers-and-done.md` |
| New: risk tiers, `tier set`, `plan approve` | `docs/gates-tiers-and-done.md` |
| New: definition-of-done, demo + PO acceptance chain | `docs/gates-tiers-and-done.md` |
| Gates and stops: blocked states, autonomy/insights, reflection | `docs/attempts-evidence-and-recovery.md` |
| Gates and stops: advisory/reused checks, transition evidence, JSON-file flags, preflight recovery | `docs/attempts-evidence-and-recovery.md` |
| Gates and stops: scenarios/red method/reconciliation/red exceptions/reopen/abandon | `docs/attempts-evidence-and-recovery.md` (reconciliation cross-linked from `docs/team-and-workflow.md`) |
| Commands table, contextual help | `docs/commands.md` |
| Cloud runs from an Azure DevOps board | `docs/cloud-and-board.md` |
| This repository's CI, Develop | Hub |

New/added coverage with no current README section lands in: roster and intake/discovery/requirements routing (`docs/team-and-workflow.md` + hub table); tiers/DoD/PO/demo/plan-approve (`docs/gates-tiers-and-done.md`); `triage`/`scrap`/`work unpark`/`watchdog` (`docs/team-and-workflow.md`, watchdog linking `docs/watchdog-automation.md`); `verify import`, `attempt repoint`/`recover`, `pr comment`/`capture` (topic docs + `docs/commands.md` rows). Existing `docs/` files keep their paths and substance and are linked from the hub map and the topical docs that are about them.

Alternative considered: keep everything in `README.md` and only fix accuracy. Rejected: it does not address the size/intimidation problem Jason raised, and the budgets already constrain the three agent-read sections.

### D2. Repoint, do not duplicate

Each normative statement keeps exactly one home. The hub carries short summaries (and the roster/lifecycle tables) that point to the home; test assertions repoint to the home. Duplicating detail in both places is what produced the current drift (two stale eleven-command lists) and is rejected. Summaries must still name the load-bearing nouns (tiers, definition-of-done, PO acceptance) so a hub-only reader knows they exist.

### D3. Budgets follow their sections

`test/guidance-budget.test.mjs` keeps enforcing byte budgets, but the budget table names files and sections across the documentation set instead of three README headings. Starting numbers are today's (3,500 / 16,000 / 5,000) applied to the moved sections, plus a whole-hub budget for `README.md`. Where a moved section legitimately grows because accuracy was missing (the complete command table will exceed 5,000 bytes; the gates doc gains tiers/DoD/PO content), the implementation raises that budget in the same commit and states the new size and reason — the budget is a bloat guardrail, not a freeze. The spec delta for `ide-adapters` is worded accordingly ("as named in the guidance test's budget table").

### D4. Command table is hand-reconciled against `help --json`

One implementation task reconciles `docs/commands.md` row-by-row against `idefactory help --json` output (114 entries, grouped). No generator is built in this change; the existing row-regex tests (upgrade, tools, verify status, red reuse/waive) move to the new table and keep the table honest for the rows readers copy most.

### D5. Existing docs/ files are linked, not moved or rewritten

`docs/acceptance/*.md` front-matter format is test-enforced and every behavior is currently `not-run`/`not-available`; moving or editing their substance would churn acceptance records for no reader benefit. `docs/cloud-acceptance.md` and `docs/watchdog-automation.md` stay as the runbook/recipe. `docs/archive/feedback1.md` stays archived and is not linked from the hub map (it is superseded prose, kept only because nothing is deleted that has a referrer).

### D6. Naming and red scans cover the living docs

`test/grok-build-naming.test.mjs` and the whole-document scan in `test/docs-agree-on-red.test.mjs` extend from `README.md` alone to the hub plus the six new living docs (acceptance records and archived prose excluded). This is repointing existing checks, not a new gate.

### D7. Counts come from code constants

Skill/command counts in prose come from `COMMANDS` in `src/lib/adapters.mjs` (13) and `templates/skills/` (20), and the roster from `ROLES` in `src/lib/layout.mjs` (10) — not from `templates/factory/config.json` (whose `roles` map lists 7) and not from `templates/fragments/instructions.md` (whose lists name 9 skills and 11 commands). The implementation task that writes these numbers greps the constants and records them in the progress note/PR description.

## Risks / Trade-offs

- [README anchors move and external deep links break] → Accepted in the proposal; the hub keeps the major `##` headings (`## How a change gets built`, `## Gates and stops` as a short pointer section, `## Commands` as a pointer) where that does not force duplication, and the implementation notes the anchor changes in its PR description.
- [A repointed test silently loses coverage] → Mitigated by the inventory table above: each task repoints named files and runs them; no assertion is deleted without an equivalent on the moved text.
- [Detail moved to docs/ is no longer read by agents that only open README] → Mitigated by D2 summaries naming tiers/DoD/PO acceptance, by skills already pointing at `idefactory help` and `.factory/stop-rules.md`, and by the added `ide-adapters` requirement that the hub link every living doc.
- [Budget numbers become meaningless if raised carelessly] → Each raise must land with its actual size in the same commit; the test still fails on unreviewed growth.
- [docs/ is repository documentation, not installed into consumer projects] → Same status as `openspec/specs/` today; `init`/`upgrade` output is unchanged, so no packaging change is needed or proposed.

## Migration Plan

Implementation order (each step leaves the suite green before the next): (1) create the six docs with moved text and accuracy fixes, repointing that doc's tests in the same commits; (2) rewrite `README.md` as the hub linking all docs; (3) repoint budgets and the naming/red scans; (4) refresh `.factory/product/codebase-map.md`'s `docs/` area. Rollback is a plain revert of the implementation PR: no state, format, or consumer install changes are involved. Archiving the change and syncing the four delta specs into `openspec/specs/` are follow-up steps outside the tracked tasks, per repo workflow.

## Open Questions

Defaults below are assumed in the tasks; Jason can override any of them at review without changing the spec deltas (except Q3, which would edit one scenario's file list).

- **Q1 (adjacent stale lists).** `templates/fragments/instructions.md` names 9 skills/11 commands and `templates/factory/config.json` maps 7 roles, while code constants say 20/13/10. Default: follow-up change, out of scope here. Fix them in this change instead?
- **Q2 (hub size).** Default: `README.md` total budget 10,000 bytes (roughly 150 lines with tables); section budgets start at today's numbers and are raised only with stated actuals. Acceptable, or should the hub be smaller and the roster table move wholly into `docs/team-and-workflow.md`?
- **Q3 (docs filenames).** Default: `install-and-tools.md`, `team-and-workflow.md`, `gates-tiers-and-done.md`, `attempts-evidence-and-recovery.md`, `commands.md`, `cloud-and-board.md`. The added `ide-adapters` scenario names these files; renaming later means editing that scenario.
- **Q4 (scan scope).** Default: naming/red scans extend to the six new living docs, excluding `docs/acceptance/` and `docs/archive/`.
- **Q5 (depth for minor commands).** Default: missing families (`verify import`, `attempt repoint`/`recover`, `work unpark`, `pr comment`) get a full row in `docs/commands.md` plus a short paragraph in their topic doc, not a copy of their help text.
