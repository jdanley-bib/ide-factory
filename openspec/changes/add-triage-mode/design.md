# Design: Add triage mode for defect investigation before implement (cloud-ready)

## Context

See `proposal.md` for motivation and scope. In the current architecture:

- `src/lib/board.mjs` and `src/lib/integration-config.mjs` project one OpenSpec change onto one Azure DevOps work item using `BOARD_STATE_DEFAULTS` (`new`, `ready`, `inProgress`, `waiting`, `blocked`, `inReview`, `readyForHumanReview`), with `board.states.ready` as the sole automation trigger for `idefactory board claim`.
- `src/lib/mcp-plan.mjs` plans revision-guarded Azure DevOps MCP operations that the cloud agent executes and acknowledges via `idefactory mcp ack`.
- `src/lib/blocked-states.mjs`, `src/lib/authority.mjs`, and `src/lib/failure-catalog.mjs` enforce a single closed table of invariants, authority levels (`agent`, `independent`, `human`), and truthful enforcement labels (`none`, `identity`, `principal`), rendered into templates via `scripts/build-guidance.mjs`.
- `src/lib/adapters.mjs` installs shared skills and commands across Grok Build, Claude Code, GitHub Copilot, and Cline (following the pattern recently used for `factory-intake` and `factory-product-draft`).
- `src/lib/writer-lease.mjs` partitions all CLI commands into `READ_ONLY` and `MUTATING` sets, and `src/lib/event-log.mjs` allowlists control event fields.

## Goals / Non-Goals

**Goals:**
- Provide a durable, cloud-ready triage state machine (`idefactory triage`) that reuses the existing MCP plan, blocked-state, authority, writer-lease, and event-log architecture without launching models from the CLI.
- Guarantee strict separation between triage (discovery/RCA/recommendation) and implement (`sync-tasks` -> `run` / `factory-cloud` Ready path), with a default human gate between them.
- Keep greenfield OpenSpec changes with no triage record completely unaffected.

**Non-Goals:**
- Adding a separate work queue or putting triage tasks into `.factory/work/`.
- Enabling auto-advance from triage to implement in this slice (only reserving the config surface).
- Changing `idefactory reflect submit` or adding tracker-specific write logic outside `board.mjs` / `mcp-plan.mjs`.

## Decisions

### 1. Dedicated `src/lib/triage.mjs` module and committed triage state (`.factory/triage/<change>.json`)

- **Decision**: Store triage lifecycle state in `.factory/triage/<change>.json` in the project worktree (mirroring `.factory/boards/<change>.json`, not the ephemeral local git-common-dir run store), and store the human/machine triage artifacts at `openspec/changes/<change>/triage-packet.json` and `openspec/changes/<change>/triage-packet.md`.
- **State machine**:
  - `investigating` — created by `triage start` or `triage claim` (`start` / `resume`).
  - `awaiting-human-approval` — entered by `triage record` once the packet validates; records a `triage-approval-required` blocked stop (actor `human`).
  - `approved-for-implement` — entered by `triage approve --decision fix`; resolves the open stop and unlocks `sync-tasks`, `run`, and `board claim` (Ready) for `<change>`.
  - `closed-no-fix` — entered by `triage approve --decision no-fix`; resolves the open stop and blocks implementation (`triage-state-conflict`).
  - `needs-reinvestigation` — entered by `triage reject`; allows a subsequent `triage claim` (`resume`) or `triage start` to investigate again and record an updated packet.
- **Rationale**: Cloud agents run in ephemeral containers and communicate across runs via git branches and board state. Storing `.factory/triage/<change>.json` alongside `.factory/boards/<change>.json` guarantees that a later cloud run claiming Ready can verify triage approval deterministically without needing local-store state.
- **Alternative considered**: Putting triage state inside `.factory/work/` or `.factory/orchestration/runs/`. Rejected because `.factory/work/` is exclusively the implement execution queue and `runs/` is local-store ephemeral state under `state.location: local`.

### 2. Fixed triage packet schema and dual-artifact output

