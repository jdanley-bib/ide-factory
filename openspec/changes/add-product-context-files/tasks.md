# Tasks

## 1. Product Context Templates and Init/Upgrade Scaffold

- [x] 1.1 Create the five short template files under `templates/factory/product/` (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`), each starting with `<!-- idefactory:template:unfilled -->` and brief human-authoring guidance; verify all five files exist and contain the unfilled marker.
- [x] 1.2 Update `src/lib/install.mjs` so `idefactory init` and `idefactory upgrade` (respecting `--dry-run`) create missing `.factory/product/` files in the worktree via `writeIfMissing` under both `local` and `project` `state.location` modes without overwriting existing files; verify with unit tests in `test/product-context.test.mjs` covering fresh `init`, `local` state location, `upgrade` (including `--dry-run`), and preservation of existing human-authored files.

## 2. Product Context Inspection and Doctor Warnings

- [x] 2.1 Add `src/lib/product-context.mjs` exporting the five-file list, unfilled-marker detection, pending `.draft.md` detection, and bounded excerpt formatter (400 characters per file, 2000 characters total, omitting unfilled placeholder bodies and noting full file paths when truncated); verify with unit tests in `test/product-context.test.mjs` covering filled, unfilled, empty, missing, pending-draft, and long files.
- [x] 2.2 Update `src/lib/govern.mjs` (`doctor`) to report unfilled, missing, or pending-draft `.factory/product/` files as warnings (never errors); verify with unit tests in `test/product-context.test.mjs` covering unfilled templates after `init`, partial fill, pending `.draft.md` files, and all five files filled.

## 3. Role Packets and Orchestration Requests

- [x] 3.1 Update `src/lib/queue.mjs` (`renderPacket`) and `src/lib/orchestrate.mjs` (`formatOrchestrationRequest`) to include the `Product context` section with bounded excerpts of filled `.factory/product/` files and file paths while keeping single-role charter and history isolation intact; verify with unit tests in `test/product-context.test.mjs` covering `idefactory next` and `idefactory run` with filled and unfilled product context.

## 4. IDE-Session Drafting Skill and Command

- [x] 4.1 Create `templates/skills/factory-product-draft/SKILL.md` and `templates/commands/factory-product-draft.md`, and register `factory-product-draft` in `src/lib/adapters.mjs` (`COMMANDS`) so `init` and `upgrade` install the skill and `/factory-product-draft` command; verify the skill enforces repo-and-human-material-only drafting (no web research), preserves `<!-- idefactory:template:unfilled -->` on unfilled files, writes `.draft.md` instead of overwriting filled files, and tags every drafted claim as sourced or `ASSUMPTION`, using unit tests in `test/product-context.test.mjs`.
- [x] 4.2 Add pending `.draft.md` detection in `src/lib/product-context.mjs` and wire non-blocking `doctor` warnings in `src/lib/govern.mjs`; verify with unit tests in `test/product-context.test.mjs` that `.factory/product/<name>.draft.md` produces a warning and zero errors.
- [x] 4.3 Run `npx openspec validate add-product-context-files --strict`, `node src/cli.mjs upgrade --dry-run`, `npm test`, and `npm run secretlint` and verify all pass with zero regressions.
