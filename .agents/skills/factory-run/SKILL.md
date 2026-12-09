---
name: factory-run
description: >
  Bounded multi-task factory orchestration. Use when the user says /factory-run,
  run the factory until a gate, or asks the squad to carry an OpenSpec change
  through multiple work items. Human-started only. The IDE session model does the work.
---

# Factory run

Human-started bounded orchestration for one OpenSpec change.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help run` lists the run flags, and `idefactory help attempt transition` lists the attempt states and evidence keys. Add `--json` for structured output. Do not read the CLI source to learn usage.

## Loop

1. If `HALT` exists, stop.
2. Run:

```bash
idefactory run --change <name> --until human-gate
```

Each iteration resumes the persisted run session for the change. Do not reset budgets from this loop.

`run` stops with `blocked` before it starts an attempt when the item's requirement set has a problem: an undefined profile, a required check kind with no registry argv, an unsatisfiable human gate, or a missing dependency. The stop text names the file that fixes it; `idefactory requirements <change> <task>` prints the same set.

Optional: `--max-tasks N`, `--max-agent-steps N`, and other run flags the human configured.

3. Interpret the exit code:
   - `0` — stopped cleanly (all done, human-gate, or a persisted stop such as `max-agent-steps`, `max-tasks`, `paused`, `max-failures`, `unchanged-state`, `vacuous-red`, `infrastructure-failure`, `baseline`, or `retry-cap`). Summarize and stop. After `vacuous-red`, invoke `run` again; the session reopens on the next run because a red is optional. After `paused` (the wall-clock budget), invoke `run` again, now or in a later chat; the same session continues with a fresh wall-clock window. Do not continue after `retry-cap`.
   - `1` — error (lockout, blocked deps, rejection, invalid session or budget). Report and stop.
   - `2` — needs an agent step. Read the orchestration request JSON.

4. For exit `2`:
   - Spawn **one** IDE subagent for the request role (Grok Build Task tool when available).
   - Prompt contains only that role's charter, history, the request, and named OpenSpec files.
   - Use `modelProfile` as a host hint when supported; never call a model HTTP API.
   - After the subagent returns, record evidence with `idefactory attempt transition`.
   - Record transition evidence with `--evidence-file <path>`: write the JSON object to a file in the operating system temporary directory, not inside the project, run `idefactory attempt transition <attemptId> <state> --evidence-file <path>`, and remove that file after the command whether it succeeds or fails. An untracked file inside the project makes the worktree dirty and blocks verification and completion. `--evidence-file` takes only a path. `--evidence` takes inline JSON, which Windows PowerShell 5.1 can mangle. Give only one of the two.
   - If the request action is `complete`, run `idefactory complete <change> <id> --attempt <id>`.

5. Repeat from step 2 until exit `0` or `1`. A `quick` route still requires the reviewer. It does not skip review or complete.

## Stop conditions

Persisted budget and state stops: `max-agent-steps`, `max-tasks`, `paused`, `max-failures`, `unchanged-state`, `vacuous-red`, `infrastructure-failure`, `baseline`, and `retry-cap`. `infrastructure-failure` and `baseline` can be retried by the next run. `vacuous-red` clears on the next run, and `unchanged-state` clears on its own once its condition is gone. `paused` is not a failure: the next `run` continues the same session without `--new-run`, and resumes are counted but not capped. `idefactory run --change <name> --resume` states that intent and refuses, creating nothing, when there is no session or it stopped for a budget. A session with no attempt state change for `run.idleAbandonAfterMs` (default 2 hours) is marked `abandoned` by the next run, and a successor continues from its checkpoint without `--new-run`. `retry-cap` and the other budget stops wait for `--new-run`, which is bounded by `run.maxNewRuns`. Other clean stops include all work items done or human-gate (true profile `humanGate`). Hard stops include halt, lockout, rejected review, failed verification evidence, and invalid session or budget errors.

## Blocked states

`run`, `next`, `complete`, `attempt transition`, and `sync-tasks` accept `--json`. When one stops without finishing its step it prints a blocked-state report: `invariant` (a `code` and a message), `actor` (`human`, `independent-agent`, `implementing-agent`, or `tooling`), `recovery.options` (each with `supported`, a `command` when supported, `actor`, `requires`, and `resolves`), and `retry` (`safe`, `only-after-change`, or `never`). Exit codes do not change. Branch on the report:

- When an option with `resolves: true` is `supported` and its actor is an agent role, take it.
- When the actor is `human`, ask only when the option needs authority, and quote the report. Do not ask for a decision listed under Standing decisions in the packet or request.
- When `retry` is `never`, stop and do not retry. When it is `only-after-change`, retry only after something recorded has changed. When it is `safe`, retry the same command.
- When `recovery.supported` is false, say that no supported recovery exists, name the human as the actor, and stop.

Standing decisions in a packet are approvals, standing authorizations, red exceptions, methods, and reconciliation decisions still valid for the item. Listing one grants no authority.

`idefactory autonomy report [--change <name>] [--since <iso>] [--json]` is read-only. It reads the control event log and counts each stop that needed a human as one intervention: `policy-decision` (an intentional human decision), `failure` (no supported recovery), or `redundant` (an agent could have resolved it). Stops handled without a human and autonomous recoveries are listed separately. It does not see prompts typed into an IDE chat.

`idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]` is read-only. It reads the attempt records, the control event log, and the run sessions, and reports how long work took (elapsed and active time), how often it retried, where it stopped, and how many agent steps a run took. It writes nothing and asks for nothing. Tokens read as not observable unless the host recorded them. It does not see time spent in an IDE chat.

## External effects

Before a step that publishes, deploys, spends, or opens an account, run `idefactory authorize --change <name> --action <publish|deploy|spend|account> --target <name>`. Continue when it reports `authorized: true`. Stop and report its `reason` and the `approve` command it prints when it reports false.

## New session (bounded)

After a budget stop or `retry-cap`, the closed session stays in force until a new run is opened with `--new-run`:

```bash
idefactory run --change <name> --new-run
```

The cap is `run.maxNewRuns` (default 3) session files per change. Past it, or after a spend ceiling (`max-tokens`, `max-cost`), the run stops with a blocked report whose resolver is a human. Never add that flag after `vacuous-red`: run again, and the session reopens by itself.

## Pull requests

The only legal pull-request steps are `idefactory pr open <change>`, `idefactory pr comment <attemptId>`, and `idefactory pr capture <change>`.
The agent never merges. It does not open or edit a pull request through the Grok Build pull-request tool or a hand-written `gh pr create` or `gh pr edit`.

Held items (deferred or dropped by a reconciliation) are never selected by `run`. When `run` reports no ready work and names a held item, run `idefactory sync-tasks <change> --plan` instead of editing the queue by hand.

## Routine steps and external effects

When the human asks you to run, or to run the full pipeline, for a change, that request covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records they involve. Do not ask again before each of them. The cover ends when the run stops and does not extend to another change.

These still wait for a separate human request: `approve` (the human's own record; never run it for yourself), `ci scaffold`, archive, and spec sync. Pass `--new-run` only after a budget stop or `retry-cap`, and only while the change is under `run.maxNewRuns`. `vacuous-red` clears on the next run, and `unchanged-state` clears once its condition is resolved, so run again without `--new-run`.

The cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

Before any action with an external effect (publish, deploy, spend, creating an account), run `idefactory authorize` and proceed only when it reports `authorized: true`. When it reports `authorized: false`, stop and report the reason and the `approve` command. When it reports `authorized: true`, do not ask whether to proceed.

## Blocked states and authority

Read the report with `--json` before you act on it. Take the first option that is `supported`, has `resolves: true`, and has an authority of `agent` or `independent`:
- `agent`: run it yourself.
- `independent`: run it only under an identity other than the implementer's, such as the reviewing role. Never run it as the implementer.
- `human`: a person decides. Stop and quote the report to them. Do not ask for a decision that the packet lists under standing decisions.

A person is needed only for these gates, which the authority table marks `human`:
- `record-approval`: approve a publish, deploy, spend, or account action, or a human gate on a task. Command: `idefactory approve <id> --note "<why>" --change <change> --task <task> --action <action> --approver <id> --expiry <iso>`
- `triage-approve`: approve or close a triaged defect before implementation. Command: `idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>"`
- `triage-reject`: reject a triage packet and request reinvestigation.
- `scrap-change`: scrap an OpenSpec change and remove its factory metadata.
- `clear-scrapped-branch`: delete or rename a retained factory/<change> git branch after scrap. Command: `git branch -D factory/<change> (or git branch -m factory/<change> <new-name>)`
- `resume`: remove HALT. Command: `idefactory resume`
- `raise-new-run-cap`: raise a configured run cap or ceiling. Command: `set run.maxNewRunsPerDay in .factory/config.json`
- `new-run-spend`: open a new run session after max-tokens or max-cost. Command: `idefactory run --change <change> --new-run`
- `new-run-human`: open a new run session on a stop that a person must decide. Command: `idefactory run --change <change> --new-run`
- `record-setup`: record the test command and governance mode, which are project decisions. Command: `idefactory setup --governance <lightweight|strict> --map unit --argv <part>... (or --no-test)`
- `resolve-capped-lockout`: resolve a lockout written at the rejection cap; a person reviews the findings and decides. Command: `idefactory lockout resolve <id> --resolver <id> --reason "<what the person decided>"`

