---
name: factory-verify
description: >
  Run the verification profile checks before claiming a factory work item is done.
  Use when factory-build is finishing and no verification-before-completion skill is installed.
---

# Factory verify

<!-- idefactory:owned -->

The IDE session model does the work.

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help verify run` lists the check flags. Add `--json` for structured output. Do not read the CLI source to learn usage.

1. Read the resolved requirement set with `idefactory requirements <change> <task>`, or the packet's `Required checks` line. It holds the item's `checks` and the `verificationProfile`'s checks together. Only these required checks gate review and completion. Kinds listed as advisory were inferred from the task text and have no registered command; do not run or invent a command for them, and mention them in your note when they matter. A required kind with no registered command is a requirement problem: report it, do not work around it.
2. Run `idefactory verify status <attemptId>`. A check that is `valid` is reused: its passing record still holds because only factory run-state changed since. Do not re-run it. Reliance does not replace review: still review the change independently, and run a focused check yourself when the change warrants it.
3. Map each remaining check (`stale`, `missing`, `failed`, `untrusted`, or whose reason says `re-run verify`) to a project command (unit, build, playwright, docs, etc.).
4. Run each command in the project. Do not describe a run you did not start.
5. Read the exit code and the failing lines. A skipped check is not a pass.
6. Record the passing run with `idefactory verify run <attemptId> --check <kind>`. Red is optional: a `verify run ... --red` is recorded only when a failing test helps, and no check needs one.
7. Do not put a verification result on an attempt transition. The verification command writes the record.
8. Stop when the command names `infrastructure-failure`. A `vacuous-red` result from an optional red run means the behavior already exists; continue without a method or an exception.
9. Claim ready for review only when required checks passed and each scenario in the packet's Scenarios section is delivered and validated by a test.
10. If a stored red is not genuine, withdraw it with `idefactory red invalidate`. Only when a stored record needs an exception, use `idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind> --note "reason" --approver <human>` or `idefactory red waive <targetAttemptId> --kind <kind> --note "reason" --approver <human>`. Waiving a red before the system is stuck is discouraged. Warn the human, and pass `--acknowledge-not-stuck` only after the human acknowledges the warning. Do not describe either as a red that ran. A red recorded after implementation is not test-first evidence; a human can invalidate it with `--invalid-red "reason"` on `idefactory red waive`, which does not replace passing verification, independent review, or lockouts. Reds are append-only: every `--red` for a kind is kept, the latest is the current red, and `idefactory red list <attemptId> [--json]` prints all of them with their digests.
11. If an `accepted` attempt needs a reviewed amendment for a named kind, use `idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` (an identity other than the implementer; at most twice; the earlier verdict goes to the review history and a reviewer must accept again). It is not a substitute for review.

A red that is not genuine, because it was recorded after implementation or failed on a fixture error, is withdrawn with `idefactory red invalidate` (see `factory-build`). The withdrawal grants nothing, and a waiver does not replace passing verification, distinct review, or lockouts.
