# Proposal

## Why

Role packets currently carry only a role's charter, history, and the active work item; there is no shared place for a project's product vision, personas, domain glossary, compliance constraints, or codebase map. Without shared product context, every role starts blind to the customer, domain terminology, regulatory boundaries, and repository structure.

## What Changes

- Add `.factory/product/` containing five short template files created by `idefactory init` and `idefactory upgrade` (only creating missing files, never overwriting existing ones):
  - `vision.md`
  - `personas.md`
  - `glossary.md`
  - `constraints.md` (privacy, regulatory, financial calculation rules)
  - `codebase-map.md`
- Mark each template file as unfilled (`<!-- idefactory:template:unfilled -->`) so the factory can distinguish untouched or unaccepted drafts from human-accepted content.
- Add an IDE-session drafting skill and command (`factory-product-draft` / `/factory-product-draft`) that lets the IDE session model draft the five `.factory/product/` files from the repository and human-provided material (with no web research), writing only over files still carrying `<!-- idefactory:template:unfilled -->` or into `.factory/product/<name>.draft.md` (never overwriting a filled file), tagging every drafted claim as sourced or `ASSUMPTION`, and keeping the unfilled marker until the human reviews and removes it to accept each file.
- Include a bounded excerpt of filled product context files and the paths to `.factory/product/` files in every role packet (`idefactory next` and `idefactory run` orchestration requests) so each role sees the relevant product context and can read more on demand.
- Report unfilled, missing, or pending-draft `.factory/product/` files as warnings (not errors) in `idefactory doctor`.
- Keep `.factory/product/` in the worktree as human-authored records under every `state.location` mode (`local` and `project`).

## Out of Scope

- Launching a model process from the CLI (model use stays strictly in the IDE session model via the shipped skill and command).
- Web research or external market discovery when drafting product context.
- Changing governance rule 1 wording (handled in #81).
- Blocking `init`, `next`, `run`, `verify`, `complete`, or `doctor` exit status when product context files are unfilled, drafted, or absent.

## Outcome and cost

This change adds no gate, check, or lockout; `doctor` reports unfilled, missing, or pending-draft product context files as non-blocking warnings only.

## Capabilities

### New Capabilities
- `product-context`: Stores human-authored product and domain context files under `.factory/product/`, ships an IDE-session drafting skill and command (`factory-product-draft`), detects unfilled templates and pending drafts, extracts bounded excerpts, and reports unfilled/missing/draft files as non-blocking `doctor` warnings.

### Modified Capabilities
- `shared-team-state`: Includes `.factory/product/` in the worktree-tracked human records created by `init` and kept in the worktree under every `state.location`.
- `guided-build`: Includes bounded product context excerpts and file paths in role packets rendered by `next` and `run` while preserving single-role charter and history isolation.

## Impact

- `templates/factory/product/` (new): Five short template files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) with an unfilled marker.
- `templates/skills/factory-product-draft/SKILL.md` and `templates/commands/factory-product-draft.md` (new): Shipped IDE-session drafting skill and `/factory-product-draft` command.
- `src/lib/adapters.mjs`: Register `factory-product-draft` in `COMMANDS` so adapters install and upgrade the command alongside the skill.
- `src/lib/install.mjs`: Scaffold `.factory/product/` templates during `init` and `upgrade` (and dry-run planning) using `writeIfMissing` so existing human-authored files are never overwritten.
- `src/lib/product-context.mjs` (new): Read `.factory/product/` files, detect unfilled templates and `.draft.md` files, and format bounded excerpts and file-path references.
- `src/lib/queue.mjs` and `src/lib/orchestrate.mjs`: Include bounded product context excerpts and file paths in role packets (`renderPacket` and orchestration requests).
- `src/lib/govern.mjs`: Add non-blocking `doctor` warnings for missing, unfilled, or pending-draft `.factory/product/` files.
- `test/`: Unit and integration tests covering `init`, `upgrade`, `doctor`, drafting skill/command adapters, and packet rendering.
