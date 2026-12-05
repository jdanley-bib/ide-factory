# Tasks

## 1. Measure the churn before choosing a fix

- [ ] 1.1 Count the non-merge commits on `origin/main` that change only `.factory/` paths, before and after 2026-11-23, and the share of all commits; verify by rerunning the method in `design.md` and checking that the counts equal the table in its "Measurement so far" section, and, if the trader repo is granted to the Cursor GitHub App, add a trader row from the same method and note the grant in the table.
- [ ] 1.2 Reproduce one work item from implementation to completion in a throwaway project created outside this repository, and record every commit with its changed paths and the list of factory steps run; verify with `git log --name-only` in that project, the commit count in `design.md`, and the step list beside it, and confirm this repository's working tree is unchanged.
- [ ] 1.3 Attribute each commit from 1.2 to the factory record it contains, using the factory run output (`.factory/attempts`, `.factory/orchestration`, and `.factory/work` in that project) and the commit subject; verify that the attribution counts in `design.md` sum to the commit count from 1.2.
- [ ] 1.4 Write the measured cause and its share of state-only commits into `design.md` under "Measured cause", naming the sample it comes from; verify that the section names one cause with its count from 1.2 and 1.3, and that it is recorded before any task in section 2 is changed.

## 2. Fix, chosen from the measurement

- [ ] 2.1 Choose one option from `design.md` ("Options for the fix") that the measured cause supports, state why the other two do not fit, and rewrite this section to list only that option's tasks; verify that `design.md` names one option and cites the cause from 1.4, and that no code changes until this task is checked.
- [ ] 2.2 Implement the chosen fix so that a run on one work item leaves at most one state-only commit, and two required checks recorded at one revision are both accepted with no commit between them; verify with a test per requirement in the `shared-team-state` and `verification-evidence` deltas, `npm test` passing, and the 1.2 reproduction rerun showing at most one state-only commit.
- [ ] 2.3 Keep `complete` failing closed: add a test where one required check has no record at HEAD and `complete` refuses and names it; verify with `node --test` on that test passing.
- [ ] 2.4 If the chosen fix moves any attempt or evidence record, add an upgrade test that prints the plan before any move, keeps the tracked-record count equal, and writes nothing on `--dry-run`; verify with `node --test` on that test passing, or mark this task not applicable in `design.md` with the reason if the fix moves no record.

## 3. Verify

- [ ] 3.1 Run `npm test` and `npx openspec validate reduce-evidence-commit-churn --strict`; verify both exit zero.
