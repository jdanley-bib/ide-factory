# IDE Factory

A software factory that runs inside Grok Build, GitHub Copilot, Claude Code, and Cline. The human defines what to build with [OpenSpec](https://openspec.dev). `.factory/work/` is the only execution queue. Shared team memory lives in `.factory/`. The IDE's own model does the work. The CLI does not launch a model.

This README is a hub: the quick version below, then one linked doc per topic. Full flags, gates, tiers, and evidence rules live in the linked docs, not here.

## Add it to a project

From a checkout of this repository:

```bash
npm install
npm link

cd /path/to/your-project
idefactory init
idefactory setup
idefactory doctor
```

`init` creates `.factory/` and the adapters for the tools you select; `setup` records the test command and governance mode; `doctor` checks the install. Refresh a newer factory later with `idefactory upgrade`, which keeps your edits and reports conflicts. Full setup flags, tool selection, adapter upgrades, migrations, and the installed-file tree are in [Install, tools, and upgrades](docs/install-and-tools.md).

## How a change gets built

1. You author an OpenSpec change. The Product Owner drafts the value brief, the Analyst the discovery brief, and the Product Manager the requirements brief, each for human review.
2. Plan it: `idefactory sync-tasks <change>` turns each unchecked box into one work item under `.factory/work/`.
3. Build it: `/factory-build` for one item, or `idefactory run --change <name> --until human-gate` for a bounded loop. The implementer writes the code and validating tests, then records CLI verification evidence; a failing test is optional. A different role reviews (a security reviewer first, when the item is security-sensitive).
4. Accept it: gated tiers need a demo and PO acceptance — `idefactory demo record`, `idefactory accept-outcome`, then human `idefactory accept` — plus the tier's definition-of-done items, before `idefactory complete` finalizes the attempt.

Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD and the reviewer id differs from the implementer. The full lifecycle, routing, and commands are in [Team and workflow](docs/team-and-workflow.md); gates, risk tiers `T0`–`T3`, definition-of-done, and PO acceptance are in [Gates, tiers, and done](docs/gates-tiers-and-done.md).

## The team

Ten roles, one per step; each packet names one role and carries only that role's charter and history:

| Role | Agent | Primary work |
| --- | --- | --- |
| Lead | `lead` | Planning, bounded runs, full pipeline |
| Product Owner | `product-owner` | Intake and value brief |
| Analyst | `analyst` | Discovery brief |
| Product Manager | `product-manager` | Requirements brief |
| Architect | `architect` | Architecture proposal |
| Engineer | `engineer` | Implementation |
| Test Engineer | `test-engineer` | Test strategy |
| Security Reviewer | `security-reviewer` | Security validation |
| Reviewer | `reviewer` | Review |
| Scribe | `scribe` | Team memory |

## Gates and stops

Profile human gates and scoped approvals guard `accept`, `complete`, and `code-review`; external effects (`publish`, `deploy`, `spend`, `account`) always need authorization (`idefactory authorize` first). Risk tiers, definition-of-done, and the demo/PO chain are covered in [Gates, tiers, and done](docs/gates-tiers-and-done.md); blocked states, lockouts, and recovery are in [Attempts, evidence, and recovery](docs/attempts-evidence-and-recovery.md).

## Commands

`idefactory help <command>` prints usage, flags, and examples for one command; the complete table is in [Commands](docs/commands.md).

## Documentation

- [Install, tools, and upgrades](docs/install-and-tools.md) — setup, tool selection, adapter upgrade, migrations, run-state location.
- [Team and workflow](docs/team-and-workflow.md) — roster and routing, plan/build/review lifecycle, product context, triage and scrap.
- [Gates, tiers, and done](docs/gates-tiers-and-done.md) — risk tiers `T0`–`T3`, approvals, plan review, definition-of-done, demo and PO acceptance.
- [Attempts, evidence, and recovery](docs/attempts-evidence-and-recovery.md) — attempt lifecycle, transition evidence, red, blocked states, lockouts, reflection.
- [Commands](docs/commands.md) — every `idefactory` command, reconciled against `idefactory help --json`.
- [Cloud runs from an Azure DevOps board](docs/cloud-and-board.md) — board mirror and cloud runs, with the [cloud acceptance runbook](docs/cloud-acceptance.md) and its [acceptance records](docs/acceptance/azure-devops-mcp.md).
- [Watchdog automation](docs/watchdog-automation.md) — the scheduled stalled-session scan recipe.

Behavior specs are in [`openspec/specs/`](openspec/specs/); change proposals by Jason are in [`openspec/changes/`](openspec/changes/).

## This repository's CI

These workflows live in this repository. `idefactory init` does not copy them into adopting projects.

On pull request and push, the `baseline` job uses Node 24 and runs `npm ci`, `npm test`, `npm audit --audit-level=high`, and `npx openspec validate --all`. A separate secret-scan job runs secretlint. The `sast` job uses Python 3.14, installs pinned Semgrep on the runner immediately before `node scripts/run-semgrep.mjs`, and fails if that scan cannot run. `npm test` does not download Semgrep.

On a `vX.Y.Z` tag, the release workflow uses Node 24, writes a CycloneDX SBOM from the lockfile, and attests that SBOM with `actions/attest-build-provenance` (SLSA provenance v1). It does not claim SLSA Build L2 or L3.

`.github/branch-review-controls.json` declares the `baseline` check, one approving review, and no force-push on `main`. GitHub does not enforce that declaration until an admin enables the ruleset.

## Develop

```bash
npm install
npm test
```

Local engines are Node.js 20 or newer. This repository's CI uses Node 24 and, for the Semgrep install, Python 3.14.
