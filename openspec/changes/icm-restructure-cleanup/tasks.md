# Tasks

## 1. Dead root files

- [x] 1.1 Delete root `argv-seen.json` and add `argv-seen.json` to `.gitignore`; verify `git status` shows the deletion, `rg argv-seen` finds only the temp-dir fixture and its test, and `node --test test/argv-input.test.mjs` passes.
- [x] 1.2 Move `feedback1.md` to `docs/archive/feedback1.md` with `git mv`; verify the new path exists with unchanged content, the root path is gone, and `rg feedback1` finds no referrer outside `docs/archive/`.

## 2. Instruction-section routing

- [x] 2.1 Add the `.factory/product/` routing bullet to `templates/fragments/instructions.md` (no other template text changes); verify `rg product templates/fragments/instructions.md` shows the bullet and the guidance/adapter tests covering instruction wording still pass or are updated to expect it.
- [ ] 2.2 Re-render this repository's marked sections and rebuild `templates/adapter-history.json` (via `scripts/build-adapter-history.mjs`) and `.factory/adapters.json` (via upgrade); verify `node --test test/adapters-render.test.mjs test/adapter-history.test.mjs` passes and `git diff` shows changes only inside the marked sections plus the history/manifests.

## 3. Docs and product refresh

- [x] 3.1 Name `docs/acceptance/azure-devops-mcp.md` and `docs/acceptance/github-automation.md` explicitly in `docs/cloud-acceptance.md`; verify both named paths exist and `node --test test/cloud-acceptance-records.test.mjs` passes.
- [x] 3.2 Refresh `.factory/product/codebase-map.md` for post-2026-12-08 additions (attempt intents, plan review, risk tiers, value brief, demo evidence, stop-rules, tiers, `docs/`, `tools/`) and add `planned`/`red-confirmed` to `.factory/product/glossary.md`; verify every path cited in the map exists, the glossary state list matches `src/lib/attempt.mjs`, and `node --test test/product-context.test.mjs` passes.

## 5. Local suite speed and Windows failures (same PR)

- [x] 5.1 Replace porcelain `git commit` in the test fixtures' `commitAll`/`ensureCleanGitCommit` helpers (`test/factory-project.mjs` central helper plus the local copies) with plumbing (`write-tree` + `commit-tree` + `update-ref`), because porcelain commit re-reads first-touch files and measured ~2.5s vs ~0.5s for plumbing on this machine; verify representative fixture-heavy test files pass (e.g. `test/notify-pending-approvals.test.mjs`, `test/state-location.test.mjs`) with materially lower durations.
- [ ] 5.2 Add `.gitattributes` (`* text=auto eol=lf`) and renormalize so Windows checkouts are LF like CI, fixing line-ending-sensitive tests locally (`adapters-render`, stop-rules/guidance, byte budgets); verify `node --test test/adapters-render.test.mjs` passes on this machine after renormalizing the worktree.
- [x] 5.3 Fix `test/state-location.test.mjs` linked-worktree comparison to compare real paths (8.3 short vs long form); verify `node --test test/state-location.test.mjs` passes on this machine.

## 4. Integration verification

- [ ] 4.1 Commit the change on `factory/icm-restructure-cleanup`, open the pull request with `idefactory pr open icm-restructure-cleanup`, and verify the GitHub CI `baseline` job (including `npm test`) passes on the pull request; local full-suite runs are not the gate because they are slow and environment-sensitive on this Windows machine. Also verify `openspec validate icm-restructure-cleanup` exits 0 locally.

## Workflow follow-up

- Archive the change with OpenSpec's archive workflow after review requirements are satisfied; archive and spec sync remain separate human requests and are not part of the run.
