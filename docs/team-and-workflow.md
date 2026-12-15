# Team and workflow

Who does each step of a change, how the work gets planned and queued, and the routine commands that move work along. The short version is the lifecycle in the [README](../README.md).

## The team

The roster is 10 roles (`ROLES` in `src/lib/layout.mjs`, installed as `.factory/team.md` with one charter and history per role). Each step names one role, and that role's packet carries only that role's charter and history.

| Role | Agent | Primary work | Supporting | Review |
| --- | --- | --- | --- | --- |
| Lead | `lead` | OpenSpec planning, bounded runs, full pipeline | — | Lead |
| Product Owner | `product-owner` | Intake and value brief | Lead | Human PO |
| Analyst | `analyst` | Discovery brief | Lead | Human PO |
| Product Manager | `product-manager` | Requirements brief | Lead | Human PO |
| Architect | `architect` | Architecture proposal | Lead | Lead |
| Engineer | `engineer` | Implementation | Test Engineer | Reviewer |
| Test Engineer | `test-engineer` | Test strategy, Playwright | Engineer | Reviewer |
| Security Reviewer | `security-reviewer` | Security validation | Engineer | Reviewer |
| Reviewer | `reviewer` | Review | Lead | Lead |
| Scribe | `scribe` | Team memory (does not implement product code) | Lead | Lead |

Routing intent to primary role: intake/value brief → Product Owner; discovery brief → Analyst; requirements brief → Product Manager; OpenSpec planning → Lead; architecture → Architect; implementation → Engineer; test strategy → Test Engineer; security validation → Security Reviewer; review → Reviewer; team memory → Scribe; bounded multi-task run and full pipeline → Lead.

## How a change gets built

1. You author an OpenSpec change (`/opsx-propose` or equivalent). The factory will not invent the product for you. `tasks.md` is the human plan. Early shaping is role work: the Product Owner drafts the value brief (`/factory-intake`), the Analyst drafts the discovery brief (`/factory-discover`), and the Product Manager drafts the requirements brief (`/factory-requirements`) from the discovery brief, each for human review.
2. Plan with `/factory-plan`, or run `idefactory sync-tasks <change>`. Each unchecked box becomes one work item under `.factory/work/`. Optional `factory:` YAML under a checkbox sets kind, roles, checks, dependencies, and `specs`. `specs: [cli-help]` names the delta specs under `openspec/changes/<change>/specs/` whose requirements the work packet carries as its Scenarios; without it the packet carries every ADDED and MODIFIED requirement, and it always states the change's `## Why`. A task appended later gets its own item, and a checked task that never had an item is ignored. When the task list changes in a way sync cannot match, see [Reconciling a changed task list](attempts-evidence-and-recovery.md#reconciling-a-changed-task-list). For tiers with a plan-review gate, a human records `idefactory plan approve` before the run proceeds (see [Gates, tiers, and done](gates-tiers-and-done.md#plan-review)).
3. Build one item with `/factory-build`, or run a bounded loop with `/factory-run` / `idefactory run --change <name> --until human-gate`. `/factory-full` is explore, then propose if needed, then plan and run. Each step names one role and only that role's charter and history.
4. The implementer writes the code that satisfies the work packet's scenarios, with validating tests, then records CLI verification evidence. A failing test is optional. When the work item's security profile is `security-sensitive`, or its checks include a security-patterned kind such as threat-review, sast, secret, or audit, the security reviewer runs before the product reviewer. `verificationProfile` alone does not start that stage. The reviewer is a different role from the implementer.
5. Finalize an accepted attempt with `idefactory complete <change> <id> --attempt <attemptId>`. Completion fails closed unless every required check has a passing CLI record bound to the current clean HEAD and the reviewer id differs from the implementer; gated tiers also require their definition-of-done items and PO acceptance (see [Gates, tiers, and done](gates-tiers-and-done.md)). A journal under `.factory/orchestration/finalizations/` lets an interrupted finalization resume without rewriting the plan.

