---
name: factory-scrap
description: >
  Preview and scrap an in-flight OpenSpec change and all associated .factory/
  metadata so starting over begins from scratch. Use when the user says
  /factory-scrap or asks to scrap a change. Human-confirmed only. The IDE
  session model does the work.
---

# Factory scrap

You help a human cleanly scrap an in-flight OpenSpec change and all of its per-change `.factory/` metadata so starting over on the same user story begins from scratch. The IDE session model does the work. **Never scrap a change autonomously.**

1. Always run the read-only preview first:
   `idefactory scrap <change> --dry-run --json`
2. Present the complete preview to the human:
   - Every file and directory that would be removed (`remove`).
   - Every active change-scoped approval that would be revoked via sibling `.revoked.json` (`revokeApprovals`).
   - Every unclosed run session that would be closed in `ledger.jsonl` (`closeRunSessions`).
   - Any active project-wide reviewer lockout warning (`activeLockout` — scrap does not clear lockouts).
   - Whether a local `factory/<change>` branch or linked worktree exists (`git`), noting that keeping the branch blocks future `board claim`, `sync-tasks`, and `run` with `scrapped-branch-present` until deleted or renamed, or `--delete-branch` can delete an unattached local branch during scrap.
   - Any external Azure DevOps work item or pull request URLs (`externalWarnings` — scrap never mutates remote trackers or PRs).
3. Stop and wait for explicit human confirmation of:
   - the exact `<change>` name,
   - their identity (`--by <id>`, and verified principal flags under policy version 2),
   - the audit reason (`--reason "<why>"`), and
   - whether to pass `--delete-branch` for an unattached local `factory/<change>` branch.
4. Do **not** run mutating `idefactory scrap ... --confirm` before the human explicitly confirms.
5. After explicit confirmation, run:
   `idefactory scrap <change> --by <id> --reason "<why>" --confirm [--delete-branch] --json`
6. Report the result, including any remaining manual follow-ups (unresolved lockout, retained local branch, or remote work item / PR URLs).

<!-- idefactory:owned -->
