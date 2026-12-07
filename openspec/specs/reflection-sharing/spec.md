# reflection-sharing Specification

## Purpose
Lets a project share anonymous friction reports with the ide-factory maintainers as GitHub issues, with sharing left undecided for new installs until a person chooses and a body that cannot carry project data.

## Requirements

### Requirement: Consent setting
`.factory/config.json` SHALL hold `reflection.share` with the value `on`, `off`, or `undecided`. A project with no value SHALL be treated as `undecided`. The environment variable `IDEFACTORY_REFLECTION_SHARE=0` SHALL make the effective state `off` on that machine whatever the setting, and `reflect share status` SHALL report the setting, the variable, and the effective state.

#### Scenario: Kill switch
- **WHEN** the setting is `on` and `IDEFACTORY_REFLECTION_SHARE=0` is set
- **THEN** the effective state is `off`
- **AND** `reflect share status` says the variable caused it

#### Scenario: No value
- **WHEN** `.factory/config.json` has no `reflection` key
- **THEN** the effective state is `undecided`

### Requirement: New installs default to undecided
Init SHALL set `reflection.share` to `undecided` when no sharing flag is given. Interactive init SHALL ask once with no as the default; explicit flags SHALL record their selected value. Init SHALL print a notice naming what is shared, that issues are posted under the GitHub account of whoever runs `reflect submit`, a sample body, and the commands `idefactory reflect share on` and `idefactory reflect share off`. Existing `.factory/config.json` SHALL remain byte-for-byte unchanged.

#### Scenario: Non-interactive default
- **WHEN** init runs non-interactively in a new project with no flag
- **THEN** `reflection.share` is `undecided`
- **AND** the output includes the notice and a sample body
- **AND** the output names `idefactory reflect share on` and `idefactory reflect share off`

#### Scenario: Interactive default is no
- **WHEN** an interactive init asks about sharing and the person accepts the default or answers no
- **THEN** `reflection.share` is `off`
- **AND** init asks only once

#### Scenario: Interactive opt-in
- **WHEN** an interactive init asks about sharing and the person answers yes
- **THEN** `reflection.share` is `on`

#### Scenario: Explicit opt-in flag
- **WHEN** init runs with `--share-reflections`
- **THEN** `reflection.share` is `on`

#### Scenario: Opt out at init
- **WHEN** init runs with `--no-share-reflections`
- **THEN** `reflection.share` is `off`

#### Scenario: Existing value kept
- **WHEN** `.factory/config.json` already exists and init runs
- **THEN** it is byte-for-byte unchanged

### Requirement: Upgrade asks once and never turns sharing on silently
When `reflection.share` is absent, upgrade SHALL leave findings local, SHALL print the notice and the commands to set it, and SHALL NOT write the setting unless an interactive session answers. An interactive upgrade SHALL ask once and record the answer. A recorded `on` or `off` SHALL NOT be asked again.

#### Scenario: Non-interactive upgrade
- **WHEN** upgrade runs non-interactively on a project with no `reflection.share`
- **THEN** `.factory/config.json` is unchanged and the output prints the notice

#### Scenario: Interactive upgrade answered
- **WHEN** upgrade runs interactively and the answer is no
- **THEN** `reflection.share` is `off`
- **AND** a later upgrade does not ask again

### Requirement: Upgrade preserves and discloses an existing sharing choice
When upgrade runs on a project with an explicit `reflection.share` value of `on` or `off`, it SHALL preserve that value and print a notice naming the setting and its current value.

#### Scenario: Existing sharing remains on
- **WHEN** an existing project with `reflection.share: on` is upgraded
- **THEN** its setting is unchanged
- **AND** the output names `reflection.share` and says sharing is on

#### Scenario: Existing sharing remains off
- **WHEN** an existing project with `reflection.share: off` is upgraded
- **THEN** its setting is unchanged
- **AND** the output names `reflection.share` and says sharing is off

### Requirement: Doctor reports an undecided setting
`doctor` SHALL warn when the effective state is `undecided`, naming `idefactory reflect share on` and `idefactory reflect share off`, and SHALL NOT fail for it.

#### Scenario: Undecided warning
- **WHEN** doctor runs on a project with no `reflection.share`
- **THEN** it exits zero and prints the warning

### Requirement: Share command
`idefactory reflect share on|off|status` SHALL set or report the setting. It SHALL NOT send anything.

#### Scenario: Turn off
- **WHEN** `reflect share off` runs
- **THEN** `reflection.share` is `off` and no network call is made

