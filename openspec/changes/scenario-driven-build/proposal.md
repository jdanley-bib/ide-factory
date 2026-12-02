# Proposal

## Why

The factory makes a failing test the precondition for moving code. A `code` attempt cannot enter `verifying`, be handed to review, or be completed until each required test kind has a stored failing red, a red exception, or a reviewed no-red method. The work packet, run request, skills, and charters all instruct the engineer to write the failing test first. In practice the engineer's work stalls on red evidence (`red-missing`, `vacuous-red`, method reviews, waivers) rather than on whether the code solves the business requirement. Nothing in the packet, the evidence, or the review connects the tests to the requirement: the spec scenarios never reach the engineer or the reviewer, and the default acceptance criterion is "`<title>` works as specified and is covered by the verification profile checks".

The human wants the code to satisfy the business requirement, and the tests to validate exactly that, written alongside the code and not before it.

## What Changes

- **BREAKING** Red is no longer a gate anywhere. The transition into `verifying`, the review handoff, acceptance, and `complete` no longer need a failing red, a red exception, or a `no-red` method. The `red-missing` stop is no longer raised.
- The work packet, the run request, `requirements` text output, the skills, the charters, and the review command stop telling the engineer to write a failing test first or to propose a method. They say red is optional.
- The work packet gains the proposal's Why text and a Scenarios section: the requirements and scenarios from the change's delta specs, in full, with an optional `specs:` entry in a task's factory block to narrow them to named capabilities. A long section falls back to requirement and scenario names with the path.
- The engineer guidance becomes: write the code that satisfies the scenarios, add or update tests that validate them in the same attempt, run the verification checks.
- The reviewer guidance gains a duty: accept only when every required check is valid at the clean HEAD and each packet scenario is satisfied by the diff and validated by a test, or the note says why no test applies. The reviewer rejects otherwise and names the scenarios.
- The red commands and records stay and keep their behavior as optional evidence: `verify run --red`, `red reuse`, `red waive`, `red invalidate`, `red list`, `method propose|review|show`, `attempt reopen`, and the `red-confirmed` state. A method that someone proposes still needs its review before acceptance.
- A `vacuous-red` run stop no longer holds. The next run reopens its session, so an old stop does not keep blocking.

## Capabilities

### New Capabilities

- `scenario-driven-build`: red is not a precondition at any gate, the packet carries the change's spec scenarios, the engineer writes code and validating tests together, and the reviewer checks each scenario against the diff and its tests.

### Modified Capabilities

- `guided-build`: the attempt lifecycle, completion, packet, run request, review guidance, charters, resolved requirement set, and unmet-requirements report no longer include a red requirement.
- `blocked-states`: handoff refusals and live-evaluation resolution no longer involve red; `red-missing` is retained only so stored records stay readable.
- `bounded-run-sessions`: a `vacuous-red` stop clears on the next run.
- `red-method`: the default method and the covered-kind rule no longer gate; the guidance requirement is removed.
- `ide-adapters`: the verify-skill, conditional review, and human-only phrasing requirements change; the red-stop guidance order is removed.
- `cli-help`: `requirements` and attempt lifecycle help describe red as optional.
- `evidence-recovery`: completion no longer fails on a missing red, so its error no longer names `attempt reopen`.
- `transition-preflight`: the example of another gate no longer names a missing red.

## Out of scope

- Deleting the red subsystem, its commands, its records, or its specs. Existing attempts with reds, exceptions, methods, or invalidations stay readable and valid.
- A configuration switch to turn the red gate back on.
- The CLI parsing tests or checking that a test maps to a scenario. The mapping is the reviewer's judgment.
- Renaming the `factory-tdd` skill. Its content changes; its directory name does not, to avoid retiring files in every adapter.
- `infrastructure-failure` and `retry-cap` handling of explicit `--red` runs, the human gate, and verification at a clean HEAD.
- Changing how the human writes `tasks.md` or the delta specs.

## Impact

- Code: `src/lib/attempt.mjs`, `complete.mjs`, `orchestrate.mjs`, `queue.mjs`, `handoff.mjs`, `blocked-states.mjs`, `run-stop.mjs`, `requirements-command.mjs`, `command-help.mjs`, `verification-status.mjs`, `govern.mjs`, and a new reader for a change's proposal Why text and delta-spec scenarios.
- Shipped text: the factory-build, factory-tdd, factory-verify, factory-review, factory-run, factory-governance, factory-coordinator, factory-plan, factory-status, factory-openspec and factory-cloud skills, the engineer and reviewer charters, the review command, the rules for each IDE, `governance.md`, the README, and their adapter copies.
- Tests: about 53 test files mention red. Those that assert a red gate change or are removed; red command tests stay.
- Existing projects: an attempt that was blocked on a missing red moves on at the next run. An open stored `red-missing` blocked record resolves with `red-not-required`. Stored reds, exceptions, methods, and invalidations stay as they are.
