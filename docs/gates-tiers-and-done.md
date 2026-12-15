# Gates, tiers, and done

Human gates, scoped approvals, the T0–T3 risk tiers, definition-of-done, and the demo/PO acceptance chain that a gated slice must pass before `idefactory complete`.

## Gates and stops

`security-sensitive` and `release` profiles ship with `humanGate: true`; other shipped profiles do not. When required, `accept`, `complete`, and `code-review` need a scoped approval bound to change, task, action, and clean source revision (distinct approver, <= 24h expiry); `code-review` is required by `T2`/`T3` tiers and is never waived by `humanGate: false`. The approvable actions are exactly `accept`, `complete`, `code-review`, `publish`, `deploy`, `spend`, and `account`. External effects (`publish`, `deploy`, `spend`, `account`) are bound to change and `--target` and are never waived by `humanGate: false`. Run read-only `idefactory authorize --change <name> --action <action> --target <name>` first; on `authorized: false`, stop and quote its `reason` and `approve` command. Standing authorizations (`--standing`, policy v2) cover one external-effect action/target up to `governance.standingMaxHours` (default 168). `idefactory revoke` ends an approval without editing the original record.

```bash
idefactory approve <id> --note "what you are allowing" --change <name> --task <id> --action accept --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory approve <id> --note "staging deploys" --change <name> --action deploy --target staging --standing --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso>
idefactory revoke <id> --note "why it ended"
idefactory reject <id> --note "why not"
```

### What a run request covers

A human request to run (or run the full pipeline for) a change covers `sync-tasks`, `run`, `verify`, and `complete` for that change only. `approve`, `ci scaffold`, archive, and spec sync remain separate human requests, and the cover never waives a profile human gate, lockout, `HALT`, budget stop, or independent review. Before any external effect, run `idefactory authorize` and proceed only on `authorized: true`.

## Risk tiers

Each work item has an effective risk tier `T0`–`T3`, declared in `.factory/tiers.json` (scaffolded by `init` when absent, preserved when present). The shipped template is:

| Tier | Label | Required checks | Plan review | Outcome acceptance | Human code review |
| --- | --- | --- | --- | --- | --- |
| `T0` | trivial | `lint`, `build` | No | No | No |
| `T1` | standard | `unit`, `acceptance` | Yes | Yes | No |
| `T2` | sensitive | `unit`, `integration`, `contract`, `sast`, `secret-scan`, `dependency-audit` | Yes | Yes | Yes |
| `T3` | release-or-regulatory | `unit`, `build`, `integration`, `contract`, `sast`, `secret-scan`, `dependency-audit`, `change-record` | Yes | Yes | Yes, with verified approval and policy v2 |

A tier's `review` object may also set `verifiedApproval` and `requirePolicyV2` (both true only for `T3` in the shipped template). `pathRules` in the same file set a tier floor by glob: the shipped rules floor `**/payments/**`, `**/auth/**`, and `**/pii/**` at `T2`. A work item's proposed tier comes from its value-brief slice (`riskTier`) or item metadata, otherwise the task classifier assigns one; the effective tier is at least the highest matching path-rule floor.

Override with `idefactory tier set <change> <task> <T0|T1|T2|T3>`: raising a tier needs no decision record, while lowering a tier below a matching path-rule floor requires `--by` and `--reason` and appends the decision to `.factory/decisions.md`. Required checks resolve from the effective tier's check list plus any explicit item checks (`idefactory requirements <change> <task>` prints the resolved set). A project with no `.factory/tiers.json` falls back to `.factory/profiles.json` for required-check resolution.

## Plan review

Tiers with `planReview` (T1–T3 in the shipped template) stop at a human plan gate: `idefactory plan approve <change> --approver <id> --note "<why>"` records approval bound to the current `value-brief.md` and `tasks.md` SHA-256 digest, so a plan edited after approval no longer matches. The gate is a human decision under policy v2 when a principal verifier is configured; it is not satisfied by the PO agent's own brief.

