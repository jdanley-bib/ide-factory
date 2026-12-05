---
description: Review the current factory task as a different role
agent: factory
---

Follow the factory-build skill's review step and the factory-governance skill.

Read only the reviewer charter. You are a different role from the implementer.
Accept only if the attempt's recorded evidence satisfies the work item:
- Every required verification check is `valid` in `idefactory verify status <attemptId>`. A check is valid when its passing CLI record still holds at the current clean HEAD: the record's revision is HEAD, or the only changes since it are factory run-state. Rely on a `valid` check and do not re-run it. Re-run `idefactory verify run <attemptId> --check <kind>` only for a check that is `stale`, `missing`, `failed`, or `untrusted`, or whose reason says `re-run verify`. Reliance does not replace review: still review the change independently, and run a focused check yourself when the change warrants it.
- Check each scenario in the work packet's Scenarios section against the diff and its tests. Each must be satisfied by the diff and validated by a test. Reject, naming the scenarios, when one is unmet or unvalidated. A scenario about documentation or configuration that no test can validate is accepted only when your note says why no test applies.
- A missing red is not a reason to reject. Red is optional evidence.
- If the attempt has a stored `no-red` method, record `idefactory method review <attemptId> --verdict ACCEPT|REJECT --reviewer <id> --note "text"` first, and reject a method whose reason class does not fit the diff. The six reason classes are `docs-or-text`, `configuration`, `behavior-preserving`, `mechanical`, `exploratory`, and `already-satisfied`.
On rejection, record the verdict and its findings with `idefactory attempt transition <attemptId> rejected --evidence-file <file>`, where the file holds one JSON object with `reviewerId`, `verdict` of `REJECT`, `notes`, and `findings`: a list of records, each with `id`, `location`, `severity` (`blocker`, `major`, or `minor`), `evidence`, and `requiredChange`. Do not create a lockout. Below the rejection cap the factory opens the next attempt and lists the findings in its implementer packet; it writes a lockout itself only at the cap or for an integrity violation.

<!-- idefactory:owned -->
