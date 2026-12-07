# Tasks

## 1. Tests for the outcomes

- [ ] 1.1 Create `test/notify-pending-approvals.test.mjs` with the setup helpers that `test/blocked-states*.test.mjs` use, and write the test for the first outcome: a project with a command hook in `notify.hooks` that writes its standard input to a file in a temp directory, a work item whose `run` stops on `approval-missing`, and an assertion that the file holds one JSON payload with the change, task, `approval-missing`, and the `record-approval` command. Verify: the test fails before tasks 2 to 4 and passes after them, run with `node --import ./support/hermetic-test-env.mjs --test test/notify-pending-approvals.test.mjs`.
- [ ] 1.2 Add tests in the same file for the other outcomes in the specs: a repeated stop runs the hook once and a recurring stop runs it again; an agent-level stop runs none; a reminder inside the window fires once and not again, and not outside the window; a webhook posts JSON to a loopback server named by `urlEnv`; payload has no `message`; each failure code (`timeout`, `exit-nonzero`, `spawn-failed`, `http-error`, `url-env-missing`, `url-refused`) records one `notification.failed` event and leaves the exit code and the stop unchanged. Verify: the file lists one test per scenario in the four delta specs, and the tests that need later tasks fail until those tasks land.
- [ ] 1.3 Add guard tests that must already pass: with no `notify` setting, `run` stops on `approval-missing` and writes the same events as before, and `doctor` exits zero; hook output that looks like an approval records nothing. Verify: both pass on the current code before any source change.

## 2. Settings

- [ ] 2.1 Create `src/lib/notify.mjs` that reads `notify` from `.factory/config.json` and validates the hook count, ids, kinds, `on` lists, `argv`, `urlEnv`, `reminderWindowMinutes`, and `timeoutSeconds`, with the defaults in the spec, and reports a literal `url` as invalid. Verify: unit tests in the new test file cover a valid setting, each invalid case, and the defaults.
- [ ] 2.2 Make `doctor` report an invalid `notify` setting with the hook id and the problem, and pass a missing one. Verify: `idefactory doctor` exits non-zero for an invalid setting and zero for none, in the doctor test file.

## 3. Payload and dispatch

- [ ] 3.1 Add the payload builder to `src/lib/notify.mjs` with the fixed field list from the design, built from a blocked-state report or an approval record, and with no free-text field. Verify: a test builds payloads from a report whose `message` holds text and asserts the text is absent and every listed field is present.
- [ ] 3.2 Add the `command` hook runner: no shell, placeholders replaced inside one argv element, the payload on standard input, the project root as the working directory, output discarded, and `timeoutSeconds` enforced. Verify: tests cover a zero exit, a non-zero exit, a missing executable, a timeout, and a placeholder value with spaces and quotes staying one argument; the Windows CI job `argv-windows` stays green.
- [ ] 3.3 Add the `webhook` hook runner: the URL read from the named variable at send time, https only except for a loopback `http` host, no redirect followed, a timeout, and no response body kept. Verify: tests use a loopback `node:http` server for a 204, a 500, and a redirect, and assert `url-env-missing` and `url-refused`; the URL never appears in an event or in output.
- [ ] 3.4 Add `notification.sent` and `notification.failed` to the event allowlist in `src/lib/event-log.mjs` with the fields in the spec, and write one per hook run. Verify: a test reads `events.jsonl` after a success and after each failure code and asserts the allowed fields only, with no output, argv, or URL.

## 4. Hook on a recorded stop

- [ ] 4.1 Call the dispatch from `recordStop` in `src/lib/blocked-states.mjs` after the `blocked.recorded` event is appended, only for a new event with level `human`, catching every error so the caller never sees one. Verify: the tests of tasks 1.1 and 1.2 for the stop trigger pass, including a stop raised to `human` by a project's `authority` config, and `test/blocked-states*.test.mjs` still pass unchanged.

## 5. Pending listing

- [ ] 5.1 Create `src/lib/approvals-pending.mjs` that builds the waiting group from open blocked records re-evaluated against live state, without writing, and the expiring group from approval files, with the rules in the spec. Verify: tests cover an open `approval-missing` stop, a stop resolved by a later approval, an agent-level stop, a non-human-level stop, an expired, revoked, and done-item approval, and a standing authorization.
- [ ] 5.2 Add the `approvals` command with `pending` in `src/lib/run.mjs`, text and `--json` output with a `schemaVersion`, no file and no event written. Verify: a test snapshots the project tree and the event log before and after `approvals pending` and finds them equal, and the JSON parses with the documented fields.
- [ ] 5.3 Add the help entries in `src/lib/command-help.mjs` for `approvals` and `approvals pending` and the `notify` settings, leaving the global usage text as it is. Verify: `idefactory help approvals pending` names `--json`, `--notify`, `reminderWindowMinutes`, `timeoutSeconds`, `urlEnv`, and the once-only rule, and `test/command-help.test.mjs` passes with the global text unchanged.

## 6. Reminders

- [ ] 6.1 Add `--notify` to `approvals pending`: for each approval in the window that is not a standing authorization, run each hook that listens for `reminder` once, using `notification.sent` and `notification.failed` events to skip an approval and hook that already has one. Verify: the reminder tests of task 1.2 pass, including a second run that sends nothing and a run without `--notify` that sends nothing and writes no event.

## 7. Documentation

- [ ] 7.1 Document the `notify` setting, a desktop recipe for macOS, Linux, and Windows, a Teams webhook recipe with the URL in an environment variable, the scheduled `approvals pending --notify` command for cron, systemd, launchd, and Task Scheduler, and the note that a command hook runs project-configured argv, in `README.md` and `templates/skills/factory-governance/SKILL.md`, then regenerate the adapter copies with `node src/cli.mjs upgrade` and `node scripts/build-adapter-history.mjs`. Verify: `node src/cli.mjs upgrade --dry-run` reports nothing to update, and a guidance test asserts the README and every governance skill copy name `notify`, a desktop recipe, a Teams recipe, and the scheduled command.

## 8. Whole-suite check

- [ ] 8.1 Run the complete suite and the OpenSpec validation. Verify: `npm test` passes, and `npx openspec validate notify-pending-approvals --strict` reports the change valid.
