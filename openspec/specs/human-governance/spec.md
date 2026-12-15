# human-governance Specification

## Purpose
Records human approvals for spend and publishing, and reports whether a factory install is complete.

## Requirements

### Requirement: Approval record
`idefactory approve` SHALL write a scoped file under `.factory/approvals/` and append `.factory/decisions.md` without performing publish, deploy, or spend. The file SHALL include note, change, task, source revision, action, approver, issuance, expiry, and policy version (plus target for external effects; standing authorizations replace task and revision with the standing marker and target). Missing scope fields SHALL write nothing.

#### Scenario: Approve
- **WHEN** approve runs with an id, a note, and every scope field
- **THEN** an approval file containing the note exists and `decisions.md` contains the id

#### Scenario: Incomplete approval
- **WHEN** approve runs with an id and a note and omits a scope field
- **THEN** no approval file is written
- **AND** `decisions.md` gains no entry for that id

#### Scenario: Deploy approval carries its target
- **WHEN** approve runs for `deploy` with a target
- **THEN** the approval file contains the target

#### Scenario: Deploy without a target
- **WHEN** approve runs for `deploy` without a target
- **THEN** no approval file is written

### Requirement: Verified approval principal
When governance policy version is 2, the file SHALL also contain a verified principal and the approver SHALL equal that principal's subject. Without a confirmed principal, policy version 2 SHALL write nothing. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Policy version 2 requires a verified principal
- **WHEN** policy version is 2 and approve runs with every scope field but no confirmed principal
- **THEN** no approval file is written
- **AND** `decisions.md` gains no entry

#### Scenario: Confirmed principal is stored
- **WHEN** policy version is 2 and the configured verifier confirms the principal
- **THEN** the approval file contains that provider, subject, issuer, and verifiedAt
- **AND** the approver equals the subject

### Requirement: Rejection record
`idefactory reject` SHALL record the rejection in `decisions.md`.

#### Scenario: Reject
- **WHEN** reject runs with an id
- **THEN** `decisions.md` contains a rejected entry for that id

### Requirement: Reviewer lockout note
`idefactory lockout` SHALL create a versioned lockout with immutable creation data naming its id, agent, reviewer, reason, and time, and SHALL NOT delete product files. An active lockout SHALL block completion. `idefactory lockout resolve <id>` SHALL require a resolver distinct from the locked agent and a reason, and SHALL write one immutable resolution event instead of deleting creation history. When governance policy version is 2, that resolver SHALL be a verified principal.

#### Scenario: Lockout file
- **WHEN** lockout runs with an agent and a reason
- **THEN** `.factory/orchestration/lockouts/` contains creation data naming that agent and a printed lockout id
- **AND** completion is blocked while no resolution event exists

#### Scenario: Resolve lockout
- **WHEN** lockout resolve runs for an active id with a distinct resolver and a reason
- **THEN** one resolution event names the resolver, reason, and time
- **AND** that lockout no longer blocks completion

#### Scenario: Idempotent resolution
- **WHEN** the same resolution command is repeated with the same resolver and reason
- **THEN** it succeeds without writing a second resolution event

#### Scenario: Conflicting resolution
- **WHEN** a resolved lockout is resolved with a different resolver or reason
- **THEN** the command exits with an error and preserves both existing event files

#### Scenario: Legacy lockout resolution
- **WHEN** lockout resolve names the exact basename of an existing legacy `*lockout*.md` note
- **THEN** a resolution event preserves a reference to that note
- **AND** the legacy lockout no longer blocks completion without being renamed or deleted

#### Scenario: Policy version 2 resolver
- **WHEN** policy version is 2 and lockout resolve names a resolver that is not a verified principal
- **THEN** the command exits with an error and writes no resolution event

### Requirement: Doctor
`idefactory doctor` SHALL exit non-zero when `.factory/` or a required adapter file is missing, including `.cline/rules/factory.md` and `.cline/skills/factory-coordinator/SKILL.md`. It SHALL also exit non-zero when the install has no recorded test decision, or when governance policy version is 2 and no principal verifier argv is configured. It SHALL exit zero when the required files exist, a test decision is recorded, and a policy version 2 install has a verifier argv.

