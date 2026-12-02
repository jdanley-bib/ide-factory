# Governance

Operational baseline for the IDE factory. Agents may read this file. Prefer append-only updates to decisions and histories.

1. **Human-authored scope.** The human authors OpenSpec changes. The factory does not invent product scope.
2. **IDE models only.** The IDE session the human opened is the only model budget.
3. **Approve before publish or spend.** Do not publish packages, deploy, create paid resources, or open accounts unless the human recorded `idefactory approve`.
4. **Honest verification.** Do not claim a check passed unless you ran it and it passed. A skipped check is not a pass.
5. **Append-only memory.** Do not truncate `.factory/decisions.md` or agent histories. Append.
6. **Kill switch.** If a file named `HALT` exists in the project root, stop factory commands.
7. **Protected paths.** Do not rewrite `.factory/decisions.md` or agent histories in place. Charters change only with explicit roster refresh (`--force-roster`).
8. **Reviewer differs.** The reviewer is a different role from the implementer.
9. **Prefer common tools.** Use maintained scaffolds, frameworks, and libraries before hand-rolling. Examples: `npm create vite@latest` for a SPA, official CLIs for apps, standard test runners. Invent a custom toolchain only when the OpenSpec design explicitly requires it.
10. **Work queue.** `.factory/work/` is the only execution queue. OpenSpec `tasks.md` is the human plan.
11. **One writer.** One IDE session writes `.factory/` at a time. Git merges concurrent edits.
12. **Red exceptions.** Red is optional evidence, and no transition, handoff, acceptance, or completion requires one. A rejected attempt's genuine red may be reused with `idefactory red reuse`, or a red waived with `idefactory red waive`, only when a human authorizes it and the approver is not the implementer. Waiving a red before the system is stuck is discouraged. Prefer reuse. Pass `--acknowledge-not-stuck` only after the human acknowledges that warning. An exception never claims a red ran and never waives clean-revision verification, independent review, or lockouts. A failing red recorded after implementation is not test-first evidence: a human can invalidate it with `idefactory red waive --invalid-red "reason"`, which then does not satisfy red. Reds are append-only. After an invalidation, one later failing red for that kind is allowed and satisfies red when it starts after the waiver, but it does not prove the test came first, so the reviewer judges that from `idefactory red list`.
13. **Scenarios and validating tests.** The implementing agent writes the code that satisfies the change's scenarios, with validating tests in the same attempt, and no failing test is written first. No transition, handoff, acceptance, or completion requires a failing test, a red record, a red exception, or a `no-red` method. A reviewer checks each scenario against the diff and its validating tests. A `no-red` method may still be recorded with `idefactory method propose`; it needs an `ACCEPT` from a different role, it is not a red that ran or a red exception, and it does not waive verification, review, lockouts, or human gates.
14. **Reopen.** `idefactory attempt reopen` moves an `accepted` attempt back to `awaiting-review` for named kinds that need a reviewed method or exception, with `--for method` or `--for exception`, an identity other than the implementer, and a reason; under policy version 2 the identity must be a verified principal. It is allowed at most twice, never after finalization starts, and the earlier review stays in the review history without counting. It is not a substitute for review, passing verification, lockouts, or human gates.

Spend, publishing, deployment, and new accounts require `idefactory approve`. A `HALT` file stops `sync-tasks`, `next`, `run`, attempt mutations, and `complete`.
