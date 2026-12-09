---
name: factory-product-draft
description: >
  Draft unfilled .factory/product/ files (vision, personas, glossary,
  constraints, codebase-map) from the repository and human-provided material,
  with no web research. Use when the user says /factory-product-draft or asks
  to draft product context files. The IDE session model does the work.
---

# Factory product context drafting

Draft the five `.factory/product/` files (`vision.md`, `personas.md`, `glossary.md`, `constraints.md`, `codebase-map.md`) using the IDE session model. The CLI never launches a model; it only scaffolds templates, detects unfilled or draft files, and reports status via `idefactory doctor`.

## Rules

1. **Sources only — no web research.** Draft exclusively from files in this repository (for example README, specs, docs, package manifests, source tree, tests) and material the human provides in this session. Do not search the web or invent external market facts.
2. **Never overwrite a filled file.** Before writing any `.factory/product/<name>.md` file, read it:
   - If the file is missing, run `idefactory upgrade` (or tell the human to run it) to scaffold missing templates first.
   - If the file still contains `<!-- idefactory:template:unfilled -->` (or is empty), write your draft to `.factory/product/<name>.md` and **keep `<!-- idefactory:template:unfilled -->` as the first line** so it remains unaccepted until human review.
   - If the file is already filled (does NOT contain `<!-- idefactory:template:unfilled -->` and has content), **never overwrite it**. If the human asked to draft an update for that file, write the draft to `.factory/product/<name>.draft.md` instead.
3. **Tag every drafted claim.** Every substantive bullet or claim you draft must carry an inline tag:
   - `[SOURCE: <repo-relative file path>]` or `[SOURCE: human-provided]` when directly backed by repository files or material the human shared.
   - `[ASSUMPTION]` when inferred or still needing human confirmation.
4. **Human acceptance.** Never remove `<!-- idefactory:template:unfilled -->` yourself. After writing drafts, summarize what was drafted, list every `[ASSUMPTION]` for review, and tell the human to review each file and remove `<!-- idefactory:template:unfilled -->` (or merge any `.draft.md` file) to accept it.
5. **Check results.** Run `idefactory doctor` to confirm which `.factory/product/` files remain unfilled or have pending `.draft.md` files.

<!-- idefactory:owned -->
