# Install, tools, and upgrades

How a project gets the factory, which IDE adapters a project installs, and how an existing install is upgraded. For the short version, see the quickstart in the [README](../README.md).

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

`init` works in a new directory or an existing repo. It creates `.factory/` and the adapters for the tools you select (see [Choosing tools](#choosing-tools)). It does not delete application files, and it does not copy this repository's GitHub workflows. A second run keeps `decisions.md`, agent histories, charters, and the roster, and it never overwrites a generated adapter file you have edited (see [Upgrading adapters](#upgrading-adapters)). Text already in `AGENTS.md`, `CLAUDE.md`, or `.github/copilot-instructions.md` stays; the factory inserts a marked section. A `.squad/` directory is left untouched. A new project also records `reflection.share` and prints what that shares; see [Reflection and sharing](attempts-evidence-and-recovery.md#reflection-and-sharing).

`idefactory setup` records the test command and the governance mode. The default is lightweight governance: policy version 1 and no principal verifier. In a terminal it asks for the test command and the mode. From a script, pass the answers as flags:

```bash
idefactory setup --governance lightweight --map unit --argv dotnet --argv test
idefactory setup --governance strict --map unit --argv npm --argv test --verifier-argv node --verifier-argv scripts/verify-principal.mjs
idefactory setup --governance lightweight --no-test
idefactory setup --governance lightweight --map unit --argv-file argv.json
```

`--argv-file` names a file that holds the whole command as one JSON array, for example `["dotnet","test","--filter","Category=Unit | Category=Integration"]`, and stores it exactly. It is the safe form for a part that begins with `--` or holds spaces, pipes, or quotes; write the file outside the project, such as in the system temporary directory. `--argv-json` takes the same array inline, but a shell can remove its quotation marks, so prefer the file. `--argv=--filter` is the equals form for one such part. Give one of `--argv`, `--argv-file`, or `--argv-json` for each `--map`. Only a command given as a single element that contains whitespace is refused as a shell string. `idefactory checks preview` and `idefactory status` print each registered argv as a JSON array. A flag that needs a value fails rather than storing a placeholder.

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
idefactory init --tools claude               # the same for one tool
idefactory init --tools none                 # the tool-neutral core
```

`init` resolves the selection in this order: the `--tools` flag, `IDEFACTORY_TOOLS`, an interactive answer when the session is interactive, the host tool it detects in the environment, then the tool-neutral core. It records the result as the `tools` array in `.factory/config.json`, which is committed so teammates and cloud runs agree. A later `init` and `upgrade` keep a recorded selection and say so; only `idefactory tools` changes it.

The tool-neutral core installs `.factory/`, the skills under `.agents/skills`, and the factory section of `AGENTS.md`. It writes no rule, command, or agent file for any tool, and it warns and names `idefactory tools add`.

### The shared skill directory

Skills are written to the smallest set of directories that every selected tool reads. `grok-build` reads `.agents/skills` and `.cursor/skills`, `copilot` reads `.agents/skills` and `.github/skills`, `claude` reads only `.claude/skills`, and `cline` reads only `.cline/skills`. So `grok-build` with `copilot` shares one copy in `.agents/skills`, and a one-tool install writes one skill directory instead of five. Rules, commands, agent files, and instruction sections are written per selected tool. A selected copilot gets no `.github/prompts/factory-*.prompt.md`: its thirteen commands are the skills `factory-status`, `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, `factory-plan`, `factory-build`, `factory-run`, `factory-full`, `factory-review`, `factory-setup`, `factory-product-draft`, and `factory-scrap` in the shared directory.

The full inventory is 20 skills and 13 slash commands. Grok Build writes its 13 commands to `.cursor/commands`, Claude to `.claude/commands`, and Cline to `.cline/workflows`; Copilot uses the 13 skills of the same names. Seven skills have no slash command in any tool: `factory-cloud`, `factory-coordinator`, `factory-debug`, `factory-governance`, `factory-openspec`, `factory-tdd`, and `factory-verify`. The counts come from `COMMANDS` in `src/lib/adapters.mjs` and `templates/skills/`; a legacy project (see below) writes every destination at once, so its install holds 100 skill copies (20 skills in five directories) and 52 command files (13 commands in four destinations).

### Changing the selection and retirement

| Command | What it does |
| --- | --- |
| `idefactory tools list` | Show the selection, the skill directories in use, the registry, and whether the layout is legacy. Read-only |
| `idefactory tools add <id>...` | Add tools and write their files |
| `idefactory tools remove <id>...` | Remove tools and retire the files only they needed |
| `idefactory tools set <id>... | none` | Replace the selection with exactly these tools |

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

A legacy install also misses the team state shipped since it was initialized: agent files for roles added later (for example `product-owner`), `.factory/product/` templates, `.factory/tiers.json`, and config keys such as `reflection.share`. Run `idefactory upgrade --plan-migrations` to list those additions — it writes nothing — then `idefactory upgrade --apply-migrations` to create only the absent ones. Applying records each creation in the ledger, a second run writes nothing, and no existing file is ever edited: a customized charter, an existing `tiers.json`, and recorded config values (including `reflection.share: on` or `off`) stay byte-for-byte unchanged, while an absent `reflection.share` is added only as `undecided` and missing `.factory/profiles.json` entries are added from the shipped template. Migrations deliberately do not rewrite `.factory/team.md` or `.factory/routing.md` — that deliberate roster rewrite remains `idefactory init --force-roster`, with its overwrite warning. The migration catalog does not create `.factory/definition-of-done.json`: `init` scaffolds that file for a new project, and an absent file enforces no definition-of-done items (see [Gates, tiers, and done](gates-tiers-and-done.md#definition-of-done)). A project with no recorded tool selection (legacy layout) keeps that layout through migrations; record a selection with `idefactory tools set <tool>... | none` when you want one.

### Project extensions

To change factory behavior without editing a generated file, put your text in `.factory/extensions/`. `upgrade` inlines it into every generated copy, after the factory text and before the ownership marker, in a section headed `## Project extensions` that names its source file and says that your text wins where it conflicts:

- `.factory/extensions/skills/<skill>.md` goes into all five copies of that skill.
- `.factory/extensions/commands/<command>.md` goes into all four copies of that command.
- `.factory/extensions/rules/factory.md` goes into the Grok Build rule, the Copilot agent, and the Cline rule.

Edit or remove an extension and the next `upgrade` rewrites every unmodified copy. A copy you also edited by hand is preserved like any other edit. `init` and `upgrade` never create or write extension files.

## What gets installed

A new install writes only the files of the selected tools. This is the full set, as a legacy project holds it (160 generated files in this repository's own manifest: 100 skill copies, 52 command files, 3 rule or agent files, 2 generated reference files, and 3 instruction sections):

```text
.factory/                  roster, routing, decisions, governance, stop-rules, tiers,
                           definition-of-done, profiles, checks, product templates,
                           work queue, attempts, and the files below
.factory/governance.md     operational baseline, generated like the other files
.factory/stop-rules.md     blocked-state and authority reference, generated
.factory/README.md         shared team-state readme scaffolded by init
.agents/skills/factory-*   shared skills for Grok Build and Copilot
.cursor/skills/factory-*   Grok Build skills (legacy layout only)
.cursor/commands/factory-* Grok Build slash commands (13)
.cursor/rules/factory.mdc  always in context; factory work only when you ask
.github/agents/factory.agent.md
.github/skills/factory-*   Copilot skills (legacy layout only)
.github/prompts/factory-*.prompt.md   legacy layout only; a selected copilot gets skills instead
.claude/skills/factory-*
.claude/commands/factory-* (13)
.cline/rules/factory.md    Cline rule; unrelated requests stay alone
.cline/skills/<name>/      the same factory skills
.cline/workflows/factory-*.md (13)
```

Cline files are installed only under `.cline/`. The older `.clinerules/` tree is not written. Operational baseline lives in `.factory/governance.md`. That file is a generated file too: `init` and `upgrade` update an unmodified copy when the shipped governance changes. An edited copy is left alone: when the shipped governance has changed since it was installed, the run reports it as preserved with the incoming version and a diff, and exits 3. Replace it with `idefactory upgrade --replace .factory/governance.md` (the old copy is kept under backups), or pin it with `idefactory adapters pin .factory/governance.md` to keep your version.

## Where run state lives

`.factory/config.json` records `state.location`, which is `local` or `project`.

- `local` is the default for a new project inside a git worktree. The run state the tool writes (`.factory/attempts/`, `.factory/work/index.json`, `.factory/work/items/`, `.factory/work/pending/`, `.factory/orchestration/`, `.factory/observability/`, `.factory/ledger.jsonl`, `.factory/active-change.json`, `.factory/identity/now.md`, and `.factory/blocked/`) is kept under `idefactory/` in the git common directory instead. Linked worktrees of one clone share it. It is not part of any commit, so recording a check or a transition never needs one, and `complete` leaves only the change's `tasks.md` and the scribe's history dirty.
- `project` keeps those paths under `.factory/`, as every project did before. A project outside git records `project`, and so does a project whose config has no `state.location`.

Approvals, exceptions, `decisions.md`, reconciliations, agent histories, methods, `.factory/product/`, and configuration stay in `.factory/` and in git under both locations. A cloud run or a second clone does not see another machine's local run state; the pushed branch carries the product and those tracked records.

Move an existing project with `idefactory upgrade --state local --dry-run`, then without `--dry-run`. It prints each move first, copies the files byte for byte, stages the removal of the tracked ones, and commits nothing; you review and commit the removal once. `IDEFACTORY_STATE=project idefactory init` records `project` for a new project in git.