## Notifying people who must act

`idefactory approvals pending [--json]` (read-only) lists open `human` stops and expiring approvals. Optional `"notify"` hooks in `.factory/config.json` (`reminderWindowMinutes`, `timeoutSeconds`, `hooks` with `command` argv such as `notify-send`, `osascript`, or `BurntToast`, or `webhook` reading `urlEnv` such as `IDEFACTORY_TEAMS_WEBHOOK`) run once on human-level stops and when `idefactory approvals pending --notify` is scheduled via `cron`, systemd, launchd, or Task Scheduler. Hooks receive codes and ids only, never hold authority, and never alter exit codes. See `idefactory help approvals pending` for details.

## Definition of done

`.factory/definition-of-done.json` lets a project declare, per tier, what must be true before a slice is done beyond verified code. `init` scaffolds the shipped template; a project with no such file enforces no definition-of-done items, and an invalid file fails closed (`doctor` reports it; `complete` refuses rather than falling back). The shipped template declares:

| Tier | Items |
| --- | --- |
| `T0` | (none) |
| `T1` | `demo-accepted` (derived, `po-acceptance`), `metric-and-baseline-recorded` (manual), `tracker-updated` (manual) |
| `T2` | The `T1` items, plus `flag-recorded` (manual) and `release-note-present` (derived, `path` `CHANGELOG.md`) |
| `T3` | The `T2` items, plus `change-archived` (derived, `change-archived`, `when: after-complete`) |

A `manual` item is satisfied by a recorded confirmation — `idefactory confirm-done <attemptId> --item <id> --by <id> --value "<text>"` appends it to the attempt (never by the implementer, never for an undeclared or derived item, and confirmations are append-only). A `derived` item is evaluated by the CLI from existing records and repo state, never asserted by the caller: `po-acceptance` iff the latest PO verdict is `ACCEPT` or `ACCEPT_WITH_FOLLOWUP` with a bound human acceptance that is not stale, `path` iff the declared path exists, and `change-archived` iff the change is under `openspec/changes/archive/`. `complete` checks items whose `when` is `complete` (the default) for the work item's effective tier and names every missing item together; `after-complete` items never block completion.

## Demo evidence and PO acceptance

For tiers with `outcomeAcceptance` (T1–T3 in the shipped template), passing checks are not the end: the slice's outcome is judged against a recorded demo.

1. **Record the demo.** `idefactory demo record <attemptId> --script <file> --artifact <path>...` stores the script and artifacts by `sha256:` digest under factory run-state (`.factory/demo/`), bound to the current clean HEAD, after a secrets scan and size limits; the attempt record holds only stored paths, digests, and sizes. `idefactory demo status <attemptId>` (read-only, exits zero either way) reports the latest record as `valid`, `stale`, or `missing`, per acceptance criterion coverage.
2. **PO agent verdict.** `idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id>` appends a verdict bound by the CLI to the latest demo and the value-brief slice it judged; callers never supply digests or revisions. `REJECT_OUTCOME` requires at least one `--unmet "<criterion>"` and returns the attempt to the implementer (the next packet lists the unmet criteria). `ACCEPT_WITH_FOLLOWUP` requires `--follow-up "<draft slice text>"` and appends that draft follow-up slice to `value-brief.md` in the same command (no task or work item is created). A missing or stale demo is refused.
3. **Human PO acceptance.** `idefactory accept <attemptId> --by <human-po-id>` binds the human's acceptance to the digest of the latest PO verdict and holds final authority; it refuses when there is no verdict or the latest verdict is `REJECT_OUTCOME`. This is distinct from `idefactory attempt accept`, which records the reviewer verdict.
4. **Complete.** For a gated tier, `complete` refuses until the latest PO verdict is `ACCEPT` or `ACCEPT_WITH_FOLLOWUP` with a bound, non-stale human acceptance (which is exactly what a derived `demo-accepted` definition-of-done item checks). Tiers without `outcomeAcceptance`, and projects with no `tiers.json`, skip the gate.
