# Proposal: Scrap an OpenSpec change and all associated factory metadata

## Why

When a human starts addressing a user story through `ide-factory` and decides partway through to abandon the approach and start over from scratch, there is currently no supported command to cleanly remove the change and its scattered factory state. Deleting `openspec/changes/<change>/` manually leaves behind work queue items, attempts, run sessions (plus open `ledger.jsonl` entries that trip the session integrity check on restart), board/triage/PR records, blocked stops, pending MCP plans, methods, red exceptions, and active approvals — causing `board claim`, `triage claim`, `sync-tasks`, and `run` to recognize and build off stale state instead of starting fresh.

## What Changes

- Add a human-gated CLI command `idefactory scrap <change>` that removes `openspec/changes/<change>/` and all per-change metadata under `.factory/` (across both `state.location: "project"` and `state.location: "local"` run-state stores) so starting over on the same user story or change name starts completely from scratch.
- Support a read-only preview mode (`idefactory scrap <change> --dry-run [--json]`) that reports every local file, directory, run session, approval, git branch, and linked external tracker/PR artifact affected without taking the writer lease or mutating state.
- Require explicit destructive confirmation (`--confirm`), human identity (`--by <id>`, verified principal under policy version 2), and an audit reason (`--reason "<why>"`) before any deletion or revocation occurs.
- Preserve append-only audit logs and team memory:
  - Append `run-session-closed` (`reason: "scrapped"`) to `.factory/ledger.jsonl` for every unclosed run session of `<change>` before removing session files so a subsequent fresh run with the same change name does not trip `unmatchedOpenRunIds`.
  - Revoke active change-scoped approvals via sibling `.revoked.json` records rather than deleting or editing immutable approval files.
  - Append a decision entry to `.factory/decisions.md` and a `change.scrapped` control event (plus `blocked.resolved` with `resolution: "scrapped"` for open stops) to `.factory/observability/events.jsonl`.
  - Never truncate `.factory/decisions.md`, `.factory/observability/events.jsonl`, `.factory/ledger.jsonl`, `.factory/agents/<role>/history.md`, or `.factory/reflections/`, and never touch `openspec/changes/archive/`, other changes, or project-wide lockouts.
- Keep git history and external systems safe by default: `idefactory scrap` does not delete git branches, reset application source files, or mutate remote Azure DevOps work items or remote pull requests; it reports any local `factory/<change>` branch, linked worktree, or remote board/PR URL for human follow-up, and offers an explicit `--delete-branch` flag to remove an unattached local `factory/<change>` branch.
- Add a `factory-scrap` skill and `/factory-scrap` command/workflow across all supported IDE adapters (Grok Build, Claude Code, GitHub Copilot, and Cline) that always runs `--dry-run` first and stops for explicit human confirmation before executing `idefactory scrap`.

## Out of Scope

- Closing, abandoning, or deleting remote pull requests on GitHub or Azure DevOps, or resetting/mutating remote Azure DevOps work items (external side effects remain manual human actions; the scrap output surfaces their URLs/IDs).
- Deleting remote git branches (`git push --delete`) or discarding uncommitted application source code (`git reset --hard` / `git clean`).
- Automatically resolving or deleting project-wide reviewer lockouts (`.factory/orchestration/lockouts/`) or removing `HALT`.
- Removing or rewriting archived changes under `openspec/changes/archive/` or truncating append-only logs (`.factory/decisions.md`, `.factory/ledger.jsonl`, `.factory/observability/events.jsonl`, agent `history.md` files).
- Allowing an implementing or reviewing agent to scrap a change autonomously without human direction.

## Outcome and cost

This proposal adds one new human-level authority gate (`scrap-change`, level `human`, enforcement `identity`, `principalUnderV2: true`) and one destructive-action guardrail (`--confirm` required for mutating execution, with `--dry-run` available for read-only preview).

