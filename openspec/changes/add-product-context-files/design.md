# Design

## Context

See `proposal.md` for motivation. Currently `src/lib/install.mjs` scaffolds `.factory/` state files from `templates/factory/` via `STATE_FILES` and `writeIfMissing`. `src/lib/queue.mjs` (`renderPacket`) and `src/lib/orchestrate.mjs` (`formatOrchestrationRequest`) render role packets and orchestration requests. `src/lib/govern.mjs` (`doctor`) validates required files and emits warnings.

## Goals / Non-Goals

**Goals:**
- Provide five concise, human-authored Markdown templates under `templates/factory/product/` (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) scaffolded into `.factory/product/` by `idefactory init` and `idefactory upgrade` (creating only missing files, never overwriting existing ones).
- Detect untouched templates reliably with a single explicit marker and report them as non-blocking warnings in `idefactory doctor`.
- Render a bounded `Product context` section in both `idefactory next` packets and `idefactory run` orchestration requests, naming the `.factory/product/` paths and including bounded excerpts of filled files.
- Keep `.factory/product/` in the worktree under both `local` and `project` `state.location` modes.

**Non-Goals:**
- Model-generated content or web research to populate `.factory/product/`.
- Role-specific filtering of which product context files are shown (all roles see the same bounded excerpts and file paths; per-role tailoring can be added later if needed).
- Blocking any command (`init`, `next`, `run`, `verify`, `complete`, `doctor`) when product context files are unfilled or missing.

## Decisions

1. **Unfilled template marker**: Use a single HTML comment marker at the top of each template file: `<!-- idefactory:template:unfilled -->`.
   - *Rationale*: Invisible in rendered Markdown, unambiguous to detect without brittle heuristics, and easy for a human to delete when filling the file.
   - *Alternative considered*: Hashing template bytes. Rejected because minor whitespace or line-ending normalization (CRLF vs LF) would falsely mark an untouched template as filled.

2. **Excerpt bounds**: Cap each filled file's excerpt at 400 characters (trimming at a word/line boundary where possible) and cap the total product context block at 2000 characters across the five files, always listing the `.factory/product/<file>` path.
   - *Rationale*: Mirrors the existing 1500-character cap on `Why` in `src/lib/queue.mjs` (`readChangeWhy`), keeping role packets compact while giving every role immediate visibility into vision, personas, glossary, constraints, and codebase map.
   - *Alternative considered*: Full file inclusion. Rejected because large glossaries or codebase maps would bloat every role packet.

3. **Dedicated helper module `src/lib/product-context.mjs`**: Centralize the five-file list (`PRODUCT_CONTEXT_FILES`), marker constant, filled/unfilled inspection (`inspectProductContext(project)`), and packet block formatter (`formatProductContextBlock(project)`).
   - *Rationale*: Keeps `install.mjs`, `govern.mjs`, `queue.mjs`, and `orchestrate.mjs` in sync on the exact file list, marker, and truncation behavior.

4. **Worktree placement and upgrade scaffolding**: Add `product/<name>.md` to `STATE_FILES` in `src/lib/install.mjs` (using `writeIfMissing` on the worktree `.factory/product/` path, not the git common dir), and call a shared `writeProductContextTemplates(project)` helper from `upgradeProject` (when not `--dry-run`) so existing projects receive missing `.factory/product/` templates on upgrade without overwriting existing files.
   - *Rationale*: Matches `decisions.md`, `agents/`, and `config.json` as human-authored, worktree-tracked records, and gives existing projects a clean path to adopt `.factory/product/` via `idefactory upgrade`.

5. **Non-blocking `doctor` warnings**: In `src/lib/govern.mjs`, do not add `.factory/product/*` to `REQUIRED` (which produces errors). Instead, call `inspectProductContext(project)` and push a warning for each missing or unfilled file.
   - *Rationale*: Existing projects upgrading without running `init` and new projects that have not filled templates yet must not fail `doctor`.

## Risks / Trade-offs

- [Human edits a template file without removing the `<!-- idefactory:template:unfilled -->` marker] -> Each template's first line clearly instructs the human to remove the marker when filling the file, and `doctor` warnings name the file as still marked unfilled.
- [Packet length grows slightly when all five files are filled] -> Bounded to 400 characters per file / 2000 characters total, with file paths for on-demand reading.
