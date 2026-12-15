# ide-adapters Specification

## Purpose
Installs the same factory skills, slash commands, and rules for Cursor, GitHub Copilot, and Claude Code.

## Requirements

### Requirement: Shared command set
The system SHALL install the status, intake, discover, requirements, triage, plan, build, run, full, review, setup, product-draft, and scrap commands for each selected tool: slash commands for Grok Build and Claude Code, workflow files for Cline, and skills of the same names for GitHub Copilot.

#### Scenario: Command files
- **WHEN** init finishes with `--tools grok-build,claude`
- **THEN** each selected tool has adapter files for status, intake, discover, requirements, triage, plan, build, run, full, review, setup, product-draft, and scrap
- **AND** each command directs the IDE to its corresponding factory skill

#### Scenario: Cline workflow files
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/workflows/` contains `factory-status.md`, `factory-intake.md`, `factory-discover.md`, `factory-requirements.md`, `factory-triage.md`, `factory-plan.md`, `factory-build.md`, `factory-run.md`, `factory-full.md`, `factory-review.md`, `factory-setup.md`, `factory-product-draft.md`, and `factory-scrap.md`
- **AND** each workflow directs Cline to the same factory skill as the matching Grok Build command

#### Scenario: Copilot has skills for every command name
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.agents/skills` contains a skill named for each command including `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, and `factory-scrap`

### Requirement: No model launcher
Installed factory skills SHALL tell the IDE session to do the work. Installed factory skills and commands SHALL NOT direct the CLI to launch a model process.

#### Scenario: Adapter instructions
- **WHEN** installed factory skills are inspected
- **THEN** they state that the IDE session model does the work
- **AND** installed factory skills and commands contain no instruction for the factory CLI to launch a model

#### Scenario: Cline adapter instructions
- **WHEN** installed Cline skills and Cline workflow commands are inspected
- **THEN** `.cline/skills/factory-coordinator/SKILL.md` states that the IDE session model does the work
- **AND** those Cline files contain no instruction for the factory CLI to launch a model

### Requirement: Narrow activation
The Cursor rule SHALL tell the agent to follow factory skills when the human asks the factory to plan, build, review, or report status, and SHALL tell the agent to stay out of unrelated work.

#### Scenario: Rule file
- **WHEN** `.cursor/rules/factory.mdc` is read
- **THEN** it states that unrelated requests are left alone

### Requirement: Upgrade refreshes adapters only
`idefactory upgrade` SHALL refresh factory-owned adapter files, including the Cline rule, Cline skills, and Cline workflow commands, only when they are unmodified relative to a known baseline, and SHALL preserve and report an edited file instead of replacing it. Upgrade SHALL NOT replace an existing decisions log.

#### Scenario: Upgrade keeps decisions
- **WHEN** `decisions.md` has a custom entry and upgrade runs
- **THEN** the custom entry remains

#### Scenario: Upgrade refreshes a Cline skill
- **WHEN** a factory-owned file under `.cline/skills/` matches an earlier factory rendering and upgrade runs
- **THEN** that file matches the current factory skill again
- **AND** the custom decisions entry remains

#### Scenario: Upgrade preserves an edited Cline skill
- **WHEN** a factory-owned file under `.cline/skills/` holds project edits, its template changed, and upgrade runs
- **THEN** that file is byte-for-byte unchanged
- **AND** the upgrade report lists it as preserved

### Requirement: Cline skill copies
When `cline` is selected, the system SHALL install the same factory skill directories under `.cline/skills/` that it installs for the other tools.

#### Scenario: Skill directories
- **WHEN** init finishes with `--tools cline`
- **THEN** `.cline/skills/` contains `factory-coordinator`, `factory-openspec`, `factory-intake`, `factory-discover`, `factory-requirements`, `factory-triage`, `factory-build`, `factory-run`, `factory-full`, `factory-governance`, `factory-tdd`, `factory-verify`, `factory-debug`, `factory-setup`, `factory-status`, `factory-plan`, `factory-review`, `factory-product-draft`, and `factory-scrap`
- **AND** each of those directories contains `SKILL.md`

### Requirement: Cline narrow activation
The Cline rule SHALL tell the agent to follow factory skills for factory plan, build, review, or status requests, and SHALL tell the agent to leave unrelated work alone.

#### Scenario: Cline rule file
- **WHEN** `.cline/rules/factory.md` is read
- **THEN** it states that unrelated requests are left alone

### Requirement: Single Cline rule tree
The system SHALL install the factory Cline rule, skills, and workflows only under `.cline/` and SHALL NOT create `.clinerules/`.

#### Scenario: Legacy tree absent
- **WHEN** init finishes in a project that had no `.clinerules/` directory
- **THEN** `.clinerules/` does not exist

### Requirement: No Cline queue
Installing the Cline adapter SHALL NOT create a work queue other than `.factory/work/` and SHALL NOT add a Cline orchestration command.

#### Scenario: Queue stays shared
- **WHEN** init finishes
- **THEN** `.factory/work/index.json` exists
- **AND** `.cline/` does not contain a `work/` directory

### Requirement: Setup skill confirms before writing
The installed factory-setup skill SHALL tell the human which test command it proposes, and SHALL NOT run `idefactory setup` until the human confirms or corrects that command and the governance mode. The skill SHALL NOT instruct the session to hand-edit the check registry.

#### Scenario: Unconfirmed command
- **WHEN** the skill has proposed a test command and the human has not confirmed or corrected it
- **THEN** the skill does not run `idefactory setup`

#### Scenario: Confirmed command
- **WHEN** the human confirms or corrects the test command and names the governance mode
- **THEN** the skill runs `idefactory setup` with those values as flags

### Requirement: Skills pass transition evidence by file
The installed `factory-build` and `factory-run` skills SHALL instruct using the zero-JSON intent commands (`attempt ready`, `attempt handoff`, `attempt accept`, `attempt reject`) first. When `attempt transition` is used directly, they SHALL instruct passing `--evidence-file` outside the project, removing that file afterward, and giving only one of `--evidence` and `--evidence-file`.

#### Scenario: Skills prefer intent commands
- **WHEN** the installed `factory-build` or `factory-run` skill is read
- **THEN** it instructs using `idefactory attempt ready` and `idefactory attempt handoff` for routine implementer transitions

#### Scenario: Skills name the file option
- **WHEN** the installed factory-build or factory-run skill is read
- **THEN** it names `--evidence-file` for direct `attempt transition` calls
- **AND** it names `--evidence` as the inline alternative and says to give only one

#### Scenario: Skills keep the file out of the project
- **WHEN** the installed factory-build or factory-run skill is read
- **THEN** it tells the session to create any direct evidence file in the operating system temporary directory
- **AND** it tells the session to remove the file after the command whether it succeeds or fails

#### Scenario: Every shipped copy
- **WHEN** the factory skills in `templates/skills` and each shipped IDE skill directory are read
- **THEN** each copy carries the same intent-first and evidence-file guidance

### Requirement: Skills point to CLI help
The installed `factory-build`, `factory-run`, `factory-verify`, `factory-tdd`, and `factory-governance` skills SHALL tell the session to run `idefactory help <command>` for usage and the evidence schema of a factory command, and not to read the CLI implementation to learn them. Every installed copy of each skill SHALL carry the same wording.

#### Scenario: Build skill names help
- **WHEN** the installed `factory-build` skill is read
- **THEN** it tells the session to run `idefactory help attempt transition` for the states and evidence keys
- **AND** it tells the session not to read the CLI source for usage

#### Scenario: Every skill in the list points to help
- **WHEN** the installed `factory-run`, `factory-verify`, `factory-tdd`, and `factory-governance` skills are read
- **THEN** each one names `idefactory help` as the place to learn command usage

#### Scenario: Every copy carries the wording
- **WHEN** the skill copies for the Cursor, Claude, GitHub, Agents, and Cline adapters are compared with the template
- **THEN** each copy has the same help guidance as the template

#### Scenario: Upgrade delivers the wording
- **WHEN** a project installed before this change runs `idefactory upgrade`
- **THEN** its unmodified skill copies are replaced with the versions that point to help
- **AND** a skill copy the project changed or pinned is left alone and reported

### Requirement: Reviewers and implementers rely on valid evidence
The generated factory-review command in each adapter, every shipped copy of the factory-build and factory-verify skills, and the reviewer charter template SHALL say that a valid verification record is relied on and not re-run, that the reviewer still reviews the change independently and runs a focused check when the change warrants it, and that a stale record is re-run with `verify run`. None SHALL tell the reviewer or implementer to re-run every required check when every record is valid.

#### Scenario: Review command names reliance
- **WHEN** init finishes in a new project
- **THEN** the factory-review command in each of the four adapters says a valid record is relied on and a stale record is re-run

#### Scenario: Build and verify skills carry the same wording
- **WHEN** the factory-build and factory-verify skills in the templates and in each shipped IDE skill directory are read
- **THEN** each carries the same reliance wording

#### Scenario: Charter applies to new installs
- **WHEN** init creates a reviewer charter in a project that has none
- **THEN** the charter carries the reliance wording
- **AND WHEN** upgrade runs in a project whose reviewer charter already exists
- **THEN** the existing charter is left unchanged

### Requirement: Pull-request guidance names the legal steps
Installed factory guidance SHALL name `idefactory pr open`, `idefactory pr comment`, and `idefactory pr capture` as the only legal pull-request steps. It SHALL say the agent never merges.

#### Scenario: Rule names the legal pull-request steps
- **WHEN** the installed Cursor factory rule is read
- **THEN** it names `pr open`, `pr comment`, and `pr capture` as the only legal pull-request steps
- **AND** it says the agent never merges

#### Scenario: Run guidance names no other pull-request command
- **WHEN** the installed factory-run skill is read
- **THEN** it does not name another pull-request command as legal

### Requirement: A run request covers the routine steps
Installed factory guidance SHALL say that a human request to run, or to run the full pipeline, for a change covers `sync-tasks`, `run`, `verify`, and `complete` for that change, with the attempt, red, and method records those steps involve, and that the agent does not ask the human again before each of them. The cover SHALL end when the run stops, and SHALL NOT extend to another change.

#### Scenario: Rule states the cover
- **WHEN** the installed Cursor factory rule is read
- **THEN** it says a request to run or to run the full pipeline covers `sync-tasks`, `run`, `verify`, and `complete` for that change

#### Scenario: Run skill does not wait before routine steps
- **WHEN** the installed factory-run skill is read
- **THEN** it does not tell the agent to wait for the human before `sync-tasks`, `verify`, or `complete` once a run was requested

#### Scenario: Another change is not covered
- **WHEN** the installed guidance is read
- **THEN** it says the cover applies to the requested change only

### Requirement: Separate requests remain
Installed factory guidance SHALL say that `approve`, `ci scaffold`, archive, and spec sync each need a separate human request, and that `--new-run` is for budget stops within the configured new-run cap and is not passed after `vacuous-red`, which clears when the red is resolved.

#### Scenario: Archive still waits
- **WHEN** the installed factory-coordinator skill is read
- **THEN** it says archive and spec sync run only on a separate human request

#### Scenario: Approve is the human's record
- **WHEN** the installed factory-governance skill is read
- **THEN** it says the agent does not run `approve` for itself

#### Scenario: New run is bounded
- **WHEN** the installed factory-run skill is read
- **THEN** it says `--new-run` is limited by the new-run cap and is not passed after `vacuous-red`

### Requirement: External effects need an authorization check
Installed factory guidance SHALL tell the agent, before any action with an external effect (publish, deploy, spend, creating an account), to run `idefactory authorize` and to proceed only when it reports `authorized: true`. When it reports `authorized: false`, the guidance SHALL tell the agent to stop and report the reason and the `approve` command, and not to ask whether it may proceed when the report says `authorized: true`.

#### Scenario: Check before a deploy
- **WHEN** the installed factory-governance skill is read
- **THEN** it tells the agent to run `idefactory authorize` before a deploy and to stop on `authorized: false`

#### Scenario: Authorized does not prompt
- **WHEN** the installed rule is read
- **THEN** it does not tell the agent to ask the human when `authorize` reports `authorized: true`

### Requirement: Enforced gates are not waived by the cover
Installed factory guidance SHALL say that the cover does not waive a true profile human gate, an active lockout, `HALT`, a run budget stop, or independent review.

#### Scenario: Gates named
- **WHEN** the installed factory-run skill is read
- **THEN** it names the profile human gate, lockouts, `HALT`, budget stops, and independent review as still applying

### Requirement: One wording across adapters
The routine-steps block and compact stop-rules pointer SHALL be identical in every shipped rule and target skill in `templates` and each installed adapter path. Full stop rules SHALL live once in generated `.factory/stop-rules.md` (source `templates/factory/stop-rules.md`), installed and upgraded as a factory-owned file. A test SHALL fail on any pointer or reference drift.

#### Scenario: One copy differs
- **WHEN** one shipped copy carries a different routine-steps block or stop-rules pointer
- **THEN** the drift test fails naming that file

#### Scenario: Upgrade preserves an edited file
- **WHEN** upgrade runs and an installed adapter file or `.factory/stop-rules.md` was edited
- **THEN** the edited file is preserved and reported

### Requirement: Blocked-state guidance is generated
`scripts/build-guidance.mjs` SHALL generate one canonical stop-rules reference (`templates/factory/stop-rules.md` → `.factory/stop-rules.md`) from the authority and blocked-state tables, and a compact `## Blocked states and authority` pointer in each target rule and skill linking to it. A test SHALL fail when the reference or any pointer differs from the rendered output.

