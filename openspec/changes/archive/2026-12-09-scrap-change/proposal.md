# Proposal: Scrap an OpenSpec change and all associated factory metadata

## Why

When a human starts addressing a user story through `ide-factory` and decides partway through to abandon the approach and start over from scratch, there is currently no supported command to cleanly remove the change and its scattered factory state. Deleting `openspec/changes/<change>/` manually leaves behind work queue items, attempts, run sessions (plus open `ledger.jsonl` entries that trip the session integrity check on restart), board/triage/PR records, blocked stops, pending MCP plans, methods, red exceptions, and active approvals — causing `board claim`, `triage claim`, `sync-tasks`, and `run` to recognize and build off stale state instead of starting fresh.

## What Changes

- Add a human-gated CLI command `idefactory scrap <change>` that removes `openspec/changes/<change>/` and all per-change metadata under `.factory/` (across both `state.location: "project"` and `state.location: "local"` run-state stores) so starting over on the same user story or change name starts completely from scratch.
- Support a read-only preview mode (`idefactory scrap <change> --dry-run [--json]`) that reports every local file, directory, run session, approval, git branch, active lockout warning, and linked external tracker/PR artifact affected without taking the writer lease or mutating state.
- Require explicit destructive confirmation (`--confirm`), human identity (`--by <id>`, verified principal under policy version 2), and an audit reason (`--reason "<why>"`) before any deletion or revocation occurs.
- Preserve append-only audit logs and team memory:
  - Append `run-session-closed` (`reason: "scrapped"`) to `.factory/ledger.jsonl` for every unclosed run session of `<change>` before removing session files so a subsequent fresh run with the same change name does not trip `unmatchedOpenRunIds`.
  - Revoke active change-scoped approvals via sibling `.revoked.json` records rather than deleting or editing immutable approval files.
  - Append a decision entry to `.factory/decisions.md` and a `change.scrapped` control event (plus `blocked.resolved` with `resolution: "scrapped"` for open stops) to `.factory/observability/events.jsonl`.
  - Allow `idefactory scrap` to succeed when a project-wide reviewer lockout is active while leaving `.factory/orchestration/lockouts/` unresolved, warning in the scrap report that the lockout remains unresolved, and recording `activeLockout: true` in the `change.scrapped` event.
  - Never truncate `.factory/decisions.md`, `.factory/observability/events.jsonl`, `.factory/ledger.jsonl`, `.factory/agents/<role>/history.md`, or `.factory/reflections/`, and never touch `openspec/changes/archive/` or other changes.
- Keep git history and external systems safe by default with a stale-branch guard:
  - `idefactory scrap` remains strictly local: it does not delete git branches by default, reset application source files, or mutate remote Azure DevOps work items or remote pull requests; it reports any local `factory/<change>` branch, linked worktree, or remote board/PR URL for manual human cleanup.
  - Offer an explicit `--delete-branch` flag to remove an unattached local `factory/<change>` branch at scrap time.
  - When `scrap` retains an existing local `factory/<change>` branch, record `branchRetained: true` in the `change.scrapped` control event. Subsequent `board claim`, `sync-tasks`, and `run` invocations for that same `<change>` name refuse with `scrapped-branch-present` (actor `human`, clear delete/rename remediation) until a human deletes or renames `factory/<change>`, at which point `scrap.branch-cleared` is recorded and the guard clears.
- Add a `factory-scrap` skill and `/factory-scrap` command/workflow across all supported IDE adapters (Grok Build, Claude Code, GitHub Copilot, and Cline) that always runs `--dry-run` first and stops for explicit human confirmation before executing `idefactory scrap`.

## Out of Scope

- Closing, abandoning, or deleting remote pull requests on GitHub or Azure DevOps, or resetting/mutating remote Azure DevOps work items (external side effects remain manual human actions; the scrap output surfaces their URLs/IDs).
- Deleting remote git branches (`git push --delete`) or discarding uncommitted application source code (`git reset --hard` / `git clean`).
- Automatically resolving or deleting project-wide reviewer lockouts (`.factory/orchestration/lockouts/`) or removing `HALT`.
- Removing or rewriting archived changes under `openspec/changes/archive/` or truncating append-only logs (`.factory/decisions.md`, `.factory/ledger.jsonl`, `.factory/observability/events.jsonl`, agent `history.md` files).
- Allowing an implementing or reviewing agent to scrap a change autonomously without human direction.

## Outcome and cost

This proposal adds two human-level gates and two safety checks:

1. **`scrap-change` human gate (`level: human`, `enforcement: identity`, `principalUnderV2: true`) + `--confirm` check**:
   - **Observed friction / outcome**: When a human decides to restart a user story from scratch, leftover `.factory/` state (work items, attempts, run sessions, board/triage/PR records, blocked records, approvals, and unclosed ledger entries) causes the factory to resume or skip the story rather than starting fresh. Providing a single human-gated `idefactory scrap <change>` command makes starting over deterministic and complete, while the `human` authority level and `--confirm` flag prevent accidental or autonomous agent deletion of human-authored OpenSpec proposals and execution state. Allowing `scrap` to succeed during an active project-wide reviewer lockout while warning and recording `activeLockout: true` lets a human abandon a troubled change without silently bypassing lockout governance.
   - **Cost**: One `human`-level gate entry (`scrap-change`) in the authority table and generated agent guidance, one new CLI command (`idefactory scrap`) with `--dry-run` / `--confirm` / `--by` / `--reason` / `--delete-branch` flags, one classified failure code (`scrap-branch-in-use`), and one `factory-scrap` skill/command across IDE adapters.

