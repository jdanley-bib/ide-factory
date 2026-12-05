# Factory team memory

This directory is shared team state for the IDE factory.

OpenSpec (`openspec/`) is the human plan. `.factory/work/` is the only execution queue. Attempts and evidence live under `.factory/attempts/` when `state.location` is `project`. When it is `local`, the default for a new project in a git worktree, the run state the tool writes (attempts, the work index and items, run sessions, the event log, the ledger, the active change, the current note, and blocked-state records) lives under `idefactory/` in the git common directory and is never part of a commit. Approvals, decisions, exceptions, agent histories, methods, and configuration stay in `.factory/` and in git. Move an existing project with `idefactory upgrade --state local --dry-run`, then without `--dry-run`.
