# Proposal: Add a PM requirements brief role

## Why

Requirements go straight from a request to OpenSpec scenarios with no goals, outcome metric, functional and non-functional requirements, or compliance constraints in between, so the Product Owner's value brief (`add-product-owner-role`, #81) has no requirements document from anyone other than the PO to draw on, and scenarios cannot be checked against the requirements they claim to satisfy. A Product Manager role that turns the Analyst's `discovery-brief.md` (`add-analyst-discovery-brief`, #92) into a short `requirements.md` with stable ids gives the PO something to slice from and the Architect something to design from. Both dependencies are present on `main` (`product-owner-role`/`value-brief` and `analyst-discovery` specs, archived changes).

## What Changes

- Add a Product Manager role (id `product-manager`) to the default factory roster: `ROLES` in `src/lib/layout.mjs`, `templates/factory/team.md`, `templates/factory/routing.md` (a requirements row with Product Manager as primary), and `templates/factory/agents/product-manager/charter.md` + `history.md`, so `idefactory init` installs a 10-role roster. The charter states the PM works from the discovery brief, tracker item, and filled `.factory/product/` files; drafts `requirements.md` only; and does not score or slice (Product Owner), design architecture (Architect), implement code, approve its own brief or any scope, merge, or deploy.
- Add a `factory-requirements` skill and `/factory-requirements` command across all supported IDE adapters that writes `openspec/changes/<change>/requirements.md`. If no change folder exists yet, the skill derives a kebab-case change id from the request, states it clearly, and writes the brief there directly (mirroring `/factory-discover` and `/factory-intake`).
- Define the `requirements.md` structure: goals, one outcome metric with baseline and target, functional requirements, non-functional requirements, regulatory and privacy constraints, and non-goals. Every functional and non-functional requirement carries a stable id (`REQ-<nnn>` / `NFR-<nnn>`) that OpenSpec scenarios cite; claims not backed by the discovery brief or another cited source are marked `ASSUMPTION`. The brief is presented as a draft for the human, Product Owner, and Architect to build on.
- Link the downstream artifacts by id: when `requirements.md` exists, `/factory-intake` records the requirement ids the value brief relies on and reuses the requirements outcome metric rather than diverging from it, and OpenSpec proposal guidance (`factory-openspec`) copies the Why from the value brief / requirements instead of restating it.
- Add one non-blocking `sync-tasks` warning: when a change has a `requirements.md`, `sync-tasks` collects its requirement ids, scans the change's delta-spec scenarios for cited ids, and warns (naming each unknown id and scenario) when a scenario cites an id the brief does not define. The warning never blocks sync, item creation, or a run.
- Discovery-first behavior: `/factory-requirements` reads `discovery-brief.md` when present. When no discovery brief exists, the skill asks the human for one (e.g. run `/factory-discover` first) or for confirmation to proceed without it, and records which happened in the brief.
- Update `.factory/product/personas.md` to document the Product Manager agent's drafting role and the human's approval role, mirroring the Product Owner and Analyst entries.

## Out of Scope

- Scoring and slicing the work (Product Owner, via the value brief).
- Architecture and design decisions (existing Architect role).
- Discovery itself (Analyst, `analyst-discovery`); the PM consumes `discovery-brief.md` and stops when it is missing until the human confirms.
- Web or market research, and any network calls by the PM role; inputs are the discovery brief, tracker item and comments, filled `.factory/product/` files, and the human's answers.
- Approving the requirements brief or any scope, implementing product code, merging, or deploying.
- Any `sync-tasks`, `run`, or `complete` gate or lockout based on `requirements.md`: its absence blocks nothing, and the unknown-id warning is advisory only.

## Outcome and cost

This change adds one check — a non-blocking `sync-tasks` warning for scenario citations of unknown requirement ids — and no gate or lockout.

- **Observed friction / outcome**: Scenarios are written with no requirements layer between the discovery brief and the OpenSpec change, so a scenario can cite a requirement that was never stated (or mistype one) and nothing notices; the PO also drafts value and slices without a requirements document written by a different role. Stable requirement ids plus the warning make every scenario traceable to a stated requirement, and give the PO brief ids to link to.
- **Cost**: `sync-tasks` parses the requirement ids from `requirements.md` and scans delta-spec scenarios when (and only when) the brief is present, emitting at most one extra warning line — existing changes without a brief see no new output and no behavior change. Separately, one additional role in the default roster (`.factory/agents/product-manager/`), one new skill/command across tool adapters, coordinator routing for `/factory-requirements`, and an optional requirements step between discovery and intake.

## Capabilities

### New Capabilities

- `pm-requirements`: Defines the Product Manager (`product-manager`) role, its charter boundaries (drafts `requirements.md` from the discovery brief and human-provided sources; no scoring/slicing, architecture, implementation, scope approval, merge, or deploy), the `/factory-requirements` workflow and `requirements.md` artifact (goals, one outcome metric with baseline and target, functional and non-functional requirements with stable `REQ-`/`NFR-` ids, regulatory and privacy constraints, non-goals), the discovery-first behavior (ask for a discovery brief or confirmation to proceed), and the non-blocking `sync-tasks` warning when a scenario cites an unknown requirement id.

### Modified Capabilities

- `shared-team-state`: Expands the default roster in `.factory/team.md` and `.factory/agents/` from nine roles to ten by adding `product-manager`, adds a requirements row to `.factory/routing.md` (Product Manager primary, Lead supporting, Human PO review), and extends the upgrade roster-drift warning to a project missing the `product-manager` role.
- `ide-adapters`: Adds `requirements` to the shared command set and `factory-requirements` to the Cline skill copies, and adds a requirement that init/upgrade install the `factory-requirements` skill and that `factory-coordinator` route `/factory-requirements` and requirements-brief requests to it.
- `value-brief`: When the change has a `requirements.md`, `/factory-intake` links the requirement ids the value brief relies on and reuses the requirements outcome metric (baseline and target) instead of stating a divergent one.

*(Note: Issue #96 listed `pm-requirements` as new and `shared-team-state` as modified, to be confirmed against `openspec/specs/`. Inspection confirms `pm-requirements` does not exist yet and `shared-team-state`'s default-roster requirement names nine roles; `ide-adapters` is also modified because its shared-command-set and Cline-skill-copy requirements enumerate the installed commands and skills by name, as `add-analyst-discovery-brief` did for `factory-discover`. `value-brief` is modified because #96 scopes the PO brief linking to requirements by id, and `value-brief`'s intake requirement defines what `/factory-intake` writes. The `sync-tasks` unknown-id warning is specified in `pm-requirements`, whose acceptance criteria own it; `spec-to-backlog` is left unchanged.)*

## Impact

- **Templates & CLI**: `src/lib/layout.mjs` (`ROLES`), `src/lib/adapters.mjs` (`COMMANDS`), a requirement-id/scenario-citation scan wired into `sync-tasks` warnings in `src/lib/queue.mjs` (new small module, reusing `readChangeScenarios` from `src/lib/change-scenarios.mjs`), `templates/factory/team.md`, `templates/factory/routing.md`, `templates/factory/agents/product-manager/{charter.md,history.md}`, `templates/skills/factory-requirements/SKILL.md`, `templates/commands/factory-requirements.md`, `templates/skills/factory-intake/SKILL.md` (requirements linking), `templates/skills/factory-openspec/SKILL.md` (proposal Why copied from the briefs), `templates/skills/factory-coordinator/SKILL.md` (and any instruction fragment that lists routed commands).
- **Repository factory state**: `.factory/team.md`, `.factory/routing.md`, `.factory/agents/product-manager/{charter.md,history.md}`, `.factory/product/personas.md`, and installed adapter copies.
- **Tests**: Roster/init and upgrade-warning tests, adapter/command installation tests, guidance budget and human-only-phrasing tests for the new skill, and `sync-tasks` tests covering a known id (no warning), an unknown cited id (warning naming the id, sync still succeeds), and a change with no `requirements.md` (no such warning).

## Open Questions for Jason

1. **Role id**: `product-manager` (default, mirroring `product-owner`/`security-reviewer`) or `pm`? Affects `.factory/agents/<id>/`, `team.md`, and upgrade warnings.
2. **Modified capabilities**: Include `ide-adapters` and `value-brief` alongside `shared-team-state`? (Default: yes — see the note under Capabilities.)
3. **Governance Rule 1**: Amend Rule 1 to name the Product Manager's drafting authority, as the Product Owner amendment did? (Default: no — the charter bounds the PM to drafting inside the human's request from human-provided material, without approving scope; amend only with explicit approval of exact wording.)
4. **Requirement id format**: `REQ-<nnn>` for functional and `NFR-<nnn>` for non-functional requirements, cited as bare tokens in scenario text? (Default: yes; `sync-tasks` extracts exactly these patterns from `requirements.md` and from citations.)
5. **Warning scope**: Warn only when `requirements.md` exists in the change? (Default: yes — a change with no brief gets no unknown-id warning and is never blocked. Alternative: warn on every citation when no brief exists.)
6. **Outcome metric ownership**: The PM brief carries the one outcome metric with baseline and target, and the value brief reuses it? (Default: yes, when a brief exists; otherwise intake keeps stating its own metric as today.)
7. **Proposal Why**: `/factory-openspec` guidance copies the proposal `## Why` from the value brief / requirements when present, with no CLI change? (Default: yes — guidance only.)
8. **Routing row**: Requirements requests routed to Product Manager primary, Lead supporting, Human PO review? (Default: yes, mirroring the discovery row.)