- **Observed friction / outcome**: When a human decides to restart a user story from scratch, leftover `.factory/` state (work items, attempts, run sessions, board/triage/PR records, blocked records, approvals, and unclosed ledger entries) causes the factory to resume or skip the story rather than starting fresh. Providing a single human-gated `idefactory scrap <change>` command makes starting over deterministic and complete, while the `human` authority level and `--confirm` flag prevent accidental or autonomous agent deletion of human-authored OpenSpec proposals and execution state.
- **Cost**: One new `human`-level gate entry (`scrap-change`) in the authority table and generated agent guidance, one new CLI command (`idefactory scrap`) with `--dry-run` / `--confirm` / `--by` / `--reason` flags, one new classified failure code (`scrap-branch-in-use`), and one new `factory-scrap` skill/command across IDE adapters. Changes that are never scrapped incur zero runtime or governance cost.

## Capabilities

### New Capabilities

- `change-scrapping`: Deterministic, human-gated removal of an OpenSpec change and all associated per-change `.factory/` metadata (work items, index, pending renumbers, reconciliations, active-change pointer, attempts, run sessions with ledger closure, finalization journals, blocked records, board/triage/PR records, pending MCP plans, red methods, red exceptions/invalidations, and revocation of change-scoped approvals), with read-only `--dry-run` preview, `--confirm` guardrail, optional `--delete-branch`, and full preservation of append-only history and unrelated changes.

### Modified Capabilities

- `authority-levels`: Adds `scrap-change` to the authority table (`level: human`, `enforcement: identity`, `principalUnderV2: true`) and maps `change.scrapped` to `scrap-change` in `EVENT_GATES`.
- `writer-lease`: Registers `scrap` as a mutating command requiring the exclusive writer lease and `scrap dry-run` as a read-only command that does not acquire or delete the lease.
- `factory-event-log`: Records `change.scrapped` (change name, actor identity, and artifact counts only; no reason text or file contents) and `blocked.resolved` (`resolution: "scrapped"`) in `.factory/observability/events.jsonl`.
- `blocked-states`: Documents `scrap-branch-in-use` in the failure catalog (`retry: only-after-change`) for `--delete-branch` targeting a branch checked out in the current or a linked worktree.
- `cli-help`: Adds targeted command help (`idefactory help scrap`, `idefactory scrap --help`, `--json`) documenting usage, arguments, flags, effects, and examples.
- `ide-adapters`: Adds the `factory-scrap` skill and `/factory-scrap` command/workflow across Grok Build, Claude Code, GitHub Copilot, and Cline, updates `factory-coordinator` routing and `.factory/governance.md`, and regenerates `## Blocked states and authority`.

## Impact

- **CLI & library**: New `src/lib/scrap.mjs`; updates to `src/lib/run.mjs`, `src/lib/authority.mjs`, `src/lib/writer-lease.mjs`, `src/lib/event-log.mjs`, `src/lib/failure-catalog.mjs`, `src/lib/blocked-states.mjs`, `src/lib/command-help.mjs`, and `src/lib/adapters.mjs`.
- **Templates & adapters**: New `templates/skills/factory-scrap/SKILL.md` and `templates/commands/factory-scrap.md`; updates to `templates/skills/factory-coordinator/SKILL.md`, `templates/factory/governance.md`, `templates/fragments/instructions.md`, `scripts/build-guidance.mjs`, and regenerated adapter copies.
- **Tests**: Unit and integration tests covering full per-change cleanup in both `project` and `local` run-state layouts, starting over cleanly with the same `<change>` name (`sync-tasks`, `run`, `board claim`, `triage claim` without ledger tripwire or stale skips), `--dry-run` read-only guarantees, `--confirm` / `--by` / `--reason` / policy v2 principal guardrails, approval revocation, preservation of append-only logs and unrelated changes, `--delete-branch` safety checks, writer-lease concurrency, CLI help, and adapter/guidance conformance.
