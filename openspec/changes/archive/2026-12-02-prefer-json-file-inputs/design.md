# Design

## Context

See proposal.md for the motivation. The current state:

- Four flags take inline JSON: `attempt transition --evidence`, `attempt preflight --evidence`, `mcp ack --result`, and `setup --argv-json`. The first three have a file flag. `--argv-json` does not.
- `--evidence-file` has its own reader in `src/lib/evidence-input.mjs`: UTF-8, a UTF-8 byte-order mark, UTF-16LE with a byte-order mark, and a refusal of a file inside the worktree. `--result-file`, `--decisions-file`, `--snapshot`, `--threads-file`, and `verify import --file` each call `JSON.parse(fs.readFileSync(file, 'utf8'))`, and `JSON.parse` throws on a leading byte-order mark.
- `verify import` checks a signature over the canonical form of the parsed attestation, not over the file bytes.
- Teaching text is spread over `command-help.mjs` (the `attempt transition` example uses `--evidence "{\"reviewerId\":...}"`, and the `setup` example uses `--argv-json '[...]'`), `queue.mjs` (the work packet offers `--evidence <json> inline`), `mcp-plan.mjs` (the ack line prints `--result '{"workItemId": <id>}'`), `setup.mjs` (the structured hint), the README, and the `factory-setup` and `factory-cloud` skills.
- `mcp ack` is specified only in the unarchived `mcp-transport` capability, so this change does not edit it.

## Goals / Non-Goals

**Goals:**
- Every JSON input has a file form that works for a file written by Windows PowerShell 5.1.
- Everything the CLI prints for an agent to run uses the file form.
- A test fails when a generated command or help example passes inline JSON again.

**Non-Goals:**
- Refusing, warning about, or removing inline JSON.
- A new way to write the file, such as a stdin option or a helper command.
- A change to what any command validates or stores.

## Decisions

**1. One reader for every JSON input file.** Extract the read and decode steps of `readEvidenceFile` into a shared function that takes a resolved path and returns parsed JSON, and use it for the seven flags. Each caller keeps its own shape check and its own error text. The evidence reader keeps the in-worktree refusal and its messages, which classified tests pin. Alternative: copy the BOM handling into each reader. Rejected, because the five readers drifted from the evidence reader once already.

**2. `--argv-file` takes the same array as `--argv-json`.** It reuses the array validation, so the stored argv, its exactness, and the preview are unchanged. It is a third, exclusive source for one `--map`. Alternative: a whole-setup file (governance, maps, verifier). Rejected, because it is a larger surface and the problem is one argument.

**3. The in-worktree refusal stays with `--evidence-file`.** That refusal exists because an untracked file makes the worktree dirty and invalidates recorded check evidence. `setup` and `mcp ack` do not bind check evidence, so the refusal does not apply to them. Guidance still tells the agent to write the file outside the project. See Open Questions.

**4. The `mcp ack` hint prints `--result-file`.** The plan text becomes `idefactory mcp ack <id> --result-file <file>` followed by a line that says the file holds `{"workItemId": <id>}`. This costs one temporary file for one integer. Alternative: a `--work-item-id` flag. Rejected here, because it adds a second way to supply the same value and belongs with the flat-flag idea that the proposal leaves out.

**5. Inline flags stay, marked discouraged.** The flag descriptions say so and name the file flag. Usage lines still list them, because the command accepts them and a help conformance test checks that. Only examples and generated commands lose the inline form.

**6. One conformance test for generated text.** A test renders the help examples of every command, a work packet, a plan with a bound result, every blocked-state option command, and the `setup` hint, and asserts that none passes a value to `--evidence`, `--result`, or `--argv-json`. Alternative: assert each string where it is built. Rejected, because a new string would not be covered.

**7. An unparseable `--argv-json` names `--argv-file`.** The message keeps the value it was given, as the spec requires, and adds the file form. `--evidence` already does this. The `--result` message is left as it is.

## Risks / Trade-offs

- [The file form needs a temporary file, which an IDE may ask permission to write and which has to be removed] → Guidance already tells the agent where to write it. Flat flags that avoid the file are noted in the proposal as a separate idea.
- [Stripping a byte-order mark could change what a reader accepts] → Only a file that failed before now parses. A file without a mark, or already accepted, reads the same. `verify import` signs the parsed object, so the mark cannot change what is verified.
- [A conformance test that scans generated text can be brittle] → It checks one pattern: a value passed to the three inline flags. It does not compare wording.
- [The Windows behaviour behind the problem has not been reproduced here] → The README states what is known (PowerShell 5.1 removes the quotation marks) and does not claim the `.cmd` shim behaviour until someone confirms it.

## Migration Plan

No data migration. Installed adapters in other projects pick up the new guidance through `idefactory upgrade`; until then they keep working, because the inline flags are unchanged. Rollback is a revert.

## Open Questions

- Should `setup --argv-file` refuse a file inside the project, as `--evidence-file` does? Default: no, because `setup` binds no check evidence. Answering yes would add one refusal and one message and would not change the specs.
