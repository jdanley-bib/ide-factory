---
name: factory-build
description: >
  Implement one factory work item so its code satisfies the packet's scenarios,
  with validating tests, and hand it to a different role for review. Use when the
  user says /factory-build, implement the next task, or asks the engineer to build
  an OpenSpec task. The IDE session model does the work.
---

# Factory build

Implement exactly one work item.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. Add `--json` for structured output (e.g. `idefactory help attempt` and `idefactory help attempt transition`). Do not read the CLI source to learn usage.

## Scope

1. Run `idefactory next` or use the work item the human named.
2. Start or resume an attempt: `idefactory attempt start <change> <id>`. A second start returns an empty live attempt unchanged; if it already holds evidence, start refuses with `attempt-active` — continue it with `idefactory next --change <change>`. Use `idefactory attempt repoint` only with a distinct identity when a pointer is wrong.
3. Read only the implementing role's charter and history named in the packet, plus the OpenSpec proposal, design, and delta spec.
4. If `HALT` exists, stop.

## Method

- **Prefer common tools** (e.g. `npm create vite@latest`, framework CLIs) over hand-rolled toolchains unless the OpenSpec design requires it.
- **Satisfy the scenarios with validating tests.** Write the code that satisfies each scenario in the packet's Why and Scenarios sections and add or update validating tests in the same attempt (see `factory-tdd`). No failing test is required before production code. Run `idefactory requirements <change> <task>` for resolved checks and problems; `Advisory checks` are inferred and not enforced (a human promotes one in the task's `factory:` block).
- Advance attempts with zero-JSON intent commands (one transition per verb):
  - `idefactory attempt begin <attemptId> --by <implementerId>` (`assigned` → `implementing`)
  - `idefactory attempt ready <attemptId>` (`implementing` → `verifying`; collects `baseRev` and `changedFiles` from git)
  - `idefactory attempt handoff <attemptId>` (`verifying` → `security-checking` or `awaiting-review`)
- Address every note and finding in Prior rejections before asking for review again.
- Follow `factory-verify` before handoff. Run `idefactory verify status <attemptId>` first: a `valid` check is reused and not re-run; re-run only `stale`, `missing`, `failed`, `untrusted`, or `re-run verify` checks with `idefactory verify run`. Never put a check result on a transition. Stop on `infrastructure-failure`; continue on `vacuous-red`.
- If a check fails, follow `systematic-debugging` when installed, otherwise `factory-debug`.

## Optional red evidence and exceptions

Red is optional evidence (`idefactory verify run <attemptId> --check <kind> --red`); no transition, handoff, acceptance, or completion requires it. A `vacuous-red` result from an optional red run means the behavior already exists and work continues. Withdraw a non-genuine red with `idefactory red invalidate <attemptId> --kind <kind> --class post-implementation|wrong-failure --note "reason" --by <id>` (max two per kind; grants nothing). A post-implementation red is not test-first evidence; pass `--invalid-red` only when intentionally recording a non-genuine red. Optional `no-red` methods use `idefactory method propose` (reason classes: `docs-or-text`, `config-or-wiring`, `refactor`, `mechanical-migration`, `already-satisfied`, `external-dependency`; must be accepted by the reviewer before completion).

Only when a red exception is needed for a stored record, run one under a non-implementer identity after human authorization:
- `idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind> --note "reason" --approver <human>` (on a clean HEAD after a passing `verify run`).
- `idefactory red waive <targetAttemptId> --kind <kind> --note "reason" --approver <human>` — Waiving a red before the system is stuck is discouraged. Warn the human first and pass `--acknowledge-not-stuck` only after the human acknowledges it. A waiver does not replace passing verification, independent review, or lockouts.

## Review

Review is a different role: spawn a reviewer subagent with only the reviewer charter. The reviewer checks each scenario in the packet's Scenarios section against the diff and its validating tests, accepts only when every required check is `valid` in `idefactory verify status <attemptId>` (a passing CLI record at the current clean HEAD) and every scenario is satisfied and validated (or a docs/config note explains why no test applies), and rejects otherwise naming unmet scenarios. A missing red is not a reason to reject. Valid verification records are relied on and not re-run; still review the change independently and run a focused check when warranted, asking for `idefactory verify run` only for `stale`, `missing`, `failed`, `untrusted`, or `re-run verify` checks.

Record verdicts without JSON using a distinct reviewer identity:
- `idefactory attempt accept <attemptId> --by <reviewerId> [--note "text"]`
- `idefactory attempt reject <attemptId> --by <reviewerId> --note "text"`

When invoking `idefactory attempt transition <attemptId> <state>` directly (for example to attach structured `findings`), pass `--evidence-file <path>` pointing to a JSON object file in the operating system temporary directory, not inside the project, and remove that file after the command whether it succeeds or fails. `--evidence` takes inline JSON (which PowerShell 5.1 can mangle); `--evidence-file` takes only a file path; give only one of the two. Run `idefactory attempt preflight <attemptId> <state> --evidence-file <path>` to validate without mutating.

## Finish

```bash
idefactory complete <change> <id> --attempt <attemptId>
```

Do not hand-edit backlog status; `complete` marks the item done and checks the OpenSpec checkbox. Ask the scribe only if `complete` cannot update histories (never truncate).

The IDE session model does the work. Before any publish, deploy, spend, or account step, run `idefactory authorize --change <name> --action <action> --target <name>`: continue on `authorized: true`, stop and report `reason` and the `approve` command on `false`.

See `.factory/stop-rules.md` for blocked-state reports, retry classes, human gates, and Standing decisions (do not ask for a decision already listed under Standing decisions).
