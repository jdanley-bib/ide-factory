---
name: factory-review
description: >
  Review the current factory task as a different role. Use when the user says /factory-review or asks for an independent review of a factory task. The IDE session model does the work.
---

# Factory review

Follow the `factory-coordinator` skill, then the reviewer charter and the `factory-governance` skill.

The IDE session model does the work. No model launcher is run. Read only the reviewer charter. You are a different role from the implementer.

Accept only when the attempt's recorded evidence satisfies the work item, as the review step of the `factory-build` skill describes: every required verification check is `valid` in `idefactory verify status <attemptId>`, each scenario in the packet's Scenarios section is satisfied by the diff and validated by a test, and a stored `no-red` method has a recorded `ACCEPT` review. A missing red is not a reason to reject.

Before you record the verdict, check the evidence with `idefactory attempt preflight <attemptId> accepted --evidence-file <path>` (or `rejected`). It changes nothing and reports what the transition would refuse, so a refused transition does not cost a step.

On rejection, record the verdict and its findings with `idefactory attempt transition <attemptId> rejected --evidence-file <file>`, where the file holds one JSON object with `reviewerId`, `verdict` of `REJECT`, `notes`, and `findings`: a list of records, each with `id`, `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`. Do not create a lockout. Below the rejection cap the factory opens the next attempt and lists the findings in its implementer packet; it writes a lockout itself only at the cap or for an integrity violation.

A security reviewer who rejects work in `security-checking` records the rejection as a transition: `idefactory attempt transition <attemptId> rejected --evidence-file <file>`, where the file holds one JSON object such as `{"verdict": "REJECT", "securityReviewerId": "<id>"}`. The `securityReviewerId` must differ from the implementer, and the transition is refused without the verdict or the identity. Add `findings` as for a review rejection. Do not create a lockout.

<!-- idefactory:owned -->

## Command help

Run `idefactory help <command>` for a command's usage, flags, and examples. `idefactory help verify status` and `idefactory help lockout` list what those commands take. Add `--json` for structured output. Do not read the CLI source to learn usage.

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

