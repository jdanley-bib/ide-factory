# Tasks

## 1. Session record

- [x] 1.1 Accept statuses `paused` and `abandoned` and the optional fields `checkpoint`, `resumeCount`, `segmentStartedAt`, `resumedFrom`, `openedBy`, `pauseCause`, `abandonedAt`, and `successorRunId` in `validateRunSession`, and drop `wall-clock` from the sticky and budget stop sets. Verify with new cases in `test/run-session.test.mjs`: an old file still validates, new fields round-trip, an unknown status is rejected.
- [x] 1.2 Count only sessions without `openedBy: resume` in the new-run cap check. Verify with the "Within the cap" and "Resumed sessions are not counted" cases in `test/run-session.test.mjs`.
- [x] 1.3 Add the `run.idleAbandonAfterMs` resolver (default 7200000, range 60000 to 604800000). Verify with a unit test for in-range, out-of-range, and missing values.

## 2. Checkpoint and pause

- [x] 2.1 Build the checkpoint (ids, role, fingerprint, counters, branch, commit) and write it in the same session write that persists the counters for an agent-step or complete request in `src/lib/orchestrate.mjs`. Verify with a test that the checkpoint agent-step count equals the session count, that a role change updates the role, and that a project outside git still writes a checkpoint.
- [x] 2.2 Replace the wall-clock `closeRunSession` with a pause that writes status `paused`, stop reason `paused`, `pauseCause`, and a `pause` checkpoint, using `segmentStartedAt ?? startedAt`. Verify with a test that sets a small wall-clock budget and checks status, exit code 0, no request, and the checkpoint.
- [x] 2.3 Map `paused` to no invariant in `STOP_REASON_CODES`. Verify with a test that a pause records no blocked report and no `blocked.recorded` event.

## 3. Resume and abandonment

- [x] 3.1 Reopen a paused session, or a legacy closed `wall-clock` session, in place with `resumeCount` plus one, a new `segmentStartedAt`, and a cleared request fingerprint, reporting the count and any drift between the live state and the checkpoint fingerprint. Verify with the "Fresh chat continues a pause", "Legacy wall-clock session", "Other budgets stay lifetime", "State advanced while paused", "Missing checkpoint", "Pending request re-emitted", "Repeat in the same segment still stops", and "Repeated resumes stay bounded" cases.
- [x] 3.2 Mark an idle open session `abandoned` and open the successor with carried counters, a cleared request fingerprint, `resumedFrom`, `openedBy: resume`, and a `run-session-opened` ledger line, recovering when the latest session is `abandoned` without a successor. Compute activity as the later of the newest attempt `updatedAt` for the change and `segmentStartedAt ?? startedAt`, and do not use `lastObservedAt`. Verify with the "Idle session abandoned", "State change keeps the session", "Long step ending in a state write", "Runs without state change are not activity", "Successor carries counters", and "Interrupted abandonment" cases.
- [x] 3.3 Add `--resume` to `run` in `src/lib/run.mjs`, with refusal when nothing can resume and when combined with `--new-run`. Verify with the "Nothing to resume", "Resume after a budget stop", and "Flags combined" cases.
- [x] 3.4 Add `--resume` to the run help in `src/lib/command-help.mjs` and update the frozen help hash or snapshot test. Verify with `npm test`.
- [x] 3.5 Run five pause and resume cycles with `run.maxNewRuns` at 3. Verify the resume count is five and no `new-run-cap` stop appears.

## 4. Events and readers

- [x] 4.1 Append `run.paused`, `run.resumed`, and `run.abandoned` with codes only. Verify with event-log tests that no text field is present and that `EVENT_GATES` is unchanged.
- [x] 4.2 Exclude `paused` and `abandoned` sessions from open runs in `src/lib/read-model.mjs`, and confirm `autonomy.mjs`, `insights.mjs`, and `board.mjs` ignore them. Verify with a read-model test for the "Open runs exclude paused and abandoned" case and an autonomy report test for "Autonomy report ignores a pause".

## 5. Lease and storage

- [x] 5.1 Confirm the resume, abandon, and successor writes happen inside the lease taken by `run`. Verify with a test that starts two `run --resume` commands against one paused session: one resumes, the other exits with the lease-held error, and the session shows one resume. Add a case that runs under `state.location` `local` from two linked worktrees.
- [x] 5.2 Verify the checkpoint under `state.location` `local`: a pause leaves `git status` unchanged, the session file is in the local store, and a linked worktree resumes it. Verify with a test that sets `IDEFACTORY_STATE=local`, and a second case under `project`.

## 6. Docs and templates

- [x] 6.1 Update `templates/skills/factory-run/SKILL.md` and the rule templates (`templates/cursor/rules/factory.mdc`, `templates/cline/rules/factory.md`, `templates/copilot/factory.agent.md`) so `paused` replaces `wall-clock` as the stop a later `run` continues, `--resume` is documented, and `--new-run` text matches. Verify with the skill and template tests in `npm test`.
- [x] 6.2 Update the `README.md` run and budget sections, including `run.idleAbandonAfterMs` and the local-store note. Verify by reading the section against the final CLI help.
- [x] 6.3 Regenerate the adapter copies with `node scripts/build-adapter-history.mjs` and `node src/cli.mjs upgrade --dry-run`. Verify that the dry run reports no unexpected drift.

## 7. Validation

- [x] 7.1 Run `npm test`. Verify it passes with no skipped new tests.
- [x] 7.2 Run `npx openspec validate checkpoint-and-resume-runs --strict`. Verify it reports the change valid.
