# Tasks

## 1. Inventory freeze and doc scaffolding

- [ ] 1.1 Re-run `grep -rl "README.md" test/*.test.mjs` at implementation start and diff the result against the 16-file inventory in `design.md`. Verify: every listed file is accounted for in the design table, and any additional file found is added to the table before text moves.
- [ ] 1.2 Create the six new docs files (`docs/install-and-tools.md`, `docs/team-and-workflow.md`, `docs/gates-tiers-and-done.md`, `docs/attempts-evidence-and-recovery.md`, `docs/commands.md`, `docs/cloud-and-board.md`) with the `##` headings named in design decision D1. Verify: `test -f` succeeds for each file and `grep "^## "` on each shows the planned headings.

## 2. Install, tools, and upgrade documentation

- [ ] 2.1 Write `docs/install-and-tools.md` by moving the README sections listed in D1, with accuracy fixes: 13 commands and 20 skills (7 skill-only) with the per-adapter destinations from `src/lib/tools.mjs`, the full installed-file tree including `.factory/stop-rules.md`, `tiers.json`, `definition-of-done.json`, `checks.json`, and `.factory/README.md`, and the migrations paragraph re-verified against `planMigrations` in `src/lib/install.mjs` (including that the catalog does not create `definition-of-done.json`). Verify: the 16 `## Upgrading adapters` terms and 22 `## Choosing tools` terms from `test/readme-adapters.test.mjs` are present in the new file, and the counts match `COMMANDS` in `src/lib/adapters.mjs` and `templates/skills/`.
- [ ] 2.2 Repoint `test/readme-adapters.test.mjs` (upgrade/choosing sections), the setup-slice assertions in `test/install.test.mjs`, and `test/upgrade-migrations.test.mjs` to `docs/install-and-tools.md`. Verify: `node --import ./support/hermetic-test-env.mjs --test test/readme-adapters.test.mjs test/upgrade-migrations.test.mjs` passes and the setup assertions in `test/install.test.mjs` pass once the hub rewrite (8.1) lands.

## 3. Team and workflow documentation

- [ ] 3.1 Write `docs/team-and-workflow.md`: the 10-role roster table from `ROLES` in `src/lib/layout.mjs` with each role's routing row, intake → discovery → requirements → plan (including `plan approve`), product-context files, `sync-tasks` and reconciliation, `next`/`run` packets, build/security/review stages, `triage`, `scrap`, `work unpark`, and a link to `docs/watchdog-automation.md`. Verify: `grep` finds all 10 role ids, and each routing row's primary role matches `.factory/routing.md`.
- [ ] 3.2 Cross-link reconciliation and task-list detail between `docs/team-and-workflow.md` and `docs/attempts-evidence-and-recovery.md` so the topic has one home with a pointer from the other. Verify: `grep -n "reconcil" docs/team-and-workflow.md docs/attempts-evidence-and-recovery.md` shows the detail in exactly one file and a link in the other.

## 4. Gates, tiers, definition-of-done, and PO acceptance documentation

- [ ] 4.1 Write `docs/gates-tiers-and-done.md`: the `T0`–`T3` table from `templates/factory/tiers.json` (checks, `planReview`, `outcomeAcceptance`, review configuration, `pathRules`), `idefactory tier set` and the lowering-decision rule, the `profiles.json` fallback, profile human gates, scoped/standing approvals with the `--principal-provider`/`--principal-subject` approve example, `authorize`/`revoke`, notification recipes, `plan approve`, definition-of-done (per-tier items from `templates/factory/definition-of-done.json`, `confirm-done`, derived sources, `complete`/`doctor` enforcement), and the demo → `accept-outcome` → `accept` chain. Verify: tier names, check lists, and review flags match `templates/factory/tiers.json` and the definition-of-done template item-for-item (scripted diff), and both principal flags appear in the approve example.
- [ ] 4.2 Repoint `test/authorize.test.mjs` (action list), `test/notify-guidance.test.mjs` (README side), and `test/readme-approve-example.test.mjs` to `docs/gates-tiers-and-done.md`. Verify: all three test files pass.

## 5. Attempts, evidence, and recovery documentation