#### Scenario: Block lists the human gates
- **WHEN** the generated `.factory/stop-rules.md` reference is read
- **THEN** it lists each gate the authority table marks `human`
- **AND** it does not list a gate marked `independent` as human-only

#### Scenario: Table change updates one reference file
- **WHEN** a gate's level or command changes in the authority or blocked-state table and `scripts/build-guidance.mjs` runs
- **THEN** `templates/factory/stop-rules.md` is updated
- **AND** the skill templates pointing to `.factory/stop-rules.md` do not need to change

#### Scenario: Table change without regenerate
- **WHEN** a gate's level changes in the authority table and the reference is not regenerated
- **THEN** the guidance check fails naming `templates/factory/stop-rules.md`

### Requirement: Blocked-state guidance content
The generated `.factory/stop-rules.md` reference SHALL tell the agent to act on the first supported `agent` or `independent` option, use a non-implementer identity for `independent`, ask a person only for `human` gates, stop on `retry: never`, resolve condition stops without `--new-run`, and use `--new-run` only for budget stops within the cap. Target rules and skills SHALL link to `.factory/stop-rules.md`.

#### Scenario: Condition stop guidance
- **WHEN** `.factory/stop-rules.md` is read
- **THEN** it says a `vacuous-red` stop clears when resolved and that the agent runs again without `--new-run`

