# Design

## Context

See `proposal.md` for motivation. Currently, `src/lib/required-checks.mjs` resolves required checks from `.factory/profiles.json` and `item.factory.checks`, distinguishing explicit vs. inferred checks (with unregistered inferred checks downgraded to advisory). `src/lib/value-brief.mjs` and `src/lib/classify.mjs` already parse an optional `slice.riskTier` string, and `src/lib/risk-gates.mjs` gates entry to `security-checking` based on `securityProfile` or security-patterned required checks.

## Goals / Non-Goals

**Goals:**
- Introduce `.factory/tiers.json` as the authoritative tier-to-checks and path-rules configuration when present, while keeping `.factory/profiles.json` as a seamless fallback when `.factory/tiers.json` is absent.
- Compute a deterministic effective tier (`T0` < `T1` < `T2` < `T3`) from PO proposal (`value-brief.md` / item metadata), classifier fallback, path-rule floor over touched files, and explicit human overrides.
- Enforce that lowering a tier below a matching path rule requires recording who and why in `.factory/decisions.md`.
- Surface file-existence-only acceptance tests and `T0`/`T1` test-effort cap guidelines in work and reviewer packets.

**Non-Goals:**
- Per-tier review/approval rules (deferred to `enforce-tier-review-requirements`).
- Modifying existing approval schemas or `profiles.json` semantics when `.factory/tiers.json` is absent.
- Hard-blocking attempts on the file-existence-only heuristic (it is a reviewer packet flag so a human/reviewer makes the final call).

## Decisions

### 1. `.factory/tiers.json` schema and defaults
Store tier definitions and path rules in `.factory/tiers.json`:
```json
{
  "schemaVersion": 1,
  "tiers": {
    "T0": {
      "label": "trivial",
      "checks": ["lint", "build"],
      "testEffortGuideline": "Lint and build only; no new unit or acceptance tests required."
    },
    "T1": {
      "label": "standard",
      "checks": ["unit", "acceptance"],
      "testEffortGuideline": "Unit tests for new logic and one acceptance test per acceptance criterion."
    },
    "T2": {
      "label": "sensitive",
      "checks": ["unit", "integration", "contract", "sast", "secret-scan", "dependency-audit"]
    },
    "T3": {
      "label": "release-or-regulatory",
      "checks": ["unit", "build", "integration", "contract", "sast", "secret-scan", "dependency-audit", "change-record"]
    }
  },
  "pathRules": [
    { "pattern": "**/payments/**", "tier": "T2", "reason": "money handling" },
    { "pattern": "**/auth/**", "tier": "T2", "reason": "authentication/authorization" },
    { "pattern": "**/pii/**", "tier": "T2", "reason": "personally identifiable information" }
  ]
}
```
- **Rationale**: Keeps tier configuration declarative, inspectable, and per-project customizable, mirroring `.factory/profiles.json` and `.factory/checks.json`.
- **Alternative considered**: Embedding tiers inside `.factory/profiles.json`. Rejected because profiles are keyword-named bundles with `humanGate` flags; keeping `tiers.json` separate avoids breaking existing `profiles.json` consumers and makes adoption opt-in/gradual.

### 2. Effective tier precedence and touched-file discovery
Tier ordering is strictly `T0 < T1 < T2 < T3`.
- **Proposed tier**: `item.factory.tier` > `item.factory.slice.riskTier` > classifier inference (`T0` for docs/lightweight-only, `T2` for high-risk/security, `T3` for release, `T1` default).
- **Path-rule floor**: Match `tiers.json` `pathRules` against touched files from (a) `item.factory.paths` / planned paths if declared, and (b) `git diff --name-only` / staged + untracked files for the active attempt when inspecting live changes. The floor is the maximum tier among all matching rules.
- **Human override**:
  - Raising (`override.tier >= floor`): stored on the work item (`factory.tierOverride`) without requiring a decision entry.
  - Lowering (`override.tier < floor`): only accepted via a CLI command (e.g., `idefactory tier set <change> <task> <tier> --by <who> --reason <why>`) that appends a structured decision entry to `.factory/decisions.md` and records `decisionRef` on the work item.
- **Rationale**: Guarantees that touching a sensitive path automatically escalates checks even if the task title didn't mention it, while allowing deliberate human exceptions with an audit trail.

### 3. Integration with `required-checks.mjs` and `risk-gates.mjs`
- In `resolveRequirements(project, item)`, when `.factory/tiers.json` exists, resolve tier checks from `tiers[effectiveTier].checks` instead of `profiles[profileName].checks`, tagging their source as `tier:<effectiveTier>`.
- Advisory-inferred check behavior (from #69) remains intact for inferred checks; tier checks are treated as explicit requirements of the effective tier (so missing registry entries surface clearly in `requirements` / `checks preview`).
- `risk-gates.mjs` already checks whether any required check is security-patterned (`isSecurityPatternedCheck`). By resolving `T2`/`T3` checks through `resolveRequirements`, `security-checking` activates automatically for `T2`/`T3` without duplicating security-stage logic.

### 4. File-existence-only acceptance test detection
- Add a lightweight static analyzer in `src/lib/risk-tiers.mjs` that inspects added/modified test files (matching `*.test.*`, `*.spec.*`, `test/**`, `tests/**`) in the attempt diff.
- Flag a test file when its assertions only invoke file-existence primitives (`fs.existsSync`, `existsSync`, `fs.statSync`, `fs.accessSync`, `fs.promises.stat`, `fs.promises.access`, `toExist`) and contain no other behavioral assertions (such as `strictEqual`, `deepStrictEqual`, `match`, `throws`, `rejects`, `toEqual`, `toBe`, `toContain`, `toThrow`, `assert.equal`, etc.) on non-existence values.
- Surface flagged files as a structured warning section in the reviewer packet so the reviewer can reject vacuous evidence.

## Risks / Trade-offs

- **Unregistered tier check kinds in existing projects** → Default `.factory/tiers.json` is scaffolded on new `install`, and existing projects without `.factory/tiers.json` continue using `profiles.json`. Projects adopting `.factory/tiers.json` can customize check kinds per tier to match their `.factory/checks.json`.
- **False positives/negatives in static file-existence test detection** → Making it a reviewer-packet flag (rather than a hard automated rejection) ensures legitimate edge cases can still be accepted by a reviewer while catching obvious existence-only tests.
- **Glob matching without new external dependencies** → Implement a small, well-tested glob-to-RegExp matcher (`**`, `*`, `?`) in `src/lib/risk-tiers.mjs` to avoid adding runtime npm dependencies.

## Migration Plan

1. Ship default `.factory/tiers.json` template in `templates/` and scaffold it in `idefactory install` only when `.factory/tiers.json` does not already exist.
2. Existing projects continue on `.factory/profiles.json` until they add `.factory/tiers.json` (manually or via install).
3. Rollback is trivial: removing `.factory/tiers.json` reverts requirement resolution to `.factory/profiles.json`.
