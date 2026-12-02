# Proposal

## Why

Windows PowerShell 5.1 strips the quotation marks from JSON passed as a native command argument, and an npm global install adds a `.cmd` shim that may keep the same problem in newer PowerShell versions. Four flags still take inline JSON on the command line. The CLI's own help example, work packet, MCP plan text, `setup` example, and README still teach that form, so agents keep writing it. A file reference avoids the quoting problem, but five of the file readers cannot read what Windows PowerShell 5.1 writes, so the file form fails on the platform this change is about.

## What Changes

- Add `setup --argv-file <path>`, a file that holds the JSON array `--argv-json` takes. `--argv-json` was the only inline JSON flag with no file form.
- Read every JSON input file the same way: UTF-8, a UTF-8 byte-order mark, and UTF-16LE with a byte-order mark. Only `--evidence-file` did this. The readers behind `--result-file`, `--decisions-file`, `--snapshot`, `--threads-file`, and `verify import --file` use a plain parse and fail on a BOM.
- Make the file form the one the CLI teaches. Help examples, the work packet, the MCP plan's ack hint, `setup` hints and errors, the README, and the factory-setup and factory-cloud skills name the file flag and no longer show an inline JSON command.
- Describe `--evidence`, `--result`, and `--argv-json` as discouraged in help, and name the file flag beside each.
- An unparseable inline `--argv-json` fails with a message that names `--argv-file`.
- Add a conformance check that no text the CLI generates for an agent to run, and no help example, passes inline JSON.
- Inline flags keep working exactly as before. Nothing is removed and no exit code changes.

## Capabilities

### New Capabilities
- `json-input-files`: how a command reads a JSON file named by a flag, so a file written by Windows PowerShell 5.1 works for every such flag, and that the inline JSON flags are unchanged.

### Modified Capabilities
- `guided-setup`: `setup` accepts the argv for a `--map` from a file, and an unparseable inline `--argv-json` points at it.
- `cli-help`: the setup help documents the file form and shows it in place of the inline example; help marks inline JSON flags as discouraged; no help example and no generated command text passes inline JSON.

## Out of scope

- Removing or refusing inline JSON, on any platform. Making files the only form is a breaking change that needs a Windows reproduction first.
- Platform detection or a Windows-only warning.
- Flat flags that replace JSON (for example `--reviewer-id`, `--verdict`, or `--work-item-id`) and an `--evidence-stdin` option.
- Free-text flags such as `--note` and `--reason`, which break the same way when the text holds a double quote.
- Applying the evidence file's in-worktree refusal to other files.
- The requirements of the unarchived `mcp-transport` capability. This change touches the text `mcp ack` prints, not what `mcp ack` requires.

## Impact

- Code: `src/lib/evidence-input.mjs` (the decode and read steps move to a shared reader), `src/lib/setup.mjs`, `src/lib/run.mjs` (`mcp ack`, `reconcile`, `board claim`, `pr capture`, `verify import`), `src/lib/mcp-plan.mjs`, `src/lib/queue.mjs`, `src/lib/command-help.mjs`, `src/lib/reconcile.mjs`, `src/lib/board.mjs`, `src/lib/pull-request.mjs`, and `src/lib/verification-evidence.mjs`.
- Docs and guidance: the README, `templates/skills/factory-setup`, `templates/skills/factory-cloud`, the adapter copies, and `templates/adapter-history.json`.
- Tests: new reader and `--argv-file` tests, plus a generated-text conformance test. Existing tests that pass inline JSON stay as they are.
- No new dependency, no data migration, and no change to stored files.
