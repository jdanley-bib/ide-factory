# Watchdog automation

`idefactory` launches no model from the CLI (`governance.md` rule 2). Instead, `idefactory watchdog scan --json` is a read-only command that reports stalled run sessions and recommends one action per session (`resume`, `restart-with-fresh-context`, or `escalate`). A scheduled automation or agent runs the scan, applies the recommended action, and records what it did with `idefactory watchdog ack`.

## Schedule recipe (every 15 minutes)

Run the watchdog automation every 15 minutes (`*/15 * * * *`):

- **Cursor Automation / Cloud Agent:** schedule a recurring trigger every 15 minutes with the prompt below.
- **cron (for read-only alerting or triggering an agent):**
  ```cron
  */15 * * * * cd /path/to/project && idefactory watchdog scan --json
  ```

Configure the stall threshold in `.factory/config.json` (default 30 minutes, valid range 5..1440):

```json
{
  "watchdog": {
    "stallThresholdMinutes": 30
  }
}
```

## Automation prompt

Use this prompt for the scheduled watchdog agent:

> Run `idefactory watchdog scan --json`.
> - If `stalled` is empty, stop and report nothing to do.
> - For each entry in `stalled`:
>   - `resume`: run `idefactory run --change <change>` (or `--resume` if paused) to continue from the checkpoint.
>   - `restart-with-fresh-context`: inspect the checkpoint and stop reason, start a fresh step or `--new-run` within `run.maxNewRunsPerDay`, and do not repeat the same failing diff.
>   - `escalate`: do not retry; report the stalled session, stop reason, and checkpoint to a human.
> - After handling each entry, run:
>   `idefactory watchdog ack <runId> --action <recommendedAction> --actor watchdog-automation --reason "<short summary>"`
