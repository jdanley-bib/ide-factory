# risk-tiers Specification

## Purpose

Defines the T0-T3 risk tier model, path-rule floor calculation, human tier override rules, tier-driven required check selection, and low-signal test detection in reviewer packets.

## Requirements

### Requirement: Tier configuration file
`.factory/tiers.json` SHALL define risk tiers `T0`, `T1`, `T2`, and `T3`, mapping each tier to its required check kinds, and an ordered list of glob-based `pathRules` mapping file path patterns to a minimum tier. `idefactory install` SHALL scaffold a default `.factory/tiers.json` when absent and SHALL preserve an existing `.factory/tiers.json` without overwriting it.

#### Scenario: Default tiers file is scaffolded on install
- **WHEN** `idefactory install` runs in a project without `.factory/tiers.json`
- **THEN** `.factory/tiers.json` is created with definitions for `T0`, `T1`, `T2`, and `T3` and example path rules
- **AND** `T0` maps to `lint` and `build`

#### Scenario: Existing tiers file is preserved on install
- **WHEN** `idefactory install` runs in a project that already has `.factory/tiers.json`
- **THEN** the existing `.factory/tiers.json` is left unchanged

#### Scenario: Invalid tiers file fails cleanly
- **WHEN** `.factory/tiers.json` contains malformed JSON or an unknown tier id
- **THEN** requirement resolution reports a configuration problem naming `.factory/tiers.json`

### Requirement: Tier floor from path rules
When a work item touches one or more file paths matching `pathRules` in `.factory/tiers.json`, the work item's effective tier SHALL be at least the highest tier among all matching path rules, unless a valid recorded lowering decision overrides that floor.

#### Scenario: Touched path raises tier to T2
- **WHEN** a work item is proposed as `T1` and touches a file matching a `T2` path rule such as `**/payments/**`
- **THEN** its effective tier is at least `T2`
- **AND** the `T2` check kinds are required

#### Scenario: Multiple matching path rules take the highest tier
- **WHEN** a work item touches files matching both a `T1` path rule and a `T3` path rule
- **THEN** its effective tier floor is `T3`

### Requirement: Tier proposal from PO or classifier
A work item's proposed tier SHALL be read from its value brief slice (`riskTier`) or item metadata when present, and otherwise inferred by the task classifier. When neither specifies a tier and no path rule matches, the default proposed tier SHALL be `T1`.

#### Scenario: Value brief proposes tier
- **WHEN** `value-brief.md` sets `riskTier: T2` on the work item's slice and no higher path rule matches
- **THEN** the work item's effective tier is `T2`

#### Scenario: Classifier fallback when no brief tier is set
- **WHEN** no value brief or item metadata sets a tier and no path rule matches
- **THEN** the classifier assigns a valid tier in `T0`–`T3`

### Requirement: Human tier override and lowering decision
A human MAY raise a work item's tier to any higher tier without a decision record. Lowering a work item's tier below the floor required by a matching path rule SHALL be rejected unless a decision entry in `.factory/decisions.md` records who lowered the tier and why.

#### Scenario: Raising a tier succeeds without a decision record
- **WHEN** a human raises a `T1` work item to `T2`
- **THEN** the work item's effective tier becomes `T2`
- **AND** no lowering decision entry is required

#### Scenario: Lowering below a path rule without a decision is rejected
- **WHEN** a human attempts to lower a work item touching a `T2` path rule to `T1` without supplying who lowered it and why
- **THEN** the override is rejected
- **AND** the work item's effective tier remains `T2`

#### Scenario: Lowering below a path rule records a decision
- **WHEN** a human lowers a work item touching a `T2` path rule to `T1` with an approver identity and reason
- **THEN** a decision entry recording who lowered the tier, the work item, the path rule floor, the new tier, and why is appended to `.factory/decisions.md`
- **AND** the work item's effective tier becomes `T1`

### Requirement: Tier-driven required checks
When `.factory/tiers.json` is present, required check kinds for a work item SHALL be resolved from the work item's effective tier in `.factory/tiers.json` plus any explicit item-level checks. A `T0` work item SHALL require only `lint` and `build` checks to complete.

#### Scenario: T0 item requires only lint and build
- **WHEN** a work item has effective tier `T0` and no extra explicit item checks
- **THEN** only `lint` and `build` checks are required to complete the item

#### Scenario: T2 item requires T2 checks
- **WHEN** a work item has effective tier `T2`
- **THEN** the check kinds configured for `T2` in `.factory/tiers.json` are required

#### Scenario: Projects without tiers.json fall back to profiles.json
- **WHEN** `.factory/tiers.json` does not exist in a project
- **THEN** required check resolution uses `.factory/profiles.json` as before

### Requirement: File-existence-only acceptance evidence flag
The reviewer packet SHALL inspect acceptance test files changed by the attempt and SHALL flag any test that only asserts a file exists without asserting behavioral outcomes.

#### Scenario: File-existence-only test is flagged
- **WHEN** a test file added or modified by an attempt asserts only that a file exists (such as `existsSync`, `stat`, or `access` with no other behavioral assertion)
- **THEN** the reviewer packet includes a warning naming the flagged test file and reason

#### Scenario: Behavioral test is not flagged
- **WHEN** a test file asserts observable output, state changes, or return values in addition to or instead of checking file existence
- **THEN** the reviewer packet does not flag that test file as existence-only

### Requirement: Test-effort cap guideline for T0 and T1
Work and reviewer packets for `T0` and `T1` work items SHALL include a test-effort cap guideline stating the expected verification scope for that tier (`T0`: lint and build only; `T1`: unit tests for new logic and one acceptance test per criterion).

#### Scenario: T0 packet includes T0 test-effort guideline
- **WHEN** a work or reviewer packet is generated for a `T0` work item
- **THEN** the packet includes the `T0` test-effort cap guideline

#### Scenario: T1 packet includes T1 test-effort guideline
- **WHEN** a work or reviewer packet is generated for a `T1` work item
- **THEN** the packet includes the `T1` test-effort cap guideline

### Requirement: Tier review and approval configuration
Each tier entry in `.factory/tiers.json` MAY declare a `review` object specifying `humanCodeReview` (boolean), `verifiedApproval` (boolean), and `requirePolicyV2` (boolean). The default `.factory/tiers.json` scaffolded by `idefactory install` SHALL configure `T0` and `T1` with `humanCodeReview: false`, `T2` with `humanCodeReview: true`, and `T3` with `humanCodeReview: true`, `verifiedApproval: true`, and `requirePolicyV2: true`.

#### Scenario: Default tiers file includes tier review defaults
- **WHEN** `idefactory install` scaffolds `.factory/tiers.json`
- **THEN** `T0` has `humanCodeReview: false` and `verifiedApproval: false`
- **AND** `T2` has `humanCodeReview: true`
- **AND** `T3` has `humanCodeReview: true`, `verifiedApproval: true`, and `requirePolicyV2: true`

#### Scenario: Invalid review configuration fails cleanly
- **WHEN** a tier entry in `.factory/tiers.json` sets `review.humanCodeReview`, `review.verifiedApproval`, or `review.requirePolicyV2` to a non-boolean value
- **THEN** requirement resolution reports a configuration problem naming `.factory/tiers.json` and the invalid tier
