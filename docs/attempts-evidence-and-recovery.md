# Attempts, evidence, and recovery

How an attempt moves through its states, what evidence each transition takes, and how refused or broken work recovers. For the day-to-day commands, see [Commands](commands.md); for the gates that judgments feed, see [Gates, tiers, and done](gates-tiers-and-done.md).

## Blocked states

Every non-zero CLI outcome names a failure or handoff code, actor, retry class (`safe`, `only-after-change`, or `never`), and a `Next:` line; `--json` emits one object with a `blocked` report. Exit codes are unchanged (`run` exit `2` is an IDE role handoff). Recovery options carry authority `agent`, `independent` (non-implementer identity), or `human`; see `.factory/stop-rules.md` (the canonical `## Blocked states and authority` reference) and `idefactory help failures`. A report with no supported recovery requires a person to decide — do not blindly retry unexpected failures.

Per-item blocked reports live in `.factory/blocked/<change>--<task>.json` (informational only). Non-zero outcomes in initialized projects append one sanitized `command.error` event (command and code only, no secrets or paths). Successful read-only commands write nothing.

## Autonomy report

- `idefactory autonomy report [--change <name>] [--since <iso>] [--json]` (read-only) summarizes human interventions (`policy-decision`, `failure`, `redundant`), `decisions`, autonomous recoveries, and `routineClean`.
- `idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]` (read-only) reports flow durations, quality/rejection rates, verification wall time, friction counts (including historical `unclassified` failures), and run costs.
- Clean rejections below the cap (4 rejected attempts per work item) automatically open the next attempt with findings listed in its packet.
- `HALT` in the project root stops mutating commands until `idefactory resume`.
- `idefactory run` persists a session (`--new-run` opens a new session after budget stops or `retry-cap`, bounded by `run.maxNewRunsPerDay`; `paused` wall-clock checkpoints resume without `--new-run` or via `--resume`; idle sessions past `run.idleAbandonAfterMs` auto-abandon and continue from checkpoint). Mutating commands acquire a single writer lease at `orchestration/writer.lease`.

A lockout is an immutable record written automatically for `retry-cap`, `identity-conflict`, or `untrusted-evidence`, or manually via `idefactory lockout create --agent <id> --reviewer <id> --reason "what failed"`. Resolve with `idefactory lockout resolve <id> --resolver <id> --reason "what changed"`: the resolver is any identity other than the locked agent, must be a verified principal under governance policy version 2, and the factory does not verify that the resolver is a person.

## Reflection and sharing

`idefactory reflect run` runs seven factory-mechanism detectors and writes deterministic, sanitized findings to `.factory/reflections/<fingerprint>.json` (no change names, paths, or check output). `idefactory reflect submit` files or comments on GitHub issues in `jdanley-bib/ide-factory` only in local sessions when `reflection.share` is `on` (`idefactory reflect share on|off|status`, `--share-reflections`, `--no-share-reflections`, or `IDEFACTORY_REFLECTION_SHARE=0`). `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` checks consent (`sharing-off`, `sharing-undecided`, `target-not-allowed`). Cloud runs commit `reflect run` findings and never run `reflect submit`.

## Advisory checks

`sync-tasks` records inferred `checks`, `verificationProfile`, and `securityProfile` per item. Inferred check kinds with no registered command are advisory (listed separately in packets, `idefactory requirements`, `idefactory checks preview`, and `idefactory doctor`) and never block; explicit `factory:` checks/profiles or registered kinds are required. Register a kind with `idefactory checks add <kind> --argv <part>...` (`--argv-file` / `--argv-json` supported; shell strings refused).

## Reusing passing checks

Passing `verify run` records remain valid across commits touching only factory run-state paths; any product or `.factory/checks.json` change makes them stale. `idefactory requirements <change> <task> [--json]` prints the resolved requirement set, and `idefactory verify status <attemptId> [--json]` reports each check as `valid`, `stale`, `missing`, `failed`, or `untrusted` (legacy records report `re-run verify`). Signed evidence produced elsewhere enters the same record store with `idefactory verify import <attemptId> --file <path>`.

## Transition evidence

Routine transitions use zero-JSON intent commands (`idefactory attempt begin`, `attempt ready`, `attempt handoff`, `attempt accept`, `attempt reject`), where `attempt ready` gathers `baseRev` and `changedFiles` from git automatically.

