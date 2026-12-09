# Design

## Context

See `proposal.md` for motivation. Currently `src/lib/install.mjs` scaffolds `.factory/` state files from `templates/factory/` via `STATE_FILES` and `writeIfMissing`. `src/lib/adapters.mjs` registers shipped skills (`templates/skills/`) and commands (`templates/commands/`). `src/lib/queue.mjs` (`renderPacket`) and `src/lib/orchestrate.mjs` (`formatOrchestrationRequest`) render role packets and orchestration requests. `src/lib/govern.mjs` (`doctor`) validates required files and emits warnings.

## Goals / Non-Goals

**Goals:**
- Provide five concise, human-authored Markdown templates under `templates/factory/product/` (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) scaffolded into `.factory/product/` by `idefactory init` and `idefactory upgrade` (creating only missing files, never overwriting existing ones).
- Provide an IDE-session drafting path (`factory-product-draft` skill and `/factory-product-draft` command) that drafts the five files from the repository and human-provided material with no web research, never overwrites filled files, tags every drafted claim as sourced or `ASSUMPTION`, and requires the human to remove the unfilled marker to accept each file.
- Detect untouched templates, unaccepted drafts, and `.draft.md` files reliably and report them as non-blocking warnings in `idefactory doctor`.
- Render a bounded `Product context` section in both `idefactory next` packets and `idefactory run` orchestration requests, naming the `.factory/product/` paths and including bounded excerpts of filled files.
- Keep `.factory/product/` in the worktree under both `local` and `project` `state.location` modes.

**Non-Goals:**
- Launching a model process from the CLI (all drafting executes in the IDE session model).
- Web research or external market discovery when drafting product context.
- Role-specific filtering of which product context files are shown (all roles see the same bounded excerpts and file paths; per-role tailoring can be added later if needed).
- Blocking any command (`init`, `next`, `run`, `verify`, `complete`, `doctor`) when product context files are unfilled, drafted, or missing.

## Decisions

1. **Unfilled template marker**: Use a single HTML comment marker at the top of each template file: `<!-- idefactory:template:unfilled -->`.
   - *Rationale*: Invisible in rendered Markdown, unambiguous to detect without brittle heuristics, and easy for a human to delete when accepting or filling the file.
   - *Alternative considered*: Hashing template bytes. Rejected because minor whitespace or line-ending normalization (CRLF vs LF) would falsely mark an untouched template as filled.

2. **Excerpt bounds**: Cap each filled file's excerpt at 400 characters (trimming at a word/line boundary where possible) and cap the total product context block at 2000 characters across the five files, always listing the `.factory/product/<file>` path.
   - *Rationale*: Mirrors the existing 1500-character cap on `Why` in `src/lib/queue.mjs` (`readChangeWhy`), keeping role packets compact while giving every role immediate visibility into vision, personas, glossary, constraints, and codebase map.
   - *Alternative considered*: Full file inclusion. Rejected because large glossaries or codebase maps would bloat every role packet.

3. **Dedicated helper module `src/lib/product-context.mjs`**: Centralize the five-file list (`PRODUCT_CONTEXT_FILES`), marker constant, filled/unfilled/draft inspection (`inspectProductContext(project)` and `listPendingDrafts(project)`), and packet block formatter (`formatProductContextBlock(project)`).
   - *Rationale*: Keeps `install.mjs`, `govern.mjs`, `queue.mjs`, and `orchestrate.mjs` in sync on the exact file list, marker, draft path convention, and truncation behavior.

4. **Worktree placement and upgrade scaffolding**: Add `product/<name>.md` to `STATE_FILES` in `src/lib/install.mjs` (using `writeIfMissing` on the worktree `.factory/product/` path, not the git common dir), and call a shared `writeProductContextTemplates(project)` helper from `upgradeProject` (when not `--dry-run`) so existing projects receive missing `.factory/product/` templates on upgrade without overwriting existing files.
   - *Rationale*: Matches `decisions.md`, `agents/`, and `config.json` as human-authored, worktree-tracked records, and gives existing projects a clean path to adopt `.factory/product/` via `idefactory upgrade`.

5. **Non-blocking `doctor` warnings**: In `src/lib/govern.mjs`, do not add `.factory/product/*` to `REQUIRED` (which produces errors). Instead, call `inspectProductContext(project)` and `listPendingDrafts(project)` and push a warning for each missing file, unfilled file (including unaccepted drafts that still carry the unfilled marker), and pending `.factory/product/<name>.draft.md` file.
   - *Rationale*: Existing projects upgrading without running `init` and new projects with unaccepted drafts must not fail `doctor`.

6. **IDE-session drafting via `factory-product-draft` skill and `/factory-product-draft` command**:
   - Ship `templates/skills/factory-product-draft/SKILL.md` and `templates/commands/factory-product-draft.md`, and register `factory-product-draft` in `COMMANDS` in `src/lib/adapters.mjs`.
   - The skill instructs the IDE session model to inspect the repository and any material the human supplies (never searching the web), write drafts only into `.factory/product/<name>.md` files that still contain `<!-- idefactory:template:unfilled -->` (keeping that marker at the top so the draft stays unaccepted until human review), or into `.factory/product/<name>.draft.md` when `.factory/product/<name>.md` is already filled (never overwriting a filled file).
   - Every drafted claim must be tagged inline as `[SOURCE: <repo file path or human-provided material>]` or `[ASSUMPTION]`.
   - After drafting, the skill tells the human to review each file and remove `<!-- idefactory:template:unfilled -->` (or merge `.draft.md`) to accept it, and run `idefactory doctor` to check which files remain unfilled.
   - *Rationale*: Keeps model execution strictly in the IDE session model (matching `factory-setup`, `factory-plan`, `factory-build`) while the CLI only scaffolds templates, detects unfilled/draft files, and checks results.
   - *Alternative considered*: A CLI subcommand that invokes an LLM API. Rejected because `idefactory` never launches a model process from the CLI.

## Risks / Trade-offs

- [Human edits a template file without removing the `<!-- idefactory:template:unfilled -->` marker] -> Each template's first line clearly instructs the human to remove the marker when filling or accepting the file, and `doctor` warnings name the file as still marked unfilled.
- [Packet length grows slightly when all five files are filled] -> Bounded to 400 characters per file / 2000 characters total, with file paths for on-demand reading.
- [A draft file `.factory/product/<name>.draft.md` is left behind after review] -> `idefactory doctor` reports pending `.draft.md` files as non-blocking warnings so the human notices and cleans them up.
