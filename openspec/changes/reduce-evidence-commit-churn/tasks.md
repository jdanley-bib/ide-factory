# Tasks

## 1. Measure the churn before choosing a fix

- [x] 1.1 The commit counts for `origin/main` and the trader branch `jdanl89-paper-trading-architecture`, before and after 2026-11-23, were already taken with the method in `design.md` and checked against eight trader commit file lists; they are not rerun. Verify that `design.md` "Measurement so far" holds both tables.
- [x] 1.2 Collect two records of the churn. First, read the trader commits since 2026-11-23 that change only `.factory/`: for each, list the changed paths from the commit file list, and the factory steps from the tracked `.factory/ledger.jsonl` and the commit subjects. Second, run the throwaway recipe in `design.md` ("Throwaway run") once on the current code, as the baseline, and record every commit with `git log --name-only` and the list of factory steps run, committing only where the shipped skills or the CLI tell the agent to. Verify that the trader path counts in `design.md` cover every one of those commits (138 of 347 at the time of writing), that the baseline commit count and step list are recorded beside them, and that this repository's working tree is unchanged by the baseline run.
- [x] 1.3 Attribute each commit from both records in 1.2 to the factory record it contains (`.factory/attempts`, `.factory/orchestration`, `.factory/work`, `.factory/observability`, `.factory/ledger.jsonl`, approvals, config), and record whether an `idefactory` command or the agent made the commit. Keep the two samples in separate tables. Verify that the attribution counts in `design.md` sum to each sample's commit count from 1.2, and that `rg "git commit" src` shows no `idefactory` command that commits.
- [x] 1.4 Write the measured cause and its share of state-only commits into `design.md` under "Measured cause", naming the sample it comes from; verify that the section names one cause with its count from 1.2 and 1.3 (the trader sample), and that it is recorded before any task in section 2 is changed.

## 2. Fix, chosen from the measurement

- [ ] 2.1 Choose one option from `design.md` ("Options for the fix") that the measured cause supports, state why the other two do not fit, and rewrite this section to list only that option's tasks; verify that `design.md` names one option and cites the cause from 1.4, and that no code changes until this task is checked.
- [ ] 2.2 Implement the chosen fix so that a run on one work item leaves at most one state-only commit, and two required checks recorded at one revision are both accepted with no commit between them; verify with a test per requirement in the `shared-team-state` and `verification-evidence` deltas, `npm test` passing, and the throwaway recipe in `design.md` rerun on the fixed code, with its commit count and step list recorded beside the 1.2 baseline and showing at most one state-only commit.
- [ ] 2.3 Keep `complete` failing closed: add a test where one required check has no record at HEAD and `complete` refuses and names it; verify with `node --test` on that test passing.
- [ ] 2.4 If the chosen fix moves any attempt or evidence record, add an upgrade test that prints the plan before any move, keeps the tracked-record count equal, and writes nothing on `--dry-run`; verify with `node --test` on that test passing, or mark this task not applicable in `design.md` with the reason if the fix moves no record.

## 3. Verify

- [ ] 3.1 Run `npm test` and `npx openspec validate reduce-evidence-commit-churn --strict`; verify both exit zero.