Stop rules:
- `retry: never`: stop and report. Do not retry.
- `retry: only-after-change`: retry only after the recorded state changes.
- Condition stops (`vacuous-red`, `unchanged-state`, `host-usage-unavailable`, `invalid-budget`) clear when their condition is resolved. Resolve it and run again without `--new-run`.
- `paused` (the wall-clock budget) is not a failure: run again without `--new-run`, in this chat or a later one, and the same session continues.
- Budget stops (`max-agent-steps`, `max-tasks`, `max-failures`) take `--new-run` only within `run.maxNewRuns`. Past the cap, the report names a person.
- `max-tokens` and `max-cost` take `--new-run` only after a person decides.
- `invalid-evidence-input`: the transition was refused before the attempt changed. Read the attempt state again, write the evidence as one JSON object to a file in the operating system's temporary directory outside the project, and run `idefactory attempt preflight <attemptId> <state> --evidence-file <file> --json`. Repeat the transition with that file only when the preflight is `ok` and the attempt state is the one you reasoned about. Stop and report when the state changed, the preflight is not `ok`, another gate applies, or a person must decide. A repeat is never an approval.
- An `unclassified` stop of `attempt transition` whose attempt state did not change: run the same preflight and follow the report it prints.

Authority levels: `agent` (an implementing agent may decide); `independent` (an identity other than the implementer decides); `human` (a person decides). Enforcement labels: `none` (recorded, not checked); `identity` (the command checks the approver identity); `principal` (the command checks a verified principal).

## Reflection

When the run stops, run `idefactory reflect run`. It writes findings under `.factory/reflections/` from the recorded records, launches no model, and asks for no input. Commit the findings with the rest of your work.

`idefactory reflect submit` runs only in a local session, never in a cloud run, and only when `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` reports `authorized: true`. Do not run `idefactory reflect share on` for yourself: sharing is a project decision. Run `idefactory help reflect` for the commands.

## Never

- Do not start this loop unattended or on a timer. A cloud run follows `factory-cloud`, where a human's board move and a `start` or `resume` claim begin the loop.
- Do not wrap `s4c watch` or any Ralph execute loop.
- Do not modify `.squad/` if present.
- Do not invent an OpenSpec product change.
