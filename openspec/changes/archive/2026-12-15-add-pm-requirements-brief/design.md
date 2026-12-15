# Design: Add a PM requirements brief role

## Context

See `proposal.md` for motivation. The relevant current state: the default roster is nine roles (`ROLES` in `src/lib/layout.mjs`, `templates/factory/team.md`, `templates/factory/routing.md`, `templates/factory/agents/<id>/`); `factory-discover` (`templates/skills/factory-discover/SKILL.md`, registered in `COMMANDS` in `src/lib/adapters.mjs`) drafts `discovery-brief.md` as the Analyst, and `factory-intake` drafts `value-brief.md` as the Product Owner and already reads `.factory/product/` context. `syncTasks` in `src/lib/queue.mjs` returns a non-blocking `warnings` array on both its initial-create and reconcile paths (today: `computeSliceWarnings`), and `readChangeScenarios` in `src/lib/change-scenarios.mjs` already extracts the requirements and scenarios from a change's ADDED/MODIFIED delta specs. Governance Rule 1 in `templates/factory/governance.md` names only the Product Owner's drafting authority.

## Goals / Non-Goals

**Goals:**

- Add `product-manager` as the 10th default role with a charter that bounds requirements drafting to the discovery brief and human-provided sources, requires stable requirement ids, and prohibits scoring/slicing, architecture, implementation, and scope approval.
- Add the `factory-requirements` skill and `/factory-requirements` command across all supported IDE adapters, writing `openspec/changes/<change>/requirements.md`, with discovery-first behavior when no discovery brief exists.
- Make `/factory-intake` link requirement ids and reuse the requirements outcome metric when a brief exists, and warn (never block) in `sync-tasks` when a scenario cites an unknown requirement id.
- Update `.factory/product/personas.md` to document the Product Manager boundary, mirroring the Product Owner and Analyst entries.

**Non-Goals:**

- Scoring/slicing (Product Owner), architecture (Architect), and discovery (Analyst).
- Any gate or lockout on `requirements.md` at `sync-tasks`, `run`, or `complete` time; the unknown-id warning is advisory, and a missing brief changes nothing.
- CLI parsing of value-brief requirement links or outcome-metric agreement; those stay guidance-level (Decision 5).

## Decisions

1. **Follow the `factory-discover` adapter pattern for `factory-requirements`.**
   - Add a `factory-requirements` entry to `COMMANDS` in `src/lib/adapters.mjs` (after `factory-discover`), plus `templates/skills/factory-requirements/SKILL.md` and `templates/commands/factory-requirements.md`.
   - Update `templates/skills/factory-coordinator/SKILL.md` routing and the skill/command lists in `templates/fragments/instructions.md` so `/factory-requirements` is routed and documented consistently.
   - Add a `factory-requirements` entry at the focused-skill byte budget (3500, like `factory-intake`/`factory-discover`) in the guidance budget test's `SKILL_BUDGETS`, since a shipped skill template with no configured budget fails that test.
   - Rationale: reuses existing adapter installation, upgrade, and drift machinery with zero bespoke adapter code. Alternative considered: folding requirements drafting into `factory-intake` — rejected because the briefs differ (goals/metric/requirements/constraints vs. problem/slices/questions), the roles differ, and issue #96 scopes a distinct PM charter and skill with the PO drawing on it.

2. **Place `product-manager` in `ROLES` and `templates/factory/agents/product-manager/`.**
   - Add `'product-manager'` to `ROLES` (after `'analyst'`, matching the discovery → requirements order) so the existing `ROLES` loops in `src/lib/install.mjs` install `.factory/agents/product-manager/charter.md` and `history.md` on init and `--force-roster`, with no new install logic.
   - On `idefactory upgrade`, existing roster files are preserved (Governance Rule 7); the existing roster-drift warning loop is already generic over `ROLES`, so it warns about a missing `product-manager` role with no code change beyond the `ROLES` entry.
   - Rationale: matches the `product-owner` and `analyst` precedents. Alternative considered: shipping the skill without a roster role — rejected because the charter needs a home under `.factory/agents/product-manager/` and routing must name a primary owner distinct from the Product Owner.

3. **Charter and `requirements.md` contract.**
   - `templates/factory/agents/product-manager/charter.md` and `templates/skills/factory-requirements/SKILL.md` define the brief sections: goals, outcome metric (exactly one, with baseline and target), functional requirements, non-functional requirements, regulatory and privacy constraints, non-goals, and a draft status line.
   - Every functional requirement carries a `REQ-<nnn>` id and every non-functional requirement an `NFR-<nnn>` id, assigned in document order; ids stay stable when wording is edited. Claims with no source in the discovery brief, tracker item/comments, filled `.factory/product/` files (unfilled templates are not evidence, reusing the `product-context` definition), or the human's answers are marked `ASSUMPTION`.
   - Discovery-first: when `discovery-brief.md` exists it is the primary input. When it does not, the skill asks the human for one or for confirmation to proceed without it, and records the choice in the brief.
   - When no change folder exists, derive a kebab-case change id, state it, and write `openspec/changes/<change>/requirements.md` directly, mirroring `/factory-discover`.
   - Rationale: the contract keeps every requirement traceable to human-provided material and citable by scenarios, which is what `openspec/config.yaml` requires. The brief is guidance for the human/PO/Architect plus the one warning scan (Decision 4); no other CLI reads it.

