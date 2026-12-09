# Design: Add a Product Owner role with a value brief

## Context

`ide-factory` currently initializes a 7-role roster (`lead`, `architect`, `engineer`, `test-engineer`, `security-reviewer`, `reviewer`, `scribe`) in `src/lib/layout.mjs` (`ROLES`), `templates/factory/team.md`, `templates/factory/routing.md`, and `templates/factory/agents/<id>/`. Governance Rule 1 in `templates/factory/governance.md` states that the human authors OpenSpec changes and the factory does not invent product scope. Because no role is chartered to sharpen product value before planning, OpenSpec changes enter planning without a structured value brief.

This change builds on `#74` (`add-product-context-files`), which introduced `.factory/product/` context files and the `factory-product-draft` skill/command pattern in `src/lib/adapters.mjs` and `templates/`.

## Goals / Non-Goals

**Goals:**
- Add `product-owner` as the 8th role in the default roster (`ROLES`, `team.md`, `routing.md`, and `.factory/agents/product-owner/{charter.md,history.md}`).
- Add the `factory-intake` skill and `/factory-intake` command/workflow across all supported IDE adapters (Grok Build, Claude Code, GitHub Copilot, Cline) so an IDE session can draft `openspec/changes/<change>/value-brief.md` from a tracker item or prose request.
- Amend Governance Rule 1 (pending explicit maintainer approval of the wording) to allow the PO agent to draft briefs and propose slices inside the human's request without self-approving, expanding scope silently, merging, or deploying.
- Update `.factory/product/personas.md` to document the human PO / PO-agent boundary.

**Non-Goals:**
- Adding plan review gates or PO acceptance gates (`add-plan-review-gate`, `add-po-acceptance-gate`).
- Adding CLI subcommands that parse or enforce `value-brief.md` at `sync-tasks`, `run`, or `complete` time.
- Adding Analyst or PM artifacts.

## Decisions

1. **Follow the `factory-product-draft` adapter pattern for `factory-intake`.**
   - Add `{ name: 'factory-intake', description: 'Draft openspec/changes/<change>/value-brief.md from a tracker item or prose request' }` to `COMMANDS` in `src/lib/adapters.mjs`.
   - Add `templates/skills/factory-intake/SKILL.md` and `templates/commands/factory-intake.md`.
   - Update `templates/skills/factory-coordinator/SKILL.md` and `templates/fragments/instructions.md` (and `AGENTS.md` / adapter copies) so `/factory-intake` is routed and documented consistently.
   - Rationale: Reuses the existing adapter installation, upgrade, and drift-checking machinery with zero bespoke adapter code.

2. **Place `product-owner` in `ROLES` and `templates/factory/agents/product-owner/`.**
   - Add `'product-owner'` to `ROLES` in `src/lib/layout.mjs` so `idefactory init` automatically creates `.factory/agents/product-owner/charter.md` and `.factory/agents/product-owner/history.md`.
   - On `idefactory upgrade`, preserve existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` unless `--force-roster` is passed (matching Governance Rule 7), while refreshing the new `factory-intake` adapter files. Emit a warning when roster files differ from templates or are missing new roles (such as `product-owner`), encouraging `idefactory init --force-roster`.
   - Rationale: Matches existing roster refresh semantics and avoids clobbering project-customized charters while making new roles discoverable on upgrade.

3. **Charter and `value-brief.md` contract.**
   - `templates/factory/agents/product-owner/charter.md` and `templates/skills/factory-intake/SKILL.md` define the exact sections of `openspec/changes/<change>/value-brief.md`:
     1. Problem statement (with cited evidence from the repo, tracker item, or `.factory/product/`, or explicit `ASSUMPTION` tags)
     2. Outcome metric (exactly one metric with baseline and target)
     3. Non-goals
     4. Vertical slices (1–5 slices)
     5. Open questions (at most 3, each with a proposed default)
     6. Status footer (`Draft — awaiting human approval; Product Owner agent cannot approve its own brief`)
   - When no change folder exists yet for a prose request or tracker item, `/factory-intake` derives a kebab-case change id and writes `openspec/changes/<change>/value-brief.md` directly.
   - Self-approval refusal: both the charter and `factory-intake` skill explicitly instruct the PO role to refuse if asked to approve its own brief.

4. **Governance Rule 1 amendment and guidance allowlist.**
   - Update Rule 1 in `templates/factory/governance.md` and `.factory/governance.md` to the maintainer-approved wording:
     `1. **Human-owned scope.** The human owns product scope and approves OpenSpec changes. The Product Owner role may draft a \`value-brief.md\` and propose scope slices inside the human's request, marking unevidenced claims as \`ASSUMPTION\`. It may not approve its own brief, expand scope silently, merge, or deploy.`
   - Check `scripts/build-guidance.mjs` and the human-only phrasing allowlist test (per `ide-adapters` spec) so any human-approval phrasing in `templates/skills/factory-intake/SKILL.md` or `templates/factory/agents/product-owner/charter.md` is properly allowlisted under `product-decision` and passes all guidance drift tests.

## Risks / Trade-offs

- **Existing tests asserting 7 roles**: Tests in `test/` that check `ROLES.length === 7` or exact `team.md` / `COMMANDS` lists will need updating to expect 8 roles and `factory-intake`.
- **Governance Rule 1 wording sensitivity**: Changing Rule 1 alters the factory's foundational scope boundary. Mitigation: the exact proposed wording is surfaced in `proposal.md` for explicit maintainer approval before any implementation starts.
- **Adapter copy drift**: Because this repository dogfoods its own installed adapters (`.cursor/`, `.claude/`, `.cline/`, `.agents/`, `.github/`), implementation must refresh both `templates/` and the repo's own installed adapter copies and `.factory/` files, verified by the existing adapter drift tests.
