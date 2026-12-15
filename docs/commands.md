# Commands

Every `idefactory` command, reconciled against `idefactory help --json`. For flags and examples for one command, use contextual help (below) — this page is the map, `idefactory help <command>` is the manual. Detail for most families lives in the linked topic docs.

## Install and project setup

| Command | What it does |
| --- | --- |
| `idefactory init` | Install `.factory/` team state and the IDE adapters for the selected tools. Takes `[path]`, `--tools`, `--force-roster`, `--with-openspec`, `--dry-run`, `--json`, `--replace`, `--force`, `--share-reflections` / `--no-share-reflections` |
| `idefactory setup` | Record the test command and lightweight or strict governance. `--detect` prints proposed commands and writes nothing |
| `idefactory doctor` | Fail if required team state or adapter files are missing; warns on a legacy tool layout and unfilled product files |
| `idefactory status` | Show halt, the active change, the roster, and work queue counts |
| `idefactory upgrade` | Refresh unmodified generated adapters, keep your edits, and report conflicts (exit 3). Takes `--dry-run`, `--json`, `--replace <path>`, `--force`, `--plan-migrations`, `--apply-migrations` |
| `idefactory adapters pin <path>` | Keep a generated file as it is on every upgrade. `idefactory adapters unpin <path>` reverses it |
| `idefactory tools list` / `add` / `remove` / `set` | Show or change which tools the project installs files for (`idefactory tools list`, `idefactory tools add`, `idefactory tools remove`, `idefactory tools set`). Retiring deletes only unmodified files. Takes `--dry-run`, `--json` |
| `idefactory halt` / `idefactory resume` | Set or clear the kill switch; mutating commands refuse while `HALT` exists |

See [Install, tools, and upgrades](install-and-tools.md) for selection, retirement, legacy layout, and migration behavior.

## Planning and running work

| Command | What it does |
| --- | --- |
| `idefactory sync-tasks <change>` | Create work items from unchecked OpenSpec boxes, and reconcile a changed task list (`--plan`, `--apply --decisions-file`) |
| `idefactory next` | Print one role-scoped work packet. Does not launch a model |
| `idefactory run` | Resume the persisted run for a change and print the next request or stop reason. Takes `--change`, `--until human-gate`, `--max-tasks`, `--max-agent-steps`, `--new-run`, `--accept-baseline` |
| `idefactory requirements <change> <task>` | Print the resolved requirement set for one work item (checks and their sources, advisory kinds, gates). Read-only |
| `idefactory tier set <change> <task> <T0\|T1\|T2\|T3>` | Set or override the risk tier for a work item; lowering below a path-rule floor requires `--by` and `--reason` |
| `idefactory plan approve <change>` | Record a human plan approval bound to the `value-brief.md` and `tasks.md` digest (plan-review gate) |
| `idefactory work unpark <taskId>` | Unpark a work item parked on an ad-hoc human decision; refuses to bypass active approvals, lockouts, or unsatisfied dependencies |
| `idefactory scrap <change>` | Preview with `--dry-run`, or remove the change directory and all per-change factory metadata (`--by`, `--reason`, `--confirm`) |
| `idefactory triage claim`, `idefactory triage start`, `idefactory triage record`, `idefactory triage status`, `idefactory triage approve`, `idefactory triage reject` | Investigate a defect read-only, record a triage packet, and stop at a human gate before implementation |

See [Team and workflow](team-and-workflow.md) for the lifecycle these commands serve.

## Attempts, verification, and evidence

| Command | What it does |
| --- | --- |
| `idefactory attempt start`, `idefactory attempt begin`, `idefactory attempt ready`, `idefactory attempt handoff`, `idefactory attempt accept`, `idefactory attempt reject`, `idefactory attempt transition`, `idefactory attempt preflight`, `idefactory attempt repoint`, `idefactory attempt recover`, `idefactory attempt reopen`, `idefactory attempt abandon`, `idefactory attempt show` | Start, transition (zero-JSON intent commands `begin`/`ready`/`handoff`/`accept`/`reject`, or `transition` with `--evidence-file`), preflight-check, repoint, record a recovery rung, reopen, abandon, or show an execution attempt as JSON |
| `idefactory verify run <attemptId> --check <kind>` | Run a registered check and store CLI evidence (`--red` records a failing red) |
| `idefactory verify import <attemptId> --file <path>` | Import signed check evidence from a file |
| `idefactory verify status` | Report each required check as valid, stale, missing, failed, or untrusted (`idefactory verify status <attemptId>`). Read-only |
| `idefactory checks preview` | Preview registry entries missing for the profiles, and list kinds that block or only advise open work. Read-only |
| `idefactory checks add <kind>` | Register one check kind (`--argv` / `--argv-file` / `--argv-json`); advisory-only kinds never block |
| `idefactory red reuse` / `waive` | Record an audited red exception for a verification-only retry. Does not write a red |
| `idefactory red list`, `idefactory red invalidate` | `idefactory red list` lists every recorded red with its digest and what satisfies red (read-only); `idefactory red invalidate` withdraws a non-genuine red and grants nothing |
| `idefactory method propose`, `idefactory method review`, `idefactory method show` | Record and review an optional no-red method (`method show` is read-only); no attempt requires one |
| `idefactory demo record`, `idefactory demo status` | `idefactory demo record` stores a demo script and artifacts by digest, bound to the clean HEAD, after a secrets scan; `idefactory demo status` reports coverage per acceptance criterion and whether the demo is valid, stale, or missing. Read-only |

