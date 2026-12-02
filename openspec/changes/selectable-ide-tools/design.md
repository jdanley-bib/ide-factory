# Design

## Context

`renderAdapters()` in `src/lib/adapters.mjs` builds one flat list of entries from three hardcoded lists: `SKILL_DIRS` (five directories), the command destinations (four), and the rule and instruction files. `syncAdapters` compares each entry's digest with the recorded one in `.factory/adapters.json`, which is what makes upgrade safe for edited files. `doctor` keeps its own hardcoded `REQUIRED` list of adapter files for all four tools, and `install.mjs` passes `--tools cursor,github-copilot,claude` to OpenSpec. No setting says which tools a project uses.

See proposal.md - Why for the Copilot and Grok Build changes and the cloud runners. What matters here: the files a cloud run reads are committed to the repo, so install-time selection in committed config is what a cloud run sees. A runtime variable cannot change what is on disk.

## Goals / Non-Goals

**Goals:**
- One table says what each tool owns and reads. Rendering, doctor, OpenSpec mapping, and the tools commands all read it.
- Existing projects keep working byte-for-byte until their owner migrates.
- A change to where a tool reads skills is a one-line table edit.

**Non-Goals:**
- A `.grok/` layout, or any new tool.
- Auto-migrating a project during `upgrade`.
- Detecting the installed version of a tool.

## Decisions

**1. A registry in `src/lib/tools.mjs`.** Each tool entry has `id`, `aliases`, `skillsRead` (ordered, preferred first), `owns` (commands, rules, agent, instruction files), and `host` (signals that identify it at runtime). Alternative: keep the lists in `adapters.mjs` and filter by a tool name. Rejected because doctor and the OpenSpec mapping would still need their own copies, which is the drift the current hardcoding already shows.

**2. Skill cover by greedy choice.** Order candidate directories by how many selected tools read them, then pick until every tool is covered, preferring `.agents/skills`. With four tools and two shared readers a greedy choice is exact. Alternative: a fixed rule "use `.agents` when any selected tool reads it". Rejected because it would leave `claude` and `cline` uncovered and would hardcode today's read paths.

**3. One skill set, installed in every directory in use.** The new `factory-status`, `factory-plan`, and `factory-review` skills ship to all skill directories, including `.claude/skills` and `.cline/skills` where a command of the same name also exists. The duplicate name is harmless there and a per-tool skill list would need its own drift test. Alternative: ship them to Copilot only. Rejected because `.agents/skills` is shared with Grok Build and would carry them anyway.

**4. Selection lives in `.factory/config.json` as `tools`.** It is committed, so teammates and cloud runs agree. `IDEFACTORY_TOOLS` is for a clean runner that runs `init` itself and never writes over a recorded value. Alternative: record it in `.factory/adapters.json`. Rejected because that file is a generated manifest and `config.json` is where run and forge settings already live.

**5. Legacy is a first-class state.** No `tools` array means the full legacy render, computed by the same code with all four tools and the five-directory layout forced on. Alternative: infer the selection from the manifest and migrate silently. Rejected because it would retire files on an `upgrade` the owner expected to be safe. Migration is `tools set`, which the owner runs on purpose.

**6. Retirement is only in the tools commands.** The sync engine gains a `retire` mode used by `tools remove` and `tools set`. `upgrade` and `init` only report files the current rendering no longer produces. This keeps the rule that upgrade never deletes. Retirement reuses the baseline digest check that `adapter-ownership` already defines, so an edited or pinned file is kept.

**7. Instruction files are owned by tools, with sections as the unit.** `AGENTS.md` belongs to `grok-build`, `copilot`, and `cline`, and `CLAUDE.md` to `claude`. Retiring removes only the marked section. `AGENTS.md` for `cline` preserves today's behavior and is an assumption to confirm, not a verified read path.

**8. The neutral core is the fallback.** With no flag, variable, TTY, or detected host, init installs `.agents/skills` and the `AGENTS.md` section, then warns. Alternative: install everything, as today. Rejected because that is the behavior this change removes. Alternative: fail. Rejected because an automation that runs `init` would fail where it used to succeed.

**9. Runtime tool label is separate from install.** Resolution is `IDEFACTORY_TOOL`, then the first registry `host` signal present, then `unknown`. The only signal known today is `CURSOR_AGENT=1`, observed in a Cursor cloud VM; it needs confirming after the rename, and Copilot's runner has none recorded until someone confirms one. The label has no input into `authorizes()`, lockouts, or identity checks. Alternative: use it to pick a rule or skill at runtime. Rejected because the installed files must not depend on the process environment.

**10. `factory-cloud` is reworded, not forked.** The Azure DevOps plan tool names (`wit_work_item_write` and so on) are emitted by `src/lib/mcp-plan.mjs` and are the same whichever agent calls them. Only the prose about whose connection it is changes. Whether Copilot's MCP configuration exposes the same tool names is unverified and is an open question.

**11. Grok Build naming is a wording pass guarded by a test.** A test greps generated output and shipped templates for "Cursor" and allows only the alias, `.cursor/` paths, and the OpenSpec tool id. Alternative: a manual sweep. Rejected because the next edit can reintroduce the old name.

## Risks / Trade-offs

- [A tool does not read `.agents/skills` as assumed] → The read paths live in one table, and the Workflow follow-up lists the cloud-runner checks. A project can pick `claude`-style native layouts by editing the table, not the code paths.
- [Two live copies after an edited file is kept] → The report says two copies exist; the owner resolves it. The extension and drift tests do not run against kept files.
- [Legacy projects stay on the old layout indefinitely] → `doctor` warns every run and names the command. No deadline is imposed.
- [New skills duplicate command names in `.claude/` and `.cline/`] → Harmless; noted in decision 3.
- [Selection is easy to change, which could surprise a teammate] → `tools set` is visible in the diff of `config.json` and `adapters.json`.

## Migration Plan

1. Ship with legacy as the default for every existing project. Nothing changes on `upgrade`.
2. An owner runs `idefactory tools set <ids> --dry-run`, reads the retire list, then runs it without `--dry-run`.
3. Rollback is `idefactory tools set grok-build,copilot,claude,cline`, which re-renders the legacy files; retired files are regenerated, not restored from backups, because only unmodified files were deleted.

## Open Questions

- What exact front matter and invocation name does Copilot expect for skills? The factory skills already use `name` and `description`; confirm against Copilot's documentation before release. This changes template text, not the specs.
- Do the Grok Build and Copilot cloud runners both load `.agents/skills`? Confirm with a real automation run before the release that makes the shared layout the default for new installs.
- Which environment variables do the Grok Build and Copilot runners set to identify themselves?
- Does Copilot's MCP configuration expose the Azure DevOps tools under the same names the plan prints?