- **Decision**: `idefactory triage record <change> --packet-file <file> [--triaged-by <id>] [--json]` reads a JSON file located outside the project worktree (matching `--evidence-file` hygiene so the worktree stays clean) and validates it against schema version `1`:
  - `schemaVersion`: `1`
  - `rca`: `{ proven: string[], assumed: string[], suspected: string[] }` (at least one entry across the three arrays; strings non-empty)
  - `repro`: `{ steps: string[], whyNaiveReproMisses: string }` (non-empty `steps` and non-empty `whyNaiveReproMisses`)
  - `introducingCandidates`: array of `{ kind: 'commit' | 'pr' | 'work-item', ref: string, confidence: 'high' | 'medium' | 'low', evidence: string }` (may be empty if unknown, but every entry MUST carry calibrated `confidence` and `evidence`; uncalibrated certainty values are rejected)
  - `recommendation`: `{ decision: 'fix' | 'no-fix' | 'needs-more-info', rationale: string, preferredOptionId?: string, fixScopeOptions: Array<{ id: string, summary: string, minimal: boolean, blastRadius: string, risks?: string[] }> }` (when `decision === 'fix'`, `fixScopeOptions` MUST be non-empty and include at least one `minimal: true` option)
  - `openQuestions`: array of `{ question: string, defaultAnswer?: string }`
  - `outOfScope`: non-empty `string[]` (explicitly stating no product invention and tracker write boundaries)
- On success, `triage record` writes `openspec/changes/<change>/triage-packet.json`, deterministically renders `openspec/changes/<change>/triage-packet.md` from it, updates `.factory/triage/<change>.json` (recording packet digest, `triagedBy`, and state `awaiting-human-approval`), records the `triage-approval-required` stop, and plans any configured board update. On validation failure, it writes nothing and throws `ClassifiedError('triage-packet-invalid', ...)`.
- **Rationale**: Machine-validated JSON prevents partial/free-form triage outputs from silently passing, while the rendered Markdown file makes human review in PRs or IDEs effortless and keeps both files in sync.
- **Alternative considered**: Parsing free-form Markdown headings. Rejected because heading parsers are brittle and fail to enforce calibrated confidence levels or Proven/Assumed/Suspected separation.

### 3. Board state machine separation and configurable tracker write policy

- **Decision**: Extend `BOARD_STATE_DEFAULTS` in `src/lib/integration-config.mjs` with:
  - `triage: 'Triage'` (trigger state, e.g. customizable to `'Gathering Requirements'`)
  - `triageInProgress: 'Triage In Progress'`
  - `triageWaiting: 'Waiting on Human'`
- Validation in `boardConfigErrors` (and therefore `idefactory doctor`):
  - `board.states.ready` MUST differ from every other state (including `triage`, `triageInProgress`, `triageWaiting`).
  - `board.states.triage` MUST differ from `ready`, `triageInProgress`, `inProgress`, `inReview`, and `readyForHumanReview` so triage claims cannot loop.
- Extend `AGENT_TRANSITIONS` in `src/lib/board.mjs` with `'triage-in-progress': 'triageInProgress'` and `'triage-waiting': 'triageWaiting'`. Keep `triage`, `ready`, `new`, and `done` forbidden in `board transition` so agents cannot self-retrigger either triage or implement.
- Reuse `readWorkItemSnapshot`, `commitBoardWork`, and `Test /rev` revision guards from `src/lib/board.mjs` for `idefactory triage claim` and `triage record`.
- Add optional `triage` config block in `.factory/config.json`:
  - `triage.boardWritePolicy`: `'comment-and-transition' | 'transition-only' | 'comment-only' | 'read-only'` (default `'comment-and-transition'` when `board` is configured; ignored/no-op when `board` is unconfigured):
    - `comment-and-transition`: updates triage board state (`triageInProgress`, `triageWaiting`), writes derived `Custom.OpenSpecChange` when blank on claim, and posts concise summary/stop comments.
    - `transition-only`: updates triage board state and writes derived `Custom.OpenSpecChange` when blank, without posting comments.
    - `comment-only`: posts concise summary/stop comments without changing work item state or fields.
    - `read-only`: plans or sends no board writes at all.
  - `triage.autoAdvancePolicy`: reserved for a future change (ignored/disabled in v1; human gate is always enforced).
- **Change naming on `idefactory triage claim`**: If `<change>` is omitted or `Custom.OpenSpecChange` is blank on the work item, `triage claim` deterministically derives `triage-wi-<id>` (and sets `Custom.OpenSpecChange` in the revision-guarded claim plan under `comment-and-transition` or `transition-only`). When both an explicit `<change>` and a non-empty `Custom.OpenSpecChange` are present, they MUST match.

## Workflow Diagram

