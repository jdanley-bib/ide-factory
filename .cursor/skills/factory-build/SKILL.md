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

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help attempt transition` lists the attempt states, the allowed transitions, the evidence keys, and what each state needs. Add `--json` for structured output. Do not read the CLI source to learn usage.

## Scope

1. Run `idefactory next` or use the work item the human named.
2. Start or resume an attempt: `idefactory attempt start <change> <id>` when needed. A second start returns the live attempt unchanged when it has no evidence. When the live attempt already has reds, verification, a method, an exception, or a review, the start is refused with `attempt-active`: continue that attempt with `idefactory next --change <change>`, and do not start another. If the work item points at the wrong attempt, `idefactory attempt repoint <change> <id> --attempt <attemptId>` prints a preview with a plan digest. Apply it only with `--apply --plan-digest <digest> --decided-by <id> --reason "text"`, using an identity other than the implementer of the attempt it displaces. Repoint never edits an attempt's evidence.
3. Read only the implementing role's charter and history. The packet names the path. Do not read other charters.
4. Read the OpenSpec proposal, design, and the delta spec that covers the task.
5. If `HALT` exists, stop.

## Method

**Prefer common tools.** If the work creates or scaffolds an app, use the ecosystem standard generator before inventing files by hand. Examples: `npm create vite@latest` for a Vite/React SPA, framework CLIs, official templates. Only hand-roll a toolchain when the OpenSpec design requires it.

**Write the code that satisfies the scenarios.** The work packet's Why and Scenarios sections name the business behavior this change must deliver. Write the code that satisfies each scenario, and add or update validating tests for those scenarios in the same attempt, as `factory-tdd` describes. The tests exist to validate the scenarios; they are not written first, and no failing test is required before production code. Run `idefactory requirements <change> <task>` to print the resolved checks, each check's source, and any problem that would stop the attempt from starting. Checks the packet lists as `Advisory checks` were inferred from the task text and have no registered command: they are not enforced, and you do not need to run them. A human promotes one by listing it in the task's `factory:` block. A requirement problem names the `idefactory checks add <kind> --argv <part>...` command that registers the kind; a person decides what that command is.

Do not put a verification result on an attempt transition. Stop when the command names `infrastructure-failure`. A `vacuous-red` result from an optional red run means the behavior already exists, and work continues without a method or an exception.

Read the packet's Prior rejections section and address every note before asking for review again.

Run verification profile checks before claiming done. Follow `factory-verify`. Run `idefactory verify status <attemptId>` first: a `valid` check is reused and is not re-run.

If the command fails, follow `systematic-debugging` when that skill is installed, otherwise `factory-debug`.

## Optional red evidence

Red is optional evidence. Record one only when a test that fails for the missing behavior helps you: `idefactory verify run <attemptId> --check <kind> --red`, after the test is written and before the code. No transition, handoff, acceptance, or completion needs a red. A red recorded after the implementation was written is not test-first evidence, and the CLI cannot detect it. Warn the human. An agent withdraws it with `idefactory red invalidate <attemptId> --kind <kind> --class post-implementation --note "reason" --by <id>` (or `--class wrong-failure` when the test failed on a fixture or unrelated fault). Withdrawing grants nothing and needs no replacement. A human can instead accept the red with `idefactory red waive <targetAttemptId> --kind <kind> --note "reason" --approver <human> --invalid-red "reason" --acknowledge-not-stuck`. The waiver command refuses unless a failing CLI red is stored for that kind, and the invalidated red then does not satisfy red. A waiver does not replace passing verification, independent review, or lockouts. Reds are append-only: every `--red` for a kind is kept, the latest is the current red, and `idefactory red list <attemptId> [--json]` prints all of them with their digests. A kind allows at most two withdrawals; after that, a human waiver is the exit.

A `no-red` method is optional too. Record one with `idefactory method propose <attemptId> --choice no-red --reason <class> ...` only when it fits the work. The class is one of `docs-or-text`, `configuration`, `behavior-preserving`, `mechanical`, `exploratory`, or `already-satisfied`; a reviewer rejects a class that does not fit the diff, and an `accepted` attempt cannot complete until the reviewer accepts the method.

## Red exceptions

Only when a red is needed for a stored record, such as a red exception that a rejected earlier attempt left behind, use one of these, each under an identity other than the implementer's (see Blocked states and authority). Run either only after a human authorizes it:

- `idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind> --note "reason" --approver <human>` reuses the genuine red of a rejected earlier attempt for the same task. Run it on a clean HEAD after a passing `verify run` on that HEAD.
- `idefactory red waive <targetAttemptId> --kind <kind> --note "reason" --approver <human>` waives the red. Waiving a red before the system is stuck is discouraged. Warn the human, recommend reuse or waiting until the system is stuck, and pass `--acknowledge-not-stuck` only after the human acknowledges the warning and chooses to proceed.

Neither command claims a red ran. The record names the approver and reason, and the reviewer sees it. Clean-revision verification, independent review, and lockouts still apply.

If an `accepted` attempt needs a reviewed amendment for a named kind, `idefactory attempt reopen <attemptId> --kind <kind> --for method|exception --by <id> --reason "text"` with an identity other than the implementer moves it back to `awaiting-review` for those kinds, at most twice and never once finalization has started. The earlier verdict moves to the review history and does not count, and every stored red, verification, and exception record is unchanged. A reviewer must then accept it again. Reopen is not a substitute for review or any other gate.

## Review

Review is a different role: the reviewer. The implementer does not approve their own work.

Spawn a reviewer subagent with only the reviewer charter. The reviewer checks each scenario in the packet's Scenarios section against the diff and its validating tests. The reviewer accepts only when every required verification check is `valid` in `idefactory verify status <attemptId>` (a passing CLI record that still holds at the current clean HEAD, where only factory run-state has changed since) and each scenario is satisfied by the diff and validated by a test. A scenario that concerns documentation or configuration that no test can validate is accepted only when the reviewer's note says why no test applies. The reviewer rejects otherwise, naming the unmet or unvalidated scenarios. A recorded red is not required, and a missing red is not a reason to reject. When the attempt has a stored `no-red` method, the reviewer records `idefactory method review <attemptId> --verdict ACCEPT|REJECT --reviewer <id> --note "text"`, and rejects a method whose reason class does not fit the diff, because the attempt cannot be accepted without an `ACCEPT`. The reviewer relies on `valid` checks and asks for `idefactory verify run` only for a check that is `stale`, `missing`, `failed`, or `untrusted`, or whose reason says `re-run verify`. Reliance does not replace review: still review the change independently, and run a focused check yourself when the change warrants it. Rejection uses `idefactory lockout`.

Transition the attempt to accepted or rejected with distinct implementerId and reviewerId.

Record transition evidence with `--evidence-file <path>`: write the JSON object to a file in the operating system temporary directory, not inside the project, run `idefactory attempt transition <attemptId> <state> --evidence-file <path>`, and remove that file after the command whether it succeeds or fails. `idefactory attempt preflight <attemptId> <state> --evidence-file <path>` runs the same checks and changes nothing; use it to check the evidence first, and after an `invalid-evidence-input` stop. An untracked file inside the project makes the worktree dirty and blocks verification and completion. `--evidence-file` takes only a path. `--evidence` takes inline JSON, which Windows PowerShell 5.1 can mangle. Give only one of the two.

## Finish

```bash
idefactory complete <change> <id> --attempt <attemptId>
```

Do not hand-edit backlog status. `complete` marks the work item done and checks the OpenSpec checkbox when gates pass.

Ask the scribe only if complete cannot update histories. Do not truncate older notes.

The IDE session model does the work. Do not publish, deploy, or spend.

Before any step that publishes, deploys, spends, or opens an account, run `idefactory authorize --change <name> --action <action> --target <name>`. Continue when it reports `authorized: true`. Stop and report the `reason` and the `approve` command it prints when it reports false.

## Blocked states

`run`, `next`, `complete`, `attempt transition`, and `sync-tasks` accept `--json`. When one stops without finishing its step it prints a blocked-state report: `invariant` (a `code` and a message), `actor` (`human`, `independent-agent`, `implementing-agent`, or `tooling`), `recovery.options` (each with `supported`, a `command` when supported, `actor`, `requires`, and `resolves`), and `retry` (`safe`, `only-after-change`, or `never`). Exit codes do not change. Branch on the report:

- When an option with `resolves: true` is `supported` and its actor is an agent role, take it.
- When the actor is `human`, ask only when the option needs authority, and quote the report. Do not ask for a decision listed under Standing decisions in the packet or request.
- When `retry` is `never`, stop and do not retry. When it is `only-after-change`, retry only after something recorded has changed. When it is `safe`, retry the same command.
- When `recovery.supported` is false, say that no supported recovery exists, name the human as the actor, and stop.

Standing decisions in a packet are approvals, standing authorizations, red exceptions, methods, and reconciliation decisions still valid for the item. Listing one grants no authority.
