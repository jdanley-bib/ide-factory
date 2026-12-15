# Design: Add an analyst discovery brief role

## Context

See `proposal.md` for motivation. The relevant current state: the default roster is eight roles (`ROLES` in `src/lib/layout.mjs`, `templates/factory/team.md`, `templates/factory/routing.md`, `templates/factory/agents/<id>/`); `factory-intake` (`templates/skills/factory-intake/SKILL.md`, registered in `COMMANDS` in `src/lib/adapters.mjs`) drafts `value-brief.md` as the Product Owner; and `add-product-context-files` ships filled/unfilled detection for `.factory/product/` (`<!-- idefactory:template:unfilled -->` marker, `idefactory doctor` warnings). Governance Rule 1 in `templates/factory/governance.md` already permits the Product Owner role to draft a brief inside the human's request with `ASSUMPTION` flags; no rule names an Analyst.

## Goals / Non-Goals

**Goals:**

- Add `analyst` as the 9th default role with a charter that bounds discovery to human-provided sources, requires evidenced/`ASSUMPTION` tagging, and prohibits network calls, implementation, and scope approval.
- Add the `factory-discover` skill and `/factory-discover` command across all supported IDE adapters, writing `openspec/changes/<change>/discovery-brief.md`, with a one-question-at-a-time facilitation mode for thin input.
- Update `.factory/product/personas.md` to document the Analyst boundary, mirroring the Product Owner entry.

**Non-Goals:**

- Web or market research, and any CLI parsing or enforcement of `discovery-brief.md` (no gate at `sync-tasks`, `run`, or `complete` time).
- The PRD / PM requirements brief, drafting `.factory/product/` files, or changing `/factory-intake` or the value brief.

## Decisions

1. **Follow the `factory-intake` adapter pattern for `factory-discover`.**
   - Add a `factory-discover` entry to `COMMANDS` in `src/lib/adapters.mjs` (after `factory-intake`), plus `templates/skills/factory-discover/SKILL.md` and `templates/commands/factory-discover.md`.
   - Update `templates/skills/factory-coordinator/SKILL.md` routing and the skill/command lists in `templates/fragments/instructions.md` so `/factory-discover` is routed and documented consistently.
   - Add a `factory-discover` entry at the focused-skill byte budget (3500, like `factory-intake`) in the guidance budget test's `SKILL_BUDGETS`, since a shipped skill template with no configured budget fails that test.
   - Rationale: reuses existing adapter installation, upgrade, and drift machinery with zero bespoke adapter code. Alternative considered: folding discovery into `factory-intake` — rejected because the briefs differ (evidence/users/assumptions/questions vs. outcome metric/slices), the roles differ, and issue #92 scopes a distinct Analyst charter and skill.

2. **Place `analyst` in `ROLES` and `templates/factory/agents/analyst/`.**
   - Add `'analyst'` to `ROLES` so the existing `ROLES` loops in `src/lib/install.mjs` install `.factory/agents/analyst/charter.md` and `history.md` on init and `--force-roster`, with no new install logic.
   - On `idefactory upgrade`, existing roster files are preserved (Governance Rule 7); the existing `rosterDriftWarnings` loop is already generic over `ROLES`, so it warns about a missing `analyst` role with no code change beyond the `ROLES` entry.
   - Rationale: matches the `product-owner` precedent in `add-product-owner-role`. Alternative considered: shipping the skill without a roster role — rejected because the charter needs a home under `.factory/agents/analyst/` and routing must name a primary owner.

3. **Charter and `discovery-brief.md` contract.**
   - `templates/factory/agents/analyst/charter.md` and `templates/skills/factory-discover/SKILL.md` define the brief sections: request summary, problem evidence, users, assumptions, open questions (at most 3, each with a default), and a draft status line.
   - Sources are only the tracker item, its comments, filled `.factory/product/` files, and facilitation answers. A product file still carrying `<!-- idefactory:template:unfilled -->` is not evidence, reusing the `product-context` unfilled definition.
   - Facilitation triggers when neither the request nor filled product files supply problem evidence or users: ask one question at a time, at most 3, each with a proposed default; record answers, or the applied default tagged `ASSUMPTION`.
   - When no change folder exists, derive a kebab-case change id, state it, and write `openspec/changes/<change>/discovery-brief.md` directly, mirroring `/factory-intake`.
   - Rationale: the contract keeps every claim traceable to human-provided material, which is what `openspec/config.yaml` requires. The brief is guidance for the human/PO/PM only; no CLI reads it.

4. **No Governance Rule 1 amendment by default.**
   - The Analyst charter bounds drafting to inside the human's request, with no scope approval, expansion, merge, or deploy — the same posture Rule 1 already grants the Product Owner for drafting.
   - Rationale: issue #92 does not scope a governance change, so none is proposed. Naming the Analyst in Rule 1 remains available under `proposal.md` Open Question 3, but only with explicit approval of exact wording before implementation.

5. **Guidance wording passes the human-only phrasing test by allowlist.**
   - Facilitation instructs asking the human questions, which trips the shipped-template scan for human-only phrasing unless allowlisted. Add an entry for the exact sentence(s) in `templates/skills/factory-discover/SKILL.md` (and the charter, if used there) to `test/fixtures/guidance-human-allowlist.json` with gate `product-decision`, mirroring the `factory-openspec` entry.
   - Rationale: facilitation questions are product decisions reserved to the human. Alternative: rephrasing to dodge the scan — rejected as less clear than an explicit allowlist entry.

## Risks / Trade-offs

- **Tests asserting eight roles or exact command/skill lists**: roster, init, adapter, and guidance tests naming `ROLES`, `COMMANDS`, or the skill directories need the 9th role and `factory-discover` added. → Update expectations in the same attempt; verify with `npm test`.
- **Adapter copy drift**: this repository dogfoods installed adapters (`.cursor/`, `.claude/`, `.cline/`, `.agents/`, `.github/`) and instruction fragments. → Refresh templates and dogfood copies together; the drift tests name any file left behind.
- **Facilitation sprawl into a PRD**: one-at-a-time questions could drift into requirements elicitation owned by the separate PM brief. → Charter and skill cap questions at 3, limited to missing problem evidence/users, with PRD explicitly out of scope.
- **Brief ignored downstream**: nothing forces `/factory-intake` to read `discovery-brief.md`, so a brief can exist yet not inform the value brief. → Accepted for this change (proposal boundary); whether intake should read the brief when present is a deferrable follow-up touching `value-brief`, listed below.

## Migration Plan

- New projects: `idefactory init` installs the 9-role roster and the `factory-discover` skill/command for the selected tools.
- Existing projects: `idefactory upgrade` preserves roster files, warns that `analyst` is missing (encouraging `init --force-roster`), and refreshes unmodified adapter files to add `factory-discover`.
- Rollback: revert the `ROLES`/`COMMANDS` entries and templates; existing `discovery-brief.md` files are plain markdown in change folders and remain harmless if the role is removed.

## Open Questions

- Should `factory-intake` read `discovery-brief.md` when present? Deferrable: this change ships the brief as human/PO/PM input without changing the `value-brief` capability; intake consumption can be a follow-up.
