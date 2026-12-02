# Tasks

## 1. One reader for JSON input files

- [x] 1.1 Add `test/json-input-files.test.mjs` with, for each of `--result-file`, `--decisions-file`, `--snapshot`, `--threads-file`, and `verify import --file`, a case that reads a UTF-8 file with a byte-order mark and a UTF-16LE file with a byte-order mark, plus a relative-path case and a file-left-in-place case; verify the byte-order-mark cases fail on the unchanged code and the plain UTF-8 and relative-path cases pass.
- [x] 1.2 Extract the read and decode steps of `readEvidenceFile` in `src/lib/evidence-input.mjs` into a shared reader and use it for the seven flags in the `json-input-files` spec, keeping each caller's shape check and error text; verify the new tests pass and `test/evidence-file.test.mjs`, `test/evidence-input-refusals.test.mjs`, `test/transition-preflight.test.mjs`, and the existing tests for each other flag still pass unchanged.
- [x] 1.3 Update the README section on transition evidence to say that every JSON file flag accepts UTF-8, a UTF-8 byte-order mark, and UTF-16LE with a byte-order mark, and list the flags; verify with a README assertion in the new test file that the section names each flag.

## 2. `setup --argv-file`

- [ ] 2.1 Add failing tests in `test/setup-argv-file.test.mjs` for a file stored verbatim, a UTF-16LE file, a missing, empty, non-JSON, non-array, and bad-element file each refused with nothing written, the file left in place, `--argv-file` combined with `--argv` or `--argv-json` refused, `--argv-file` before any `--map` refused, the bare-argv hint naming `--argv-file`, and an unparseable `--argv-json` naming `--argv-file` while keeping the value; verify each fails on the unchanged code.
- [ ] 2.2 Accept `--argv-file` in `mapsFromSequence` and the setup flag parsing, reuse the array validation of `--argv-json` and the shared reader, and add the file form to the structured hint and the unparseable-JSON message; verify the 2.1 tests pass and `test/setup.test.mjs` and the guided-setup tests still pass.
- [ ] 2.3 Add `--argv-file` to the `setup` help flags, replace the inline `--argv-json` example with an `--argv-file` example, show the file content with `--filter` and a quoted expression containing `|` in the notes, mark `--argv-json` as discouraged, and update the setup section of the README; verify `help setup` and `help setup --json` show them and `test/command-help.test.mjs` passes, including its check that every documented flag is accepted.

## 3. Teach the file form

- [ ] 3.1 Add `test/generated-json-commands.test.mjs` that renders the help examples of every command, a work packet, a plan with a bound result, every blocked-state option command, and the setup hint, and asserts that none passes a value to `--evidence`, `--result`, or `--argv-json`; verify it fails on the unchanged code and names the offending text.
- [ ] 3.2 Replace the `attempt transition` inline example, change the work packet line in `src/lib/queue.mjs` to name only `--evidence-file`, change the acknowledgement line in `src/lib/mcp-plan.mjs` to `--result-file <file>` with a line saying what the file holds, and mark `--evidence` and `--result` as discouraged and name the file flag in the help of `attempt transition`, `attempt preflight`, and `mcp ack`; verify the 3.1 test passes and update the tests that pinned the old text.
- [ ] 3.3 Update the README, `templates/skills/factory-setup/SKILL.md`, and `templates/skills/factory-cloud/SKILL.md` to the file form, copy the skills to the adapter paths with `idefactory upgrade`, and run `node scripts/build-adapter-history.mjs`; verify with `node --test test/adapter-history.test.mjs test/adapter-ownership.test.mjs test/adapters-render.test.mjs test/readme-adapters.test.mjs test/guidance-block.test.mjs` and a grep that no shipped template passes inline JSON.

## 4. Verify

- [ ] 4.1 Run `npm test`, `npm run secretlint`, and `npx openspec validate prefer-json-file-inputs --strict`, and confirm all three pass; verify by their exit codes.