#### Scenario: Independent identity
- **WHEN** `.factory/stop-rules.md` is read
- **THEN** it says an `independent` option needs an identity other than the implementer's and may be run by an agent

#### Scenario: Skill points to the generated reference
- **WHEN** the installed `factory-run` skill or Cursor rule is read
- **THEN** its `## Blocked states and authority` section directs the agent to `.factory/stop-rules.md` instead of repeating the full tables inline

### Requirement: Human-only phrasing is reviewed
Every occurrence of "ask the human", "only the human", "only a human", or "wait for the human" in a shipped template SHALL match an entry in the guidance allowlist that names either a gate the authority table marks `human` or a reserved reason of `product-decision` or `install-decision`. A test SHALL fail for an occurrence with no entry or with an entry whose gate is not human-level.

#### Scenario: Unlisted phrase
- **WHEN** a template gains "ask the human first" with no allowlist entry
- **THEN** the guidance test fails naming the file

#### Scenario: Entry with a non-human gate
- **WHEN** an allowlist entry names a gate whose level is `independent`
- **THEN** the guidance test fails naming that entry

#### Scenario: Vacuous red is not human-only
- **WHEN** the shipped `factory-tdd`, `factory-verify`, and `factory-build` skills are read
- **THEN** none tells the agent to ask the human first on `vacuous-red`
- **AND** each says a `vacuous-red` result from an optional red run needs no recovery

