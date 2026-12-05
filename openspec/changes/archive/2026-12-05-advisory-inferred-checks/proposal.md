# Proposal

## Why

Part of #69 (epic #65, build order 4 of 42). `classifyTask` picks a task's checks, verification profile, and security profile from keywords in its title, then stores the result on the work item as if a human had written it. From then on the factory cannot tell a human's choice from a keyword guess. A title with the word "security" gets the `security-sensitive` profile and `dependency-audit` and `threat-review` checks. When no command is registered for one of those kinds, no attempt can start, and the human has to overwrite the guess. In this repository's `.factory/decisions.md`, 12 of 20 entries are such overrides. The reported pain in the private consumer repo `trader` (issues #36 and #51) was narrower: profile-required checks with no registered command and red gates. Trader registered its checks by hand.

So the fix is narrow. A check a human registered or required keeps blocking. A check that is only inferred, and has no command, is shown and not enforced. A required check with no command is reported when the plan is made, with the command that fixes it, instead of when an attempt starts.

## What Changes

- Classification records which of `checks`, `verificationProfile`, and `securityProfile` it inferred, on the work item (`factory.inferred`). A value from the task's own `factory` block is explicit and is never recorded as inferred. A stored item with no record is treated as fully explicit, so its behavior does not change until a sync fills in its record, which it does only for an item that has no attempt.
- The resolved requirement set splits into required and advisory checks:
  - A check is required when the task's own `factory.checks` or an explicitly named verification profile lists it, or when its kind has a registered command.
  - A check that is inferred and has no registered command is advisory. It is listed with the reason and never blocks an attempt, the review handoff, or completion.
  - An inferred profile that is not defined in `.factory/profiles.json` contributes nothing and is no longer an error. An explicitly named undefined profile still is.
- Required checks keep their fail-closed behavior. A required kind with no registered command is still a requirement problem and no attempt starts. The problem now also names the exact command that registers the kind.
- The security stage still starts from the same signals. Its evidence is judged on required kinds only: an inferred `securityProfile` with no required security check needs no CLI security record. An explicit `securityProfile` of `security-sensitive` with no security check still requires `threat-review`.
- Plan time reports the same set. `sync-tasks`, `idefactory checks preview`, and `idefactory doctor` separate checks that block (required, no command) from advisory ones, and give the registering command for each blocking kind. `doctor` fails, and `checks preview` exits non-zero, only when an open work item is blocked this way. A kind that no open item needs stays a warning.
- The work packet, the reviewer packet, the run request, and `idefactory requirements` list advisory checks apart from required ones and say how a human promotes one: list it in the task's `factory` block.
- New command `idefactory checks add <kind> --argv <part>...` registers one check without the setup dialog and without changing governance or the test decision. It never replaces an entry that already exists.
- Drift detection (`sync-tasks`) includes the inferred record, but a stored item with no record never reports drift for the missing record. A sync with no drift fills in the record for an item that has no attempt.

## Outcome and cost

Outcome: a work item is never blocked by a check nobody registered or required. A person sees the unregistered requirement while planning, with the command to fix it, instead of an attempt that cannot start. Success is that the tasks in this repository's own changes that mention "security" start without a hand-written override, and that every check a human listed still blocks completion.

Cost: the required set now depends on the check registry, so registering a kind can turn an advisory check into a required one for an open item. A project that relied on inferred, unregistered checks being ignored silently now sees them as advisory lines. The classification record adds one field to each stored work item. `doctor` can now exit non-zero for an install that used to pass with a warning, when an open item needs a kind with no command.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

The issue lists `risk-gates` and `spec-to-backlog`. Reading `openspec/specs` shows the behavior lives in more places, so this change touches these:

- `guided-build`: required checks versus advisory checks, the requirement document and packet, and how an inferred profile is read.
- `risk-gates`: security evidence is judged on required kinds.
- `spec-to-backlog`: classification records what it inferred, and sync reports blocking and advisory checks.
- `verification-evidence`: the check registry preview separates blocking from advisory kinds and names the registering command, and a new requirement for registering one check.
- `human-governance`: doctor reports a kind that an open work item needs as an error.
- `cli-help`: help for `checks add` and the changed `checks preview`.
- `writer-lease`: `checks add` takes the writer lease.

## Impact

- `src/lib/classify.mjs` (provenance record), `src/lib/required-checks.mjs` (required versus advisory split, problem text), `src/lib/risk-gates.mjs` (required security kinds), `src/lib/queue.mjs` (packet lines, `sync-tasks` warnings), `src/lib/orchestrate.mjs` (run request fields), `src/lib/reconcile-diff.mjs` (drift shape), `src/lib/requirements-command.mjs`, `src/lib/checks-preview.mjs`, `src/lib/govern.mjs` (`doctor`), `src/lib/run.mjs`, `src/lib/command-help.mjs`, `src/lib/writer-lease.mjs`, and a new `src/lib/checks-add.mjs`.
- `templates/skills/factory-build/SKILL.md`, `factory-verify`, `README.md`, and the generated adapter copies, where they describe how checks are chosen.
- `test/` additions, including a red test first. The frozen global help digest and its usage lines change for the new `checks add` line.
- No new dependency. `requirements --json` keeps `schemaVersion` 1 and gains fields only.

Out of scope:

- Replacing keyword inference with risk tiers. That is `add-risk-tier-model` (#82), which depends on this change.
- Changing which checks a human registered, or replacing a registry entry.
- Human gates: a profile's `humanGate` still applies by profile name, inferred or not. This change concerns checks, not approvals.
- Which task kind, risk, or roles keyword inference picks. Only check, profile, and security-profile provenance is recorded.
- Making the security stage start or skip differently. Its start signals are unchanged, so `delivery-route` is not modified.
