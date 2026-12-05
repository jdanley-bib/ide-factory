# Design

## Context

See proposal.md for why. What the code does today, read from `main`:

- `classifyTask` (`src/lib/classify.mjs`) fills `checks`, `verificationProfile`, and `securityProfile` from title keywords and returns them as plain values. `sync-tasks` stores that result on the work item as `factory`.
- `resolveRequirements` (`src/lib/required-checks.mjs`) reads `item.factory.checks` as source `item` and the profile's checks as source `profile`. It cannot tell an inferred value from a human's. Every kind without a registry argv becomes an `unmapped-kind` problem, and `startAttempt` and `run` refuse while a problem exists. An undefined profile is a problem too.
- A title with "security" infers kind `security`, risk `high`, the `security-sensitive` profile (`unit`, `build`, `dependency-audit`, `secret-scan`, `sast`, `threat-review`), the item checks `unit`, `build`, `dependency-audit`, `threat-review`, and `securityProfile: security-sensitive`. This repository registers only `unit`, so such a task cannot start.
- `requiresSecurityStage` and `requiredSecurityKinds` (`src/lib/risk-gates.mjs`) read the stored fields. The required security kinds fall back to `threat-review`.
- `sync-tasks` already prints `warning: requirement problem ...` lines. `doctor` already warns `unmapped check kind: <kind>` for every profile kind with no entry. `checks preview` prints only missing registry entries for every profile kind. No command registers a single check: `idefactory setup --map` rewrites governance and, under strict governance, asks for the verifier again.
- `sync-tasks` re-classifies an item only when its wording changed and it has no attempt. When the wording is unchanged it compares the stored classification with the plan (`gateShape` in `src/lib/reconcile-diff.mjs`: `checks`, `verificationProfile`, `route`, `taskType`, dependencies) and reports drift, which a person resolves with `sync-tasks --apply` and an `adopt-classification` decision.

## Goals / Non-Goals

**Goals:**

- One place decides whether a check is required or advisory, and every consumer reads it: packet, run request, handoff, completion, `requirements`, `sync-tasks`, `checks preview`, `doctor`.
- A required check with no command is found while planning, with the command that fixes it.
- Completion stays fail-closed for every required check.

**Non-Goals:**

- Changing keyword inference itself, or which role or kind it picks.
- Tiers, `humanGate` changes, or reviewer changes.
- A migration of stored items.

## Decisions

### D1. Record provenance as a list of inferred field names on the item

`classifyTask` returns `inferred`, a fixed-order subset of `checks`, `verificationProfile`, `securityProfile`. It is stored as `factory.inferred`. A field is inferred exactly when the task's own `factory` block did not set it.

Alternatives: (a) store a per-kind flag. Rejected: the inferred checks are all or nothing, because a human's `checks` list replaces the inferred one. (b) Re-parse `tasks.md` at read time to see what the human wrote. Rejected: the resolver takes an item, not a change, and the file can change after the item was made.

A stored item with no `inferred` field means every value is explicit. That keeps every existing item exactly as strict as it is, and it fails closed when the record is missing.

### D2. A check is required when explicit or registered; otherwise advisory

For each kind the resolver gathers its sources. The kind is required when any source is explicit, or when `checks.json` maps it to an argv. Otherwise it is advisory. The document gains `advisory` and a per-check `basis` of `explicit`, `inferred`, or `registered`.

Alternatives: (a) every inferred check is advisory even when registered. Rejected: a task with no `factory` block would then complete with no `unit` evidence, which gives up fail-closed completion for the common case. (b) Required only when explicit. Rejected for the same reason, and it contradicts the issue's "checks a human registered stay blocking".

Consequence: the required set depends on the registry. Registering `build` makes it required for open items whose profile was inferred. That is intended, and the set is already resolved at read time today. An attempt already in flight sees the new requirement at the next handoff.

### D3. An inferred profile that is undefined contributes nothing

A profile name chosen by keywords may not exist in `.factory/profiles.json`, for example after a project trims its profiles. That is a guess failing, not a human error, so it is neither a problem nor a fallback to `unit`. An explicit undefined profile stays a problem and still refuses handoff and completion.

### D4. The security stage keeps its start signals and judges evidence on required kinds

`requiresSecurityStage` is unchanged, so inferred security still routes the work to the security reviewer, who needs no command, and `delivery-route` is unaffected. `requiredSecurityKinds` takes the project and reads the required checks: the security-patterned kinds in the required set, else `threat-review` when `securityProfile` was explicit, else none.