```mermaid
flowchart TD
  author["Human authors OpenSpec"]
  queue[".factory/work/"]
  packet["One role packet"]
  build["Implementer: code and validating tests, then verify"]
  security{"Security stage required?"}
  secReview["Security reviewer"]
  review["Reviewer, different role"]
  gate{"Human gate required?"}
  approval["Scoped approval"]
  complete["idefactory complete"]
  done["Work item done, task checked"]

  author --> queue
  queue --> packet
  packet --> build
  build --> security
  security -->|yes| secReview
  security -->|no| review
  secReview --> review
  review --> gate
  gate -->|yes| approval
  gate -->|no| complete
  approval --> complete
  complete --> done
```

Grok Build and Claude slash commands, and the Copilot skills of the same names, are `/factory-status`, `/factory-intake`, `/factory-discover`, `/factory-requirements`, `/factory-triage`, `/factory-plan`, `/factory-build`, `/factory-run`, `/factory-full`, `/factory-review`, `/factory-setup`, `/factory-product-draft`, and `/factory-scrap`. Cline workflows use the filename, for example `/factory-status.md`. Those 13 commands are a subset of the 20 shipped skills; `factory-cloud`, `factory-coordinator`, `factory-debug`, `factory-governance`, `factory-openspec`, `factory-tdd`, and `factory-verify` are skills without a slash command. See [Install, tools, and upgrades](install-and-tools.md#the-shared-skill-directory) for the per-tool destinations.

## Product context

`idefactory init` and `idefactory upgrade` scaffold five short human-authored templates under `.factory/product/`: `vision.md`, `personas.md`, `glossary.md`, `constraints.md`, and `codebase-map.md`. Neither command overwrites an existing file. Each untouched template starts with `<!-- idefactory:template:unfilled -->`.

- **Role packets:** `idefactory next` and `idefactory run` include a `Product context` section with the `.factory/product/` file paths and bounded excerpts (400 characters per file, 2000 characters total) of filled files while keeping single-role charter and history isolation intact. Unfilled template text is not excerpted.
- **IDE-session drafting:** Run `/factory-product-draft` (the `factory-product-draft` skill) to have the IDE session model draft unfilled `.factory/product/` files from this repository and human-provided material, with no web research. Drafts keep `<!-- idefactory:template:unfilled -->` at the top so the human must review and remove the marker to accept each file, never overwrite already-filled files (writing `.factory/product/<name>.draft.md` instead), and tag every drafted claim as `[SOURCE: ...]` or `[ASSUMPTION]`. The CLI never launches a model.
- **Doctor warnings:** `idefactory doctor` reports missing, unfilled, or pending `.draft.md` files under `.factory/product/` as warnings, not errors.

## Triage and scrapping

Defects enter read-only: `idefactory triage start` opens a triage session, `idefactory triage record --packet-file <file>` validates and records the packet and stops at a human gate, and `idefactory triage approve` or `idefactory triage reject` records the human decision (`triage claim` decides whether a cloud triage run starts for a tracker item; `triage status` reports session state). Implementation never starts from triage without that human decision. To start a change over from scratch, preview with `idefactory scrap <change> --dry-run`, then remove the change directory and all per-change factory metadata with `idefactory scrap <change> --by <id> --reason "text" --confirm` (add `--delete-branch` for its `factory/<change>` branch).

## Parked work and watchdog

A work item parked on an ad-hoc human decision is held out of `next` and `run` and cannot be completed. `idefactory work unpark <taskId> --reason "<decision>"` returns it, and refuses to bypass active approvals, lockouts, or unsatisfied dependencies. Separately, `idefactory watchdog scan --json` is read-only and reports stalled run sessions with a recommended action (`resume`, `restart-with-fresh-context`, or `escalate`); record the action taken with `idefactory watchdog ack`. The scheduled-automation recipe is in [Watchdog automation](watchdog-automation.md).