#### Scenario: Missing install
- **WHEN** doctor runs in an empty directory
- **THEN** the exit code is non-zero

#### Scenario: Healthy install
- **WHEN** doctor runs after init and setup has recorded a test argv or an explicit no-test decision, and policy version is not 2 without a verifier
- **THEN** the exit code is zero

#### Scenario: Missing Cline adapter
- **WHEN** doctor runs in a project that has factory state and is missing `.cline/rules/factory.md` or `.cline/skills/factory-coordinator/SKILL.md`
- **THEN** the exit code is non-zero
- **AND** the report names the missing Cline path

#### Scenario: Missing test decision
- **WHEN** doctor runs after init and the install has no test argv and no explicit no-test decision
- **THEN** the exit code is non-zero
- **AND** the report names the missing test decision

#### Scenario: Strict install without a verifier
- **WHEN** governance policy version is 2 and no principal verifier argv is configured
- **THEN** the exit code is non-zero
- **AND** the report names the missing verifier

### Requirement: Doctor policy report
Doctor SHALL report the governance policy version. Policy version 1 SHALL NOT by itself warn that gate approvals are unbound from a verified principal, and that version SHALL NOT by itself make the exit non-zero.

#### Scenario: Policy version is reported
- **WHEN** doctor runs on a healthy install
- **THEN** the report names the governance policy version

#### Scenario: Policy version 1 warning
- **WHEN** doctor runs on a healthy install whose governance policy version is 1
- **THEN** the exit code is zero
- **AND** the report does not warn that approvals are unbound from a verified principal

### Requirement: Unmapped check kind
Doctor SHALL name every profile check kind with no `checks.json` entry. That SHALL be a warning unless an open work item requires the kind, in which case it SHALL be an error that names the item, the kind, and the `checks add` command that registers it. An advisory kind SHALL only be a warning.

#### Scenario: Unmapped check kind
- **WHEN** a profile requires a check kind that `checks.json` does not map and no open work item requires it
- **THEN** doctor names that kind
- **AND** the exit code remains zero when the install is otherwise healthy

#### Scenario: Open item needs the kind
- **WHEN** an open work item requires a check kind that `checks.json` does not map
- **THEN** doctor reports an error that names the item, the kind, and the `checks add` command
- **AND** the exit code is non-zero

#### Scenario: Advisory kind
- **WHEN** an open work item has only an inferred check with no registered command
- **THEN** doctor names the kind as a warning
- **AND** the exit code remains zero when the install is otherwise healthy

### Requirement: Golden rules file
The product SHALL install `.factory/governance.md` as the operational baseline, SHALL NOT create `GOLDEN_RULES.md`, and SHALL NOT overwrite a pre-existing human-owned `GOLDEN_RULES.md`.

#### Scenario: Governance baseline
- **WHEN** init runs in a project without factory state
- **THEN** `.factory/governance.md` exists and records approval, verification, memory, HALT, review, and queue rules
- **AND** init does not create `GOLDEN_RULES.md`

#### Scenario: Existing rules
- **WHEN** `GOLDEN_RULES.md` already exists and init runs
- **THEN** the existing file is unchanged

### Requirement: Approve usage names principal flags
The printed `idefactory approve` usage line SHALL include `--principal-provider` and `--principal-subject`.

#### Scenario: Help lists the principal flags
- **WHEN** command help is printed
- **THEN** the approve usage line includes `--principal-provider`
- **AND** the approve usage line includes `--principal-subject`

### Requirement: Documented approve example names principal flags

The approve example in the living documentation SHALL include `--principal-provider` and `--principal-subject`.

#### Scenario: README example names the flags

- **WHEN** the gates documentation is read
- **THEN** its approve command example includes `--principal-provider`
- **AND** its approve command example includes `--principal-subject`

### Requirement: Shared identity format
Every agent, reviewer, or resolver identity the CLI accepts as input SHALL be 1 to 128 characters from letters, digits, `.`, `_`, `@`, `:`, `+`, and `-`, and SHALL start with a letter or digit. This applies to lockout `--agent`, `--reviewer`, `--resolver` and to the `Agent:` line of a legacy lockout note.