### Requirement: Copilot commands are skills
For GitHub Copilot, the factory SHALL NOT generate `.github/prompts/factory-*.prompt.md`. The skills `factory-status`, `factory-plan`, and `factory-review` SHALL exist in the shared skill set and SHALL direct the session to `factory-coordinator`, `factory-openspec`, and the reviewer charter. The existing `factory-build`, `factory-run`, `factory-full`, and `factory-setup` skills SHALL serve as those four commands.

#### Scenario: No prompt files
- **WHEN** init finishes with `--tools copilot`
- **THEN** `.github/prompts/` holds no `factory-*.prompt.md`

#### Scenario: Status skill
- **WHEN** `.agents/skills/factory-status/SKILL.md` is read
- **THEN** it directs the session to the `factory-coordinator` skill and states that the IDE session model does the work

#### Scenario: Prompt files from an earlier install
- **WHEN** a project selects `copilot` through `tools set` and holds unmodified `factory-*.prompt.md` files
- **THEN** those files are retired

### Requirement: Grok Build naming
Generated help, skills, commands, rules, and documentation SHALL call the tool Grok Build and SHALL NOT call it Cursor, except where the text names the alias `cursor`, a `.cursor/` path, or the OpenSpec tool id `cursor`.

#### Scenario: Generated text
- **WHEN** the generated rule, skills, and command files are read
- **THEN** none says "Cursor" outside an alias, a `.cursor/` path, or the OpenSpec tool id

