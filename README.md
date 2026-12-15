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

Skills are written to the smallest set of directories that every selected tool reads. `grok-build` reads `.agents/skills` and `.cursor/skills`, `copilot` reads `.agents/skills` and `.github/skills`, `claude` reads only `.claude/skills`, and `cline` reads only `.cline/skills`. So `grok-build` with `copilot` shares one copy in `.agents/skills`, and a one-tool install writes one skill directory instead of five. Rules, commands, agent files, and instruction sections are written per selected tool. Copilot gets no `.github/prompts/factory-*.prompt.md`: its eleven commands are the skills `factory-status`, `factory-intake`, `factory-discover`, `factory-requirements`, `factory-plan`, `factory-build`, `factory-run`, `factory-full`, `factory-review`, `factory-setup`, and `factory-product-draft` in the shared directory.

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
idefactory upgrade --plan-migrations         # list missing team-state additions (roles, product files, tiers, config keys); write nothing
idefactory upgrade --apply-migrations        # the normal upgrade, plus create only those absent additions; never edits an existing file
idefactory adapters pin <path>...            # keep this file exactly as it is on every later upgrade
idefactory adapters unpin <path>...
```

`--replace` is repeatable and takes a path. `--force` takes no value; use `--path <dir>` to name the project.

To migrate an install made by an earlier release, run `idefactory upgrade --dry-run`, then `idefactory upgrade`. Unmodified files update. For each preserved file, read the staged diff and either edit the file to match, run `upgrade --replace <path>`, or pin it. Text you already lost to an old overwrite can only be recovered from git.

A legacy install also misses the team state shipped since it was initialized: agent files for roles added later (for example `product-owner`), `.factory/product/` templates, `.factory/tiers.json`, and config keys such as `reflection.share`. Run `idefactory upgrade --plan-migrations` to list those additions — it writes nothing — then `idefactory upgrade --apply-migrations` to create only the absent ones. Applying records each creation in the ledger, a second run writes nothing, and no existing file is ever edited: a customized charter, an existing `tiers.json`, and recorded config values (including `reflection.share: on` or `off`) stay byte-for-byte unchanged, while an absent `reflection.share` is added only as `undecided` and missing `.factory/profiles.json` entries are added from the shipped template. Migrations deliberately do not rewrite `.factory/team.md` or `.factory/routing.md` — that deliberate roster rewrite remains `idefactory init --force-roster`, with its overwrite warning. A project with no recorded tool selection (legacy layout) keeps that layout through migrations; record a selection with `idefactory tools set <tool>... | none` when you want one.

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

Grok Build and Claude slash commands, and the Copilot skills of the same names, are `/factory-status`, `/factory-intake`, `/factory-discover`, `/factory-requirements`, `/factory-plan`, `/factory-build`, `/factory-run`, `/factory-full`, `/factory-review`, `/factory-setup`, and `/factory-product-draft`. Cline workflows use the filename, for example `/factory-status.md`.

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

`security-sensitive` and `release` profiles ship with `humanGate: true`; other shipped profiles do not. When required, `accept`, `complete`, and `code-review` need a scoped approval bound to change, task, action, and clean source revision (distinct approver, <= 24h expiry); `code-review` is required by `T2`/`T3` tiers and is never waived by `humanGate: false`. External effects (`publish`, `deploy`, `spend`, `account`) are bound to change and `--target` and are never waived by `humanGate: false`. Run read-only `idefactory authorize --change <name> --action <action> --target <name>` first; on `authorized: false`, stop and quote its `reason` and `approve` command. Standing authorizations (`--standing`, policy v2) cover one external-effect action/target up to `governance.standingMaxHours` (default 168). `idefactory revoke` ends an approval without editing the original record.

```bash
idefactory approve <id> --note "what you are allowing" --change <name> --task <id> --action accept --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory approve <id> --note "staging deploys" --change <name> --action deploy --target staging --standing --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory revoke <id> --note "why it ended"
idefactory reject <id> --note "why not"
```

### What a run request covers

A human request to run (or run the full pipeline for) a change covers `sync-tasks`, `run`, `verify`, and `complete` for that change only. `approve`, `ci scaffold`, archive, and spec sync remain separate human requests, and the cover never waives a profile human gate, lockout, `HALT`, budget stop, or independent review. Before any external effect, run `idefactory authorize` and proceed only on `authorized: true`.

### Blocked states

Every non-zero CLI outcome names a failure or handoff code, actor, retry class (`safe`, `only-after-change`, or `never`), and a `Next:` line; `--json` emits one object with a `blocked` report. Exit codes are unchanged (`run` exit `2` is an IDE role handoff). Recovery options carry authority `agent`, `independent` (non-implementer identity), or `human`; see `.factory/stop-rules.md` (the canonical `## Blocked states and authority` reference) and `idefactory help failures`. A report with no supported recovery requires a person to decide — do not blindly retry unexpected failures.