#### Scenario: Dotted identity is accepted
- **WHEN** lockout create runs with `--agent engineer-5.1-abc123`, a reviewer, and a reason
- **THEN** creation data names `engineer-5.1-abc123` as the agent
- **AND** the command prints a lockout id

#### Scenario: Principal-style resolver is accepted
- **WHEN** lockout resolve runs with `--resolver Reviewer.One@example.com` and a reason
- **THEN** the identity passes the format check and the remaining resolve rules apply

#### Scenario: Invalid identity names the flag
- **WHEN** lockout create runs with `--agent "bad id"`
- **THEN** the command exits with an error that names `--agent`, the value, and the allowed characters
- **AND** no lockout files are written

#### Scenario: Flag without a value
- **WHEN** lockout create runs with `--agent` and no value
- **THEN** the command exits with an error saying `--agent` needs a value
- **AND** no lockout files are written

#### Scenario: Invalid resolver is not reported as missing
- **WHEN** lockout resolve runs with `--resolver "bad id"`
- **THEN** the error names `--resolver` and the allowed characters instead of saying it is missing
- **AND** no resolution event is written

#### Scenario: Legacy note with an invalid agent
- **WHEN** lockout resolve names a legacy `*lockout*.md` note whose `Agent:` line is outside the format
- **THEN** the command exits with an error naming the `Agent:` line and writes no resolution event

### Requirement: Lockout names its reviewer
`idefactory lockout create` SHALL require `--reviewer` and SHALL record exactly the identity it was given. It SHALL NOT substitute a default reviewer.

#### Scenario: Reviewer omitted
- **WHEN** lockout create runs with an agent and a reason but no `--reviewer`
- **THEN** the command exits with an error that names `--reviewer`
- **AND** no lockout files are written

#### Scenario: Reviewer recorded as given
- **WHEN** lockout create runs with `--reviewer reviewer-2`
- **THEN** creation data names `reviewer-2` as the reviewer

### Requirement: Identities recorded on attempts stay usable
A lockout command SHALL accept an identity outside the shared format when it exactly equals an `implementerId`, `reviewerId`, or `securityReviewerId` already stored on an attempt. It SHALL compare identities exactly, without trimming, case folding, or aliasing, and SHALL NOT change stored attempts.

#### Scenario: Previously recorded identity
- **WHEN** an attempt stored before this change has `implementerId` `Eng One` and lockout create runs with `--agent "Eng One"`
- **THEN** the lockout is created for `Eng One`
- **AND** the attempt file is unchanged

#### Scenario: Near match is refused
- **WHEN** lockout create runs with `--agent "eng one"` and the only stored identity is `Eng One`
- **THEN** the command exits with the identity format error and writes no lockout files

#### Scenario: Distinct resolver still required
- **WHEN** lockout resolve runs with a resolver exactly equal to the locked agent
- **THEN** the command exits with the existing distinct-resolver error

### Requirement: Action lists agree

The governance rule text, the gates documentation, the governance skill, command help, and the approve error message SHALL each list exactly the actions in the action table, and a test SHALL fail when any of them differs.

#### Scenario: A new action is added to the table only

- **WHEN** an action is added to the table and one text is not updated
- **THEN** the consistency test fails naming that text

### Requirement: Approve help lists every action
The `idefactory approve` help SHALL list every action in the table with one line stating its binding, and SHALL state that `--target` is required for external-effect actions and that `--standing` records a standing authorization at policy version 2.

#### Scenario: Approve help
- **WHEN** the user runs `idefactory help approve`
- **THEN** each action in the table appears with its binding
- **AND** `--target` and `--standing` are explained

### Requirement: Governance baseline names the IDE session as the model budget

The shipped governance baseline SHALL state in rule 2 that the IDE session the human opened is the only model budget, and SHALL read "The IDE session the human opened is the only model budget." A test SHALL fail when the template's rule 2 reads otherwise.