#### Scenario: Paths unchanged
- **WHEN** init finishes with `--tools grok-build`
- **THEN** the rule is at `.cursor/rules/factory.mdc` and the commands are under `.cursor/commands/`

### Requirement: Cloud skill names no single IDE
The installed `factory-cloud` skill SHALL refer to the agent's own Azure DevOps MCP connection and to the automation that started the run, and SHALL NOT name Cursor or any other single IDE as the only way to reach Azure DevOps or to start a run. Its operation rules SHALL be unchanged.

#### Scenario: Skill wording
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it does not say Azure DevOps is reached only through Cursor's connection
- **AND** it still names `idefactory board claim`, `idefactory mcp ack`, and the never-merge rule

### Requirement: Reflection guidance
Installed factory guidance SHALL tell the agent to run `idefactory reflect run` when a run stops, SHALL say that `idefactory reflect submit` runs only in a local session, never in a cloud run, and SHALL say that the agent does not run `idefactory reflect share on` for itself, because sharing is a project decision.

#### Scenario: Run skill
- **WHEN** the installed `factory-run` skill is read
- **THEN** it tells the agent to run `idefactory reflect run` when the run stops

#### Scenario: Cloud skill
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it names `idefactory reflect run` and says never to run `idefactory reflect submit`

#### Scenario: Sharing is the project's choice
- **WHEN** the installed `factory-governance` skill is read
- **THEN** it says the agent does not run `idefactory reflect share on`
- **AND** it says `idefactory reflect submit` is allowed only when `idefactory authorize --action share-report` reports `authorized: true`

#### Scenario: Every copy carries the wording
- **WHEN** the skill copies in each skill directory in use are compared with the template
- **THEN** each carries the same reflection guidance

### Requirement: Verify skills name the verification command and the optional red
The installed factory-build, factory-tdd, and factory-verify skills SHALL name `idefactory verify run` and SHALL describe `--red` as optional evidence. They SHALL tell the session to stop on `infrastructure-failure` and to continue on `vacuous-red`. They SHALL NOT instruct the session to send a pass boolean, a red object, or a verification object on an attempt transition.

#### Scenario: Verify skill does not invent a payload
- **WHEN** the installed factory-verify skill is read
- **THEN** it names `idefactory verify run`
- **AND** it does not instruct the session to attach a pass boolean to an attempt transition

#### Scenario: Build skill continues on vacuous red
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session that a `vacuous-red` result from an optional red run means the behavior already exists and that work continues

#### Scenario: Build skill stops on infrastructure failure
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session to stop on `infrastructure-failure`

#### Scenario: Red is described as optional
- **WHEN** the installed factory-build, factory-tdd, and factory-verify skills are read
- **THEN** each describes `--red` as optional and none requires it before production code

