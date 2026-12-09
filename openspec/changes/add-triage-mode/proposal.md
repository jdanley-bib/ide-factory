# Proposal: Add triage mode for defect investigation before implement (cloud-ready)

## Why

The factory currently assumes product scope is already decided before automation begins: `factory-full`, `idefactory run`, and `factory-cloud` are built for implementation, and `board.states.ready` is the sole automation trigger. When a team uses cloud or local agents to investigate production bugs or defects—producing root cause analysis, deterministic reproduction steps, likely introducing commits/PRs/work items, and a fix vs no-fix recommendation—forcing Phase 1 discovery through `factory-full` or `run` over-formalizes investigation, risks premature code or scope invention, and provides no durable claim/stop/resume/handoff state machine before human approval.

## What Changes

- Add a first-class **triage** mode (`idefactory triage`) distinct from `idefactory run` / `factory-full` / `factory-cloud`, with subcommands `claim`, `start`, `record`, `status`, `approve`, and `reject` that report blocked states and authority consistently with existing CLI commands.
- Define a fixed, CLI-validated **triage packet** schema (`openspec/changes/<change>/triage-packet.json` + rendered `triage-packet.md`) requiring:
  - Root cause analysis with explicit evidence tiers (`proven`, `assumed`, `suspected`),
  - Deterministic reproduction steps and an explanation of why naive repros miss the defect,
  - Likely introducing work items, commits, or PRs with explicit confidence levels (`high`, `medium`, `low`) rather than speculative certainty,
  - Fix vs no-fix recommendation and minimal fix scope options,
  - Open questions for the human, and
  - Explicit out-of-scope boundaries (no product invention; configurable tracker write policy).
- Add a default **human gate** (`triage-approval-required`, authority `human`) after triage packet recording: triage stops for human approval before `sync-tasks`, `run`, or `board claim` (Ready) can implement a triaged change, while leaving greenfield OpenSpec changes with no triage record unaffected.
- Separate board **triage** states (`board.states.triage`, `board.states.triageInProgress`, `board.states.triageWaiting`) from `board.states.ready` so `Ready` remains the sole implement signal and agents cannot self-retrigger triage or Ready.
- Add the `factory-triage` skill and `/factory-triage` command/workflow across all supported IDE adapters (Grok Build, Claude Code, GitHub Copilot, and Cline) for both cloud and local defect investigation, clearly separated from `factory-run` and `factory-cloud`, and document the triage vs implement boundary in `.factory/governance.md` and `factory-coordinator`.
- Enforce strict triage guardrails: triage does not create `.factory/work/` items, start `idefactory run`, claim Ready implement work, open/edit/merge PRs, invent product features beyond the defect, or run `idefactory reflect submit`.

## Out of Scope

- Replacing OpenSpec human authorship of product intent for greenfield features.
- Folding triage into `idefactory run` or `factory-full` as an implementation task (e.g., "task 1.1 investigate").
- Enabling autonomous auto-advance from triage to implement in this initial slice (the config schema reserves a future opt-in hook for allowlisted, high-confidence, low-blast-radius defect classes, disabled by default).
- Automatic production data backfills or operational remediation scripts.
- Using `idefactory reflect submit` for defect triage or tracker reporting (reflection stays closed-vocabulary, anonymized friction only).
- Launching a model from the CLI (Governance Rule 2: the IDE or cloud agent session model does the work).

## Outcome and cost

This proposal adds one new human-level gate (`triage-approve` / `triage-approval-required`) and one schema validation check (`idefactory triage record`) between defect investigation and implementation.

- **Observed friction / outcome**: In consumer projects, running `/factory-full` on Azure DevOps production bugs required stretching OpenSpec proposals and the `.factory/work/` queue around read-only Phase 1 investigation, with no durable cloud claim/stop/resume/handoff state machine and a risk of agents inventing fixes before a human confirmed scope. Separating triage from implement lets cloud and local agents investigate defects autonomously, write a structured RCA/repro/recommendation packet (and optional draft OpenSpec proposal/design), stop cleanly at a human gate, and—once approved—hand the same OpenSpec change to the existing `sync-tasks` -> `run` / `factory-cloud` Ready pipeline without overloading `factory-full` or `run`.
- **Cost**: One new CLI command group (`idefactory triage`), three optional board state keys in `.factory/config.json`, one new human-level gate (`triage-approve` / `triage-reject`) in the authority and blocked-state tables, a `factory-triage` skill/command across IDE adapters, and stricter separation of discovery vs execution. Greenfield OpenSpec changes with no triage record incur zero additional gates or runtime cost.

## Capabilities

### New Capabilities