2. **`scrapped-branch-present` check + `clear-scrapped-branch` human gate (`level: human`, `enforcement: none`) on `board claim`, `sync-tasks`, and `run`**:
   - **Observed friction / outcome**: Keeping local `factory/<change>` by default protects uncommitted or unpushed work at scrap time, but leaving that branch behind after deleting metadata risks a subsequent fresh start on the same change name building on top of stale commits. Refusing `board claim`, `sync-tasks`, and `run` with `scrapped-branch-present` until a human deletes or renames `factory/<change>` eliminates silent stale-branch collisions without forcing automatic branch deletion.
   - **Cost**: One `human`-level authority entry (`clear-scrapped-branch`), one blocked-state / failure-catalog row (`scrapped-branch-present`), one `scrap.branch-cleared` control event, and one lightweight event-log + `git rev-parse` check on `board claim`, `sync-tasks`, and `run` that is a fast no-op for changes that have never been scrapped with a retained branch.

Changes that are never scrapped incur zero governance overhead.

## Capabilities

### New Capabilities

- `change-scrapping`: Deterministic, human-gated removal of an OpenSpec change and all associated per-change `.factory/` metadata (work items, index, pending renumbers, reconciliations, active-change pointer, attempts, run sessions with ledger closure, finalization journals, blocked records, board/triage/PR records, pending MCP plans, red methods, red exceptions/invalidations, and revocation of change-scoped approvals), with read-only `--dry-run` preview, `--confirm` guardrail, active-lockout warning/recording, optional `--delete-branch`, retained-branch start guard, and full preservation of append-only history and unrelated changes.

### Modified Capabilities

- `authority-levels`: Adds `scrap-change` (`level: human`, `enforcement: identity`, `principalUnderV2: true`) and `clear-scrapped-branch` (`level: human`, `enforcement: none`) to the authority table, and maps `change.scrapped` to `scrap-change` in `EVENT_GATES`.
- `writer-lease`: Registers `scrap` as a mutating command requiring the exclusive writer lease and `scrap dry-run` as a read-only command that does not acquire or delete the lease.
- `factory-event-log`: Records `change.scrapped` (change name, actor identity, and optional `activeLockout` / `branchRetained` booleans — no reason text or file contents), `scrap.branch-cleared`, and `blocked.resolved` (`resolution: "scrapped"`) in `.factory/observability/events.jsonl`.
- `blocked-states`: Adds the `scrapped-branch-present` blocked state (`actor: human`, `level: human`, `retry: only-after-change`, remediation to delete or rename `factory/<change>`) and documents `scrap-branch-in-use` and `scrapped-branch-present` in the failure catalog.
- `cli-help`: Adds targeted command help (`idefactory help scrap`, `idefactory scrap --help`, `--json`) documenting usage, arguments, flags, effects, and examples.
- `ide-adapters`: Adds the `factory-scrap` skill and `/factory-scrap` command/workflow across Grok Build, Claude Code, GitHub Copilot, and Cline, updates `factory-coordinator` routing and `.factory/governance.md`, and regenerates `## Blocked states and authority`.

## Impact

- **CLI & library**: New `src/lib/scrap.mjs`; updates to `src/lib/run.mjs`, `src/lib/board.mjs`, `src/lib/queue.mjs`, `src/lib/orchestrate.mjs`, `src/lib/authority.mjs`, `src/lib/writer-lease.mjs`, `src/lib/event-log.mjs`, `src/lib/failure-catalog.mjs`, `src/lib/blocked-states.mjs`, `src/lib/command-help.mjs`, and `src/lib/adapters.mjs`.
- **Templates & adapters**: New `templates/skills/factory-scrap/SKILL.md` and `templates/commands/factory-scrap.md`; updates to `templates/skills/factory-coordinator/SKILL.md`, `templates/factory/governance.md`, `templates/fragments/instructions.md`, `scripts/build-guidance.mjs`, and regenerated adapter copies.
- **Tests**: Unit and integration tests covering full per-change cleanup in both `project` and `local` run-state layouts, starting over cleanly with the same `<change>` name (`sync-tasks`, `run`, `board claim`, `triage claim` without ledger tripwire or stale skips), active-lockout warning and `activeLockout: true` event recording, retained-branch `scrapped-branch-present` refusal and `scrap.branch-cleared` recovery, `--dry-run` read-only guarantees, `--confirm` / `--by` / `--reason` / policy v2 principal guardrails, approval revocation, preservation of append-only logs and unrelated changes, `--delete-branch` safety checks, writer-lease concurrency, CLI help, and adapter/guidance conformance.