Per-item blocked reports live in `.factory/blocked/<change>--<task>.json` (informational only). Non-zero outcomes in initialized projects append one sanitized `command.error` event (command and code only, no secrets or paths). Successful read-only commands write nothing.

### Autonomy report

- `idefactory autonomy report [--change <name>] [--since <iso>] [--json]` (read-only) summarizes human interventions (`policy-decision`, `failure`, `redundant`), `decisions`, autonomous recoveries, and `routineClean`.
- `idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]` (read-only) reports flow durations, quality/rejection rates, verification wall time, friction counts (including historical `unclassified` failures), and run costs.
- Clean rejections below the cap (4 rejected attempts per work item) automatically open the next attempt with findings listed in its packet.
- `HALT` in the project root stops mutating commands until `idefactory resume`.
- `idefactory run` persists a session (`--new-run` opens a new session after budget stops or `retry-cap`, bounded by `run.maxNewRunsPerDay`; `paused` wall-clock checkpoints resume without `--new-run` or via `--resume`; idle sessions past `run.idleAbandonAfterMs` auto-abandon and continue from checkpoint). Mutating commands acquire a single writer lease at `orchestration/writer.lease`.

A lockout is an immutable record written automatically for `retry-cap`, `identity-conflict`, or `untrusted-evidence`, or manually via `idefactory lockout create --agent <id> --reviewer <id> --reason "what failed"`. Resolve with `idefactory lockout resolve <id> --resolver <id> --reason "what changed"`: the resolver is any identity other than the locked agent, must be a verified principal under governance policy version 2, and the factory does not verify that the resolver is a person.

### Notifying people who must act

`idefactory approvals pending [--json]` (read-only) lists open `human` stops and expiring approvals. Optional `"notify"` hooks in `.factory/config.json` (`reminderWindowMinutes`, `timeoutSeconds`, `hooks` with `command` argv such as `notify-send`, `osascript`, or `BurntToast`, or `webhook` reading `urlEnv` such as `IDEFACTORY_TEAMS_WEBHOOK`) run once on human-level stops and when `idefactory approvals pending --notify` is scheduled via `cron`, systemd, launchd, or Task Scheduler. Hooks receive codes and ids only, never hold authority, and never alter exit codes. See `idefactory help approvals pending` for details.

### Reflection and sharing

`idefactory reflect run` runs seven factory-mechanism detectors and writes deterministic, sanitized findings to `.factory/reflections/<fingerprint>.json` (no change names, paths, or check output). `idefactory reflect submit` files or comments on GitHub issues in `jdanley-bib/ide-factory` only in local sessions when `reflection.share` is `on` (`idefactory reflect share on|off|status`, `--share-reflections`, `--no-share-reflections`, or `IDEFACTORY_REFLECTION_SHARE=0`). `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` checks consent (`sharing-off`, `sharing-undecided`, `target-not-allowed`). Cloud runs commit `reflect run` findings and never run `reflect submit`.

### Advisory checks

`sync-tasks` records inferred `checks`, `verificationProfile`, and `securityProfile` per item. Inferred check kinds with no registered command are advisory (listed separately in packets, `idefactory requirements`, `idefactory checks preview`, and `idefactory doctor`) and never block; explicit `factory:` checks/profiles or registered kinds are required. Register a kind with `idefactory checks add <kind> --argv <part>...` (`--argv-file` / `--argv-json` supported; shell strings refused).

### Reusing passing checks

Passing `verify run` records remain valid across commits touching only factory run-state paths; any product or `.factory/checks.json` change makes them stale. `idefactory requirements <change> <task> [--json]` prints the resolved requirement set, and `idefactory verify status <attemptId> [--json]` reports each check as `valid`, `stale`, `missing`, `failed`, or `untrusted` (legacy records report `re-run verify`).

### Transition evidence

