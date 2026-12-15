# Proposal: Add an analyst discovery brief role

## Why

There is no intake or discovery step before planning: the human hand-authors a complete OpenSpec change, and requests arrive without structured problem evidence, users, assumptions, or open questions for the Product Owner (`add-product-owner-role`) to build a value brief on. An Analyst role that coaches discovery through one facilitation flow — working only from material the human provides, because `openspec/config.yaml` forbids inventing products from the web — turns a request into a `discovery-brief.md` the PO and PM can build on. This change builds on `add-product-context-files` (#74, `.factory/product/` files) and `add-product-owner-role` (#81, Product Owner and value brief), both present on `main`.

## What Changes

- Add an Analyst role (id `analyst`) to the default factory roster: `ROLES` in `src/lib/layout.mjs`, `templates/factory/team.md`, `templates/factory/routing.md` (a discovery row with Analyst as primary), and `templates/factory/agents/analyst/charter.md` + `history.md`, so `idefactory init` installs a 9-role roster. The charter states the Analyst works only from the tracker item, its comments, filled `.factory/product/` files, and the human's answers in facilitation mode; makes no network calls and does no web or market research; and does not implement code, approve scope or its own brief, merge, or deploy.
- Add a `factory-discover` skill and `/factory-discover` command across all supported IDE adapters that writes `openspec/changes/<change>/discovery-brief.md` from those sources. If no change folder exists yet, the skill derives a kebab-case change id from the request, states it clearly, and writes the brief there directly (mirroring `/factory-intake`).
- Define the `discovery-brief.md` structure: request summary, problem evidence, users, assumptions, and at most 3 open questions (each with a proposed default). Every claim is tagged evidenced (source cited) or `ASSUMPTION`; a claim with no supporting source is marked `ASSUMPTION`. The brief is presented as a draft for the human, Product Owner, and PM to build on.
- Add a facilitation mode: when the input is thin (the request and filled product files do not supply problem evidence or users), the skill asks the human questions one at a time — at most 3 questions, each with a proposed default — and records the answers (or the applied defaults, tagged `ASSUMPTION`) in the brief.
- Update `.factory/product/personas.md` to document the Analyst agent's drafting role and the human's role providing material and answers, mirroring the Product Owner boundary added by `add-product-owner-role`.

## Out of Scope

- Web or market research, and any network calls by the Analyst role.
- The PRD / PM requirements brief (tracked separately in `add-pm-requirements-brief`); the Analyst stops at discovery.
- Drafting or filling `.factory/product/` context files (owned by `factory-product-draft` from `add-product-context-files`); the Analyst reads filled files and treats unfilled templates as no evidence.
- Changes to the Product Owner value brief or `/factory-intake` workflow.
- Any CLI gate, check, or lockout: no CLI command parses or enforces `discovery-brief.md` at `sync-tasks`, `run`, or `complete` time, and its absence blocks nothing.
- Implementing product code, approving scope, merging, or deploying.

## Outcome and cost

This change adds no gate, check, or lockout.

- **Observed friction / outcome**: The human hand-authors a complete OpenSpec change because no role coaches discovery first, so one-line requests reach the Product Owner without cited problem evidence, named users, or explicit assumptions. A facilitated `discovery-brief.md` with every claim tagged evidenced or `ASSUMPTION` gives the PO and PM a grounded starting point while keeping all material human-provided.
- **Cost**: One additional role in the default roster (`.factory/agents/analyst/`), one new skill/command across tool adapters, coordinator routing for `/factory-discover`, and an optional discovery step before intake. Existing work items, attempts, and verification flows incur zero additional runtime cost.

## Capabilities

### New Capabilities

- `analyst-discovery`: Defines the Analyst (`analyst`) role, its charter boundaries (human-provided sources only, no network calls, no implementation or scope approval), the `/factory-discover` workflow and `discovery-brief.md` artifact (problem evidence, users, assumptions, at most 3 open questions with defaults, every claim tagged evidenced or `ASSUMPTION`), and the one-question-at-a-time facilitation mode for thin input.

### Modified Capabilities

- `shared-team-state`: Expands the default roster in `.factory/team.md` and `.factory/agents/` from eight roles to nine by adding `analyst`, adds a discovery row to `.factory/routing.md` (Analyst primary, Lead supporting, Human PO review), and extends the upgrade roster-drift warning to a project missing the `analyst` role.
- `ide-adapters`: Adds `discover` to the shared command set and `factory-discover` to the Cline skill copies, and adds a requirement that init/upgrade install the `factory-discover` skill and that `factory-coordinator` route `/factory-discover` and discovery-brief requests to it.

*(Note: Issue #92 listed `analyst-discovery` as new and `shared-team-state` as modified, to be confirmed against `openspec/specs/`. Inspection confirms `analyst-discovery` does not exist yet and `shared-team-state`'s default-roster requirement names eight roles; `ide-adapters` is also modified because its shared-command-set and Cline-skill-copy requirements enumerate the installed commands and skills by name, as `add-product-owner-role` did for `factory-intake`.)*

## Impact

- **Templates & CLI**: `src/lib/layout.mjs` (`ROLES`), `src/lib/adapters.mjs` (`COMMANDS`), `templates/factory/team.md`, `templates/factory/routing.md`, `templates/factory/agents/analyst/{charter.md,history.md}`, `templates/skills/factory-discover/SKILL.md`, `templates/commands/factory-discover.md`, `templates/skills/factory-coordinator/SKILL.md` (and any instruction fragment that lists routed commands).
- **Repository factory state**: `.factory/team.md`, `.factory/routing.md`, `.factory/agents/analyst/{charter.md,history.md}`, `.factory/product/personas.md`, and installed adapter copies.
- **Tests**: Roster/init and upgrade-warning tests, adapter/command installation tests, guidance budget and human-only-phrasing tests for the new skill, and a test that the Analyst charter and skill state the no-network, source-only, and claim-tagging rules.

## Open Questions for Jason

1. **Brief output path**: When `/factory-discover` runs before a change folder exists, derive a kebab-case change id and write `openspec/changes/<change>/discovery-brief.md` directly? (Default: yes, mirroring `/factory-intake`; the skill states the chosen change id.)
2. **Modified capabilities**: Include `ide-adapters` alongside `shared-team-state`? (Default: yes — see the note under Capabilities.)
3. **Governance Rule 1**: Amend Rule 1 to name the Analyst role's drafting authority, as the Product Owner amendment did? (Default: no — the charter bounds the Analyst to drafting inside the human's request from human-provided material, without approving scope; amend only with explicit approval of exact wording.)
4. **Thin-input trigger**: When should facilitation mode start? (Default: when neither the request/tracker item nor filled `.factory/product/` files supply problem evidence or users; then ask one question at a time, at most 3, each with a default, and tag any applied default `ASSUMPTION`.)
5. **Routing row**: Discovery requests routed to Analyst primary, Lead supporting, Human PO review? (Default: yes, mirroring the intake/value-brief row.)
