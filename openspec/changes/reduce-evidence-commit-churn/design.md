# Design

## Context

Issue #67 says that in the consumer repo `jdanl89/trader`, 233 of 410 commits are Record, Finalize, or handoff commits, and `.factory/` is 49% of branch bytes. Issue #38 was one cause: a tracked verification record dirtied the tree, so each check needed its own commit. The fix for #38 is in `src/lib/verification-evidence.mjs` (lines 572 to 589): paths under `.factory/attempts`, `.factory/work`, `.factory/orchestration`, `.factory/observability`, `.factory/approvals`, and similar run-state paths no longer dirty the tree. Bookkeeping commits continued after that fix, so the cause is not #38.

The `verification-evidence` capability already says that an uncommitted agent history does not make the tree dirty, and that run state stays tracked. So a clean-tree rule no longer forces a commit. The open question is what makes agents commit state anyway.

## Measurement so far

The first measurement covers this repository's own history on `origin/main` at `6743778`. It is not the trader sample. The trader repo is not visible to the connected GitHub account (`scm_repo_not_accessible`), so trader counts are not reproduced here.

Method: non-merge commits on `origin/main`, classified by the paths each commit changes. "Only `.factory/`" means every changed path is under `.factory/`. "Touching `.factory/`" means at least one changed path is under `.factory/`. The split is at 2026-11-23, the day #38 closed.

| Period | Commits | Only `.factory/` | Touching `.factory/` |
| --- | --- | --- | --- |
| Before 2026-11-23 | 338 | 88 (26%) | 226 (66%) |
| 2026-11-23 onward | 190 | 0 (0%) | 25 (13%) |

By week, the state-only commits were concentrated in the week of 2026-10-19: 84 of 246 commits. The subjects of those commits are factory run records, such as "Record ..." and "factory: review ... task ...". After 2026-11-23, the 25 commits that touch `.factory/` each change one to four factory files alongside product work, for example "Regenerate adapters and this repo's factory copies" and "Add the read-only idefactory insights command".

What this shows: in this repository, state-only commits stopped after #38 and the remaining `.factory/` changes ride with product or guidance work. What it does not show: the trader pattern (100 of 249 bookkeeping commits after #38, including 33 of 61 on Dec 1). That pattern is not reproduced here.

Tracked run state in this repository: `.factory/attempts` (87 files), `.factory/work` (86), `.factory/orchestration` (56), `.factory/agents` (14), and `.factory/approvals` (3). These files are in git and stay there under the existing rule.

## Measured cause

Not yet established. Task 1.4 records it from the trader sample if access is granted, or from the throwaway reproduction in task 1.2 otherwise. The candidate causes from the issue are:

- Agents commit state because evidence binds to the current HEAD. Only the listed run-state paths are exempt from the clean-tree check. Charters, the identity note, and product files still dirty the tree, so an agent that edited one of them has a reason to commit. This is measured, not assumed.
- Finalization and approvals need a commit to be visible to the next step.
- IDE agents commit each step by habit. Only `factory-cloud` tells the agent to commit per step.

Each candidate gets a count from the throwaway run's commits, attributed by the record each commit contains.

## Options for the fix

Task 2.1 chooses one, after 1.4 names the cause:

- **A. Batch state commits at run stop.** One state commit when a run stops. Smallest change. Fits a cause in agent habit or skill wording. Keeps evidence tracked.
- **B. Store evidence outside the source history.** An evidence ref or an ignored store that the CLI binds to a source revision. Removes state commits entirely, but needs a migration that keeps every tracked record. Requires the upgrade requirement in `shared-team-state`. Ignoring agent histories is excluded by the existing `verification-evidence` rule.
- **C. State in guidance only.** Skills say state is committed once per run. No code change. Cheapest, but it depends on agent compliance, so the acceptance test would be a skill check, not a behavior check.

## Decisions

- No fix is chosen in this proposal. Section 2 of `tasks.md` lists the tasks for whichever option 1.4 supports, and is rewritten by task 2.1 before any code changes.
- The clean-HEAD binding for source files stays as it is, and so does `complete` failing closed.
- Approval and decision logs stay committed, as the issue requires.
- No history rewrite of any consumer repo.

## Risks

- The throwaway run and the trader sample may disagree. Task 1.4 must say which sample the cause comes from and must not blend them.
- Option B moves tracked records, which is the risky case. The upgrade requirement and its test cover it.
- The acceptance check counts commits in a throwaway project. A project that runs more steps per item than the reproduction will show a higher count, so the reproduction's step list is recorded with the count.