Routine transitions use zero-JSON intent commands (`idefactory attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, `attempt reject`), where `attempt ready` gathers `baseRev` and `changedFiles` from git automatically.

For structured `findings` or custom payloads, `idefactory attempt transition <attemptId> <state>` takes only one of `--evidence-file <path>` (preferred; keep outside the project such as the OS temp directory and remove afterward, e.g. `Remove-Item` on PowerShell) or `--evidence <json>` (discouraged inline JSON). Accepted evidence keys are `reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `outcome`, `proportionality`, `notes` (top-level `"notes"`, not nested under `review`), `findings`, `changedFiles`, `baseRev`, `sessionId`, and `modelProfile`; any other key is refused as an `unsupported evidence key`. See `idefactory help attempt transition`.

Every flag that names a JSON file reads it the same way (`--evidence-file`, `--result-file`, `--argv-file`, `--decisions-file`, `--snapshot`, `--threads-file`, `--file`): UTF-8, UTF-8 with BOM, or UTF-16LE with a byte-order mark (PowerShell 5.1 default), relative to cwd, never modified or deleted. Inline `--evidence`, `--result`, and `--argv-json` remain supported as fallbacks.

#### Recovering from a refused transition

Refused evidence input stops with code `invalid-evidence-input` and retry class `safe` before mutating the attempt. Run `idefactory attempt preflight <attemptId> <state> [--evidence-file <path>] [--json]` to validate without writing or taking a lease (also the route for legacy `unclassified` stops). Repeating a refused transition with a corrected file is never an approval.

### Scenarios and validating tests

No attempt requires a failing test, red record, or `no-red` method. Work packets include the change's `## Why` and delta spec scenarios (narrowable via `specs:` in the task's `factory:` block). The engineer writes scenario-satisfying code and validating tests together; the reviewer verifies each scenario against the diff, tests, and valid clean-HEAD checks. Red (`idefactory verify run --check <kind> --red`) is optional evidence.

### Red method

Optional `no-red` methods use `idefactory method propose <attemptId> --choice no-red --reason <class> ...` (`docs-or-text`, `configuration`, `behavior-preserving`, `mechanical`, `exploratory`, `already-satisfied`) and require a distinct `idefactory method review` `ACCEPT` before completion. See `idefactory help method`.

### Reconciling a changed task list

`sync-tasks` fails closed on structural task edits. Preview with `idefactory sync-tasks <change> --plan [--json]` and apply explicit decisions via `idefactory sync-tasks <change> --apply --decisions-file <path> --plan-digest <digest> --decided-by <id>` (`keep`, `renumber`, `defer`, `resume`, `drop`, `split`, `merge`, `move`, `adopt-classification`, `keep-classification`). See `idefactory help sync-tasks`.

### Red exceptions

Red is optional; withdraw a non-genuine red with `idefactory red invalidate`. A post-implementation red is not test-first evidence (pass `--invalid-red` only to record a non-genuine red intentionally). Only when a stored record needs an exception, use `idefactory red reuse` or `idefactory red waive` under a non-implementer identity (`independent` gates). Waiving a red before the system is stuck is discouraged. Pass `--acknowledge-not-stuck` only after the human acknowledges it. A waiver does not replace passing verification, independent review, or lockouts.

### Reopening an accepted attempt

`idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` returns an `accepted` attempt to `awaiting-review` (distinct identity, policy v2 verified principal, max twice, never after finalization starts) while preserving prior review history and append-only red history (`idefactory red list <attemptId>`). See `idefactory help attempt reopen`.

### Abandoning a live attempt

`idefactory attempt abandon <attemptId> --by <id> --reason "text"` concludes a live attempt without a verdict using an identity other than the implementer (`independent` authority; policy v2 verified principal), keeps all evidence, and refuses under lockout, `HALT`, or retry cap.

## Commands

| Command | What it does |
| --- | --- |
| `idefactory approvals pending` | List stops that wait on a person and approvals in force; `--notify` sends one reminder per approval and hook |
| `idefactory init` | Install `.factory/` and IDE adapters |
| `idefactory setup` | Record the test command and lightweight or strict governance |
| `idefactory tools list` / `add` / `remove` / `set` | Show or change which tools the project installs files for. Retiring deletes only unmodified files. Takes `--dry-run`, `--json` |
| `idefactory upgrade` | Refresh unmodified generated adapters, keep your edits, and report conflicts (exit 3). Takes `--dry-run`, `--json`, `--replace <path>`, `--force`, `--plan-migrations`, `--apply-migrations` |
| `idefactory adapters pin <path>` | Keep a generated file as it is on every upgrade. `unpin` reverses it |
| `idefactory doctor` | Fail if required team state or adapter files are missing |
| `idefactory status` | Show halt, the active change, the roster, and work queue counts |
| `idefactory sync-tasks <change>` | Create work items from unchecked OpenSpec boxes |
| `idefactory next` | Print one role-scoped work packet. Does not launch a model |
| `idefactory run` | Resume the persisted run and print the next request or stop reason |
| `idefactory attempt …` | Start, transition, reopen, abandon, or show an execution attempt |
| `idefactory verify run` | Run a registered check and store CLI evidence |
| `idefactory verify status` | Report each required check as valid, stale, missing, failed, or untrusted. Read-only |
| `idefactory demo record` | Store a demo script and artifacts by digest, bound to the clean HEAD, after a secrets scan |
| `idefactory demo status` | Report demo coverage per acceptance criterion and whether the demo is valid, stale, or missing. Read-only |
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
