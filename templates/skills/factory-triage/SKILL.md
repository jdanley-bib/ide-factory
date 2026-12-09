---
name: factory-triage
description: >
  Investigate a defect or production bug read-only, record a schema-valid triage
  packet, optionally draft an OpenSpec proposal/design, and stop at a human gate
  before implementation. Use for /factory-triage or cloud triage triggers. The
  IDE session model does the work.
---

# Factory triage (defect investigation)

Investigate one defect read-only using the IDE session model, write a structured triage packet, and stop at a human gate before any implementation. Triage is strictly distinct from `factory-run` and `factory-cloud`. `idefactory` does not run a model.

<!-- idefactory:owned -->

## Before anything else

- Read `.factory/team.md`, `.factory/routing.md`, `.factory/governance.md`, and the latest entries in `.factory/decisions.md`.
- If `HALT` exists, run `idefactory triage claim` (cloud) or stop immediately (local). Never clear `HALT`.

## 1. Claim or start

- **Cloud automation trigger** (work item entered `board.states.triage`, e.g., `Triage` or `Gathering Requirements`):
  Read the work item with `wit_work_item` (action `get`), save the result unchanged to a file in the operating system temporary directory, and run:

  ```bash
  idefactory triage claim [<change>] --work-item <id> --snapshot <file> --revision <revision> --run-url <this run's URL> --json
  ```

  - If `plan` is present, apply its MCP operations in order and acknowledge with `idefactory mcp ack <planId>`.
  - Proceed to step 2 only when `decision` is `start` or `resume`. Stop when `decision` is `not-triage`, `duplicate`, `skip`, or `halted`.
- **Local session** (`/factory-triage`):
  Run `idefactory triage start <change> [--work-item <id>] --triaged-by <agent-id> --json`.

## 2. Investigate read-only

- Inspect the codebase, tests, logs, git history, and tracker item read-only.
- Do not edit product code, do not create `.factory/work/` items, and do not start `idefactory sync-tasks` or `idefactory run`.
- Optional: draft `openspec/changes/<change>/proposal.md` and `design.md` (marked draft, without executable `tasks.md` for immediate execution).
- Never treat speculative git blame as certainty: every introducing candidate MUST carry a calibrated `confidence` (`high`, `medium`, or `low`) and concrete `evidence`.

## 3. Record the triage packet and stop at the human gate

Write the triage packet JSON to a file in the operating system temporary directory (outside the project worktree) matching schema version `1`:

- `schemaVersion`: `1`
- `rca`: `{ proven: [...], assumed: [...], suspected: [...] }`
- `repro`: `{ steps: [...], whyNaiveReproMisses: "..." }`
- `introducingCandidates`: `[{ kind: "commit"|"pr"|"work-item", ref, confidence: "high"|"medium"|"low", evidence }]`
- `recommendation`: `{ decision: "fix"|"no-fix"|"needs-more-info", rationale, preferredOptionId, fixScopeOptions: [{ id, summary, minimal, blastRadius, risks }] }`
- `openQuestions`: `[{ question, defaultAnswer }]`
- `outOfScope`: `[...]`

Run:

```bash
idefactory triage record <change> --packet-file <temp-file> --triaged-by <agent-id> --json
```

Remove the temporary file afterward. If `plan` is present (per `triage.boardWritePolicy`), apply its MCP operations and run `idefactory mcp ack <planId>`.

Triage stops here at the `triage-approval-required` human gate. A person decides via `idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>"` (or `idefactory triage reject`). After `fix` approval, the same OpenSpec change can be staffed with `tasks.md` and handed to `sync-tasks` -> `run` / `factory-cloud` Ready.

## Never

- Never claim Ready implement work (`idefactory board claim`), run `idefactory sync-tasks`, or run `idefactory run`.
- Never invent product features beyond the defect.
- Never open, edit, or merge a pull request.
- Never run `idefactory triage approve` or `idefactory triage reject` for yourself.
- Never run `idefactory reflect submit`.
- Never move a board story to `ready`, `new`, `done`, or back to `triage`.