### Requirement: Skills keep the red exception warnings
The installed factory-build skill SHALL name `idefactory red reuse` and `idefactory red waive` as human-authorized options for anyone who records red evidence. It SHALL tell the session to warn the human that a waiver before the system is stuck is discouraged, and to pass `--acknowledge-not-stuck` only after the human acknowledges that warning.

#### Scenario: Build skill names the exceptions
- **WHEN** the installed factory-build skill is read
- **THEN** it names `idefactory red reuse` and `idefactory red waive`
- **AND** it tells the session to ask the human before running either

#### Scenario: Skill warns before an unstuck waiver
- **WHEN** the installed factory-build skill is read
- **THEN** it tells the session to warn that a waiver before the system is stuck is discouraged
- **AND** it tells the session to pass `--acknowledge-not-stuck` only after the human acknowledges the warning

### Requirement: Adapters carry the scenario review wording
Every generated factory-review command, in the Cursor, Claude Code, GitHub Copilot, and Cline adapters, and every shipped copy of the factory-build skill SHALL carry the same scenario review wording as the source templates. None SHALL tell the reviewer to accept only if a failing test was written first, or say acceptance requires red evidence.

#### Scenario: Generated review commands
- **WHEN** init finishes in a new project
- **THEN** the review command in each of the four adapters tells the reviewer to check each packet scenario against the diff and its tests
- **AND** none contains failing-test-first wording

#### Scenario: Shipped build skill copies
- **WHEN** the factory-build skill in `templates/skills` and in each shipped IDE skill directory is read
- **THEN** each carries the same scenario review wording

#### Scenario: Upgrade restores the scenario wording
- **WHEN** a generated review command holds the earlier conditional red wording and upgrade runs
- **THEN** it holds the scenario wording

### Requirement: Governance guidance names the abandon path
Every shipped copy of the factory-governance skill, and the shipped governance baseline, SHALL name `idefactory attempt abandon` as the way to conclude a live attempt that cannot be rejected. They SHALL state that it needs an identity other than the implementer, keeps all evidence, grants no verdict, and does not bypass a lockout, HALT, or the retry cap.

#### Scenario: Governance skill copies
- **WHEN** the factory-governance skill in `templates/skills` and in each shipped IDE skill directory is read
- **THEN** each names `idefactory attempt abandon` and its identity rule
- **AND** each says it does not bypass a lockout, HALT, or the retry cap

#### Scenario: Governance baseline
- **WHEN** the shipped governance baseline is read
- **THEN** it names `idefactory attempt abandon` and says it keeps all evidence

#### Scenario: Not described as human-only
- **WHEN** the guidance names the abandon path
- **THEN** it does not call the action human-only, because the authority table marks it `independent`

### Requirement: Guidance states who resolves a lockout

Every shipped copy of the factory-governance skill, and the living documentation (the `README.md` hub and its linked `docs/` files), SHALL state that a lockout is resolved by any identity other than the locked agent, that policy version 2 requires a verified principal, and that the factory does not verify that the resolver is a person.

#### Scenario: Resolver rule in the governance skill

- **WHEN** the factory-governance skill copies are read
- **THEN** each states the distinct-identity rule and the policy version 2 principal rule

#### Scenario: Resolver rule in the README

- **WHEN** the documentation section on reviewer lockouts is read
- **THEN** it states the same rule and does not call the resolver a human

### Requirement: Review guidance covers a security rejection
Every shipped copy of the factory-review skill and the shipped security-reviewer charter SHALL tell a security reviewer who rejects work in `security-checking` to record the rejection with `attempt transition <attemptId> rejected`, verdict `REJECT`, and a `securityReviewerId`, and then to request the lockout as for any rejection.

#### Scenario: Review guidance
- **WHEN** the factory-review skill copies and the security-reviewer charter are read
- **THEN** each describes the security rejection transition with its verdict and reviewer identity
- **AND** each describes the lockout request

#### Scenario: Upgrade restores the wording
- **WHEN** a generated copy holds the earlier wording and upgrade runs
- **THEN** it holds the current wording

### Requirement: Instruction section states the gate freeze