```mermaid
flowchart TD
    subgraph Triggers["Triggers (Distinct from Ready)"]
        CT["Cloud: ADO work item enters<br/>board.states.triage<br/>(e.g. Gathering Requirements / Triage)"]
        LT["Local: Human runs<br/>/factory-triage"]
    end

    CT --> COORD["factory-coordinator<br/>routes to factory-triage"]
    LT --> COORD

    COORD --> CLAIM["idefactory triage claim (cloud)<br/>or idefactory triage start (local)<br/>• Validates tag, state, /rev guard<br/>• Derives triage-wi-&lt;id&gt; if blank<br/>• Moves board -> Triage In Progress*"]

    CLAIM --> INV["factory-triage (Read-Only Investigation)<br/>Session model + roles as needed:<br/>• lead / architect: scope &amp; blast radius<br/>• engineer: code trace, git history, repro<br/>• NO product code edits, NO .factory/work/,<br/>  NO PRs, NO reflect submit"]

    INV --> DRAFT["Optional Draft OpenSpec<br/>• proposal.md / design.md (marked draft)<br/>• No executable tasks.md yet"]
    DRAFT --> REC["idefactory triage record --packet-file<br/>• Validates fixed JSON schema<br/>• Writes triage-packet.json &amp; .md<br/>• State -> awaiting-human-approval<br/>• Moves board -> Waiting on Human*"]

    REC --> GATE{{"HUMAN GATE<br/>triage-approval-required<br/>(actor: human)<br/>Blocks board claim, sync-tasks, run"}}

    GATE -- "idefactory triage reject<br/>(--approver human)" --> REINV["State -> needs-reinvestigation<br/>(logged in decisions.md)"]
    REINV -. "Next triage claim<br/>decides: resume" .-> CLAIM

    GATE -- "idefactory triage approve<br/>--decision no-fix" --> NOFIX["State -> closed-no-fix<br/>(logged in decisions.md)<br/>Implement permanently blocked"]

    GATE -- "idefactory triage approve<br/>--decision fix" --> APPR["State -> approved-for-implement<br/>(logged in decisions.md)<br/>Resolves open human stop"]

    APPR --> STAFF["Human finalizes OpenSpec<br/>(proposal/design/specs/tasks.md)<br/>&amp; moves story -> Ready for Factory"]

    STAFF --> IMPL["Existing Implement Pipeline<br/>factory-cloud / factory-run:<br/>board claim (Ready) -> sync-tasks -> run<br/>-> engineer -> verify -> independent reviewer<br/>-> complete -> pr open"]
```

*\*Board writes respect `triage.boardWritePolicy` (`comment-and-transition`, `transition-only`, `comment-only`, or `read-only`).*
- **Rationale**: Keeps `Ready` as the unambiguous implement signal while allowing teams with existing Azure DevOps columns (e.g., `Gathering Requirements`) to bind triage triggers via `idefactory board configure --state-triage "..."`.

### 4. Authority, blocked states, writer lease, and event log integration

- **Authority (`src/lib/authority.mjs`)**:
  - `triage-approve`: `gate('human', 'identity', 'approve or close a triaged defect before implementation', { principalUnderV2: true })`
  - `triage-reject`: `gate('human', 'identity', 'reject a triage packet and request reinvestigation', { principalUnderV2: true })`
  - `triage-status`: `gate('agent', 'none', 'read triage session status', { actor: 'tooling' })`
  - `EVENT_GATES`: map `'triage.approved': 'triage-approve'` and `'triage.rejected': 'triage-reject'`.
- **Blocked states (`src/lib/blocked-states.mjs` & `src/lib/failure-catalog.mjs`)**:
  - `triage-approval-required`: `retry: 'only-after-change'`, options `[triage-approve, triage-status]`, actor `human`, level `human`.
  - Add `triage-packet-invalid`, `triage-state-conflict`, and `triage-record-missing` to `FAILURE_CATALOG` with `retry: 'only-after-change'`.
  - Record change-level `blocked.recorded` control event on `triage record` (so `approvals pending` and notifier hooks for human-level stops surface triage approvals automatically!) and emit `blocked.resolved` with `resolution: 'triage-approval'` when `triage approve` runs.
- **Writer lease (`src/lib/writer-lease.mjs`)**:
  - `READ_ONLY`: `'triage status'`
  - `MUTATING`: `'triage claim'`, `'triage start'`, `'triage record'`, `'triage approve'`, `'triage reject'`
- **Event log (`src/lib/event-log.mjs`)**:
  - Allowlist `triageState` and `packetDigest` fields if needed; reuse existing `change`, `workItemId`, `revision`, `decision`, `actor`, `by`, `level` fields.

### 5. Guarding the implement pipeline (`board claim`, `sync-tasks`, `run`)

