# Design: Record demo evidence for each slice

## Context

See `proposal.md` for motivation and scope. Currently:

- Verification evidence (`src/lib/verification-evidence.mjs`) binds passing records to a clean HEAD via `resolveGitBinding`/`gitSnapshot`, judges reuse with the private `changedSince` helper plus `isFactoryRunStatePath`, and has one read-only status command (`verify status`, `src/lib/verification-status.mjs`) that exits zero regardless of validity and writes nothing.
- Attempts are JSON files under `.factory/attempts/` (`src/lib/attempt.mjs`); append-only evidence lists (`evidence.verification`, `evidence.reds`) are the established pattern, with readers using the latest entry per kind.
- Work items already carry what `demo status` reports against: `slice.demo` from `slice-work-vertically` (#89) and `acceptanceCriteria` parsed/stored by `src/lib/queue.mjs` and `src/lib/classify.mjs`.
- Artifact paths in the check registry are validated to stay inside the project root (`validateArtifactPath`), and artifact digests are `sha256:` over file bytes (`hashArtifacts`).
- `secretlint` is a dev-only dependency of this repo (CI job in `.github/workflows/ci.yml`); consumer projects installed from templates do not gain it as a runtime dependency.
- Factory run-state routing lives in `src/lib/layout.mjs` (`MOVED_TOP_LEVEL`, `isRunStateSegments`, `factoryPath`) and is also consumed by state migration; scrap (`src/lib/scrap.mjs`) enumerates per-change attempt artifacts by scanning `.factory/attempts/`.

## Goals / Non-Goals

**Goals:**

- Record a demo (script + artifacts) on an attempt with CLI-computed digests, sizes, stored references, and source revision, only after scanning and size checks pass for every file.
- Store bytes under `.factory/demo/` as factory run-state so recording never dirties the bound revision and never needs a commit per step (the verification-evidence precedent).
- Report coverage and freshness read-only with the same git validity rule check records use, failing closed on git errors.
- Keep the failure surface classified: every refusal path uses a `failure-catalog.mjs` code and never echoes secret material.

**Non-Goals:**

- Judging the demo (acceptance verdict, content review) or blocking any existing command.
- Executing demos or producing artifacts.
- Hosting artifacts outside factory run-state storage.

## Decisions

### 1. New `src/lib/demo-evidence.mjs`, commands mirroring `verify`

Add `recordDemo(project, attemptId, { script, artifacts })` and `demoStatus(project, attemptId)`, wired in `src/lib/run.mjs` as a `demo` command group beside `verify`: `status` is handled before the HALT check and writes nothing; `record` checks `halted()` and runs under the writer lease as a mutating command (register `demo record` in `src/lib/writer-lease.mjs`'s command registry; `demo status` stays read-only). Help leaves go in `src/lib/command-help.mjs` following the `verify` entries.

- **Alternative considered**: extending `verify run` with a `demo` check kind. Rejected: a demo is not an argv check, carries user-produced files rather than a command digest, and the issue names a `demo` command surface.

### 2. Validate everything, then store by reference under `.factory/demo/`

`recordDemo` resolves each input path inside the project root (same escape rules as `validateArtifactPath`), requires regular readable files, checks HEAD clean via `resolveGitBinding` (dirty non-run-state or unresolvable HEAD refuses, naming the first dirty path from `gitSnapshot`), scans and size-checks **all** files, and only then copies bytes to `factoryPath(project, 'demo', attemptId, '<digest>-<sanitized-basename>')`. The attempt record holds only logical stored paths (`.factory/demo/<attemptId>/...`), digests, and sizes.

Record schema (appended to `attempt.evidence.demo[]`):

```json
{
  "schemaVersion": 1,
  "attemptId": "...",
  "recordedAt": "ISO time",
  "sourceRevision": "<HEAD sha>",
  "script": { "storedPath": ".factory/demo/<id>/<digest>-demo.md", "digest": "sha256:...", "sizeBytes": 123 },
  "artifacts": [{ "storedPath": "...", "digest": "sha256:...", "sizeBytes": 456 }]
}
```

Digest-addressed filenames deduplicate identical bytes across recordings. Because validation precedes copying, a secret or oversize failure stores nothing from that recording (spec scenarios). Readers re-resolve the logical path through `factoryPath` (so local-state projects read from the shared store) and reject any stored path escaping `.factory/demo/<attemptId>/`.

- **Alternative considered**: referencing the input files in place without copying (the `hashArtifacts` pattern). Rejected: untracked inputs then dirty the binding, and later edits/deletes silently change the evidence the digest was taken over; copying into run-state makes the stored bytes immutable evidence.
- **State routing**: add `'demo'` to `MOVED_TOP_LEVEL` in `src/lib/layout.mjs` and `'.factory/demo/'` to `FACTORY_RUN_STATE_PREFIXES` in `src/lib/verification-evidence.mjs`, so both clean-HEAD binding and local-state routing treat demo storage as run-state. Scrap inspection in `src/lib/scrap.mjs` gains the per-attempt `.factory/demo/<attemptId>` entry beside the attempt file it already collects.

### 3. Built-in secrets scan, no new runtime dependency

Scanning is a small high-confidence pattern table in `demo-evidence.mjs` (key/token shapes such as cloud access keys, provider tokens, and PEM private-key headers) run over the script and each artifact decoded as UTF-8. secretlint is dev-only in this repo and absent in consumer installs, so requiring it would make `demo record` unavailable exactly where it is used; downloading it at record time is worse. A finding fails with new catalog code `demo-secret-detected` (retry `only-after-change`) whose message carries only the project-relative path and rule id — never the matched text — and a codes/digests-only control event (`demo.recorded` on success) follows the `verification.recorded` precedent.

- **Alternative considered**: requiring a registered `secret-scan` check-params entry in `checks.json`. Rejected for v1: the registry runs argv against the project tree, not per-artifact files, and couples demo recording to check-registry setup.
- **Known limitation**: binary artifacts (screenshots, recordings) are scanned as lossy UTF-8; secrets rendered visible in an image are not detectable this way. This is Open Question 2.

New classified codes, all `only-after-change`: `demo-secret-detected`, `demo-artifact-invalid` (escapes root, not a readable file), `demo-artifact-too-large`, `demo-source-unbound` (dirty or unresolvable HEAD). Unknown attempts reuse `attempt-not-found`.

### 4. Size limits

Defaults: per-file limit 10 MiB and combined (script + artifacts) limit 25 MiB, as exported constants in `demo-evidence.mjs`, enforced before storing. Values are Open Question 3 for confirmation before implementation.

### 5. Status reuses the verification validity rule

`demoStatus` mirrors `verifyStatus`: load attempt (`attempt-not-found` if absent), work item via `attempt.change`/`attempt.taskId`, latest `evidence.demo` record, criteria from `item.acceptanceCriteria`. State is `missing` with no records. Otherwise, in order: malformed record or stored path escaping its demo directory → `stale` (untrusted); `gitSnapshot` error, dirty path, or unresolvable HEAD → `stale`; revision ≠ HEAD → reuse `changedSince` (exported from `verification-evidence.mjs`) — git error or non-ancestor fails closed `stale`, any non-run-state changed path makes it `stale` naming the first such path, run-state-only changes stay valid; finally re-hash every stored file — missing or mismatched digest is `stale` naming the artifact. Coverage: a criterion is `covered` when the latest record is `valid`, else `missing`; JSON carries `schemaVersion: 1`, state, reason, revision, recordedAt, script/artifact references, and per-criterion entries with artifact digests. Collective coverage is Open Question 1.

### 6. Append-only records, latest wins

Recording appends; nothing edits earlier records (mirrors red histories). A second recording at a newer HEAD supersedes a stale first one for status purposes while keeping the audit trail.

## Risks / Trade-offs

- **[Risk] Pattern scan false positives block a legitimate demo** → Mitigation: high-confidence shapes only, run-id/path-only errors, and re-record after cleaning is the documented recovery; no override flag in v1 (an override would defeat the scan's purpose).
- **[Risk] Video recordings exceed the size defaults** → Mitigation: limits are named constants with Open Question 3; status/record errors state the limit so the user can trim or split artifacts.
- **[Risk] Untracked artifact inputs make the worktree dirty and recording refuses** → Mitigation: refusal names the dirty path; inputs should be committed or gitignored. Whether untracked inputs should be exempt is Open Question 4.
- **[Risk] `.factory/demo/` bytes accumulate in the local store** → Mitigation: digest addressing dedupes identical files; scrap removes a change's demo directories with its attempts.
- **[Risk] Exporting `changedSince` widens `verification-evidence.mjs` surface** → Mitigation: single-purpose export with existing tests pinning its behavior; no logic change.

## Open Questions

1. **Per-criterion coverage**: the issue's CLI (`--script`, `--artifact ...`) carries no per-artifact criterion mapping, so v1 status marks every criterion covered when the latest demo is valid, uncovered otherwise. Should artifacts instead be tagged per criterion (e.g. repeated `--criterion <index>` paired with `--artifact` via the existing sequence flags), making coverage per-artifact? (Recommended default: collective coverage for v1, as specified; tagging is a small follow-up once the PO acceptance gate consumes this evidence.)
2. **Binary artifact scanning**: screenshots/recordings cannot be meaningfully secret-scanned as text. Should binary artifacts be recorded as `skipped-binary`, refused, or scanned best-effort as proposed (lossy decode, `passed` only)? (Recommended default: best-effort scan as proposed, with the limitation stated in help text.)
3. **Size-limit values**: are 10 MiB per file / 25 MiB combined the right defaults for screenshots, transcripts, recordings, and logs? (Recommended default: as proposed; adjust constants before implementation if Jason prefers larger headroom for recordings.)
4. **Untracked artifact inputs**: recording requires a clean worktree outside run-state, so a just-captured untracked screenshot refuses until committed or gitignored. Should the script/artifact input paths themselves be exempted from the dirty check for the `record` command only? (Recommended default: no exemption — commit or gitignore the inputs, matching how check artifacts are treated.)