The shared instruction section that init and upgrade write between the `idefactory:start` and `idefactory:end` markers of `AGENTS.md`, `.github/copilot-instructions.md`, and `CLAUDE.md` SHALL state that no gate, check, or lockout is added without a statement, in the proposal that adds it, of the observed friction or outcome it serves and the cost it adds, and that existing gates stay as they are. Text outside the markers SHALL NOT change.

#### Scenario: Init writes the freeze
- **WHEN** init finishes with `--tools copilot`
- **THEN** the marked section of `AGENTS.md` and of `.github/copilot-instructions.md` contains the gate-freeze statement

#### Scenario: Upgrade adds the freeze to an unmodified section
- **WHEN** a project holds an earlier shipped rendering of the section and upgrade runs
- **THEN** the section contains the gate-freeze statement
- **AND** text outside the markers is unchanged

#### Scenario: Edited section is preserved
- **WHEN** the marked section holds project edits and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as preserved

### Requirement: Cloud skill
Init and upgrade SHALL install a `factory-cloud` skill beside the other factory skills. It SHALL state that the IDE session model does the work, that a board claim decides whether the run begins, that `--new-run` is used only when the claim decides `resume`, and that Azure DevOps is reached only through the operations the CLI prints. The coordinator skill SHALL route a board claim request to `factory-cloud`.

#### Scenario: Cloud skill installed
- **WHEN** init runs
- **THEN** `.cursor/skills/factory-cloud/SKILL.md` exists and names `idefactory board claim`
- **AND** the coordinator skill names `factory-cloud`

### Requirement: Cloud skill keeps gates
The `factory-cloud` skill SHALL state that the agent never merges, approves for itself, resolves a lockout, calls the MCP with `autoComplete`, `bypassReason`, `vote`, or an abandon status, clears `HALT`, moves a story to ready or done, or runs `idefactory red waive` or `idefactory red reuse`.

#### Scenario: Cloud skill keeps gates
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it says the agent never merges and uses `--new-run` only for a `resume` decision

### Requirement: Intake skill and coordinator routing
Init and upgrade SHALL install the `factory-intake` skill beside the other factory skills. The `factory-intake` skill SHALL state that the IDE session model does the work, that it drafts `openspec/changes/<change>/value-brief.md` following the Product Owner charter, that unevidenced claims are marked `ASSUMPTION`, and that the Product Owner role refuses to approve its own brief. The `factory-coordinator` skill SHALL route `/factory-intake` and value-brief intake requests to `factory-intake`.

#### Scenario: Intake skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-intake/SKILL.md`
- **AND** the coordinator skill names `factory-intake`

### Requirement: Triage skill and coordinator routing
Init and upgrade SHALL install `factory-triage` beside the other factory skills. It SHALL state that the IDE session model does the work, that triage is read-only defect investigation distinct from `factory-run` and `factory-cloud`, that it records a schema-valid packet via `idefactory triage record` and stops at a human gate, and that it never claims Ready work, opens PRs, invents features, or runs `reflect submit`. `factory-coordinator` SHALL route triage requests to `factory-triage`.

#### Scenario: Triage skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-triage/SKILL.md` naming `idefactory triage claim`, `idefactory triage record`, and the human-gate stop
- **AND** the coordinator skill routes triage requests to `factory-triage`

#### Scenario: Cloud skill separates Ready implement from triage
- **WHEN** the installed `factory-cloud` skill is read
- **THEN** it states that `factory-cloud` handles Ready implement work only and directs triage-state work items to `factory-triage`

### Requirement: Scrap skill previews before human confirmation
The installed `factory-scrap` skill SHALL instruct the IDE session to run `idefactory scrap <change> --dry-run --json` first, present the complete removal inventory and any local branch or external tracker/PR warnings to the human, and SHALL NOT run mutating `idefactory scrap --confirm` until the human explicitly confirms the change name, identity, and reason.

#### Scenario: Unconfirmed scrap stops after dry-run
- **WHEN** the `factory-scrap` skill is read
- **THEN** it directs the agent to run `--dry-run` first and wait for explicit human confirmation before passing `--confirm`
- **AND** it states that agents must never scrap a change autonomously

### Requirement: Skill and README size budgets are enforced