#### Scenario: Rule 2 reads correctly
- **WHEN** a project is initialized from the shipped template
- **THEN** rule 2 of `.factory/governance.md` begins "IDE models only. The IDE session the human opened"

#### Scenario: Template typo
- **WHEN** the template's rule 2 reads "he IDE session"
- **THEN** the test fails

### Requirement: Proposal rule asks for an outcome and a cost

The repository's OpenSpec configuration SHALL carry a proposal rule telling the author that a proposal which adds a gate, a check, or a lockout states the observed friction or outcome it serves and the cost it adds, under a `## Outcome and cost` section.

#### Scenario: Authoring instructions include the rule
- **WHEN** the proposal instructions are requested for a change in this repository
- **THEN** they include the outcome-and-cost rule from `openspec/config.yaml`

### Requirement: New proposals carry an outcome-and-cost section

Every active proposal created on or after 2026-12-05 SHALL contain a `## Outcome and cost` section that either states an outcome and a cost or states that the change adds no gate, check, or lockout. A proposal whose creation date is missing or unreadable SHALL be treated as created after that date, and proposals created earlier SHALL NOT be required to have the section. A test SHALL fail, naming the change, when a proposal that must have the section lacks it.

#### Scenario: New proposal without the section
- **WHEN** an active proposal created on or after 2026-12-05 has no `## Outcome and cost` section
- **THEN** the test fails and names the change

#### Scenario: New proposal with the section
- **WHEN** an active proposal has the section with an outcome and a cost, or states that it adds no gate, check, or lockout
- **THEN** the test does not fail for that proposal

#### Scenario: Earlier proposals are exempt
- **WHEN** an active proposal was created before 2026-12-05 and has no such section
- **THEN** the test does not fail for that proposal

#### Scenario: Missing creation date
- **WHEN** an active proposal's `.openspec.yaml` has no readable `created` date and no section
- **THEN** the test fails and names the change

### Requirement: A rejection below the cap needs no lockout
A rejection of an attempt SHALL NOT require a lockout to continue the work. The factory SHALL write a lockout only for the capping rejection and for the integrity violations named in `guided-build`, and `idefactory lockout create` SHALL stay available for a lockout a person decides to make.

#### Scenario: Rejection without lockout
- **WHEN** a reviewer with an identity other than the implementer's rejects an attempt below the cap
- **THEN** no lockout exists and `complete` and `run` are not blocked by one

#### Scenario: Manual lockout still works
- **WHEN** a person runs `idefactory lockout create` after a rejection
- **THEN** a lockout exists as before and blocks `run` and `complete` until it is resolved

### Requirement: Reviewer guidance names findings, not lockouts
The shipped reviewer and security-reviewer guidance, the review skill and command, and the ceremonies document SHALL tell the reviewer to record findings with a rejection and SHALL NOT tell the reviewer to create a lockout on rejection.

#### Scenario: Shipped guidance
- **WHEN** the reviewer charter, the security-reviewer charter, the `factory-review` skill and command, and `ceremonies.md` are read
- **THEN** each tells the reviewer to record findings with the rejection
- **AND** none tells the reviewer to create a lockout on every rejection

### Requirement: A lockout may carry a cause
A lockout the factory writes SHALL carry a `cause` of `retry-cap`, `identity-conflict`, or `untrusted-evidence` in its creation record. A lockout made with `idefactory lockout create` SHALL have no `cause` field, and an existing lockout with no `cause` SHALL stay valid.

#### Scenario: Cause recorded
- **WHEN** the factory writes a lockout for the capping rejection
- **THEN** its creation record has `cause` `retry-cap` and still names the agent, reviewer, reason, and time

#### Scenario: Manual lockout has no cause
- **WHEN** `idefactory lockout create` writes a lockout
- **THEN** its creation record has no `cause` field

### Requirement: Doctor checks optional integrations
Doctor SHALL NOT require `forge` or `board` config or an `ADO_TOKEN`. When `forge` exists, doctor SHALL fail for an unknown provider or an `azure-devops` provider missing organization, project, or repository, or a transport other than `mcp` or `az`. When `board` exists, doctor SHALL fail for a transport other than `mcp` or `az`, when the organization or project is missing, or when the ready state or triage trigger state equals another configured state.