See [Attempts, evidence, and recovery](attempts-evidence-and-recovery.md) and [Gates, tiers, and done](gates-tiers-and-done.md).

## Acceptance and completion

| Command | What it does |
| --- | --- |
| `idefactory accept-outcome <attemptId>` | Record the Product Owner agent verdict (`ACCEPT`, `ACCEPT_WITH_FOLLOWUP`, `REJECT_OUTCOME`) on an accepted attempt, bound to its latest demo and value-brief slice |
| `idefactory accept <attemptId>` | Record the human Product Owner acceptance of the latest PO outcome verdict; final authority, distinct from `attempt accept` |
| `idefactory confirm-done <attemptId>` | Record a manual definition-of-done confirmation for one item the project declared for the tier in `.factory/definition-of-done.json` |
| `idefactory complete <change> <taskId> --attempt <id>` | Journal the finalization and mark an accepted attempt done |

## Approvals, stops, and reports

| Command | What it does |
| --- | --- |
| `idefactory approvals pending` | List stops that wait on a person and approvals in force; `--notify` sends one reminder per approval and hook |
| `idefactory approve <id>` / `idefactory reject <id>` | Record a human decision. Does not publish or spend |
| `idefactory authorize` | Ask whether an action is authorized now. Read-only: never writes and never performs the action |
| `idefactory revoke <id>` | Revoke an approval or standing authorization; the original record is left unchanged |
| `idefactory lockout create`, `idefactory lockout resolve` | `idefactory lockout create` makes a reviewer lockout; `idefactory lockout resolve` resolves one with an identity other than the locked agent |
| `idefactory autonomy report` | Report human interventions, stops handled without a human, and autonomous recoveries. Read-only |
| `idefactory insights` | Report how long work took, retries, verification wall time, friction counts, and run costs. Read-only |
| `idefactory watchdog scan`, `idefactory watchdog ack` | `idefactory watchdog scan` lists stalled run sessions with a recommended action (read-only); `idefactory watchdog ack` records the action taken |
| `idefactory reflect run`, `idefactory reflect list`, `idefactory reflect preview`, `idefactory reflect decline` | Find recurring friction in the factory's own records and keep it as local findings; `list` and `preview` are read-only |
| `idefactory reflect share on`, `idefactory reflect share off`, `idefactory reflect share status` | Set or report whether this project shares reflection reports |
| `idefactory reflect submit` | File or update GitHub issues for warranted findings when consent allows. Takes `--dry-run`, `--json` |

## Pull requests, board, and cloud

| Command | What it does |
| --- | --- |
| `idefactory pr open <change>` | Open the pull request for a change (GitHub by default, Azure DevOps when the forge is configured so) |
| `idefactory pr comment <attemptId>` | Post the stored verdict for an attempt on its pull request |
| `idefactory pr capture <change>` | Capture review comments from the pull request for a change (`--threads-file` for the Azure DevOps MCP transport) |
| `idefactory forge configure` | Choose `github` (default) or `azure-devops` for `idefactory pr` |
| `idefactory board configure`, `idefactory board publish`, `idefactory board claim`, `idefactory board report`, `idefactory board comment`, `idefactory board transition` | Optional Azure DevOps board mirror: configure it, publish one work item per change, claim/decide a cloud start, mirror progress, comment once per key, and move the work item's state |
| `idefactory mcp ack`, `idefactory mcp record`, `idefactory mcp pending` | `idefactory mcp ack` records a plan the agent applied through the Azure DevOps MCP; `idefactory mcp record` records the agent's decision about a failed operation; `idefactory mcp pending` lists pending plans with each operation's outcome and retry count |
| `idefactory ci scaffold` | Write the consumer CI workflow into a project (a separate human request; `init` never copies this repository's workflows) |

See [Cloud runs from an Azure DevOps board](cloud-and-board.md).

## Contextual help

`idefactory help` prints the full usage list. For one command, run `idefactory help <command>`, `idefactory <command> --help`, or `idefactory <command> -h`. The help names the usage line, arguments, flags, examples, and whether the command writes project state. A command group such as `attempt`, `verify`, `red`, `pr`, `adapters`, `ci`, or `lockout` lists its subcommands. `idefactory help attempt transition` also lists every attempt state, the transitions each state allows, the evidence keys with their types, and what each state needs before an attempt can enter it.

Add `--json` for structured help: `idefactory help verify run --json` prints one JSON document with `schemaVersion` 1, and `idefactory help --json` lists every command. Help is read-only. It needs no project, takes no writer lease, and works while `HALT` exists. An unknown topic, as in `idefactory help attempt transitoin`, exits 1 and lists the valid names. The installed factory skills point agents to this help instead of the CLI source.