For structured `findings` or custom payloads, `idefactory attempt transition <attemptId> <state>` takes only one of `--evidence-file <path>` (preferred; keep outside the project such as the OS temp directory and remove afterward, e.g. `Remove-Item` on PowerShell) or `--evidence <json>` (discouraged inline JSON). Accepted evidence keys are `reviewerId`, `implementerId`, `securityReviewerId`, `verdict`, `outcome`, `proportionality`, `notes` (top-level `"notes"`, not nested under `review`), `findings`, `changedFiles`, `baseRev`, `sessionId`, and `modelProfile`; any other key is refused as an `unsupported evidence key`. See `idefactory help attempt transition`.

Every flag that names a JSON file reads it the same way (`--evidence-file`, `--result-file`, `--argv-file`, `--decisions-file`, `--snapshot`, `--threads-file`, `--file`): UTF-8, UTF-8 with BOM, or UTF-16LE with a byte-order mark (PowerShell 5.1 default), relative to cwd, never modified or deleted. Inline `--evidence`, `--result`, and `--argv-json` remain supported as fallbacks.

### Recovering from a refused transition

Refused evidence input stops with code `invalid-evidence-input` and retry class `safe` before mutating the attempt. Run `idefactory attempt preflight <attemptId> <state> [--evidence-file <path>] [--json]` to validate without writing or taking a lease (also the route for legacy `unclassified` stops). Repeating a refused transition with a corrected file is never an approval.

## Repairing attempt pointers and recording recovery

When a work item points at the wrong attempt, `idefactory attempt repoint <change> <taskId> --attempt <id>` previews pointing it at a different attempt of the same item, and applying the previewed plan (`--apply --plan-digest <digest> --decided-by <id> --reason "text"`) changes only the pointer and its history — no attempt file or evidence is edited, and a decider for an attempt with evidence must differ from its implementer. When a run session tries a rung of the self-recovery ladder during a stall, `idefactory attempt recover <attemptId> --rung <rungId>` records the tried rung on the session without modifying attempt evidence. See `idefactory help attempt repoint` and `idefactory help attempt recover`.

## Scenarios and validating tests

No attempt requires a failing test, red record, or `no-red` method. Work packets include the change's `## Why` and delta spec scenarios (narrowable via `specs:` in the task's `factory:` block). The engineer writes scenario-satisfying code and validating tests together; the reviewer verifies each scenario against the diff, tests, and valid clean-HEAD checks. Red (`idefactory verify run --check <kind> --red`) is optional evidence.

## Red method

Optional `no-red` methods use `idefactory method propose <attemptId> --choice no-red --reason <class> ...` (`docs-or-text`, `configuration`, `behavior-preserving`, `mechanical`, `exploratory`, `already-satisfied`) and require a distinct `idefactory method review` `ACCEPT` before completion. See `idefactory help method`.

## Reconciling a changed task list

`sync-tasks` fails closed on structural task edits. Preview with `idefactory sync-tasks <change> --plan [--json]` and apply explicit decisions via `idefactory sync-tasks <change> --apply --decisions-file <path> --plan-digest <digest> --decided-by <id>` (`keep`, `renumber`, `defer`, `resume`, `drop`, `split`, `merge`, `move`, `adopt-classification`, `keep-classification`). See `idefactory help sync-tasks`.

## Red exceptions

Red is optional; withdraw a non-genuine red with `idefactory red invalidate`. A post-implementation red is not test-first evidence (pass `--invalid-red` only to record a non-genuine red intentionally). Only when a stored record needs an exception, use `idefactory red reuse` or `idefactory red waive` under a non-implementer identity (`independent` gates). Waiving a red before the system is stuck is discouraged. Pass `--acknowledge-not-stuck` only after the human acknowledges it. A waiver does not replace passing verification, independent review, or lockouts.

## Reopening an accepted attempt

`idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` returns an `accepted` attempt to `awaiting-review` (distinct identity, policy v2 verified principal, max twice, never after finalization starts) while preserving prior review history and append-only red history (`idefactory red list <attemptId>`). See `idefactory help attempt reopen`.

## Abandoning a live attempt

`idefactory attempt abandon <attemptId> --by <id> --reason "text"` concludes a live attempt without a verdict using an identity other than the implementer (`independent` authority; policy v2 verified principal), keeps all evidence, and refuses under lockout, `HALT`, or retry cap.
