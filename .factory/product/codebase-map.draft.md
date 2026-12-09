<!-- idefactory:template:unfilled -->
# Codebase Map (Draft)

Review this draft and promote/merge into `.factory/product/codebase-map.md` (removing the unfilled marker) to accept.

## Top-level layout
- `src/cli.mjs` and `src/lib/`: Core CLI entry point and modular ESM libraries (installation/upgrade in `install.mjs`, adapters in `adapters.mjs` and `adapter-sync.mjs`, work queue and packets in `work.mjs` and `queue.mjs`, bounded run orchestration in `orchestrate.mjs`, governance and `doctor` in `govern.mjs`, product context in `product-context.mjs`, CLI help catalog in `command-help.mjs`) [SOURCE: package.json, src/cli.mjs, src/lib/].
- `templates/`: Shipped templates copied or rendered into target projects — `templates/factory/` (team state, charters, `product/` templates), `templates/skills/`, `templates/commands/`, `templates/cursor/`, `templates/copilot/`, `templates/cline/`, and `templates/adapter-history.json` [SOURCE: templates/, src/lib/layout.mjs].
- `openspec/`: Project OpenSpec root with `openspec/config.yaml`, canonical capability specs under `openspec/specs/`, active changes under `openspec/changes/`, and archived changes under `openspec/changes/archive/` [SOURCE: openspec/config.yaml, openspec/specs/].
- `test/` and `support/`: Node `node:test` test suite (`npm test` runs `node --import ./support/hermetic-test-env.mjs --test`) and hermetic test environment helpers [SOURCE: package.json, test/].
- `scripts/`: Maintenance scripts such as `scripts/build-adapter-history.mjs` (rebuilds `templates/adapter-history.json` after template changes) [SOURCE: test/adapter-history.test.mjs].

## Key boundaries
- Checked-in IDE adapter directories (`.cursor/`, `.claude/`, `.github/`, `.agents/`, `.cline/`) must stay in sync with `templates/` and `templates/adapter-history.json`, enforced by `test/adapters-render.test.mjs` and `test/adapter-history.test.mjs` [SOURCE: test/adapters-render.test.mjs, test/adapter-history.test.mjs].
- `.factory/` holds this repo's own factory state; machine run state is kept out of the worktree when `state.location` is `local`, while human records (`.factory/product/`, `.factory/decisions.md`, `.factory/agents/`, config) stay tracked [SOURCE: openspec/specs/shared-team-state/spec.md].
- Verification commands: `npm test` (unit/integration suite), `npm run secretlint` (secret scan), `node src/cli.mjs upgrade --dry-run` (adapter sync check), and `npx openspec validate --specs` (spec validation) [SOURCE: package.json, README.md].