- `defect-triage`: First-class defect triage lifecycle (`idefactory triage claim|start|record|status|approve|reject`), fixed schema-validated triage packet artifact, read-only investigation guardrails, default human gate before implementation, and handoff of the same OpenSpec change to the existing implement pipeline.

### Modified Capabilities

- `board-projection`: Adds optional triage board states (`triage`, `triageInProgress`, `triageWaiting`) to `board.states` and `idefactory board configure`, forbids collisions with `board.states.ready`, and keeps `board transition` unable to move stories to `ready`, `new`, `done`, or the `triage` trigger state.
- `automation-start`: Keeps `idefactory board claim` strictly bound to `board.states.ready` as the implement signal, rejects triage states as `not-ready`, and blocks claiming a change whose triage record has not been approved.
- `blocked-states`: Adds the `triage-approval-required` blocked state (actor `human`, retry `only-after-change`) and classified triage failure codes (`triage-packet-invalid`, `triage-state-conflict`, `triage-record-missing`).
- `authority-levels`: Adds `triage-approve` and `triage-reject` as `human`-level gates (`enforcement: identity`, `principalUnderV2: true`) and `triage-status` as an `agent`-level tooling entry, plus `triage.approved` and `triage.rejected` event-gate mappings.
- `ide-adapters`: Adds `factory-triage` to the shared skill and command set across Grok Build, Claude Code, GitHub Copilot, and Cline, updates coordinator routing and `factory-cloud` boundary guidance, and regenerates `## Blocked states and authority`.
- `human-governance`: Documents the triage vs implement boundary in `.factory/governance.md` and extends `idefactory doctor` to validate triage board state configuration.

## Impact

- **CLI & library**: New `src/lib/triage.mjs`; updates to `src/lib/run.mjs`, `src/lib/board.mjs`, `src/lib/integration-config.mjs`, `src/lib/blocked-states.mjs`, `src/lib/failure-catalog.mjs`, `src/lib/authority.mjs`, `src/lib/event-log.mjs`, `src/lib/writer-lease.mjs`, `src/lib/command-help.mjs`, `src/lib/install.mjs` (doctor check), `src/lib/adapters.mjs`, `src/lib/orchestrate.mjs`, and `src/lib/work.mjs` / `sync-tasks` gate check.
- **Templates & adapters**: New `templates/skills/factory-triage/SKILL.md` and `templates/commands/factory-triage.md`; updates to `templates/skills/factory-coordinator/SKILL.md`, `templates/skills/factory-cloud/SKILL.md`, `templates/factory/governance.md`, `templates/fragments/instructions.md`, `scripts/build-guidance.mjs`, and regenerated adapter copies.
- **Tests**: Unit and integration tests covering triage packet schema validation, triage state machine (claim, start, record, human stop, unauthorized Ready/run claim, approve/reject, resume/handoff to `sync-tasks` + `board claim`), board state collision checks in `doctor`, blocked-state / authority conformance, and adapter/guidance drift.

## Open Questions for Maintainer Approval

1. **Triage packet & OpenSpec artifact layout**: Should `idefactory triage record` write both `openspec/changes/<change>/triage-packet.json` (machine-validated source) and `openspec/changes/<change>/triage-packet.md` (human-readable rendering), while storing the triage state machine record in `.factory/triage/<change>.json` (committed on the branch, mirroring `.factory/boards/<change>.json`)? (Default assumed in design: yes.)
2. **Board write policy during triage**: Should triage board comments (posting the concise RCA summary and human-gate stop to the tracker work item) be opt-in or on-by-default when `board` is configured, controlled by a `triage.boardWritePolicy` config (`comment-and-transition` | `transition-only` | `read-only`, default `comment-and-transition` when board is configured)? (Default assumed in design: configurable with `comment-and-transition` default when `board` is configured, `read-only` when `board` is unconfigured.)
3. **Change naming on cloud triage trigger**: When a tracker work item enters the `triage` state before an OpenSpec change exists, should `idefactory triage claim` require `Custom.OpenSpecChange` to already name the change (matching `board claim`), or allow deriving a deterministic change id such as `triage-wi-<id>` when the field is empty? (Default assumed in design: require explicit `<change>` on CLI, allow `openspec/changes/<change>/` to not exist yet on triage claim—unlike implement `board claim`—and optionally scaffold the change directory only when `triage record` writes the packet.)
4. **Handoff from triage approval to implement**: After `idefactory triage approve <change> --decision fix`, should `idefactory board claim` (Ready) require both triage approval AND a non-empty `openspec/changes/<change>/tasks.md`, or only triage approval (letting `sync-tasks` check `tasks.md` as today)? (Default assumed in design: require triage approval at `board claim`, and let `sync-tasks` enforce `tasks.md` as today.)