Each shipped skill template under `templates/skills/*/SKILL.md` and each agent-relevant budgeted section of the living documentation (`README.md` or a linked `docs/` file, as named in the guidance test's budget table) SHALL have an explicit UTF-8 byte budget enforced by a guidance test. When any skill file or budgeted documentation section exceeds its budget, the test SHALL fail naming the file or section, its actual byte count, and its budget.

#### Scenario: Skill exceeds its size budget

- **WHEN** a shipped skill file under `templates/skills/*/SKILL.md` exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that skill file, its actual size, and its budget

#### Scenario: Budgeted README section exceeds its size budget

- **WHEN** a budgeted agent-read section of the living documentation exceeds its configured byte budget
- **THEN** the guidance budget test fails naming that section heading, its actual size, and its budget

#### Scenario: All shipped skills and budgeted README sections fit within budget

- **WHEN** the guidance budget test runs on the repository
- **THEN** every shipped skill template and every budgeted documentation section is at or below its byte budget

### Requirement: Instruction section routes to product context
The shared instruction section that init and upgrade write between the `idefactory:start` and `idefactory:end` markers of `AGENTS.md`, `.github/copilot-instructions.md`, and `CLAUDE.md` SHALL route the session to `.factory/product/` product context (vision, personas, glossary, constraints, codebase map). Text outside the markers SHALL NOT change.

#### Scenario: Init writes the product routing
- **WHEN** init finishes with `--tools copilot`
- **THEN** the marked section of `AGENTS.md` and of `.github/copilot-instructions.md` names `.factory/product/` as the product-context location

#### Scenario: Upgrade adds the routing to an unmodified section
- **WHEN** a project holds an earlier shipped rendering of the section and upgrade runs
- **THEN** the section gains the `.factory/product/` routing bullet
- **AND** text outside the markers is unchanged

#### Scenario: Edited section is preserved
- **WHEN** the marked section holds project edits and upgrade runs
- **THEN** the file is unchanged
- **AND** the report lists it as preserved

### Requirement: Discover skill and coordinator routing
Init and upgrade SHALL install the `factory-discover` skill beside the other factory skills. The skill SHALL state that the IDE session model does the work, that it drafts `openspec/changes/<change>/discovery-brief.md` following the Analyst charter from human-provided sources only with no network calls, and that unevidenced claims are marked `ASSUMPTION`. The `factory-coordinator` skill SHALL route `/factory-discover` and discovery-brief requests to `factory-discover`.

#### Scenario: Discover skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-discover/SKILL.md`
- **AND** the coordinator skill names `factory-discover`

### Requirement: Requirements skill and coordinator routing
Init and upgrade SHALL install the `factory-requirements` skill beside the other factory skills. The skill SHALL state that the IDE session model does the work and that it drafts `openspec/changes/<change>/requirements.md` per the Product Manager charter, from human-provided sources only, asking for a discovery brief or confirmation when none exists. `factory-coordinator` SHALL route `/factory-requirements` requests to it.

#### Scenario: Requirements skill installed
- **WHEN** init runs
- **THEN** each selected tool's skill directory contains `factory-requirements/SKILL.md`
- **AND** the coordinator skill names `factory-requirements`

### Requirement: Living documentation is a README hub and linked docs

`README.md` SHALL be a concise hub (overview, quickstart, lifecycle summary, and pointers), and each living topic's detail SHALL live in exactly one `docs/` file the hub links. The hub SHALL link every living file under `docs/`.

#### Scenario: Hub links each living doc

- **WHEN** `README.md` is read
- **THEN** it links `docs/install-and-tools.md`, `docs/team-and-workflow.md`, `docs/gates-tiers-and-done.md`, `docs/attempts-evidence-and-recovery.md`, `docs/commands.md`, and `docs/cloud-and-board.md`
- **AND** it links the existing `docs/cloud-acceptance.md` and `docs/watchdog-automation.md`

#### Scenario: Detail has one home

- **WHEN** a reader needs the normative detail for one topic, such as risk tiers or transition evidence
- **THEN** that detail lives in a single linked `docs/` file
- **AND** the hub carries only a short summary and a link to it
