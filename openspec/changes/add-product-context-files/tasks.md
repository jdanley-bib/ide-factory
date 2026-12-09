# Tasks

## 1. Product Context Templates and Init Scaffold

- [x] 1.1 Create the five short template files under `templates/factory/product/` (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`), each starting with `<!-- idefactory:template:unfilled -->` and brief human-authoring guidance; verify all five files exist and contain the unfilled marker.
- [x] 1.2 Update `src/lib/install.mjs` so `idefactory init` and `idefactory upgrade` (respecting `--dry-run`) create missing `.factory/product/` files in the worktree via `writeIfMissing` under both `local` and `project` `state.location` modes without overwriting existing files; verify with unit tests in `test/product-context.test.mjs` covering fresh `init`, `local` state location, `upgrade` (including `--dry-run`), and preservation of existing human-authored files.

## 2. Product Context Inspection and Doctor Warnings

- [x] 2.1 Add `src/lib/product-context.mjs` exporting the five-file list, unfilled-marker detection, and bounded excerpt formatter (400 characters per file, 2000 characters total, omitting unfilled placeholder bodies and noting full file paths when truncated); verify with unit tests in `test/product-context.test.mjs` covering filled, unfilled, empty, missing, and long files.
- [x] 2.2 Update `src/lib/govern.mjs` (`doctor`) to report unfilled or missing `.factory/product/` files as warnings (never errors); verify with unit tests in `test/product-context.test.mjs` covering unfilled templates after `init`, partial fill, and all five files filled.

## 3. Role Packets and Orchestration Requests

- [x] 3.1 Update `src/lib/queue.mjs` (`renderPacket`) and `src/lib/orchestrate.mjs` (`formatOrchestrationRequest`) to include the `Product context` section with bounded excerpts of filled `.factory/product/` files and file paths while keeping single-role charter and history isolation intact; verify with unit tests in `test/product-context.test.mjs` covering `idefactory next` and `idefactory run` with filled and unfilled product context.
- [x] 3.2 Run the full test suite (`npm test`) and verify all existing and new tests pass with zero regressions.