- [ ] 5.1 Write `docs/attempts-evidence-and-recovery.md`: attempt lifecycle with intent commands plus `repoint`/`recover`/`reopen`/`abandon`, transition evidence naming every supported key, the JSON-file flags paragraph keeping the anchor sentence "Every flag that names a JSON file reads it the same way" verbatim, `attempt preflight` recovery, verify reuse/`import`, optional red (method, exceptions, `red invalidate`, waiver warning sentences), blocked states, autonomy report and insights, the lockout paragraph beginning "A lockout is an immutable record", and reflection/sharing. Verify: every evidence key in `SUPPLIED_EVIDENCE_TYPES` (`src/lib/evidence-input.mjs`) appears backticked, and `grep` finds the waiver and `--invalid-red` sentences.
- [ ] 5.2 Repoint `test/evidence-file.test.mjs`, `test/evidence-recovery-guidance.test.mjs`, `test/recovery-guidance.test.mjs`, `test/red-exceptions.test.mjs` (README assertions), `test/guidance-wording.test.mjs` (blocked-states slice), and `test/json-input-files.test.mjs` to `docs/attempts-evidence-and-recovery.md`. Verify: all six test files pass.

## 6. Command reference documentation

- [ ] 6.1 Write `docs/commands.md` with the complete command table reconciled row-by-row against `idefactory help --json`, grouped by family, plus the contextual-help section. Verify: a script comparing the 114 `help --json` command names against the doc's rows reports no missing entry.
- [ ] 6.2 Repoint the command-table row regexes in `test/readme-adapters.test.mjs` and `test/red-exceptions.test.mjs` and the assertions in `test/help-guidance.test.mjs` to `docs/commands.md`. Verify: all three test files pass.

## 7. Cloud and board documentation

- [ ] 7.1 Write `docs/cloud-and-board.md` from the README cloud section: board configure/publish/claim/report/comment/transition, `forge configure`, `pr open`/`comment`/`capture`, `mcp ack`/`record`/`pending`, linking `docs/cloud-acceptance.md`, both `docs/acceptance/` records, and `tools/ado-bridge/README.md`. Verify: key terms from the old section (`wit_work_item_write`, `mcp.maxOperationAttempts`, `Ready for Factory`) are present, and every linked path exists on disk.

## 8. README hub rewrite

- [ ] 8.1 Rewrite `README.md` as the hub per D1: overview, short quickstart, short lifecycle summary whose completion conditions require passing checks at clean HEAD and a distinct reviewer (and gated tiers' definition-of-done/PO acceptance) with no red requirement, the 10-role roster table, the document-map link list, and short CI/Develop pointers keeping the Node 24 and Python 3.14 terms. Verify: `wc -c README.md` is within the hub budget set in 9.1, every living `docs/` file is linked (`grep -o "docs/[^)]*" README.md` covers all six new files plus `cloud-acceptance.md` and `watchdog-automation.md`), and `--skip-semgrep` does not appear.
- [ ] 8.2 Repoint the whole-file assertions in `test/install.test.mjs` (quickstart/CI terms staying in the hub; `.cline/` installed-tree terms to `docs/install-and-tools.md`) and the scan set in `test/docs-agree-on-red.test.mjs`. Verify: both test files pass.

## 9. Budgets and documentation scans

- [ ] 9.1 Repoint `test/guidance-budget.test.mjs` so budgets follow their sections into the linked docs and `README.md` carries a whole-file hub budget; raise a section budget only in the commit where its doc's actual size is recorded. Verify: the budget test passes, and its over-budget fixture case still fails naming the file or section, actual size, and budget.
- [ ] 9.2 Extend `test/grok-build-naming.test.mjs` and the living-document scan in `test/docs-agree-on-red.test.mjs` to the hub plus the six new living docs, excluding `docs/acceptance/` and `docs/archive/`. Verify: both test files pass, and their existing seeded-violation cases still detect a planted "Cursor"/red-required line.

## 10. Integration verification

- [ ] 10.1 Run the full suite and OpenSpec validation, and check that no living doc is orphaned. Verify: `npm test` exits 0, `./node_modules/.bin/openspec validate restructure-readme-documentation --strict` exits 0, and a link-existence pass over `README.md` and `docs/*.md` finds no missing target.
- [ ] 10.2 Refresh the `docs/` area of `.factory/product/codebase-map.md` to name the six new files and the hub structure. Verify: `grep` finds each new filename in the file and no stale reference to a moved README section remains.

## Workflow follow-up

- Archive the change after its review requirements are satisfied, so the four delta specs sync into `openspec/specs/`.
- Verify the archived result: the modified requirements in `ide-adapters`, `human-governance`, `guided-build`, and `red-evidence-exceptions` name the living documentation, and `npx openspec validate --all` still passes.