#### Scenario: Local install stays healthy
- **WHEN** doctor runs after init and setup with no forge or board config and no `ADO_TOKEN`
- **THEN** doctor exits zero

#### Scenario: Ready state collision
- **WHEN** board config sets the ready state equal to the in-progress state or the triage state
- **THEN** doctor exits non-zero and names the board state

#### Scenario: Triage trigger state collision
- **WHEN** board config sets `board.states.triage` equal to `board.states.triageInProgress`
- **THEN** doctor exits non-zero and names the board state

### Requirement: Pending approvals are listed
`idefactory approvals pending` SHALL list what is waiting on a person, in a waiting group and an expiring group. It SHALL write no file and no event, SHALL exit zero when nothing is waiting, and SHALL support `--json` with a `schemaVersion`.

#### Scenario: Waiting approval
- **WHEN** an `approval-missing` stop is open for a work item
- **THEN** the waiting group lists it with the change, task, invariant code, the resolving command, when it was recorded, and its age

#### Scenario: Waiting decision
- **WHEN** another stop with level `human` is open, such as one that needs `resume`
- **THEN** the waiting group lists it the same way

#### Scenario: Resolved stop is not listed
- **WHEN** the approval that a recorded `approval-missing` stop needed has since been issued
- **THEN** the waiting group does not list it

#### Scenario: Agent-level stop is not listed
- **WHEN** an open stop has level `agent` or `independent`
- **THEN** the waiting group does not list it

#### Scenario: Nothing waiting
- **WHEN** no stop is waiting and no approval is expiring
- **THEN** the command exits zero, says nothing is waiting, and writes nothing

### Requirement: Expiring approvals are listed with time left
The expiring group SHALL list each issued approval that is not revoked, not expired, and bound to a work item that is not done, or that is a standing authorization. Each entry SHALL give the approval id, action, approver, issuance, expiry, and the seconds left.

#### Scenario: Active approval
- **WHEN** an unrevoked approval for a not-done work item expires in 90 minutes
- **THEN** the expiring group lists it with about 5400 seconds left

#### Scenario: Expired, revoked, or finished
- **WHEN** an approval is expired, is revoked, or is bound to a done work item
- **THEN** the expiring group does not list it

### Requirement: Notifier hooks are optional and configured in the project
`.factory/config.json` MAY hold a `notify` object with at most 8 `hooks`, each with a unique `id` and a `kind` of `command` or `webhook`, an optional `on` list drawn from `blocked` and `reminder`, and optional `reminderWindowMinutes` (5 to 1440, default 120) and `timeoutSeconds` (1 to 60, default 5). A `command` hook SHALL hold a non-empty `argv` array. A `webhook` hook SHALL name an environment variable in `urlEnv` and SHALL NOT hold a URL.

#### Scenario: No notify setting
- **WHEN** `.factory/config.json` has no `notify` object
- **THEN** no hook is read or run, no notification event is written, and every command behaves as it did before

#### Scenario: Valid hooks
- **WHEN** `notify.hooks` holds one `command` hook and one `webhook` hook with distinct ids
- **THEN** `doctor` passes the setting

#### Scenario: Invalid hook
- **WHEN** a hook has an unknown kind, an `argv` that is not a non-empty array of strings, a literal `url`, a duplicate id, or an `on` value outside `blocked` and `reminder`
- **THEN** `doctor` exits non-zero and names the hook and the problem

### Requirement: A recorded human-level stop runs the hooks once
When a stop with level `human` is recorded as a new `blocked.recorded` event, each hook that listens for `blocked` SHALL run once with the work item, the invariant code, and the command that resolves the stop. A stop that repeats an identical open stop SHALL NOT run a hook again.

#### Scenario: Approval stop runs the hook
- **WHEN** `run` stops on `approval-missing` and a command hook is configured
- **THEN** the hook runs once with the change, task, `approval-missing`, and the `record-approval` command

