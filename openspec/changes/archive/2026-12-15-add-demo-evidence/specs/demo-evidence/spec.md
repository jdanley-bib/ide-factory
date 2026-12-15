# Spec Delta: demo-evidence

## Purpose

Records a business-readable demo for an attempt — script plus artifacts, secrets-scanned and size-limited — bound by digest to the source revision that was demoed, and reports coverage and freshness without judging acceptance.

## ADDED Requirements

### Requirement: Record a demo for an attempt
`idefactory demo record <attemptId> --script <file> --artifact <path>...` SHALL append a demo record to `attempt.evidence.demo` holding the script reference and each artifact reference (stored path, `sha256:` digest, size in bytes), the recorded time, and the source revision. The caller SHALL NOT supply any digest, revision, or pass result.

#### Scenario: Demo recorded at a clean HEAD
- **WHEN** the worktree is clean outside factory run-state, HEAD resolves, and the script and one artifact pass scanning and size limits
- **THEN** the attempt gains a demo record whose digests match the supplied files and whose source revision equals HEAD

#### Scenario: Dirty worktree is refused
- **WHEN** a non-run-state path is dirty or HEAD cannot be resolved
- **THEN** recording exits non-zero with a classified error and stores no demo record

#### Scenario: Missing script or artifact is refused
- **WHEN** `--script` names no readable file or an `--artifact` path does not exist
- **THEN** recording exits non-zero with a classified error and stores nothing

#### Scenario: Unknown attempt is refused
- **WHEN** the attempt id names no attempt file
- **THEN** recording exits non-zero naming `attempt-not-found` and stores nothing

### Requirement: Secrets scan before storing
The script and every artifact SHALL be scanned for secret material before any byte is stored. A finding SHALL store nothing, SHALL NOT print or log the secret value, and SHALL fail with the classified code `demo-secret-detected` naming only the offending path and rule id.

#### Scenario: Artifact with a seeded secret
- **WHEN** an artifact contains a high-confidence secret value
- **THEN** recording exits non-zero with code `demo-secret-detected`
- **AND** no script or artifact is stored and the secret value appears nowhere in output, the attempt file, or events

#### Scenario: Clean script and artifacts
- **WHEN** the script and every artifact scan clean
- **THEN** recording proceeds to store them

### Requirement: Size limits on stored evidence
Each stored file SHALL be refused when it exceeds the per-file size limit, and recording SHALL refuse when the combined script and artifact bytes exceed the total limit, in both cases storing nothing and failing with a classified error.

#### Scenario: One oversized artifact
- **WHEN** an artifact exceeds the per-file limit
- **THEN** recording exits non-zero with a classified error and no file from that recording is stored

#### Scenario: Combined size over the total limit
- **WHEN** every file is under the per-file limit but the combined bytes exceed the total limit
- **THEN** recording exits non-zero with a classified error and stores nothing

### Requirement: Artifacts stored by reference in run-state
Stored script and artifact bytes SHALL live under `.factory/demo/` in factory run-state storage, addressed by digest, and the demo record SHALL hold only the stored path, digest, and size — never embedded bytes. Storing SHALL NOT by itself make the worktree dirty for source-revision binding.

#### Scenario: Record keeps references only
- **WHEN** a demo is recorded
- **THEN** the attempt file contains stored paths, digests, and sizes, and no artifact bytes
- **AND** the stored files exist under `.factory/demo/`

#### Scenario: Storing does not dirty the next binding
- **WHEN** a demo is recorded and then a check is recorded at the same HEAD
- **THEN** the check's clean-worktree binding still passes

### Requirement: Demo status reports coverage and freshness
`idefactory demo status <attemptId> [--json]` SHALL report, without writing any file, the latest demo record's state (`valid`, `stale`, or `missing`), its stale reason when stale, its source revision and recorded time, its script and artifact references with digests, and one coverage entry per work-item acceptance criterion. It SHALL exit zero regardless of state. With `--json` it SHALL print one object with `schemaVersion` 1.

#### Scenario: Valid demo covers the criteria
- **WHEN** the latest demo record's revision is current, digests match, and every criterion exists on the work item
- **THEN** status reports `valid` and each criterion as covered by that record's artifacts

#### Scenario: No demo recorded
- **WHEN** the attempt holds no demo record
- **THEN** status reports `missing`, lists every criterion as uncovered, and exits zero

#### Scenario: Status writes nothing
- **WHEN** `demo status` runs successfully
- **THEN** no file under the project changes

### Requirement: Stale demo after a source change
A recorded demo SHALL be `stale` when HEAD has moved past its source revision through any non-run-state change, when a referenced stored file is missing or its digest mismatches, or when git cannot verify the revision. The stale reason SHALL name the first changed product path where one exists.

#### Scenario: Product change after recording
- **WHEN** a product source file changes after a demo is recorded and HEAD moves past the recorded revision
- **THEN** `demo status` reports `stale` and the reason names the changed product path

#### Scenario: Run-state-only commits stay valid
- **WHEN** only factory run-state changed between the recorded revision and HEAD
- **THEN** the demo remains `valid` at HEAD

#### Scenario: Tampered stored artifact
- **WHEN** a stored artifact's bytes no longer match its recorded digest
- **THEN** `demo status` reports `stale` naming the mismatched artifact

#### Scenario: Git cannot verify fails closed
- **WHEN** the ancestor or changed-path check fails
- **THEN** the demo is `stale` and the reason says git could not verify the revision

### Requirement: Demo records are append-only
Every recorded demo SHALL be kept on the attempt in order and SHALL NOT be replaced, edited, or deleted by a later recording. Readers SHALL use the most recent record as the current demo.

#### Scenario: Second recording appends
- **WHEN** a demo is recorded on an attempt that already holds one
- **THEN** both records are kept in order and status evaluates the later one

### Requirement: Recording is CLI-attested, not caller-supplied
A demo record SHALL be written only by the `demo record` command itself, which derives digests, sizes, stored paths, and the source revision from the files and git state at record time. A record missing any required field SHALL be rejected by readers as untrusted rather than reported valid.

#### Scenario: Record missing a digest
- **WHEN** a stored demo record lacks an artifact digest
- **THEN** `demo status` does not report it `valid`

### Requirement: No acceptance verdict and no completion block
Demo evidence SHALL NOT by itself accept an attempt, satisfy a required check, or block `complete`, `accept`, or `run`. An attempt with no demo record SHALL behave exactly as attempts without one do today.

#### Scenario: Completion without a demo
- **WHEN** an otherwise complete attempt holds no demo record and `complete` runs
- **THEN** completion succeeds or fails on its existing criteria only, never on the missing demo
