# Tasks

## 1. Product Owner Role & Roster Templates

- [x] 1.1 Add `'product-owner'` to `ROLES` in `src/lib/layout.mjs`, add `templates/factory/agents/product-owner/charter.md` (covering problem with evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 slices, at most 3 open questions with defaults, non-implementation, and refusal to approve its own brief) and `templates/factory/agents/product-owner/history.md`, and update `templates/factory/team.md` and `templates/factory/routing.md`; verify with `node --test` that `idefactory init` in a temp directory creates `.factory/agents/product-owner/{charter.md,history.md}` and writes the 8-role `team.md` and updated `routing.md`.
- [x] 1.2 Update `upgradeProject` in `src/lib/install.mjs` and `src/lib/run.mjs` so `idefactory upgrade` preserves existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` while emitting a warning when roster files differ from templates or are missing new roles, encouraging `idefactory init --force-roster`; verify with `node --test`.

## 2. Governance Rule 1 Amendment

- [x] 2.1 After maintainer approval of the exact Governance Rule 1 wording, update rule 1 in `templates/factory/governance.md` and `.factory/governance.md`, and add/update a unit test asserting that the shipped governance baseline permits PO-drafted briefs within the human's request while prohibiting PO self-approval, silent scope expansion, merging, and deployment; verify by running `node --test`.

## 3. `/factory-intake` Skill & Tool Adapters

- [x] 3.1 Add `factory-intake` to `COMMANDS` in `src/lib/adapters.mjs`, create `templates/skills/factory-intake/SKILL.md` and `templates/commands/factory-intake.md` (specifying `openspec/changes/<change>/value-brief.md` structure, `.factory/product/` reading, `ASSUMPTION` tagging for unevidenced claims, and refusal of self-approval), update `templates/skills/factory-coordinator/SKILL.md` and `templates/fragments/instructions.md` to route `/factory-intake`, and update any human-only phrasing allowlist entries if needed; verify with `node --test` that `idefactory init` installs `factory-intake` across Grok Build, Claude Code, GitHub Copilot, and Cline and that guidance/adapter drift tests pass.

## 4. Repository Dogfooding & Product Personas

- [x] 4.1 Refresh this repository's own `.factory/team.md`, `.factory/routing.md`, `.factory/agents/product-owner/{charter.md,history.md}`, and installed adapter copies (`.cursor/`, `.claude/`, `.cline/`, `.agents/`, `.github/`, `AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`) to match the updated templates, and update `.factory/product/personas.md` to document the human Product Owner and Product Owner agent boundary; verify by running `npm test` and confirming all adapter drift, governance, and init/upgrade tests pass.