#### Scenario: Repeated stop
- **WHEN** the same stop is reached again while the first is still open
- **THEN** no hook runs a second time

#### Scenario: Agent-level stop
- **WHEN** a stop with level `agent` or `independent` is recorded
- **THEN** no hook runs

#### Scenario: Stop recurs after it was resolved
- **WHEN** a stop is resolved and later recorded again
- **THEN** the hooks run again for the new stop

### Requirement: A reminder fires once before an approval expires
`idefactory approvals pending --notify` SHALL, for each approval in the expiring group that is not a standing authorization and is within `reminderWindowMinutes` of its expiry, run each hook that listens for `reminder` once. It SHALL NOT send a second reminder for the same approval and hook. Without `--notify`, no hook runs.

#### Scenario: Reminder inside the window
- **WHEN** an approval has 60 minutes left, the window is 120, and `approvals pending --notify` runs
- **THEN** each reminder hook runs once with the approval id, action, expiry, and minutes left

#### Scenario: Second run
- **WHEN** `approvals pending --notify` runs again for the same approval
- **THEN** no hook runs for it

#### Scenario: Outside the window
- **WHEN** an approval has 300 minutes left and the window is 120
- **THEN** no reminder fires

#### Scenario: Listing without notify
- **WHEN** `approvals pending` runs without `--notify`
- **THEN** no hook runs and no event is written

### Requirement: Hooks carry codes and ids only
A hook SHALL receive the event name, time, change and task ids, attempt id, invariant code, actor, level, the resolving command text, and for a reminder the approval id, action, expiry, and minutes left. It SHALL NOT receive a note, finding, message, file path, or evidence content. A webhook SHALL be sent over https, or over http only to a loopback host, SHALL NOT follow a redirect, and its URL SHALL come from the named environment variable only.

#### Scenario: Payload content
- **WHEN** a hook runs for a stop whose report carries a free-text message
- **THEN** the payload has the invariant code and no message text

#### Scenario: Non-loopback http
- **WHEN** the environment variable holds an `http` URL for a host that is not loopback
- **THEN** nothing is sent and one `notification.failed` event records the code `url-refused`

#### Scenario: Missing variable
- **WHEN** the named environment variable is unset
- **THEN** nothing is sent and one `notification.failed` event records the code `url-env-missing`

### Requirement: A hook cannot change what the factory does
A hook that fails, times out, or exits non-zero SHALL NOT change the exit code of the command, the recorded stop, the run, or any gate, and SHALL NOT be retried. A hook SHALL NOT be run for any transition other than recording a stop or a reminder.

#### Scenario: Failing command hook
- **WHEN** a command hook exits non-zero while `run` records a stop
- **THEN** `run` prints and exits as it would without the hook
- **AND** one `notification.failed` event records the code `exit-nonzero`

#### Scenario: Slow hook
- **WHEN** a hook runs longer than `timeoutSeconds`
- **THEN** it is stopped and one `notification.failed` event records the code `timeout`

### Requirement: Notification recipes are documented

The living documentation and the factory-governance skill SHALL document a desktop notification recipe for macOS, Linux, and Windows, a Teams webhook recipe that keeps the URL in an environment variable, and the scheduled `approvals pending --notify` command for reminders.

#### Scenario: Recipes present

- **WHEN** the gates documentation and the shipped governance skill are read
- **THEN** each names the `notify` setting, a desktop recipe, a Teams recipe, and the scheduled reminder command

### Requirement: Governance baseline rule 1 permits PO-drafted briefs
Rule 1 of `templates/factory/governance.md` and `.factory/governance.md` SHALL state that the human owns product scope and approves OpenSpec changes, while the Product Owner role may draft `value-brief.md` and propose slices inside the human's request (marking unevidenced claims `ASSUMPTION`) and may not approve its own brief, expand scope silently, merge, or deploy. A test SHALL fail if the template omits these boundaries.

#### Scenario: Rule 1 in initialized project
- **WHEN** a project is initialized from the shipped template
- **THEN** rule 1 of `.factory/governance.md` states that the human owns product scope, that the Product Owner role may draft a value brief and propose scope inside the human's request, and that it may not approve its own brief, expand scope silently, merge, or deploy