- **Decision**: Add a shared helper `assertTriageAllowsImplement(project, change)` in `src/lib/triage.mjs`:
  - If `.factory/triage/<change>.json` does not exist -> return `{ allowed: true }` (greenfield OpenSpec changes work identically to today).
  - If state is `approved-for-implement` -> return `{ allowed: true }`.
  - If state is `closed-no-fix` -> fail with `ClassifiedError('triage-state-conflict', ...)` (or `triage-not-approved` in `board claim`).
  - Otherwise (`investigating`, `awaiting-human-approval`, `needs-reinvestigation`) -> fail with `BlockedError('triage-approval-required', ...)` in `sync-tasks` / `run`, and return `{ decision: 'triage-not-approved', next: null, plan: null }` (no board write) in `board claim`.
- **Rationale**: Makes it impossible for an agent or misconfigured board move to jump from an unapproved triage directly into `run` / `factory-cloud`, while imposing zero overhead on normal feature work.

### 6. `factory-triage` skill, `/factory-triage` command, and adapter separation

- **Decision**:
  - Add `{ name: 'factory-triage', description: 'Investigate a defect read-only, record a structured triage packet, and stop at a human gate' }` to `COMMANDS` in `src/lib/adapters.mjs`.
  - Create `templates/skills/factory-triage/SKILL.md` and `templates/commands/factory-triage.md` covering both local (`/factory-triage`) and cloud automation (triage-state board claim) workflows:
    - Read-only codebase/git/tracker investigation; optional draft `openspec/changes/<change>/proposal.md` and `design.md` (and optional thin `specs/`), explicitly marked draft and without writing `tasks.md` for immediate execution.
    - Build the triage packet JSON in the OS temp directory, run `idefactory triage record <change> --packet-file <file> --json`, remove the temp file, apply/ack any MCP board plan, and stop at the human gate.
    - Explicit **Never** list: never claim Ready implement work, never run `idefactory sync-tasks` or `idefactory run`, never invent product features beyond the defect, never open/edit/merge PRs, never run `idefactory reflect submit`, never self-approve (`idefactory triage approve`), never treat speculative git blame as certainty.
  - Update `templates/skills/factory-coordinator/SKILL.md`, `templates/skills/factory-cloud/SKILL.md`, `templates/factory/governance.md`, and `templates/fragments/instructions.md` to document the triage vs implement boundary and route triage requests to `factory-triage`.
  - Run `scripts/build-guidance.mjs` to regenerate `## Blocked states and authority` across all templates (which will automatically include `triage-approve` and `triage-reject` in the human-gates list) and update the human-only phrasing allowlist test entries.

## Risks / Trade-offs

- **[Risk] Existing tests asserting exact `COMMANDS`, `BOARD_STATE_DEFAULTS`, or `AUTHORITY` counts/lists fail** -> **Mitigation**: Update adapter, board, authority, and command-help conformance tests alongside implementation, and run `npm test` to verify all drift and conformance suites pass.
- **[Risk] Cloud triage agent commits draft OpenSpec / triage-packet artifacts to a branch without opening a PR, leaving them hard for a human to view** -> **Mitigation**: Document in `factory-triage` that local sessions leave artifacts in the working tree/branch, while cloud triage sessions commit `openspec/changes/<change>/triage-packet.{json,md}` (and any draft proposal/design) to `triage/<change>` (or `factory/<change>`) and post the concise RCA/recommendation summary to the tracker work item via the planned board comment (subject to `triage.boardWritePolicy`) without opening a PR.
- **[Risk] Triage claim before `openspec/changes/<change>/` exists could create inconsistent change names between triage and later implement** -> **Mitigation**: `triage claim` validates the change name against the same `CHANGE_NAME` regex and the work item's `board.changeField`, records it in `.factory/triage/<change>.json`, and `triage record` writes into `openspec/changes/<change>/` so the exact same change name carries through to `sync-tasks` and `board claim` (Ready).

## Migration Plan

- **Backward compatibility**: Projects without `board` config or without `.factory/triage/` records experience zero breaking changes. Existing `board` configs gain default `triage`, `triageInProgress`, and `triageWaiting` states automatically via `readBoardConfig` fallback merging (`{ ...BOARD_STATE_DEFAULTS, ...(board.states || {}) }`).
- **Upgrade path**: Running `idefactory upgrade` installs `factory-triage` across selected IDE adapters and updates unmodified `factory-coordinator`, `factory-cloud`, rules, and `governance.md` while preserving edited files per existing adapter ownership rules.
- **Rollback**: Removing `.factory/triage/<change>.json` returns a change to standard OpenSpec handling without affecting `.factory/work/` or `.factory/boards/`.