Alternative: skip the stage for inferred security. Rejected: it changes `delivery-route` ("Full route still infers security") and removes a review that costs nothing to run.

### D5. One function decides blocking versus advisory for plan-time reports

A function over the open work items of a change, or of every change, returns `{ blocking, advisory }` rows of item, kind, and source. `sync-tasks`, `checks preview`, and `doctor` render it. Blocking rows are exactly the `unmapped-kind` problems of `resolveRequirements`, so the plan-time report and the attempt-start refusal cannot disagree.

- `doctor`: an error for a blocking row, a warning for an advisory row and for a profile kind no open item uses. This changes the "warning only" rule in `human-governance`.
- `checks preview`: prints blocking and advisory lists next to the existing `missing` and `registered`, and exits 1 only when a blocking row exists. It stays read-only and takes no lease.
- Each blocking row carries the exact registering command: `idefactory checks add <kind> --argv <part>...`. The preview keeps its `unit` suggestion from `package.json`, now as a ready command.

### D6. Add `idefactory checks add`

The issue names `idefactory checks add` as the command to print, and no such command exists. It is small: parse argv with the same helpers as `setup`, reject a shell string, validate with `validateCheckRegistry`, add one entry with the project working directory, 120000 ms, and no artifacts, and refuse to replace an entry. It takes the writer lease. It touches no governance or test-decision field.

Alternative: print the `setup --map` form. Rejected: it rewrites governance and policy version, and under strict governance asks again for the principal verifier, which is a poor fix for "register one command". The tasks keep this as the last group, so it can be dropped without touching the rest if the maintainer prefers; the report would then name the `setup` form.

### D7. Run request separates required from advisory

The `agent-step` request's `checks` becomes the required kinds, and a new `advisoryChecks` holds the rest. Today `checks` echoes the stored list, which after D2 would tell an agent to run kinds that have no command. The request fingerprint changes for items whose list changes, so such an item can re-emit one request after the upgrade. That is harmless: the factory already re-emits when state changes.

### D8. Drift ignores a missing record

`gateShape` adds the inferred list only when the stored item has one. Without that, every item would report drift on the first sync after the upgrade, and an attempted item could never be quiet again.

A missing record is filled in by `sync-tasks` for an item with no attempt, when its stored classification equals the plan's. The plan comes from the current `tasks.md`, so the record it gives is accurate. This is how existing items gain the advisory behavior without a drift report. An attempted item keeps no record and stays fully explicit, so an attempt in flight is never weakened. A human promotes a check by editing the task's `factory` block; the existing drift report and `adopt-classification` decision then rewrite the item, record included.

### D9. Where each rule is specified

The issue lists `risk-gates` and `spec-to-backlog`. The required set lives in `guided-build`, preview in `verification-evidence`, the doctor rule in `human-governance`, and the lease list in `writer-lease`, so the deltas go there. `risk-gates` changes for security evidence and `spec-to-backlog` for what `sync-tasks` stores and reports.

## Risks / Trade-offs

- [The required set depends on registry state] → It is already resolved at read time. The packet and `requirements` show each check's `basis`, so a person sees why a kind is required.
- [An inferred check someone relied on being ignored now shows as advisory noise] → It is one line per kind in the packet and in `sync-tasks` output, with the promote hint. It is not an error.
- [`doctor` can newly exit non-zero] → Only when an open item is stranded by a required kind with no command, which already stops every attempt. The error names the item and the command.
- [`checks preview` exits 1 in the case where people most use it] → It prints the same JSON as before plus the new lists. Scripts that ignore the exit code are unaffected. If the maintainer prefers a report that always exits zero, drop the exit rule and keep `doctor` as the failing check.
- [An attempted item with no record never becomes advisory] → This is deliberate: fail-closed, no silent weakening of an in-flight attempt.
- [Inferred security with nothing registered runs the security stage with no required CLI record] → The security reviewer still reviews. A kind that is registered later becomes required through D2.
- [The frozen global help digest changes] → One usage line is added with its command help line, as the digest and usage-line tests require.

## Migration Plan

No migration step. New items carry `inferred`. An existing item without a record keeps its behavior until the next `sync-tasks` with no drift fills in its record, which happens only for an item with no attempt. `requirements --json` keeps `schemaVersion` 1 and only gains fields. Rollback is a revert: the extra `factory.inferred` field is ignored by older code, which then treats every stored check as required, as it does today.