#### Scenario: Template omits PO self-approval prohibition
- **WHEN** the template's rule 1 does not prohibit the Product Owner role from approving its own brief
- **THEN** the governance baseline test fails

### Requirement: Governance baseline documents triage boundary
The shipped governance baseline (`templates/factory/governance.md` and `.factory/governance.md`) SHALL document the boundary between triage mode (read-only defect investigation, structured triage packet, optional draft proposal/design, default human gate) and implement mode (`sync-tasks`, `run`, `factory-cloud` Ready path).

#### Scenario: Governance baseline states triage boundary
- **WHEN** a project is initialized from the shipped template
- **THEN** `.factory/governance.md` states that triage mode investigates defects without starting `idefactory run` or opening pull requests and stops at a human gate before implementation

### Requirement: Lockout resolution refuses the rejected attempt implementer
`idefactory lockout resolve <id>` SHALL refuse resolution when the resolver matches the `implementerId` of the rejected attempt associated with the lockout, even if the lockout's `agent` field holds a role name or different string. Under policy version 2, it SHALL also refuse resolution when the resolver's verified principal matches the implementer's verified principal recorded on that attempt.

#### Scenario: Implementer of rejected attempt tries to resolve lockout
- **WHEN** a lockout is linked to a rejected attempt implemented by `eng-1` and `lockout resolve` runs with `--resolver eng-1`
- **THEN** the command exits with an `identity-conflict` error and writes no resolution event

#### Scenario: Policy version 2 resolver shares implementer verified principal
- **WHEN** policy version is 2, the rejected attempt records implementer principal `alice@example.com`, and `lockout resolve` runs with a resolver whose verified principal is `alice@example.com`
- **THEN** the command exits with an `identity-conflict` error and writes no resolution event

#### Scenario: Distinct verified principal resolves lockout under policy version 2
- **WHEN** policy version is 2, the rejected attempt records implementer principal `alice@example.com`, and `lockout resolve` runs with a resolver whose verified principal is `bob@example.com`
- **THEN** the resolution event is written and the lockout no longer blocks completion

### Requirement: Doctor validates tier review readiness
`idefactory doctor` SHALL validate the `review` configuration of each tier in `.factory/tiers.json` when present. When an open work item has effective tier `T3` (or any tier with `requirePolicyV2: true` or `verifiedApproval: true`) and governance policy version is not 2 or no principal verifier argv is configured, `idefactory doctor` SHALL exit non-zero and name the open work item and the missing policy version 2 / principal verifier configuration.

#### Scenario: Open T3 item under policy version 1 fails doctor
- **WHEN** an open work item has effective tier `T3` and `.factory/config.json` is at governance policy version 1
- **THEN** `idefactory doctor` exits non-zero
- **AND** the report names the open work item and the policy version 2 requirement

#### Scenario: No open T3 items under policy version 1 stays healthy
- **WHEN** `.factory/tiers.json` defines `T3` with `requirePolicyV2: true`, no open work item has effective tier `T3`, and the install is otherwise healthy at policy version 1
- **THEN** `idefactory doctor` exits zero

### Requirement: Approve help lists code-review action
`idefactory help approve` SHALL list `code-review` with its task-and-revision binding and note that a profile `humanGate` of false does not waive it.

#### Scenario: Approve help includes code-review
- **WHEN** `idefactory help approve` is printed
- **THEN** `code-review` appears with its binding and non-waivable note

### Requirement: Plan approval enforces human identity and policy version 2 principal
`idefactory plan approve <change>` SHALL require `--approver <id>` in the shared identity format and SHALL refuse `product-owner` or a recorded brief drafter identity. Under governance policy version 2, it SHALL require a verified principal matching `--approver` and SHALL write nothing when verification fails.

#### Scenario: Policy version 2 plan approval requires a verified principal
- **WHEN** governance policy version is 2 and `idefactory plan approve <change>` runs without a confirmed principal
- **THEN** the command exits non-zero and writes no plan approval file or `decisions.md` entry