4. **Unknown-id warning rides the existing `sync-tasks` warnings channel.**
   - Add a small module (e.g. `src/lib/requirements.mjs`) that, given a project and change, returns `[]` when `openspec/changes/<change>/requirements.md` is absent; otherwise parses the defined `REQ-`/`NFR-` ids from the brief and scans scenario bodies from `readChangeScenarios(project, change)` for cited ids not in the defined set.
   - Merge its result into the `warnings` `syncTasks` already returns on both paths (initial create and reconcile in `src/lib/queue.mjs`), as one `{ code: 'unknown-requirement-id', message }` entry naming each unknown id and its citing scenario (capability + scenario name), deduplicated by id.
   - Rationale: `warnings` is already non-blocking and already printed by the CLI, so sync behavior, item creation, and every later gate are untouched. Scoping the scan to changes with a brief preserves the analyst precedent that the artifact's absence blocks (and here, even warns about) nothing. Alternatives considered: a `run`/`complete`-time check — rejected, it would become a gate and break pre-PM changes; scanning all changes even without a brief — rejected for this change (proposal Open Question 5) because every citation would warn and id-like tokens in unrelated prose would false-positive.

5. **PO linking and proposal Why are guidance-level.**
   - `templates/skills/factory-intake/SKILL.md` gains: when `requirements.md` exists for the change, link the requirement ids the value brief relies on and reuse its outcome metric, baseline, and target.
   - `templates/skills/factory-openspec/SKILL.md` gains: when a value brief or requirements brief exists, copy the proposal `## Why` from it rather than restating scope.
   - Rationale: issue #96 scopes the linking; no CLI currently parses value-brief requirements links, and adding such a parser is the deferred-follow-up shape the analyst change used for `discovery-brief.md`. The `value-brief` delta scenario is therefore verified by guidance tests asserting the shipped skill text, as with other intake-content requirements.

6. **No Governance Rule 1 amendment by default.**
   - The Product Manager charter bounds drafting to inside the human's request, with no scope approval, expansion, merge, or deploy — the same posture Rule 1 already grants the Product Owner.
   - Rationale: issue #96 does not scope a governance change, so none is proposed. Naming the PM in Rule 1 remains available under `proposal.md` Open Question 3, but only with explicit approval of exact wording before implementation.

7. **Guidance wording passes the human-only phrasing test by allowlist.**
   - Discovery-first instructs asking the human, which trips the shipped-template scan for human-only phrasing unless allowlisted. Add entries for the exact sentence(s) in `templates/skills/factory-requirements/SKILL.md` (and the charter, if used there) to `test/fixtures/guidance-human-allowlist.json` with gate `product-decision`, mirroring the `factory-discover` entry.
   - Rationale: asking for a discovery brief or confirmation is a product decision reserved to the human. Alternative: rephrasing to dodge the scan — rejected as less clear than an explicit allowlist entry.

## Risks / Trade-offs

- **Tests asserting nine roles or exact command/skill lists**: roster, init, adapter, and guidance tests naming `ROLES`, `COMMANDS`, skill directories, or the nine-role personas line need the 10th role and `factory-requirements` added. → Update expectations in the same attempt; verify with `npm test`.
- **Adapter copy drift**: this repository dogfoods installed adapters (`.cursor/`, `.claude/`, `.cline/`, `.agents/`, `.github/`) and instruction fragments. → Refresh templates and dogfood copies together; the drift tests name any file left behind.
- **False-positive unknown-id warnings**: an id-like token in scenario prose, or a citation format that drifts from `REQ-<nnn>`/`NFR-<nnn>`, warns spuriously. → Accepted: the scan runs only when a brief exists, the pattern is single and documented in charter + skill, and a warning never blocks work.
- **Brief ignored downstream**: nothing forces `/factory-intake` to link ids or reuse the metric. → Guidance-level by design (Decision 5); a CLI check on value-brief links remains a deferrable follow-up touching `value-brief`.
- **PM/PO scope bleed**: requirements drafting could drift into slicing (PO) or architecture (Architect). → Charter and skill state both boundaries explicitly, and the draft-status line names Human PO / PO / Architect as the consumers.

## Migration Plan

- New projects: `idefactory init` installs the 10-role roster and the `factory-requirements` skill/command for the selected tools.
- Existing projects: `idefactory upgrade` preserves roster files, warns that `product-manager` is missing (encouraging `init --force-roster`), and refreshes unmodified adapter files to add `factory-requirements`. `sync-tasks` gains the unknown-id warning only for changes that carry a `requirements.md`.
- Rollback: revert the `ROLES`/`COMMANDS` entries, templates, and the `sync-tasks` warning wiring; existing `requirements.md` files are plain markdown in change folders and remain harmless if the role is removed.

## Open Questions

- Should `sync-tasks` also warn when a scenario cites an id but no `requirements.md` exists? Deferred behind proposal Open Question 5's default (no); revisit only if brief-less citations prove common.
