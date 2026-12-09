---
name: factory-openspec
description: >
  Staff a human-authored OpenSpec change into .factory/work and the factory team.
  Use when the user says apply an OpenSpec change, /factory-plan, or asks the
  team to plan work that already has openspec/changes/<name>/.
  Do not invent a product.
---

# Factory OpenSpec

OpenSpec owns the proposal, design, delta specs, tasks, sync, and archive.
This skill only staffs a change the human already authored.

<!-- idefactory:owned -->

## Load the change

1. Use the change the human named, or the active change that `idefactory status` reports (`.factory/active-change.json`, or `active-change.json` under `idefactory/` in the git common directory when `state.location` is `local`).
2. Read `openspec/changes/<name>/proposal.md`, `design.md`, `tasks.md`, and `specs/`.
3. Ignore `openspec/changes/archive/`. If the name is missing, stop. Do not create a change.
4. If the human wants a new product idea, stop and point them at the OpenSpec propose skill (`openspec-propose`, `/opsx-propose`, or `/opsx:propose`). That skill owns authoring.

## Check memory

The lead compares the design with `.factory/decisions.md`. If they conflict, stop and ask the human. Do not silently rewrite the proposal.

When the change is greenfield UI or app work and the design is silent on toolchain, have the architect (or lead) record a mainstream scaffold in design/tasks before build—for example Vite via `npm create vite@latest`—unless the human already chose another stack.

## Queue the work

Run:

```bash
idefactory sync-tasks <name>
```

`.factory/work/` is the only execution queue. OpenSpec `tasks.md` remains the human plan.

When the human changes the plan after a sync, run `idefactory sync-tasks <name>` again. Appended tasks, and checked tasks that never had an item, are handled automatically. When it reports a reconciliation error, run `idefactory sync-tasks <name> --plan` (add `--json` for one document). The plan lists every unmatched item and task, work in flight, classification drift, dependents, overlapping changes, and a digest. Then record explicit decisions in a JSON file keyed by stored item id and run `idefactory sync-tasks <name> --apply --decisions-file <path> --plan-digest <digest> --decided-by <id>`. The decisions are `keep`, `renumber`, `defer`, `resume`, `drop`, `split`, `merge`, `move`, `adopt-classification`, and `keep-classification`. Do not create a separate change as a workaround, and do not guess which old task became which new task. Deferred and dropped items keep their attempts and evidence and are never selected.

## Build

For each synced work item, follow `factory-build` one item at a time, or use `factory-run` for a bounded multi-item loop when the human asks.

Finalize with `idefactory complete` after review accepts. That checks the OpenSpec checkbox.

When every box is checked, tell the human to archive and sync with OpenSpec. Do not archive from this skill.

## Pull requests

The only legal pull-request steps are `idefactory pr open <change>`, `idefactory pr comment <attemptId>`, and `idefactory pr capture <change>`.
The agent never merges. It does not open or edit a pull request through the Grok Build pull-request tool or a hand-written `gh pr create` or `gh pr edit`.

When the human asks to archive, run `isDeliverableChange` first. If it is false, stop and do not move `openspec/changes/<change>/`. Spec sync stays human-gated and does not itself require the pull-request record.

The IDE session model does the work.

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

