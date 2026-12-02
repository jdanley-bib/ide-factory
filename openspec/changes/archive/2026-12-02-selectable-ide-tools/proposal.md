# Proposal

## Why

`idefactory init` writes the adapter files for every supported tool whether or not the project uses it: about 85 generated files, with the same ten skills copied into five directories. A project that uses one tool carries four tools' files, and a tool that reads two of those directories loads each skill twice. Two tools also changed under us. GitHub Copilot now wants reusable prompts written as skills, so `.github/prompts/*.prompt.md` is the wrong shape. Cursor is now named Grok Build, though it still reads `.cursor/skills`, `.cursor/rules`, and `.cursor/commands`. The factory is about to run in cloud automations on Grok Build and GitHub Copilot, and both read skills from `.agents/skills`, so one shared copy serves them.

## What Changes

- Add a tool registry with four ids: `grok-build` (alias `cursor`), `copilot`, `claude`, and `cline`. Each entry names the files the tool owns and the skill directories it reads.
- Add tool selection. `init` takes `--tools <ids>` and records the selection as `tools` in `.factory/config.json`. `IDEFACTORY_TOOLS` supplies a selection for an ephemeral install. An interactive `init` with nothing configured asks. A non-interactive `init` with nothing configured and no detected host tool installs only a tool-neutral core (`.agents/skills` and the `AGENTS.md` section).
- Write skills only to the smallest set of directories that covers the selected tools. `.agents/skills` covers `grok-build` and `copilot`; `claude` and `cline` keep their own directories. A one-tool install writes one skill directory instead of five.
- Add `idefactory tools list|add|remove|set`. Removing a tool, or switching a project to a selection, retires its generated files, but only the ones that are unmodified. Edited and pinned files are kept and reported.
- Leave existing projects alone. A project with no `tools` setting keeps the full legacy rendering on `upgrade`. `doctor` warns that the layout is legacy and names `idefactory tools set`.
- Convert Copilot prompts to skills. Copilot gets no `.github/prompts/factory-*.prompt.md`. The seven factory commands are available to it as skills of the same name, with new `factory-status`, `factory-plan`, and `factory-review` skills added to the shared skill set.
- Name the tool Grok Build in help, templates, and docs. `cursor` stays a valid alias and the `.cursor/` paths do not move.
- Add a runtime tool label: `IDEFACTORY_TOOL`, else a detected host signal, else `unknown`. It is a reporting label and never affects authority.
- Make `doctor` check only the files of the selected tools.
- Make the `factory-cloud` skill name the agent's own MCP connection instead of Cursor's.
- **BREAKING**: none for existing projects. A new install that names no tool writes fewer files than before.

## Capabilities

### New Capabilities

- `ide-tool-selection`: the registry, selection and its precedence, the minimal skill cover, the tools commands, retirement of generated files, legacy projects, doctor scope, and the runtime tool label.

### Modified Capabilities

- `project-install`: init installs the selected tools' files instead of all four tools' files.
- `ide-adapters`: commands and Cline skills install per selected tool; Copilot commands are skills; Grok Build naming; the cloud skill names no single IDE.
- `adapter-extensions`: extensions load into the selected tools' files and a command extension with no command file is reported as unused.
- `adapter-ownership`: a file retired by a tool change is removed only when unmodified.

## Impact

- New `src/lib/tools.mjs` (registry, selection, cover, detection). Changes in `src/lib/adapters.mjs` (render by selection), `src/lib/adapter-sync.mjs` (retire), `src/lib/install.mjs` (selection, OpenSpec tool mapping), `src/lib/govern.mjs` (doctor), `src/lib/run.mjs`, and `src/lib/command-help.mjs`.
- New skill templates `templates/skills/factory-status`, `factory-plan`, and `factory-review`. The generated adapter-history digests change; run `node scripts/build-adapter-history.mjs`.
- New and changed tests under `test/`, including drift tests that today name five directories.
- `README.md` and the shipped skills describe tool selection and the Grok Build name.
- Depends on `add-cloud-board-factory` for the `factory-cloud` skill; that change's deltas are not yet in the main specs, so this change adds its own requirement for the skill wording and does not modify theirs.
- No new dependencies.

Out of scope:

- Changing `.cursor/` paths, or adding a `.grok/` layout.
- Adding a tool beyond the four, such as Codex or Windsurf.
- Changing what OpenSpec installs for itself. The factory only chooses which tool ids it passes to `openspec init`.
- Interactive UI beyond a single prompt.
- Deleting any file during `upgrade`.
