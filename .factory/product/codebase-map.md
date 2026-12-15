# Codebase Map

## Top-level layout
- `src/cli.mjs` and `src/lib/`: Core CLI entry point and modular ESM libraries (installation/upgrade in `install.mjs`, adapters in `adapters.mjs` and `adapter-sync.mjs`, work queue and packets in `work.mjs` and `queue.mjs`, attempt lifecycle and zero-JSON intents in `attempt.mjs` and `attempt-intent.mjs`, bounded run orchestration in `orchestrate.mjs`, plan review and value briefs in `plan-review.mjs` and `value-brief.mjs`, risk tiers in `risk-tiers.mjs`, demo evidence in `demo-evidence.mjs`, governance and `doctor` in `govern.mjs`, product context in `product-context.mjs`, CLI help catalog in `command-help.mjs`).
- `templates/`: Shipped templates copied or rendered into target projects — `templates/factory/` (team state, charters, `product/` templates, `stop-rules.md`, `tiers.json`), `templates/skills/`, `templates/commands/`, `templates/cursor/`, `templates/copilot/`, `templates/cline/`, and `templates/adapter-history.json`.
- `openspec/`: Project OpenSpec root with `openspec/config.yaml`, canonical capability specs under `openspec/specs/`, active changes under `openspec/changes/`, and archived changes under `openspec/changes/archive/`.
- `test/` and `support/`: Node `node:test` test suite (`npm test` runs `node --import ./support/hermetic-test-env.mjs --test`) and hermetic test environment helpers.
- `scripts/`: Maintenance scripts such as `scripts/build-adapter-history.mjs` (rebuilds `templates/adapter-history.json` after template changes) and `scripts/build-guidance.mjs` (regenerates `templates/factory/stop-rules.md` from the authority tables).
- `docs/`: Living documentation linked from the `README.md` hub — `docs/install-and-tools.md`, `docs/team-and-workflow.md`, `docs/gates-tiers-and-done.md`, `docs/attempts-evidence-and-recovery.md`, `docs/commands.md`, and `docs/cloud-and-board.md` — plus the cloud acceptance runbook (`docs/cloud-acceptance.md`), provider records under `docs/acceptance/`, and the watchdog automation recipe (`docs/watchdog-automation.md`).
- `tools/`: Reference integrations not installed by `idefactory init`, currently `tools/ado-bridge/` (Azure DevOps service-hook filter for cloud runs).

## Key boundaries
- Checked-in IDE adapter directories (`.cursor/`, `.claude/`, `.github/`, `.agents/`, `.cline/`) must stay in sync with `templates/` and `templates/adapter-history.json`, enforced by `test/adapters-render.test.mjs` and `test/adapter-history.test.mjs`.
- `.factory/` holds this repo's own factory state; machine run state is kept out of the worktree when `state.location` is `local`, while human records (`.factory/product/`, `.factory/decisions.md`, `.factory/agents/`, config) stay tracked.
- Verification commands: `npm test` (unit/integration suite), `npm run secretlint` (secret scan), `node src/cli.mjs upgrade --dry-run` (adapter sync check), and `npx openspec validate --specs` (spec validation).