#### Scenario: Policy version 2 plan approval stores verified principal
- **WHEN** governance policy version is 2 and the configured verifier confirms the principal matching `--approver`
- **THEN** the plan approval file records the verified provider, subject, issuer, and `verifiedAt`

#### Scenario: PO agent identity cannot self-approve a plan
- **WHEN** `idefactory plan approve <change>` runs with `--approver product-owner`
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

### Requirement: Doctor validates tier planReview configuration
`idefactory doctor` SHALL validate the optional `planReview` boolean on each tier in `.factory/tiers.json` when present, exiting non-zero and naming `.factory/tiers.json` and the invalid tier when `planReview` is not a boolean.

#### Scenario: Non-boolean planReview fails doctor
- **WHEN** `.factory/tiers.json` sets `T1.planReview` to `"yes"`
- **THEN** `idefactory doctor` exits non-zero and names `.factory/tiers.json` and `T1`

### Requirement: Plan approve command is documented in CLI help
`idefactory help plan` and `idefactory help plan approve` SHALL document the usage, flags (`--approver`, `--note`, `--principal-provider`, `--principal-subject`, `--json`), and digest-binding behavior of `idefactory plan approve <change>`.

#### Scenario: Help lists plan approve usage
- **WHEN** `idefactory help plan approve` is printed
- **THEN** the output includes `--approver`, `--note`, `--principal-provider`, and `--principal-subject`

### Requirement: Human outcome acceptance enforces human identity and policy version 2 principal
`idefactory accept <attemptId> --by <id>` SHALL require `--by` in the shared identity format and SHALL refuse the `product-owner` agent identity, the attempt's `implementerId`, and the identity that recorded the latest PO verdict. Under governance policy version 2, it SHALL require a verified principal matching `--by` and SHALL write nothing when verification fails.

#### Scenario: Policy version 2 acceptance requires a verified principal
- **WHEN** governance policy version is 2 and `idefactory accept` runs without a confirmed principal
- **THEN** the command exits non-zero and writes no human acceptance record

#### Scenario: Policy version 2 acceptance stores verified principal
- **WHEN** governance policy version is 2 and the configured verifier confirms the principal matching `--by`
- **THEN** the human acceptance record stores the verified provider, subject, issuer, and `verifiedAt`

#### Scenario: PO agent cannot accept its own verdict
- **WHEN** `idefactory accept` runs with `--by product-owner`, or with the identity that recorded the latest PO verdict
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

#### Scenario: Implementer cannot accept as the human PO
- **WHEN** `idefactory accept` runs with `--by` equal to the attempt's `implementerId`
- **THEN** the command exits non-zero with an `identity-conflict` error and writes nothing

### Requirement: Doctor validates tier outcomeAcceptance configuration
`idefactory doctor` SHALL validate the optional `outcomeAcceptance` boolean on each tier in `.factory/tiers.json` when present, exiting non-zero and naming `.factory/tiers.json` and the invalid tier when `outcomeAcceptance` is not a boolean.

#### Scenario: Non-boolean outcomeAcceptance fails doctor
- **WHEN** `.factory/tiers.json` sets `T1.outcomeAcceptance` to `"yes"`
- **THEN** `idefactory doctor` exits non-zero and names `.factory/tiers.json` and `T1`

### Requirement: Accept-outcome and accept commands are documented in CLI help
`idefactory help accept-outcome` and `idefactory help accept` SHALL document each usage, its flags (`--verdict`, `--by`, `--note`, `--unmet`, `--follow-up` for `accept-outcome`; `--by`, `--note`, `--principal-provider`, `--principal-subject` for `accept`), and that `accept-outcome` records the PO agent's judgment while `accept` records the human PO's acceptance of the latest verdict.

#### Scenario: Help lists accept-outcome usage
- **WHEN** `idefactory help accept-outcome` is printed
- **THEN** the output includes `--verdict`, `--by`, `--unmet`, and `--follow-up`

#### Scenario: Help lists accept usage
- **WHEN** `idefactory help accept` is printed
- **THEN** the output includes `--by`, `--principal-provider`, and `--principal-subject`
