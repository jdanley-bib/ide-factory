# Tasks

## 1. Registry and selection

- [x] 1.1 Add `src/lib/tools.mjs` with the registry (ids, aliases, `skillsRead`, owned files, host signals), alias resolution, and the unknown-id error that lists valid ids; verify with `test/tools-registry.test.mjs` covering every id, the `cursor` alias, and an unknown id.
- [x] 1.2 Add the minimal skill cover function; verify with table-driven tests for the one-tool, two-tool, and four-tool cases in the `ide-tool-selection` spec, and a test that no directory outside the cover is returned.
- [x] 1.3 Add selection resolution (flag, `IDEFACTORY_TOOLS`, interactive answer, detected host tool, neutral core) and `tools` recording in `.factory/config.json` that never overwrites an existing value; verify with tests for each precedence step, the "existing selection kept" message, and an unchanged `config.json` on upgrade.
- [x] 1.4 Add the runtime tool label (`IDEFACTORY_TOOL`, host signal, `unknown`, invalid-value report); verify with tests for override, detection with `CURSOR_AGENT=1`, an invalid override, and a test that an authorization result is identical under two different labels.

## 2. Rendering by selection

- [x] 2.1 Make `renderAdapters` take the selection and render skills only to the cover, commands per selected tool, and rules and instruction sections per selected tool, with the full legacy rendering when `tools` is absent; verify with `test/adapters-render.test.mjs` cases for each selection and a byte-for-byte comparison of the legacy render against the pre-change output.
- [x] 2.2 Add the neutral core rendering and its warning; verify with a test that init with no flag, variable, TTY, or host signal writes `.agents/skills` and the `AGENTS.md` section and no tool-specific file, and names `idefactory tools add`.
- [x] 2.3 Pass the selection through `init`, accept `--tools`, and map factory ids to OpenSpec tool ids in `ensureOpenspec`; verify with install tests for `--tools grok-build,claude` and for the OpenSpec argument list with `--with-openspec`.
- [x] 2.4 Update the extension loading to the selection and report an unused command extension; verify with `test/adapter-extensions.test.mjs` cases for the Copilot-only unused report and for the skill extension in each directory in use.
- [x] 2.5 Regenerate the adapter history with `node scripts/build-adapter-history.mjs` and update the drift tests that name five skill directories to name the directories in use; verify with `node --test test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs`.

## 3. Copilot skills

- [x] 3.1 Add `templates/skills/factory-status`, `factory-plan`, and `factory-review` that direct the session to `factory-coordinator`, `factory-openspec`, and the reviewer charter and state that the IDE session model does the work; verify with a test that each exists in every directory in use and carries the no-model-launcher wording.
- [x] 3.2 Stop rendering `.github/prompts/factory-*.prompt.md` for a selected `copilot` and keep rendering them in the legacy layout; verify with render tests for both cases and a test that `.github/prompts/opsx-*.prompt.md` files are never touched.
- [x] 3.3 Add the three skills to the shared-wording tests (routine steps, blocked-state block, help guidance) where the existing skills appear; verify with `node --test test/routine-steps-guidance.test.mjs test/guidance-block.test.mjs test/help-guidance.test.mjs`.

## 4. Tools commands and retirement

- [x] 4.1 Add `idefactory tools list` with the registry, selection, directories in use, and legacy state, read-only; verify with a test that the output matches the spec scenarios and that a directory digest is unchanged.
- [x] 4.2 Add the retire mode to the sync engine: delete only unmodified, unpinned files; keep and report edited or pinned files; remove only the marked section from an instruction file; remove directories the factory emptied; verify with tests for an unmodified copy, an edited copy (two-copies report), a pinned copy, and a `CLAUDE.md` with project text.
- [x] 4.3 Add `tools add`, `tools remove`, and `tools set` with `--dry-run` and `--json`, using the cover so a shared directory stays while a reader remains; verify with tests for add, the `grok-build` plus `copilot` then `remove copilot` case, a dry run that writes nothing, and migrating a legacy project.
- [x] 4.4 Make `upgrade` and `init` report files no longer generated without deleting them; verify with a test that a manifest entry the rendering no longer produces is left unchanged and listed.
- [x] 4.5 Add help entries for `init --tools`, `upgrade`, and the four `tools` commands without changing the global usage text; verify with `node --test test/command-help.test.mjs`.

## 5. Doctor

- [x] 5.1 Make `doctor` require only the files of the selected tools, require the core files in the neutral core, and warn on a legacy layout and on a missing tool-specific rule; verify with `test/doctor-foundations.test.mjs` cases for each, including that an unselected tool's missing file is not reported.

## 6. Grok Build naming and cloud skill

- [x] 6.1 Rename Cursor to Grok Build in templates, skills, command text, README, and help, keeping the alias, `.cursor/` paths, and the OpenSpec tool id; verify with a new test that greps generated output and shipped templates for "Cursor" and allows only those three uses.
- [x] 6.2 Reword `factory-cloud` to name the agent's own Azure DevOps MCP connection and the starting automation, leaving its operation rules intact; verify with `test/cloud-skill.test.mjs` updated to assert the old Cursor-only sentence is gone and the claim, ack, and never-merge text is still present in every copy.
- [x] 6.3 Document tool selection, the shared skill directory, retirement, and the legacy state in `README.md`; verify with `node --test test/readme-adapters.test.mjs` updated for the new text.

## 7. Integration

- [x] 7.1 Run `npm test` and `npx openspec validate selectable-ide-tools --strict`; verify both exit zero.

## Workflow follow-up

- Confirm the front matter and invocation name Copilot expects for skills against Copilot's documentation, then adjust the skill templates if needed.
- Run a Grok Build Automation and a Copilot Automation against a project installed with `--tools grok-build,copilot` and confirm each loads the skills from `.agents/skills`. This needs a provider connection and a human, so it is not a factory work item.
- Confirm which environment variables each cloud runner sets and add them to the registry `host` signals.
- Confirm Copilot's MCP configuration exposes the Azure DevOps tools under the names the plans print.
- Archive the change after the project's review requirements are satisfied.
