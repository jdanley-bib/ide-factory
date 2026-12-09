# IDE Factory

A software factory that runs inside Grok Build, GitHub Copilot, Claude Code, and Cline. The human defines what to build with [OpenSpec](https://openspec.dev). `.factory/work/` is the only execution queue. Shared team memory lives in `.factory/`. The IDE's own model does the work. The CLI does not launch a model.

## Add it to a project

From a checkout of this repository:

```bash
npm install
npm link

cd /path/to/your-project
idefactory init
idefactory setup
idefactory doctor
```

`init` works in a new directory or an existing repo. It creates `.factory/` and the adapters for the tools you select (see [Choosing tools](#choosing-tools)). It does not delete application files, and it does not copy this repository's GitHub workflows. A second run keeps `decisions.md`, agent histories, charters, and the roster, and it never overwrites a generated adapter file you have edited (see [Upgrading adapters](#upgrading-adapters)). Text already in `AGENTS.md`, `CLAUDE.md`, or `.github/copilot-instructions.md` stays; the factory inserts a marked section. A `.squad/` directory is left untouched. A new project also records `reflection.share` and prints what that shares; see [Reflection and sharing](#reflection-and-sharing).

`idefactory setup` records the test command and the governance mode. The default is lightweight governance: policy version 1 and no principal verifier. In a terminal it asks for the test command and the mode. From a script, pass the answers as flags:

```bash
idefactory setup --governance lightweight --map unit --argv dotnet --argv test
idefactory setup --governance strict --map unit --argv npm --argv test --verifier-argv node --verifier-argv scripts/verify-principal.mjs
idefactory setup --governance lightweight --no-test
idefactory setup --governance lightweight --map unit --argv-file argv.json
```

`--argv-file` names a file that holds the whole command as one JSON array, for example `["dotnet","test","--filter","Category=Unit | Category=Integration"]`, and stores it exactly. It is the safe form for a part that begins with `--` or holds spaces, pipes, or quotes, and it avoids shell quoting; write the file outside the project, such as in the system temporary directory. `--argv-json` takes the same array inline, but a shell can remove its quotation marks, so prefer the file. `--argv=--filter` is the equals form for one such part. Give one of `--argv`, `--argv-file`, or `--argv-json` for each `--map`. Only a command given as a single element that contains whitespace is refused as a shell string. `idefactory checks preview` and `idefactory status` print each registered argv as a JSON array. A flag that needs a value fails rather than storing a placeholder.

`--governance strict` stores policy version 2 and the `--verifier-argv` command. Strict setup writes nothing when that argv is missing. `--no-test` records that the project has no test command. `init` and `upgrade` do not ask these questions; they print the gap and leave an existing registry in place. `idefactory setup --detect` prints proposed commands and writes nothing.

Without a global link:

```bash
node /path/to/ide-factory/src/cli.mjs init --path /path/to/your-project
```

Optional OpenSpec scaffold (uses the OpenSpec CLI via Node; Backlog.md is not required):

```bash
idefactory init --with-openspec
```

`--with-backlog` is ignored (deprecated). The execution queue is `.factory/work/`.

Refresh adapter files after you pull a newer factory, without rewriting decisions or your edits:

```bash
idefactory upgrade
```

## Choosing tools

`idefactory init` installs files only for the tools a project uses. The registry has four ids: `grok-build`, `copilot`, `claude`, and `cline`. `cursor` is an alias of `grok-build`, so `--tools cursor` still works; the `.cursor/` paths do not move.

```bash
idefactory init --tools grok-build,copilot   # record the selection and install only those files
IDEFACTORY_TOOLS=claude idefactory init      # the same for a clean runner that runs init itself
idefactory init --tools none                 # the tool-neutral core
```

`init` resolves the selection in this order: the `--tools` flag, `IDEFACTORY_TOOLS`, an interactive answer when the session is interactive, the host tool it detects in the environment, then the tool-neutral core. It records the result as the `tools` array in `.factory/config.json`, which is committed so teammates and cloud runs agree. A later `init` and `upgrade` keep a recorded selection and say so; only `idefactory tools` changes it.

The tool-neutral core installs `.factory/`, the skills under `.agents/skills`, and the factory section of `AGENTS.md`. It writes no rule, command, or agent file for any tool, and it warns and names `idefactory tools add`.

### The shared skill directory

Skills are written to the smallest set of directories that every selected tool reads. `grok-build` reads `.agents/skills` and `.cursor/skills`, `copilot` reads `.agents/skills` and `.github/skills`, `claude` reads only `.claude/skills`, and `cline` reads only `.cline/skills`. So `grok-build` with `copilot` shares one copy in `.agents/skills`, and a one-tool install writes one skill directory instead of five. Rules, commands, agent files, and instruction sections are written per selected tool. Copilot gets no `.github/prompts/factory-*.prompt.md`: its nine commands are the skills `factory-status`, `factory-intake`, `factory-plan`, `factory-build`, `factory-run`, `factory-full`, `factory-review`, `factory-setup`, and `factory-product-draft` in the shared directory.

### Changing the selection and retirement

| Command | What it does |
| --- | --- |
| `idefactory tools list` | Show the selection, the skill directories in use, the registry, and whether the layout is legacy. Read-only |
| `idefactory tools add <id>...` | Add tools and write their files |
| `idefactory tools remove <id>...` | Remove tools and retire the files only they needed |
| `idefactory tools set <id>... \| none` | Replace the selection with exactly these tools |

Each takes `--dry-run` to print the plan and write nothing, and `--json`. Removing a tool retires its generated files, but only an unmodified, unpinned file is deleted. An edited or pinned file is kept, reported, and left in the manifest, and the report notes when a kept file is an older copy of a skill whose current copy is elsewhere, so you know two copies exist. From an instruction file such as `CLAUDE.md`, only the marked factory section is removed, so your own text stays. A directory the factory emptied is removed. A file or directory that any remaining tool needs, such as `.agents/skills` while `copilot` stays, is never retired. `upgrade` and `init` never delete: they list files the current rendering no longer produces and leave them in place.

### Legacy projects

A project with no `tools` array in `.factory/config.json` is a legacy project. It keeps the full rendering for all four tools, five skill directories included, on every `upgrade`, byte for byte. `idefactory doctor` warns that the layout is legacy and names `idefactory tools set`. `tools add` and `tools remove` refuse on a legacy project; `tools set` is the way in. To migrate, run `idefactory tools set <id>... --dry-run`, read the retire list, then run it without `--dry-run`. To go back, run `idefactory tools set grok-build copilot claude cline`, which writes the legacy files again.

`doctor` requires only the files of the selected tools. The `IDEFACTORY_TOOL` variable, or a detected host signal, labels the tool running a session for reports; it never changes what is installed or who may approve anything.

## Upgrading adapters

`init` and `upgrade` share one planner. Each generated file is a skill, a command, a rule, an agent file, or a marked section of `AGENTS.md`, `CLAUDE.md`, or `.github/copilot-instructions.md`. For each one the planner compares three things: the file on disk, the rendering this release would write, and the baseline, which is what the factory last wrote. The baseline comes from `.factory/adapters.json`, a committed manifest of content digests (line endings and a trailing newline do not matter). An install that predates the manifest has none, so the planner falls back to a table of every rendering shipped in past releases, `templates/adapter-history.json`.

| Status | Meaning | Action |
| --- | --- | --- |
| `current` | The file already matches this release | None |
| `create` | The file is missing | Written |
| `update` | The file is an unmodified copy of an older release | Replaced |
| `modified` | You edited the file and this release has nothing new for it | Kept, nothing staged |
| `preserved` | You edited the file and this release also changed it | Kept, incoming copy and diff staged |
| `pinned` | You pinned the file with `idefactory adapters pin` | Never touched |
| `malformed` | A marked section in an instruction file has an unpaired, reversed, or repeated marker | Kept, reported |
| `orphan` | A past release generated the file and this one does not | Reported, never deleted |

The safe files are written together. A file in conflict is never overwritten. The command prints one line per file and exits with code 3 when any file is `preserved` or `malformed`. Every other outcome exits 0, so a pipeline can tell "finished with conflicts to review" from a failure. For a `preserved` file the incoming copy and a unified diff are staged under `.factory/upgrade/<timestamp>/` (`incoming/` and `diffs/`; `backups/` holds files that `--replace` or `--force` overwrote). A run with nothing to stage creates no directory, and a repeated run with no change writes nothing.

```bash
idefactory upgrade --dry-run                 # print the plan, write nothing (also on init)
idefactory upgrade --json                    # the same report as one JSON document
idefactory upgrade --replace <path>          # replace this file with the new rendering; the old one is saved under backups/
idefactory upgrade --force                   # replace every preserved file, with backups; a modified file needs --replace
idefactory adapters pin <path>...            # keep this file exactly as it is on every later upgrade
idefactory adapters unpin <path>...
```

`--replace` is repeatable and takes a path. `--force` takes no value; use `--path <dir>` to name the project.

To migrate an install made by an earlier release, run `idefactory upgrade --dry-run`, then `idefactory upgrade`. Unmodified files update. For each preserved file, read the staged diff and either edit the file to match, run `upgrade --replace <path>`, or pin it. Text you already lost to an old overwrite can only be recovered from git.

### Project extensions

To change factory behavior without editing a generated file, put your text in `.factory/extensions/`. `upgrade` inlines it into every generated copy, after the factory text and before the ownership marker, in a section headed `## Project extensions` that names its source file and says that your text wins where it conflicts:

- `.factory/extensions/skills/<skill>.md` goes into all five copies of that skill.
- `.factory/extensions/commands/<command>.md` goes into all four copies of that command.
- `.factory/extensions/rules/factory.md` goes into the Grok Build rule, the Copilot agent, and the Cline rule.

Edit or remove an extension and the next `upgrade` rewrites every unmodified copy. A copy you also edited by hand is preserved like any other edit. `init` and `upgrade` never create or write extension files.

## How a change gets built

1. You author an OpenSpec change (`/opsx-propose` or equivalent). The factory will not invent the product for you. `tasks.md` is the human plan.
2. Plan with `/factory-plan`, or run `idefactory sync-tasks <change>`. Each unchecked box becomes one work item under `.factory/work/`. Optional `factory:` YAML under a checkbox sets kind, roles, checks, dependencies, and `specs`. `specs: [cli-help]` names the delta specs under `openspec/changes/<change>/specs/` whose requirements the work packet carries as its Scenarios; without it the packet carries every ADDED and MODIFIED requirement, and it always states the change's `## Why`. A task appended later gets its own item, and a checked task that never had an item is ignored. When the task list changes in a way sync cannot match, see "Reconciling a changed task list".
3. Build one item with `/factory-build`, or run a bounded loop with `/factory-run` / `idefactory run --change <name> --until human-gate`. `/factory-full` is explore, then propose if needed, then plan and run. Each step names one role and only that role's charter and history.
4. The implementer writes the code that satisfies the work packet's scenarios, with validating tests, then records CLI verification evidence. A failing test is optional. When the work item's security profile is `security-sensitive`, or its checks include a security-patterned kind such as threat-review, sast, secret, or audit, the security reviewer runs before the product reviewer. `verificationProfile` alone does not start that stage. The reviewer is a different role from the implementer.
5. Finalize an accepted attempt with `idefactory complete <change> <id> --attempt <attemptId>`. Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD and the reviewer id differs from the implementer. A journal under `.factory/orchestration/finalizations/` lets an interrupted finalization resume without rewriting the plan.

```mermaid
flowchart TD
  author["Human authors OpenSpec"]
  queue[".factory/work/"]
  packet["One role packet"]
  build["Implementer: code and validating tests, then verify"]
  security{"Security stage required?"}
  secReview["Security reviewer"]
  review["Reviewer, different role"]
  gate{"Human gate required?"}
  approval["Scoped approval"]
  complete["idefactory complete"]
  done["Work item done, task checked"]

  author --> queue
  queue --> packet
  packet --> build
  build --> security
  security -->|yes| secReview
  security -->|no| review
  secReview --> review
  review --> gate
  gate -->|yes| approval
  gate -->|no| complete
  approval --> complete
  complete --> done
```

Grok Build and Claude slash commands, and the Copilot skills of the same names, are `/factory-status`, `/factory-intake`, `/factory-plan`, `/factory-build`, `/factory-run`, `/factory-full`, `/factory-review`, `/factory-setup`, and `/factory-product-draft`. Cline workflows use the filename, for example `/factory-status.md`.

## Product context

`idefactory init` and `idefactory upgrade` scaffold five short human-authored templates under `.factory/product/`: `vision.md`, `personas.md`, `glossary.md`, `constraints.md`, and `codebase-map.md`. Neither command overwrites an existing file. Each untouched template starts with `<!-- idefactory:template:unfilled -->`.

- **Role packets:** `idefactory next` and `idefactory run` include a `Product context` section with the `.factory/product/` file paths and bounded excerpts (400 characters per file, 2000 characters total) of filled files while keeping single-role charter and history isolation intact. Unfilled template text is not excerpted.
- **IDE-session drafting:** Run `/factory-product-draft` (the `factory-product-draft` skill) to have the IDE session model draft unfilled `.factory/product/` files from this repository and human-provided material, with no web research. Drafts keep `<!-- idefactory:template:unfilled -->` at the top so the human must review and remove the marker to accept each file, never overwrite already-filled files (writing `.factory/product/<name>.draft.md` instead), and tag every drafted claim as `[SOURCE: ...]` or `[ASSUMPTION]`. The CLI never launches a model.
- **Doctor warnings:** `idefactory doctor` reports missing, unfilled, or pending `.draft.md` files under `.factory/product/` as warnings, not errors.

## Where run state lives

`.factory/config.json` records `state.location`, which is `local` or `project`.

- `local` is the default for a new project inside a git worktree. The run state the tool writes (`.factory/attempts/`, `.factory/work/index.json`, `.factory/work/items/`, `.factory/work/pending/`, `.factory/orchestration/`, `.factory/observability/`, `.factory/ledger.jsonl`, `.factory/active-change.json`, `.factory/identity/now.md`, and `.factory/blocked/`) is kept under `idefactory/` in the git common directory instead. Linked worktrees of one clone share it. It is not part of any commit, so recording a check or a transition never needs one, and `complete` leaves only the change's `tasks.md` and the scribe's history dirty.
- `project` keeps those paths under `.factory/`, as every project did before. A project outside git records `project`, and so does a project whose config has no `state.location`.

Approvals, exceptions, `decisions.md`, reconciliations, agent histories, methods, `.factory/product/`, and configuration stay in `.factory/` and in git under both locations. A cloud run or a second clone does not see another machine's local run state; the pushed branch carries the product and those tracked records.

Move an existing project with `idefactory upgrade --state local --dry-run`, then without `--dry-run`. It prints each move first, copies the files byte for byte, stages the removal of the tracked ones, and commits nothing; you review and commit the removal once. `IDEFACTORY_STATE=project idefactory init` records `project` for a new project in git.

## Gates and stops

`security-sensitive` and `release` profiles ship with `humanGate: true`. The other shipped profiles do not. A missing profile, or a `humanGate` value that is not a boolean, is treated as required. When the gate is required, accept and complete need a scoped approval for that change, task, action (`accept` or `complete`), and clean source revision. The approver is not the implementer, and the approval expires within 24 hours. `idefactory approve` records that decision. It does not publish, deploy, or spend.

The approvable actions are defined once: `accept`, `complete`, `publish`, `deploy`, `spend`, and `account`. The first two are gates bound to a task and revision. The other four are external effects bound to a change and a `--target`. A profile `humanGate` of false never waives an external effect. Before an external-effect step, an agent runs `idefactory authorize --change <name> --action deploy --target staging`. It is read-only and exits zero either way. It reports `authorized`, the approval id, or a `reason` (`no-approval`, `expired`, `revoked`, `revision-mismatch`, `dirty-worktree`, `same-approver`, `policy-mismatch`, `principal-required`, `target-mismatch`) with the approve command a human would run. `share-report` is a consent action answered from the project's sharing setting; see [Reflection and sharing](#reflection-and-sharing).

```bash
idefactory approve <id> --note "what you are allowing" --change <name> --task <id> --action accept --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory approve <id> --note "staging deploys" --change <name> --action deploy --target staging --standing --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory revoke <id> --note "why it ended"
idefactory reject <id> --note "why not"
```

A standing authorization (`--standing`) needs governance policy version 2 and a verified principal, covers one external-effect action for one change and target, and is not tied to a task or revision. Its lifetime is capped by `governance.standingMaxHours` (default 168, from 1 to 720). `idefactory revoke` ends any approval without editing the original record.

### What a run request covers

A human request to run, or to run the full pipeline, for a change covers `sync-tasks`, `run`, `verify`, and `complete` for that change. The installed guidance tells the agent not to ask again before each of them. The cover ends when the run stops and does not reach another change. `approve`, `ci scaffold`, archive, and spec sync each stay a separate human request, and only a human passes `--new-run`. The cover does not waive a profile human gate, a lockout, `HALT`, a run budget stop, or independent review; the CLI enforces those. Before an external effect (publish, deploy, spend, or an account), the agent runs `idefactory authorize` and continues only when it reports `authorized: true`.

### Blocked states

Every non-zero CLI outcome names a documented failure or handoff code, actor, retry class (`safe`, `only-after-change`, or `never`), and a `Next:` line. With `--json`, the output is one object containing a `blocked` report alongside any existing fields. For example, `idefactory attempt preflight <attemptId> <state> --json` retains its `report` and adds `blocked` on failure. Exit codes remain unchanged; exit 2 from `run` is an IDE role handoff, not an infrastructure failure. Use `idefactory help failures` or `idefactory help failures --json` for the code list, and `idefactory help <command>` for usage. A report with no supported recovery requires a person to decide; do not blindly retry an unexpected failure.

Existing blocked stops retain their per-item reports in `.factory/blocked/<change>--<task>.json` and deduplicated events. These reports do not decide whether work may proceed. Recovery options carry an authority: `agent`, `independent` (an identity other than the implementer), or `human`; installed guidance describes the authority table under `## Blocked states and authority`. Packets and run requests list standing decisions already made for the item.

In an initialized project, a non-zero outcome also appends one sanitized `command.error` event containing the command and code, not error text, evidence, secrets, or paths. If the event cannot be appended, the CLI reports a warning without replacing the failure; outside an initialized project it does not create state solely to log. A successful read-only command writes no files; a failed read-only command changes no operational state but can append the audit event. Repoint preview and tools dry runs retain their writer leases. Existing retry and recovery writes remain, as do nonconflicting adapter updates and staged conflicts on exit 3, and reflection issues already published and recorded before a later submission fails.

### Autonomy report

`idefactory autonomy report [--change <name>] [--since <iso>] [--json]` reads `.factory/observability/events.jsonl` and the closed run sessions under `.factory/orchestration/runs`, and changes no operational state. Each stop that needed a human counts once as `policy-decision` (an intentional decision such as a missing approval), `failure` (no supported recovery), or `redundant` (an option an agent may run existed). An approval or a halt resume counts as `policy-decision`; a lockout resolution, a red waiver, or a reconciliation apply is listed under `decisions` instead. Stops handled without a human, autonomous recoveries, and `routineClean` (no `failure` or `redundant` intervention, and every closed session stop recorded) are reported too. It covers what the factory recorded and not prompts typed into an IDE chat. `test/autonomy-acceptance.test.mjs` runs a three-task change with a scripted agent against it. `docs/cloud-acceptance.md` is the runbook a cloud integration must pass; records live in `docs/acceptance/`.

`idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]` reports how long factory work took, how often it retried, where time went, and what a run cost. It reads the attempt files, the control event log, and the run sessions, asks for no input, and changes no operational state. Flow gives the median and 90th percentile of elapsed and of active time in each attempt state and from planned to finalized; active time leaves out gaps longer than the idle-gap limit (30 minutes, or `insights.idleGapMinutes` in `.factory/config.json`) and always counts verification run time. Quality gives attempts per task, the review rejection share, the first-pass verification share, and the time from the failing test to the first passing verification. Verification gives runs, failed runs, and wall time. Friction gives stops by invariant code and by session stop reason, red exceptions, invalidations, lockouts, repoints, reopens, historical failures with missing or `unclassified` codes by command name, and the human-intervention counts that `idefactory autonomy report` gives for the same range. Classified failures are excluded from that historical count; old events are not rewritten. Cost gives agent steps and completed tasks per run session; tokens read as not observable unless a session recorded host usage. A 90th percentile is withheld below five samples. `--by week|change|tool` groups every metric, and records made before the tool label existed count as `unknown`. The report holds codes, ids, names, times, durations, and counts only, and covers what the factory recorded, not time spent in an IDE chat.

A rejection below the cap needs no lockout: with a reviewer other than the implementer, no active lockout, and trusted check records, `attempt transition ... rejected` opens the next attempt for the work item in the same command, and the implementer packet lists the rejection's findings (`insights` reports corrective attempts and lockouts per completed item). The factory writes an immutable lockout, with a `cause`, for the rejection that makes a work item's rejected attempts reach 4 (`retry-cap`, a human decision), for a reviewer who is the implementer (`identity-conflict`), and for a check record that is not the attempt's own (`untrusted-evidence`); a person can still run `lockout create`. A `retry-cap` lockout is a human gate: `run` names a person, and an agent does not resolve it.

A lockout is an immutable record. `run` and `complete` stop while one is active. Resolve it with any identity other than the locked agent. Under governance policy version 2 that identity must be a verified principal. The factory does not verify that the resolver is a person, so the record names an identity. Repeating the same resolution is safe. A conflicting resolution fails.

```bash
idefactory lockout create --agent <implementer-id> --reviewer reviewer --reason "what failed"
idefactory lockout resolve <id> --resolver <id> --reason "what changed"
```

`--agent`, `--reviewer`, and `--resolver` take the same identities as attempt evidence, so an id such as `engineer-5.1-abc123` works. `--reviewer` is required. An id outside that format is accepted only when an attempt already records it exactly.

`HALT` in the project root stops mutating factory commands. `idefactory resume` clears it.

`idefactory run` persists a session for the change. Exit `2` means one IDE role should take the printed request. Exit `0` is a clean stop: the queue is done, a human gate is waiting, or a budget stop was reached. Exit `1` is an error such as an active lockout, a rejected attempt, or a blocked dependency. Sticky stops, including max agent steps, max tasks, max failures, and unchanged state, stay in force until a human starts a new session:

```bash
idefactory run --change <name> --new-run
```

The wall-clock budget (`run.defaultMaxWallClockMs`, 4 hours) is not a sticky stop. It measures one working segment, and when it is reached the session is `paused` with a checkpoint: the work item, attempt, role, last request, budgets used, and the git branch and commit. Run `idefactory run --change <name>` again, in a new chat or a later day, and the same session continues with a fresh wall-clock window. No `--new-run` is needed, no new-run cap is spent, and resumes are counted (the session records `resumeCount`) but not capped. The agent-step, task, and failure budgets stay lifetime totals, so a resumed session is still bounded. The first request after a resume is emitted again, and the output names any state change since the checkpoint. `run --resume` states that intent: it continues an open, paused, or abandoned session, and it refuses, creating nothing, when there is no session or the session stopped for a budget. It cannot be combined with `--new-run`.

An open session with no attempt state change for `run.idleAbandonAfterMs` (default 7200000, between 60000 and 604800000) is marked `abandoned` by the next `run`. Its file and checkpoint are kept, and a successor session continues from the checkpoint with the counters carried over. Sessions opened this way do not count toward `run.maxNewRunsPerDay` (daily UTC cap, default 3; legacy `run.maxNewRuns` still works with a deprecation notice). Agent-step, failure, and wall-clock budgets apply per work item (default 20 steps, 5 failures, 4 hours per item) with a higher change-level safety ceiling (`changeMaxAgentSteps` 200, `changeMaxFailures` 25, `maxTasks` 50 or `"uncapped"`): when one work item exhausts its budget, it is marked blocked and the run continues to the next ready item. The checkpoint is a field of the run session, so it lives wherever run state lives: in the git common directory store under `state.location` `local`, shared by linked worktrees and never tracked, or under `.factory/` under `project`. It does not reach another clone, and a resume reads live state, so a missing or stale checkpoint is harmless. Pause, resume, and abandonment each append one `run.paused`, `run.resumed`, or `run.abandoned` event with codes only.

Mutating commands take a single writer lease at `orchestration/writer.lease` in the run-state location above. A second writer is told the lease is held. `status`, `doctor`, and `attempt show` do not take it.

`idefactory verify run <attemptId> --check <kind>` stores the check result from the registry command. Completion does not accept a pass/fail flag supplied on the transition.

### Notifying people who must act

`idefactory approvals pending [--json]` lists what waits on a person: each open stop whose level is `human` (an `approval-missing` stop is a waiting approval, any other is a waiting decision), with its age and the command that resolves it, and each approval in force that is not revoked, expired, or bound to a finished work item, with the time left. It writes nothing. Optional `notify` hooks tell a person without waiting for them to look. A hook runs once when a human-level stop is recorded, and `idefactory approvals pending --notify` sends one reminder per approval and hook when an approval is within `reminderWindowMinutes` (default 120) of expiring. A standing authorization is listed and not reminded. A hook receives codes and ids only, never a note, message, finding, or path. A hook that fails or times out is recorded as a `notification.failed` event and changes no exit code, stop, or gate. A command hook runs project-configured argv on the machine of whoever runs `idefactory`, as the check registry does, so review a change to `notify` as you review one to `.factory/checks.json`. With no `notify` setting nothing changes.

Settings go in `.factory/config.json`:

```json
{
  "notify": {
    "reminderWindowMinutes": 120,
    "timeoutSeconds": 5,
    "hooks": [
      { "id": "desktop", "kind": "command", "argv": ["notify-send", "idefactory", "{change}/{task} needs a person: {invariant}"] },
      { "id": "teams", "kind": "webhook", "urlEnv": "IDEFACTORY_TEAMS_WEBHOOK", "on": ["blocked", "reminder"] }
    ]
  }
}
```

Desktop recipes, each a `command` hook with an argv array and no shell. Linux: `["notify-send", "idefactory", "{change}/{task}: {invariant}"]`. macOS: `["osascript", "-e", "display notification \"{change}/{task}: {invariant}\" with title \"idefactory\""]`. Windows: `["powershell", "-NoProfile", "-Command", "New-BurntToastNotification -Text 'idefactory', '{change}/{task}: {invariant}'"]` with the BurntToast module installed. A placeholder fills one argv element and cannot add arguments, and the payload is also on standard input as JSON.

Teams recipe: create a Workflows webhook ("When a Teams webhook request is received") that posts a message to a channel or chat from the `change`, `task`, `invariant`, and `command` fields, and keep its URL out of the repository: `export IDEFACTORY_TEAMS_WEBHOOK='https://...'` in the shell or service that runs `idefactory`. The `webhook` hook reads that variable when it sends and never stores the URL.

Reminders need a scheduler, because the factory runs no background process. Run `idefactory approvals pending --notify` every 15 minutes: `*/15 * * * * cd /path/to/project && idefactory approvals pending --notify` in cron, an `OnCalendar=*:0/15` systemd timer, a launchd job with `StartInterval` 900, or a Task Scheduler task that repeats every 15 minutes.

### Reflection and sharing

`idefactory reflect run` applies seven detectors to the insights and the autonomy report and writes one finding per pattern to `.factory/reflections/<fingerprint>.json`. The detectors watch factory mechanisms, not project speed: `recurring-stop` (a stop code on distinct tasks), `redundant-intervention` (a human asked when an agent option existed), `unrecorded-stop` (a stop with no event), `new-run-churn`, `retry-heavy-attempts`, `finalize-failures`, and `unclassified-failure` (a command that keeps failing with no blocked-state code). A finding is `observing` until its detector's bar is met and `warranted` after. Counts are recomputed from the records each run and never decrease, two runs over the same records write the same bytes, and a finding holds no change name, task id, path, note, reason, or check output. `reflect list`, `reflect preview <fingerprint>`, and `reflect decline <fingerprint>` read, show the exact issue body, and silence a finding. `init` does not create `.factory/reflections/`; the first `reflect run` does, and the files are committed with the project.

`idefactory reflect submit` files one GitHub issue per warranted finding on `jdanley-bib/ide-factory`, or comments on the issue that already carries the finding's fingerprint marker (at most once per seven days; at most three new issues per submit). The body comes from a fixed template and a closed vocabulary: detector, stop code or command name, counts, rates, dates without a time, factory version, and tool labels. It names no project, change, task, path, URL, person, or free text, and `reflect submit` refuses with `body-invalid` when a field is outside the vocabulary. `reflect submit --dry-run` prints what it would do and calls nothing. It runs through the GitHub CLI the person running it is signed in to, so the issue is posted under that person's account, and it stops with `credentials-unavailable` when `gh` is missing or signed out. `IDEFACTORY_GH` names the `gh` binary; the tests point it at a fake and never reach GitHub.

Sharing is a consent setting, `reflection.share` in `.factory/config.json`: `on`, `off`, or undecided when absent. New installs default to `undecided`; interactive init asks once with no as the default, while non-interactive init leaves sharing undecided. Pass `--share-reflections` or `--no-share-reflections` to choose explicitly. Upgrade preserves recorded `on` and `off` settings and prints the current value; when the setting is absent, a non-interactive upgrade leaves it undecided and an interactive upgrade asks once. `idefactory reflect share on|off|status` sets or reports it, and `IDEFACTORY_REFLECTION_SHARE=0` turns sharing off on one machine. `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` answers from the setting (`sharing-off`, `sharing-undecided`, or `target-not-allowed`); it is a consent action, so `approve` rejects it. Before checking consent, `reflect submit` prints the exact issue title and body for each warranted finding; a refusal sends nothing. `doctor` warns while the setting is undecided.

A cloud run runs `reflect run` and commits the findings; it never runs `reflect submit`. A local session where `gh` is signed in submits the findings that reached it through the repository. The installed skills tell the agent to run `reflect run` when a run stops, and not to run `reflect share on` for itself.

### Advisory checks

`sync-tasks` infers `checks`, `verificationProfile`, and `securityProfile` from the task title for every field the task's `factory:` block does not set, and records which fields it inferred on the work item. An inferred check kind that has no registered command is advisory: packets, run requests, `idefactory requirements`, `idefactory checks preview`, and `idefactory doctor` list it as advisory, and it blocks nothing. A kind is required when the task's `factory:` block lists it (in `checks:`, or through an explicit `verificationProfile` or `securityProfile`) or when a command is registered for it. A required kind with no command is a requirement problem that names `idefactory checks add <kind> --argv <part>...`; `sync-tasks` warns about it, `checks preview` exits 1, `doctor` reports an error, and no attempt can start until it is fixed. A human promotes an advisory check by listing it in the task's `factory:` block. An inferred security profile does not by itself require threat-review evidence; an explicit one does. The security reviewer still runs for work whose security profile is inferred as `security-sensitive`.

`idefactory checks add <kind> --argv <part>...` registers one kind with the project working directory and the default timeout. It takes `--argv-file` and `--argv-json` as `setup` does, refuses a shell command string, never replaces an existing entry, and changes no governance setting. Work items synced before the record existed keep every kind required until a `sync-tasks` run fills in the record for an item that has no attempt.

### Reusing passing checks

A passing `verify run` record stays valid across commits that change only factory run-state, such as attempts, the work queue, observability, and orchestration files under `.factory/`. Any other change since the record makes it stale, and the reason names the first changed path. A changed registry entry, timeout, or `.factory/checks.json` also makes it stale. Review handoff, `complete`, and the security gate use this one rule.

`idefactory requirements <change> <task>` prints the one resolved requirement set for a work item: each required check with its source (profile, item, or both), the test kinds a red may be recorded for, the human decisions it will need, its dependencies, and any problems. Add `--json` for one document with `schemaVersion` 1. It is read-only. The packet, the run request, the review handoff, and completion all read that set, so a check a profile adds is visible, and gated, before implementation. An attempt does not start while the set has a problem (an undefined profile, a required kind with no registered argv, a human gate the policy cannot satisfy, or a missing dependency), and `sync-tasks` prints the same problems as warnings. Completion and the review handoff report every unmet check and red together.

`idefactory verify status <attemptId>` shows each required check as `valid`, `stale`, `missing`, `failed`, or `untrusted`, with the reason. Add `--json` for one document with `schemaVersion` 1 and `allValid`. It is read-only and exits zero even when a check is not valid.

Records written before this release carry no reuse fingerprint, so they are stale with the reason `re-run verify`. After upgrading, run `idefactory verify run <attemptId> --check <kind>` once for each check that is stale.

### Transition evidence

`idefactory attempt transition <attemptId> <state>` takes its evidence JSON from one of two flags. Give only one.

- `--evidence <json>` takes inline JSON. It is discouraged: a shell can remove the quotation marks. Prefer `--evidence-file`.
- `--evidence-file <path>` takes the path of a file that holds a JSON object. It never takes inline JSON. A relative path resolves from the current directory. The file is read as UTF-8, and a UTF-8 byte-order mark or a UTF-16LE file with a byte-order mark is also accepted. The CLI does not modify or delete the file.

Every flag that names a JSON file reads it the same way: `--evidence-file`, `--result-file` (`mcp ack`), `--argv-file` (`setup`), `--decisions-file` (`sync-tasks`), `--snapshot` (`board claim`), `--threads-file` (`pr capture`), and `--file` (`verify import`). Each accepts UTF-8, UTF-8 with a byte-order mark, and UTF-16LE with a byte-order mark, which are what Windows PowerShell 5.1 writes with `-Encoding UTF8` and with `>`. A relative path resolves from the current directory, and the CLI never modifies or deletes the file. The inline flags `--evidence`, `--result`, and `--argv-json` still work, but a shell can remove their quotation marks, so prefer the file form.

Evidence may contain only these keys. The review text goes in the top-level `notes` key, not nested under `review`:

- `reviewerId`, `implementerId`, and `securityReviewerId` are identities: 1 to 128 characters from letters, digits, `.`, `_`, `@`, `:`, `+`, and `-`, starting with a letter or digit. Any other value is refused before the attempt changes.
- `verdict` is a string. A reviewer's `accepted` or `rejected` transition refuses a verdict that contradicts it; omit `verdict` or send the matching one.
- `notes` is a string. It is stored as the review notes for a reviewer's accept or reject.
- `findings` is an array of finding records, accepted only when moving to `rejected`. Each record has the string fields `id`, `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`.
- `changedFiles` is an array of strings, and `baseRev` is a string.

Any other key, or a value of the wrong type, fails with an error that names it, and the attempt file is not changed. For example, `{"reviewerId":"reviewer-1","review":{"notes":"..."}}` fails with `unsupported evidence key "review"; put review text in top-level "notes"`.

Windows PowerShell 5.1 strips the quotation marks from JSON passed as a native command argument, which produces `Expected property name or '}' in JSON`. Use the file flag there, and anywhere else you want to avoid shell quoting. Write the file to the operating system temporary directory, not inside the project, because an untracked file in the project makes the worktree dirty and blocks verification and completion. Remove it afterward whether the command succeeds or fails:

```powershell
$file = Join-Path ([IO.Path]::GetTempPath()) "evidence-$([guid]::NewGuid()).json"
try {
  Set-Content -Path $file -Encoding UTF8 -Value '{"reviewerId":"reviewer-1","verdict":"ACCEPT","notes":"looks good"}'
  idefactory attempt transition <attemptId> accepted --evidence-file $file
} finally {
  Remove-Item -Path $file -ErrorAction SilentlyContinue
}
```

#### Recovering from a refused transition

A transition refused for its evidence input stops with the blocked code `invalid-evidence-input` and retry class `safe`. The refusal happens before anything is written, so the attempt is exactly as it was. The cases are an unsupported key, a value of the wrong type, a bad identity, a verdict that contradicts the transition, a missing reviewer identity or verdict, caller-supplied check results, both evidence flags together, invalid inline JSON, and an evidence file that is missing, a directory, unreadable, empty, not valid JSON, not an object, or inside the worktree. A refusal about the attempt itself (an illegal transition, the retry cap, the gate checks, or a security reviewer who is the implementer) keeps its own handling.

`idefactory attempt preflight <attemptId> <state> [--evidence <json> | --evidence-file <path>] [--json]` runs the same checks as the transition without changing operational state, recording a blocked stop, or taking a lease. A refusal may append its classified audit event. It reports `ok` or the refusal with the same blocked report, and exits 0 or 1. The JSON holds `schemaVersion`, `ok`, `attemptId`, `attemptState`, `targetState`, `halted`, `lockoutActive`, and, on a refusal, `message`, `report`, and `blocked`. The report offers the retry (`retry-with-evidence-file`, agent authority; or `review-attempt` with an identity other than the implementer for `accepted` and `rejected`) only while the attempt state still allows the target and neither HALT nor a reviewer lockout is active. Repeating a refused transition with a corrected file is never an approval.

The same preflight is the route for a stop recorded as `unclassified` by an older version: run it for the same attempt and state, and follow the report it prints. It needs no recorded stop.

### Scenarios and validating tests

No attempt needs a failing test, a red record, or a method. The work packet carries the change's business requirements: its `## Why` from `proposal.md`, and the requirements and scenarios of the change's ADDED and MODIFIED delta specs under `openspec/changes/<change>/specs/`. A task may set `specs: [capability]` in its factory block to narrow those scenarios to the named capabilities. When the scenarios exceed 12000 characters the packet lists their names and spec paths instead. The engineer writes the code that satisfies each scenario and adds or updates validating tests in the same attempt. The reviewer checks each scenario against the diff and its tests, and the attempt is accepted only when every required check is valid at the current clean HEAD.

Red is optional evidence. `idefactory verify run --check <kind> --red` stores a failing red when one helps, and nothing gates on it. Status shows a red only when one is recorded.

### Red method

A `no-red` method is optional. An attempt needs none; the implementing agent may record one with `idefactory method propose` when a reviewer should judge why no test can specify the change, before editing begins, with no human approval:

```bash
idefactory method propose <attemptId> --choice no-red --reason configuration --rationale "only a config value changes" --implementer <id> --kind unit
idefactory method review <attemptId> --verdict ACCEPT --reviewer <id> --note "config-only diff"
```

The reason class is one of `docs-or-text`, `configuration`, `behavior-preserving`, `mechanical`, or `exploratory`; `behavior-preserving` must cite an existing git-tracked test with `--test-path`. The record keeps the source revision and the number of changed files. A different role must record `method review`, and an attempt with a method cannot be accepted without an `ACCEPT`; after a `REJECT` a new proposal for the item is refused. A method covers only its kinds, is never shown as a red that ran or as an exception, and does not waive passing verification, independent review, lockouts, or human gates. A proposal is refused when the work item has an explicit `factory.taskType`. `idefactory method show <attemptId>` prints the record.

### Reconciling a changed task list

`sync-tasks` fails closed when an edit splits, merges, removes, or reorders tasks, or adds a task together with a reword, and the error names the plan command. `idefactory sync-tasks <change> --plan [--json]` prints, without writing anything, the automatic actions, each unmatched stored item and current task, items with an attempt and its state, classification drift (old and new requirement sets), dependents of items that would be held, other active changes whose capability deltas overlap, and a plan digest.

`idefactory sync-tasks <change> --apply --decisions-file <path> --plan-digest <digest> --decided-by <id>` applies explicit decisions. The file is a JSON object keyed by stored item id, each value a decision name or an object: `keep`, `renumber` (`{"to":"1.4"}`), `defer`, `resume`, `drop` (`{"supersededBy":["1.5"],"dependents":"block|release"}`), `split` (`{"into":["1.4","1.5"]}`), `merge` (`{"into":"1.3"}`), `move` (`{"to":{"change":"other","id":"2.1"}}`), `adopt-classification`, and `keep-classification`. Nothing is inferred from text similarity, and a stale digest, a missing decision, or a conflicting file changes nothing.

A wording change on an item that has an attempt updates its title and keeps the earlier text in `titleHistory`; its classification, dependencies, and acceptance criteria are never rewritten silently, and a difference is reported as drift. Deferred and dropped items are stored as `blocked` with a `hold` marker, keep their attempts and evidence, are never selected by `next` or `run`, and cannot be completed; `status` lists them. `adopt-classification`, `drop`, `split`, `merge`, and `move` on an item with an attempt past `planned` need a `--decided-by` identity other than the implementer, and under governance policy version 2 a verified principal. Each apply writes a record under `.factory/work/reconciliations/`, appends a `tasks.reconciled` event, and is idempotent for the same digest and decisions. Renumbering writes the new item files before removing old ones and finishes after a crash.

### Red exceptions

Red is optional evidence, and no item needs a recorded failing CLI red. When a stored red is not genuine, `idefactory red invalidate` withdraws it. Only when a stored record needs an exception, an audited exception is available, and each command needs an approver other than the implementer (the `independent` gates `reuse-red` and `waive-red`):

```bash
idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind unit --note "verification-only retry" --approver <human>
idefactory red waive <targetAttemptId> --kind unit --note "reason" --approver <human>
```

`red reuse` binds the rejected attempt's red to the replacement by digest. It needs a clean HEAD, a passing CLI verification on that HEAD, and an approver who is not the implementer. `red waive` records that no red exists. Waiving a red before the system is stuck is discouraged. The command refuses until the attempt has hit `vacuous-red` for that kind, and it proceeds earlier only when the human repeats it with `--acknowledge-not-stuck`. Neither command writes `evidence.reds`, and neither waives clean-revision verification, independent review, or lockouts. Status, the reviewer packet, and the verdict comment say that no red ran and name the exception, approver, and reason.

### Reopening an accepted attempt

An accepted attempt can be reopened for a named kind that needs a reviewed method or exception, for example when a reviewer must judge one added after acceptance. `idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` moves the attempt back to `awaiting-review` for the named kinds without editing evidence. The identity must differ from the implementer, and under governance policy version 2 it must equal a verified principal. An attempt can be reopened at most twice, never after finalization starts or when a finalization journal exists, and only for kinds that have no satisfying method or exception. The earlier review moves to `evidence.reviewHistory` and does not count; every stored red, verification, and exception record is unchanged. While reopened, `red reuse`, `red waive`, and `method propose` accept only the named kinds, a waiver for a reopened kind needs no `--acknowledge-not-stuck`, and a reviewer must accept the amended attempt again. Status, the reviewer packet, the review request, and the verdict comment show each reopen with the earlier verdict. `attempt transition` still refuses `accepted` to `awaiting-review`.

A failing red recorded after implementation is not test-first evidence, and the CLI cannot detect one. A human can invalidate it on the same attempt with `--invalid-red "reason"` and `--acknowledge-not-stuck`. `red waive` then refuses any failing red it has not been told to invalidate. The invalidated red does not satisfy red; the reviewer packet, status, and verdict comment name its digest and reason. A waiver does not replace passing verification, independent review, or lockouts.

Red records are append-only. Every `verify run --red` for a kind is kept in `evidence.redHistory[kind]`, `evidence.reds[kind]` stays the current (latest) red, and an attempt stored without a history reads as one entry per red. `idefactory red list <attemptId> [--json]` is read-only and prints each red with its digest, the current marker, the exception that references it, and what satisfies red for the kind. After an invalid-red waiver, `verify run --red` is allowed once more for that kind; the later red satisfies red only when it is a failing CLI red that started after the waiver and the invalidated digest is still in the history. A kind can be invalidated once on an attempt. Reuse and ordinary waivers still refuse `--red`. Status, the reviewer packet, and the verdict comment show both digests and say the later red does not prove the test came first.

```mermaid
flowchart TD
  start["idefactory run"]
  halt{"HALT present?"}
  lock{"Active lockout?"}
  budget{"Sticky budget stop?"}
  agent["Exit 2: one IDE role"]
  evidence{"CLI evidence passes on clean HEAD?"}
  closed["complete fails closed"]
  lease{"Writer lease free?"}
  held["Second writer waits"]
  write["One writer updates .factory/"]

  start --> halt
  halt -->|yes| stopHalt["Stop until resume"]
  halt -->|no| lock
  lock -->|yes| stopLock["Stop until resolve"]
  lock -->|no| budget
  budget -->|yes| stopBudget["Stop until human --new-run"]
  budget -->|no| agent
  agent --> evidence
  evidence -->|no| closed
  evidence -->|yes| lease
  lease -->|no| held
  lease -->|yes| write
```

### Abandoning a live attempt

`idefactory attempt abandon <attemptId> --by <id> --reason "text"` concludes a live attempt that cannot be rejected, so a replacement can start with `attempt start`. The live states are planned, assigned, implementing, red-confirmed, verifying, security-checking, and awaiting-review. `--by` must differ from the implementer, and under governance policy version 2 it must equal the verified principal subject. The abandon keeps every evidence record, grants no verdict, and is refused under an active lockout, under HALT, and at the review retry cap. The replacement records cause `after-abandon`. The authority table marks abandon `independent`, so it is not a human-only action.

## Commands

| Command | What it does |
| --- | --- |
| `idefactory approvals pending` | List stops that wait on a person and approvals in force; `--notify` sends one reminder per approval and hook |
| `idefactory init` | Install `.factory/` and IDE adapters |
| `idefactory setup` | Record the test command and lightweight or strict governance |
| `idefactory tools list` / `add` / `remove` / `set` | Show or change which tools the project installs files for. Retiring deletes only unmodified files. Takes `--dry-run`, `--json` |
| `idefactory upgrade` | Refresh unmodified generated adapters, keep your edits, and report conflicts (exit 3). Takes `--dry-run`, `--json`, `--replace <path>`, `--force` |
| `idefactory adapters pin <path>` | Keep a generated file as it is on every upgrade. `unpin` reverses it |
| `idefactory doctor` | Fail if required team state or adapter files are missing |
| `idefactory status` | Show halt, the active change, the roster, and work queue counts |
| `idefactory sync-tasks <change>` | Create work items from unchecked OpenSpec boxes |
| `idefactory next` | Print one role-scoped work packet. Does not launch a model |
| `idefactory run` | Resume the persisted run and print the next request or stop reason |
| `idefactory attempt …` | Start, transition, reopen, abandon, or show an execution attempt |
| `idefactory verify run` | Run a registered check and store CLI evidence |
| `idefactory verify status` | Report each required check as valid, stale, missing, failed, or untrusted. Read-only |
| `idefactory red reuse` / `waive` | Record an audited red exception for a verification-only retry. Does not write a red |
| `idefactory red list` | List every recorded red with its digest and what satisfies red. Read-only |
| `idefactory complete` | Journal the finalization and mark an accepted attempt done |
| `idefactory approve` / `reject` | Record a human decision. Does not publish or spend |
| `idefactory lockout` | Create a reviewer lockout, or resolve one with an identity other than the locked agent |
| `idefactory halt` / `resume` | Set or clear the kill switch |
| `idefactory reflect run` / `list` / `preview` / `decline` | Find recurring friction in the factory's own records and keep it as local findings. `list` and `preview` are read-only |
| `idefactory reflect share on` / `off` / `status` | Set or report whether this project shares reflection reports |
| `idefactory reflect submit` | File or update GitHub issues for warranted findings when consent allows. Takes `--dry-run`, `--json` |
| `idefactory forge configure` | Choose `github` (default) or `azure-devops` for `idefactory pr` |
| `idefactory board …` | Optional Azure DevOps board mirror: `configure`, `publish`, `claim`, `report`, `comment`, `transition` |
| `idefactory mcp ack` / `record` / `pending` | Record a plan the agent applied through the Azure DevOps MCP, record the agent's decision about a failed operation, or list pending plans with each operation's outcome and retry count |
| `idefactory help <command>` | Print usage, flags, and examples for one command. Also `idefactory <command> --help`, `-h`, and `help --json` |

### Contextual help

`idefactory help` prints the full usage list. For one command, run `idefactory help <command>`, `idefactory <command> --help`, or `idefactory <command> -h`. The help names the usage line, arguments, flags, examples, and whether the command writes project state. A command group such as `attempt`, `verify`, `red`, `pr`, `adapters`, `ci`, or `lockout` lists its subcommands. `idefactory help attempt transition` also lists every attempt state, the transitions each state allows, the evidence keys with their types, and what each state needs before an attempt can enter it.

Add `--json` for structured help: `idefactory help verify run --json` prints one JSON document with `schemaVersion` 1, and `idefactory help --json` lists every command. Help is read-only. It needs no project, takes no writer lease, and works while `HALT` exists. An unknown topic, as in `idefactory help attempt transitoin`, exits 1 and lists the valid names. The installed factory skills point agents to this help instead of the CLI source.

## Cloud runs from an Azure DevOps board

Local use is the default and needs none of this. With no `board` entry in `.factory/config.json`, every `board` command refuses and nothing talks to Azure DevOps.

`idefactory` never contacts Azure DevOps with the default `mcp` transport, so no Azure DevOps secret is on the VM. A command that would write prints a plan: numbered operations for the agent's own Azure DevOps MCP connection, each a tool name and a full argument object. The cloud agent calls them exactly as printed and then runs `idefactory mcp ack <planId>`, and only then does the CLI record the result in `.factory/boards/` or `.factory/pull-requests/`. Reads go the other way: the agent saves the MCP result to a file in the temporary directory and passes it with `board claim --snapshot` or `pr capture --threads-file`. Plans name only these tools: `wit_work_item_write`, `wit_work_item_comment_write`, `wit_work_item_link_write`, `repo_pull_request_write` (create, or update the description), and `repo_pull_request_thread_write`. The plan builder refuses `autoComplete`, `bypassReason`, `vote`, `status`, and the other completion arguments. A claim's state change starts with a `Test` of the story revision, so two cloud runs cannot both claim one story. The MCP cannot push commits, so the cloud agent pushes `factory/<change>` with its own git access.

When an operation fails, the agent judges the cause and records its decision with `idefactory mcp record`. The CLI refuses a retry that could repeat an effect the read-back shows already landed, and it caps retries per operation at `mcp.maxOperationAttempts` (default 3). Past the cap, the refusal is a blocked report for a human. `mcp ack` refuses while an operation's latest outcome is failed or unknown.

To let the factory pick up work by itself:

1. A human authors an OpenSpec change, runs `idefactory sync-tasks <change>` and `idefactory board publish <change>`, and pushes. Publish creates one User Story per change, tagged `factory`, with `Custom.OpenSpecChange` set to the change name.
2. Moving that story to `Ready for Factory` is the request. An Azure DevOps service hook posts to the reference filter in [`tools/ado-bridge/`](tools/ado-bridge/README.md), which forwards only that transition to an automation webhook.
3. The Automation's cloud agent follows the `factory-cloud` skill. `idefactory board claim` decides `start`, `resume`, `skip`, `duplicate`, `not-ready`, or `halted`, so a repeated delivery does not run twice.
4. The agent runs `idefactory run --until human-gate` on `factory/<change>`, mirrors progress with `idefactory board report`, and opens the pull request with `idefactory pr open`.
5. A gate, lockout, or rejected review moves the story to `Waiting on Human` or `Blocked`. The human decides, then moves the story back to `Ready for Factory` to resume.

The agent never merges, never approves, never clears `HALT`, and never moves a story to the ready state or a done state. The CLI cannot prove the agent applied a plan or read a story honestly, so enforce the gates in Azure DevOps too: the identity behind the MCP connection should not hold "Bypass policies when completing pull requests" or "Bypass policies when pushing", and `main` should require a reviewer and block self-approval. `--transport az` on `board configure` and `forge configure` keeps the Azure CLI path for use outside a cloud agent: it needs `az` with the `azure-devops` extension and the runtime secret `ADO_TOKEN`, which reaches the CLI only as `AZURE_DEVOPS_EXT_PAT` in its environment, never on argv. `idefactory` itself never launches a model and never polls the board.

## What gets installed

A new install writes only the files of the selected tools. This is the full set, as a legacy project holds it:

```text
.factory/                  roster, routing, decisions, governance, work queue, attempts, profiles
.agents/skills/factory-*   shared skills for Grok Build and Copilot
.cursor/skills/factory-*   Grok Build skills (legacy layout only)
.cursor/commands/factory-* Grok Build slash commands
.cursor/rules/factory.mdc  always in context; factory work only when you ask
.github/agents/factory.agent.md
.github/skills/factory-*   Copilot skills (legacy layout only)
.github/prompts/factory-*.prompt.md   legacy layout only; a selected copilot gets skills instead
.claude/skills/factory-*
.claude/commands/factory-*
.cline/rules/factory.md    Cline rule; unrelated requests stay alone
.cline/skills/<name>/      the same factory skills
.cline/workflows/factory-*.md
```

Cline files are installed only under `.cline/`. The older `.clinerules/` tree is not written. Operational baseline lives in `.factory/governance.md`. That file is a generated file too: `init` and `upgrade` update an unmodified copy when the shipped governance changes. An edited copy is left alone: when the shipped governance has changed since it was installed, the run reports it as preserved with the incoming version and a diff, and exits 3. Replace it with `idefactory upgrade --replace .factory/governance.md` (the old copy is kept under backups), or pin it with `idefactory adapters pin .factory/governance.md` to keep your version.

## This repository's CI

These workflows live in this repository. `idefactory init` does not copy them into adopting projects.

On pull request and push, the `baseline` job uses Node 24 and runs `npm ci`, `npm test`, `npm audit --audit-level=high`, and `npx openspec validate --all`. A separate secret-scan job runs secretlint. The `sast` job uses Python 3.14, installs pinned Semgrep on the runner immediately before `node scripts/run-semgrep.mjs`, and fails if that scan cannot run. `npm test` does not download Semgrep.

On a `vX.Y.Z` tag, the release workflow uses Node 24, writes a CycloneDX SBOM from the lockfile, and attests that SBOM with `actions/attest-build-provenance` (SLSA provenance v1). It does not claim SLSA Build L2 or L3.

`.github/branch-review-controls.json` declares the `baseline` check, one approving review, and no force-push on `main`. GitHub does not enforce that declaration until an admin enables the ruleset.

## Develop

```bash
npm install
npm test
```

Local engines are Node.js 20 or newer. This repository's CI uses Node 24 and, for the Semgrep install, Python 3.14. Behavior specs are in `openspec/specs/`. Change proposals are in `openspec/changes/`.