### Requirement: Submission is gated by consent
`idefactory reflect submit` SHALL send nothing unless `idefactory authorize --action share-report --target github:jdanley-bib/ide-factory` reports `authorized: true`. When it does not, `submit` SHALL stop, name the reason, and leave every finding `warranted`.

#### Scenario: Sharing off
- **WHEN** the effective state is `off` and `reflect submit` runs
- **THEN** nothing is sent and the output names the reason `sharing-off`

#### Scenario: Undecided
- **WHEN** the effective state is `undecided` and `reflect submit` runs
- **THEN** nothing is sent and the output names `sharing-undecided` and `idefactory reflect share on`

### Requirement: Body vocabulary
The issue body SHALL be built from a fixed template whose fields are the detector id, the invariant code or command name, counts, rates, UTC dates without time, the factory version, the tool labels, and the fingerprint marker. `submit` SHALL check each field against its closed set or format, where command names are the registered command keys, and SHALL refuse to send, with the reason `body-invalid`, when any field fails.

#### Scenario: Valid body
- **WHEN** a warranted `recurring-stop` finding for `vacuous-red` is submitted
- **THEN** every field in the body is from its closed set or format

#### Scenario: Valid body for an unclassified failure
- **WHEN** a warranted `unclassified-failure` finding for `attempt transition` is submitted
- **THEN** the command name is a registered command key and every other field is from its closed set or format

#### Scenario: Field outside the vocabulary
- **WHEN** a finding file was edited to hold a path-like string in a field
- **THEN** `submit` refuses with `body-invalid` and sends nothing

### Requirement: Body carries no project data
The issue body SHALL NOT contain a change name, task or attempt id, path, URL, email address, user or project name, note, reason, check output, or free text, and SHALL be the same text that `reflect preview` prints.

#### Scenario: Secret-like values
- **WHEN** records hold a secret-like string in a note, a reason, a check log, and a change name
- **THEN** none of them appears in the body

#### Scenario: Preview matches the send
- **WHEN** `reflect preview` prints a body and `submit` sends that finding
- **THEN** the sent body is identical to the previewed one

### Requirement: Deduplication by fingerprint
Before creating an issue, `submit` SHALL search the ide-factory repository, open and closed, for the finding's fingerprint marker. When an issue exists, `submit` SHALL NOT create another. It SHALL add one comment stating the new counts at most once per seven days per finding, and SHALL record the issue number.

#### Scenario: Existing issue
- **WHEN** an open issue carries the fingerprint marker and the last comment is older than seven days
- **THEN** `submit` adds one comment and creates no issue

#### Scenario: Recent comment
- **WHEN** the last comment on that issue was added two days ago
- **THEN** `submit` adds nothing

#### Scenario: Closed issue
- **WHEN** the matching issue is closed
- **THEN** `submit` does not reopen it and may comment once per seven days

### Requirement: Rate limit
One `submit` SHALL create at most three new issues. Findings beyond that SHALL stay `warranted` for the next run.

#### Scenario: Five warranted findings
- **WHEN** five warranted findings have no issue
- **THEN** one `submit` creates three issues and leaves two `warranted`

### Requirement: Credentials come from the invoking user
`submit` SHALL use the GitHub CLI signed in on the machine where it runs, and SHALL NOT read or store a token. When the CLI is missing or not signed in, `submit` SHALL stop with the reason `credentials-unavailable`, leave every finding `warranted`, and make no change.

#### Scenario: Not signed in
- **WHEN** the GitHub CLI reports no signed-in account
- **THEN** `submit` stops with `credentials-unavailable`
- **AND** the findings are unchanged

### Requirement: Cloud runs queue findings
A cloud run SHALL run `reflect run` and commit the findings and SHALL NOT run `reflect submit`. A local session SHALL run `reflect submit` over findings that reached it through the repository.

#### Scenario: Finding reaches a local session
- **WHEN** a finding file made in a cloud run is merged and a local session runs `reflect submit`
- **THEN** the finding is submitted if consent and credentials allow it

### Requirement: Dry run
`reflect submit --dry-run` SHALL print each issue or comment it would make and SHALL send nothing, write nothing, and call no network. On non-zero exit in an initialized project, a classified `command.error` and, where already required, deduplicated blocked-stop events and per-item reports are the only exceptions to any no-write condition here.

#### Scenario: Dry run
- **WHEN** `reflect submit --dry-run` runs with two warranted findings
- **THEN** it prints two planned actions and the findings are unchanged
