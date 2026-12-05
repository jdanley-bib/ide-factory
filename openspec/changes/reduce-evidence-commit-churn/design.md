# Design

## Context

Issue #67 says that in the consumer repo `jdanl89/trader`, 233 of 410 commits are Record, Finalize, or handoff commits, and `.factory/` is 49% of branch bytes. Issue #38 was one cause: a tracked verification record dirtied the tree, so each check needed its own commit. The fix for #38 is in `src/lib/verification-evidence.mjs` (lines 572 to 589): paths under `.factory/attempts`, `.factory/work`, `.factory/orchestration`, `.factory/observability`, `.factory/approvals`, and similar run-state paths no longer dirty the tree. Bookkeeping commits continued after that fix, so the cause is not #38.

The `verification-evidence` capability already says that an uncommitted agent history does not make the tree dirty, and that run state stays tracked. So a clean-tree rule no longer forces a commit. The open question is what makes agents commit state anyway.

## Measurement so far

Two samples. Both are aggregate counts, with no commit text or file content from the private consumer repo.

Method: non-merge commits, classified by the paths each commit changes. "Only `.factory/`" means every changed path is under `.factory/`. "Touching `.factory/`" means at least one changed path is under `.factory/`. The split is at 2026-11-23, the day #38 closed.

**This repository** (`origin/main` at `6743778`):

| Period | Commits | Only `.factory/` | Touching `.factory/` |
| --- | --- | --- | --- |
| Before 2026-11-23 | 338 | 88 (26%) | 226 (66%) |
| 2026-11-23 onward | 190 | 0 (0%) | 25 (13%) |

**Trader** (`jdanl89/trader`, branch `jdanl89-paper-trading-architecture`; the default branch `development` has 3 commits). It has 410 commits and no merges. For this sample the path sets come from per-path commit lists (`.factory` and every other top-level path at the branch head), and "only `.factory/`" is the commits in the `.factory` list that appear in no other list. Eight commits of the 169 were checked against their file lists and all eight touched only `.factory/`.

| Period | Commits | Only `.factory/` | Touching `.factory/` |
| --- | --- | --- | --- |
| Before 2026-11-23 | 63 | 31 (49%) | 50 (79%) |
| 2026-11-23 onward | 347 | 138 (40%) | 242 (70%) |
| All | 410 | 169 (41%) | 292 (71%) |

On 2026-12-01 the trader branch has 61 commits, 24 of them state-only (39%). The message-keyword estimate in the issue (233 of 410, 57%) is higher than the path count (169 of 410, 41%) because its keywords also match commits that change other paths: in this sample 136 of the 169 state-only commits match a Record, Finalize, review, or `factory:` subject, and 42 more matching commits also change other paths.

In the eight verified commits, six contain `.factory/attempts` and `.factory/observability` files, four contain `.factory/ledger.jsonl`, and the others contain `.factory/work`, `.factory/config.json`, or `.factory/checks.json`.

By week, the state-only commits were concentrated in the week of 2026-10-19: 84 of 246 commits. The subjects of those commits are factory run records, such as "Record ..." and "factory: review ... task ...". After 2026-11-23, the 25 commits that touch `.factory/` each change one to four factory files alongside product work, for example "Regenerate adapters and this repo's factory copies" and "Add the read-only idefactory insights command".

What this shows: the churn is real in the consumer repo and did not stop after #38. About four in ten trader commits since 2026-11-23 change only `.factory/` (138 of 347), against none in this repository. The two repositories differ in how they are worked: this repository applies OpenSpec changes and commits once per change, while the trader history is a factory run that records state step by step (subjects such as "Record ... verification" and "factory: record ...").

What it does not show: why agents commit state at each step. Run-state paths are exempt from the clean-tree check, so the check does not force it.

Observation to test: `idefactory init` writes no ignore rules (no reference to `.gitignore` exists in `src/` or `templates/`), and `ledger()` in `src/lib/layout.mjs` appends to `.factory/ledger.jsonl` on every command. The trader `.gitignore` has no `.factory/` entry, so that file and the attempt and observability records are tracked and show as changed after every command. This repository ignores `.factory/ledger.jsonl` in its own `.gitignore`. Whether untracked or changed run state is what makes agents commit is a candidate, not a finding.

Tracked run state in this repository: `.factory/attempts` (87 files), `.factory/work` (86), `.factory/orchestration` (56), `.factory/agents` (14), and `.factory/approvals` (3). These files are in git and stay there under the existing rule.

## Measured cause

Not yet established. Task 1.4 records it from the two records in task 1.2: the trader commits and a baseline throwaway run, attributed in 1.3. No `idefactory` command runs `git commit` (a search of `src` finds none), so every commit is the agent's, and the baseline run shows what the shipped skills lead an agent to do while the trader history shows what agents did in a real project. The same throwaway recipe is rerun after the fix as the acceptance check in task 2.2. The candidate causes from the issue, with what the samples add, are:

- Agents commit state because evidence binds to the current HEAD. The trader commits that record verification evidence are state-only commits, which fits, but the run-state exemption means the binding does not need them. Only the listed run-state paths are exempt from the clean-tree check. Charters, the identity note, and product files still dirty the tree, so an agent that edited one of them has a reason to commit. This is measured, not assumed.
- Finalization and approvals need a commit to be visible to the next step.
- IDE agents commit each step by habit. Only `factory-cloud` tells the agent to commit per step.

Each candidate gets a count from the trader commits and from the baseline run, in separate tables, attributed by the record each commit contains.

## Throwaway run

The smallest run that still shows the multi-check path:

- A new directory outside this repository (`mktemp -d`), `git init`, and `idefactory init` from this checkout. It is not a branch of this repository: this repository's `.gitignore` already ignores `.factory/ledger.jsonl`, and a fresh `init` writes no ignore rules, which is the trader setup and the observation to test.
- One OpenSpec change with one task: add `slugify(text)` in `src/slugify.js`, with the task's `factory:` block naming two checks, `unit` and `build`. `unit` is `node --test`, and `build` is `node --check src/slugify.js`, both registered with `idefactory setup`. Two checks are the point: one check can hide the commit-per-check path from #38.
- The factory writes the test against the method, and the work item is taken through `sync-tasks`, the attempt, red, `run`, `verify`, and `complete`.
- The agent follows the shipped skills as written and commits only where a skill or the CLI says to. The recorded output is the commit count, the changed paths of each commit, and the list of steps run.

Both runs use this recipe, so their counts are comparable. The run is allowed as an exception to the rule of using only OpenSpec in this repository because it happens in a scratch project and does not change this repository.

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

- The trader history is one project, worked by agents under one set of habits. Task 1.4 names it as the sample, and the post-fix throwaway run in task 2.2 checks that the fix holds in a second project.
- Option B moves tracked records, which is the risky case. The upgrade requirement and its test cover it.
- The acceptance check counts commits in a throwaway project. A project that runs more steps per item than that run will show a higher count, so its step list is recorded with the count.
