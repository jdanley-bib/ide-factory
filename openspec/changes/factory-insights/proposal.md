# Proposal

## Why

The factory can say how often it needed a person (`autonomy report`), but not how long work took, how often it retried, or where time went. Every attempt already stores a timestamp for each state and the start and finish of each verification run, and every run session stores its step count, so the answers exist and nothing reads them. In this repository alone that is 86 attempts, 84 finalized and 2 rejected, with no way to ask which state is slow or which tasks needed several verification runs. The factory is about to run in cloud automations where nobody watches it, so it needs to measure itself without anyone typing numbers in.

## What Changes

- Add a read-only `idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]`. It derives everything from records the factory already writes: attempt files, the control event log, and run sessions. It asks for no input and writes nothing.
- Report flow: how long attempts spent in each state and from plan to finalize, as elapsed time and as active time, with the median and the 90th percentile.
- Report quality: attempts per task, review rejection rate, first-pass verification rate, and time from the failing test to the first passing verification.
- Report verification: runs per attempt, failed runs, and verification wall time.
- Report friction: stops by invariant code and by session stop reason, red exceptions by type, invalidations, lockouts, repoints, and reopens, failures that carry no blocked-state code counted by command name, and the human interventions already counted by `autonomy report`.
- Report cost: agent steps and completed tasks per run session. Tokens are reported as not observable, and appear only when a run session recorded host usage, with the source named.
- Split elapsed from active time with an idle-gap cutoff, so a night away does not count as work. The cutoff defaults to 30 minutes and is configurable.
- Record the runtime tool label (from `selectable-ide-tools`) on each new attempt and run session so the report can break results down by tool. Older records count as `unknown`.
- Withhold percentiles for fewer than five samples, and always show the sample size.
- **BREAKING**: none.

## Capabilities

### New Capabilities

- `performance-insights`: the insights command, its metrics, the active-time model, the sample guard, the tool breakdown, and the guarantee that it reads existing records and writes nothing.

### Modified Capabilities

None.

## Impact

- New `src/lib/insights.mjs` (record loading, time model, metrics), changes in `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/attempt.mjs` (record `tool` at creation), and `src/lib/run-session.mjs` (carry `tool` through the session reader).
- New `test/insights.test.mjs`, `test/insights-time.test.mjs`, and fixtures under `test/fixtures/insights/`.
- `README.md` and the `factory-run` and `factory-coordinator` skills mention the command; adapter copies and the adapter history are regenerated.
- Depends on `selectable-ide-tools` for the tool label. Without it every record is `unknown` and the by-tool cut has one bucket.
- `factory-reflection` builds on this change and reuses `src/lib/insights.mjs`.
- No new dependencies.

Out of scope:

- Tokens or cost the factory cannot observe, including numbers typed in or reported by the agent about itself.
- Any new event type or any new record the human has to fill in.
- Scoring model or agent quality, and measuring prompts typed into an IDE chat.
- A dashboard, a file export other than `--json`, or sending data anywhere.
