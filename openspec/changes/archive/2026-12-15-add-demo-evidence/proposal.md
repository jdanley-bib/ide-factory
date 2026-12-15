# Proposal: Record demo evidence for each slice

## Why

"Done" currently means verified, not valuable: checks can pass and an attempt can be accepted without any record that a business user can do something new. In the consumer repository `trader` no demo or acceptance step exists, so the Product Owner flow's closing demo against the brief has no recordable form to judge. Each slice now carries an outcome and a demo script (`slice-work-vertically`, #89, merged), but nothing stores the demo script's execution artifacts bound to the revision that was demoed. Recording demo evidence per attempt gives that later acceptance judgment something durable, readable, and revision-bound to read.

## What Changes

- New `idefactory demo record <attemptId> --script <file> --artifact <path>...` command that stores a demo record on the attempt: the demo script and each artifact (screenshot, API transcript, recording, or log) copied into factory run-state storage under `.factory/demo/`, each referenced by project-relative stored path with `sha256:` digest and size in bytes. The caller supplies no digest, revision, or pass result; the CLI computes all of them.
- Revision binding identical in spirit to verification evidence: recording requires a resolvable git HEAD and a worktree clean outside factory run-state, and refuses (classified, storing nothing) when HEAD cannot be resolved or a non-run-state path is dirty.
- A secrets scan of the script and every artifact runs before anything is stored. A finding stores nothing, writes no scanned content to output or events, and fails with a classified `demo-secret-detected` error naming only the artifact path and rule id. Per-file and total size limits refuse oversized artifacts before storing.
- New read-only `idefactory demo status <attemptId> [--json]` command (schemaVersion 1) that reports the latest demo record's state (`valid`, `stale`, or `missing`) with a reason, its source revision, script and artifact references with digests, and per-acceptance-criterion coverage from the attempt's work item. It writes nothing and exits zero regardless of state, mirroring `verify status`.
- Stale detection reuses the verification-evidence validity rule: a demo is stale when the source revision is no longer an ancestor of HEAD, a product (non-run-state) path changed since the recorded revision, the worktree is dirty outside run-state, a referenced artifact is missing or its digest no longer matches, or git cannot answer (fail closed).
- Demo records are append-only under `attempt.evidence.demo`; readers use the latest record, mirroring red records. Recording emits a codes-and-digests-only control event.
- CLI help entries for `demo`, `demo record`, and `demo status`, plus failure-catalog entries for the new classified codes.

## Capabilities

### New Capabilities

- `demo-evidence`: recording a demo (script plus artifacts, scanned, size-limited, digest- and revision-bound) on an attempt, and reporting its coverage and freshness read-only.

### Modified Capabilities

- `verification-evidence`: demo records share the source-revision binding and stale/validity rule (clean HEAD at record time; ancestor, changed-path, clean-worktree, and fail-closed checks at status time), and `.factory/demo/` joins the factory run-state paths that never dirty the worktree for binding.

Confirmed against `openspec/specs/`: no `demo-evidence` capability exists yet (56 existing capabilities checked); `spec-to-backlog` already stores `slice.demo` and `acceptanceCriteria` on work items (from #89) and is not modified; `security-scanning` governs CI secret/SAST jobs and is not modified — the demo scan is a record-time, per-artifact check, not a CI job change.

## Outcome and cost

This change adds no gate on acceptance or completion and no lockout: `complete`, `accept`, and `run` are unchanged, and an attempt with no demo record completes exactly as before. It adds one record-time check — the secrets scan before storing — plus size and clean-HEAD refusals on the new `demo record` command only.

- **Observed friction / outcome**: Slices are demoable on paper (`slice.demo` from #89) but the demo itself leaves no evidence, so "done" is decided by checks alone and a Product Owner cannot see that a user can do something new in `trader` or any consumer. A scanned, digest-bound record makes the demo judgeable later without trusting prose, and keeps secrets out of stored evidence.
- **Cost**: One extra CLI step per demoed attempt (hasing + scanning + copying each artifact, bounded by the size limits), a small `.factory/demo/` run-state store, and the scan's false-positive cost: a flagged artifact must be cleaned and re-recorded. No model turn, no new dependency, and no change to existing commands' behavior.

## Out of scope

- The acceptance verdict on the demo (tracked separately in `add-po-acceptance-gate`); this change records evidence and reports coverage/freshness only, and never blocks `complete` or `accept`.
- Executing the demo: running the app, capturing screenshots/recordings, or automating the script. Humans or agents produce the artifact files; the factory records them.
- Uploading or hosting artifacts anywhere, or embedding artifact bytes in the attempt JSON. Artifacts live in factory run-state storage, referenced by path and digest.
- Judging artifact content (OCR, video review, transcript assertions) beyond the secrets scan.
- Changing `verification-evidence` check records, the check registry, or CI secret scanning.

## Impact

- New `src/lib/demo-evidence.mjs` (record, scan, store, status), wired into `src/lib/run.mjs` (`demo record|status`), `src/lib/command-help.mjs`, and `src/lib/failure-catalog.mjs`.
- `src/lib/verification-evidence.mjs` and `src/lib/layout.mjs`: `.factory/demo/` treated as factory run-state (validity diffs and local-state store routing), so storing artifacts never dirties the source revision.
- Attempt files gain append-only `evidence.demo` records; older attempts without the field are unaffected.
- Tests: unit and CLI tests for recording (clean/dirty HEAD, digests, stored references), secrets-scan refusal with classification, size limits, stale reporting after a product change, digest-mismatch detection, read-only status, and run-state cleanliness of `.factory/demo/`.
- Depends on #89 (`slice-work-vertically`), merged in PR #131 and archived; its `slice.demo` and work-item `acceptanceCriteria` are the inputs `demo status` reports against.
