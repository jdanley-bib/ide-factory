# Proposal: Add a Product Owner role with a value brief

## Why

No role in the factory chooses, sharpens, or judges product value: Governance Rule 1 and the Lead charter state that the factory must not invent product scope, and the default roster is limited to Lead, Architect, Engineer, Test Engineer, Security Reviewer, Reviewer, and Scribe. Adding a Product Owner (`product-owner`) role that drafts a structured `value-brief.md` for human approval gives every requested change a clear problem statement, outcome metric, non-goals, and slices without surrendering human ownership of scope.

## What Changes

- Add the `product-owner` role to the default factory roster (`ROLES`, `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/product-owner/charter.md` + `history.md`), so `idefactory init` installs an 8-role roster.
- Add the `factory-intake` skill and `/factory-intake` command/workflow across all supported IDE adapters (Grok Build, Claude Code, GitHub Copilot, and Cline) that writes `openspec/changes/<change>/value-brief.md` from a tracker item or prose request.
- Define the `value-brief.md` structure: problem statement with evidence or explicit `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 vertical slices, and at most 3 open questions (each with a proposed default).
- Amend Governance Rule 1 in `templates/factory/governance.md` and `.factory/governance.md` so the Product Owner role may draft a value brief and propose scope inside the human's request, while remaining forbidden from approving its own brief, expanding scope silently, merging, or deploying. (Requires explicit maintainer approval of the exact wording before implementation.)
- Update `.factory/product/personas.md` to reflect the Product Owner role and the human PO / PO-agent boundary.

## Out of Scope

- Plan review gates and PO acceptance gates (tracked separately in `add-plan-review-gate` and `add-po-acceptance-gate`).
- Analyst and PM artifacts or workflows (tracked in separate issues).
- Modifying `idefactory next`, `idefactory run`, `idefactory attempt`, or `idefactory complete` state machines (`guided-build` requirements are unchanged in this change).
- Automatic merging, deployment, or autonomous product ideation outside a human-initiated request.

## Outcome and cost

This change adds no CLI gate, check, or lockout (plan and acceptance gates are out of scope).

- **Observed friction / outcome**: 0 of 60 OpenSpec changes in the factory concern product value because no role is chartered to sharpen problem statements, outcome metrics, or slices before planning. Adding a PO role and `/factory-intake` produces a human-reviewable `value-brief.md` for each requested change while preserving human scope authority.
- **Cost**: One additional role in the default roster (`.factory/agents/product-owner/`), one new intake skill/command across tool adapters, and an optional intake step before planning; existing work items, attempts, and verification flows incur zero additional runtime cost.

## Capabilities

### New Capabilities

- `product-owner-role`: Defines the Product Owner (`product-owner`) role, its charter responsibilities, and its refusal to approve its own value brief, expand scope silently, merge, or deploy.
- `value-brief`: Defines the `/factory-intake` workflow and the `value-brief.md` artifact (problem with evidence or `ASSUMPTION` flags, one outcome metric with baseline and target, non-goals, 1–5 slices, and at most 3 open questions with defaults).

### Modified Capabilities

- `shared-team-state`: Expands the default roster in `.factory/team.md` and `.factory/agents/` from seven roles to eight by adding `product-owner`, and updates `.factory/routing.md` for intake routing.
- `human-governance`: Amends Governance Rule 1 in `.factory/governance.md` to permit the Product Owner role to draft a value brief and propose scope inside the human's request while keeping scope approval, merging, and deployment human-owned.
- `ide-adapters`: Adds `factory-intake` to the shared command set, skill set, and coordinator routing across Grok Build, Claude Code, GitHub Copilot, and Cline.

*(Note: Issue #81 listed `guided-build` as a candidate modified capability to confirm against `openspec/specs/`. Inspection of `openspec/specs/guided-build/spec.md` shows it governs `next`/`run` packets, attempts, verification, and completion, none of which change here; the adapter and skill changes belong in `ide-adapters`.)*

## Impact

- **Templates & CLI**: `src/lib/layout.mjs` (`ROLES`), `src/lib/adapters.mjs` (`COMMANDS`), `templates/factory/team.md`, `templates/factory/routing.md`, `templates/factory/governance.md`, `templates/factory/agents/product-owner/{charter.md,history.md}`, `templates/skills/factory-intake/SKILL.md`, `templates/commands/factory-intake.md`, `templates/skills/factory-coordinator/SKILL.md`.
- **Repository factory state**: `.factory/governance.md`, `.factory/team.md`, `.factory/routing.md`, `.factory/agents/product-owner/{charter.md,history.md}`, `.factory/product/personas.md`, and installed adapter copies.
- **Tests**: Roster/init tests, governance baseline tests, adapter/command tests, and new tests for the PO charter and `/factory-intake` skill.

## Open Questions for Maintainer Approval

1. **Governance Rule 1 exact wording** (explicit approval required before implementation):
   - **Current**: `1. **Human-authored scope.** The human authors OpenSpec changes. The factory does not invent product scope.`
   - **Proposed**: `1. **Human-owned scope.** The human owns product scope and approves OpenSpec changes. The Product Owner role may draft a \`value-brief.md\` and propose scope slices inside the human's request, marking unevidenced claims as \`ASSUMPTION\`. It may not approve its own brief, expand scope silently, merge, or deploy.`
2. **Intake output path when no change folder exists yet**: When `/factory-intake` runs on a prose request or tracker item that does not yet have `openspec/changes/<change>/`, should `/factory-intake` derive a kebab-case change id and create `openspec/changes/<change>/value-brief.md` directly, or ask the human to confirm the change id first? (Default: derive a kebab-case change id from the request, state it clearly, and write `openspec/changes/<change>/value-brief.md`.)
3. **Existing projects on `idefactory upgrade`**: Should `idefactory upgrade` leave existing `.factory/team.md`, `.factory/routing.md`, and `.factory/agents/` untouched unless `--force-roster` is passed (matching Governance Rule 7), while refreshing the new `factory-intake` adapter files? (Default: yes, preserve existing roster/charters unless `--force-roster` is passed.)
