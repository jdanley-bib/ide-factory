## Why

Part of #70 (epic #65, build order 5 of 42). In the private consumer repo `trader`, 63 lockouts were written for 53 completed items. An agent id (for example `lead`) resolved 59 of them, with a median of 1.7 minutes and a 90th percentile of 24 minutes. The lockout was mostly a ceremony step. Task 4.7 needed 12 corrective dispositions in `decisions.md`. The rejection notes already reach the next implementer (`add-quick-fix-and-rejection-feedback`), but the steps between a rejection and the next attempt are manual: the reviewer creates a lockout, a second identity resolves it, and someone runs `attempt start`.

Reading the code shows three facts that shape this change.

- The CLI never writes a lockout on rejection. The reviewer's charter, the `factory-review` skill and command, and `ceremonies.md` tell the reviewer to run `idefactory lockout` on every rejection. A lockout is also project-wide: one active lockout stops `run`, `complete`, `attempt abandon`, and the board for every change.
- `REVIEW_REJECTION_CAP` (4) is counted per attempt, in `evidence.retryCounts`. `rejected` is a terminal state, so one attempt can be rejected once. The cap cannot be reached in real use, and the existing tests reach it only by editing the attempt file. A work item rejected ten times across ten attempts never hits it.
- Rejection feedback is free text. The packet repeats `notes` verbatim, with no location, severity, or required change that a later step could check.

## What Changes

- A rejection can carry structured findings. `attempt transition ... rejected` accepts an optional `findings` list. Each finding has an id, a location, a severity, an evidence reference, and a required change. The findings are stored with the review verdict (`evidence.review.findings`, or `evidence.securityReview.findings` for a security rejection). `notes` keeps working on its own.
- The cap counts rejections per work item. A work item's rejection count is the number of its attempts that ended `rejected`. The cap value stays 4.
- A clean rejection below the cap opens the next attempt automatically, inside the same command. A rejection is clean when the reviewer's identity differs from the implementer's, the attempt's recorded check results are trusted, and no lockout is active. The new attempt has the same role and model profile, a history entry with cause `after-rejection`, and one `attempt.corrective-opened` event. If it cannot be opened, the rejection stays recorded and the manual `attempt-rejected` stop still applies.
- The implementer packet lists each finding of every earlier rejection of that work item, in attempt order, with the attempt id. A notes-only rejection prints its notes as it does today.
- A lockout is written by the factory, not by the reviewer, in three cases only. They are a rejection that makes the work item's rejection count reach or exceed the cap, a rejection whose reviewer identity equals the implementer's, and a rejection of an attempt with a recorded check result that is malformed, has an unknown issuer, or names another attempt. The lockout record carries a `cause` (`retry-cap`, `identity-conflict`, or `untrusted-evidence`). The cap-reaching rejection is recorded, so its findings survive. No attempt is opened for any of these.
- A lockout with cause `retry-cap` is resolved at the new authority level `human`. Resolving it does not grant a block of new attempts: a person starts the next attempt, and if it is rejected the work item locks again, so a person looks at every round past the cap and tokens are not spent unattended. The blocked-state report for it names a person and says what to decide. The other two causes keep `independent`, like any lockout today.
- The reviewer and security-reviewer guidance, the review skill and command, and `ceremonies.md` stop telling the reviewer to create a lockout on rejection. They tell the reviewer to record findings. `idefactory lockout create` and `resolve` are unchanged, and a person can still create a lockout by hand.
- `idefactory insights` reports lockouts per completed item and the number of corrective attempts, over the range it already reports.
- Distinct-identity review is unchanged. `complete` still fails when the implementer and the reviewer are the same identity, and a test now covers that after a corrective attempt.

## Outcome and cost

Outcome: a reviewer rejection below the cap costs one reviewer command and no human or `lead` step. The next implementer packet lists what must change. A lockout appears only at the cap or for an integrity violation, and the cap lockout asks a person. Success is a project where lockouts per completed item, which `insights` now reports, fall from about 1.2 (trader: 63 for 53) toward the number of cap and integrity events, and where `run` continues after a rejection without a lockout-resolve command.

Cost: the cap becomes reachable for the first time, so a work item that was rejected four times across attempts, which used to continue, now stops for a person at the fourth. A reviewer who relied on a lockout as a pause after rejection gets none and must use `lockout create` by hand to get one. Every rejection now writes one more attempt file and one event. A stricter integrity check on rejection (identity and attestation) can write a lockout where a rejection used to succeed silently.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

The issue lists `guided-build`, `attempt-ownership`, and `blocked-states`. Reading `openspec/specs` shows the behavior lives in more places, so this change touches these:

- `guided-build`: structured findings on a rejection, the per-work-item cap, automatic corrective attempts, lockouts at the cap and for integrity violations, the packet's findings, and a guard that distinct-identity review still applies.
- `attempt-ownership`: a clean rejection replaces the terminal attempt with history, like `attempt start` does.
- `blocked-states`: a capped lockout is reported as a human-level stop with its own option.
- `authority-levels`: a new `human` gate for resolving a capped lockout.
- `human-governance`: when a lockout exists, and that a rejection below the cap needs none.
- `factory-event-log`: the `attempt.corrective-opened` event and the lockout cause, ids and codes only.
- `performance-insights`: lockouts per completed item and corrective attempts in the friction metrics.
- `cli-help`: help for the `findings` evidence key.

## Impact

- `src/lib/attempt.mjs` (findings validation and storage, the per-work-item count, the clean-rejection check, opening the corrective attempt), `src/lib/govern.mjs` (lockout `cause`), `src/lib/queue.mjs` (packet findings), `src/lib/blocked-states.mjs` and `src/lib/authority.mjs` (capped-lockout option and gate), `src/lib/event-log.mjs` (allowlist), `src/lib/insights.mjs` (friction metrics), `src/lib/run.mjs` (printed result, session close at the cap), and `src/lib/command-help.mjs`.
- `templates/factory/agents/reviewer/charter.md`, `templates/factory/agents/security-reviewer/charter.md`, `templates/factory/ceremonies.md`, `templates/skills/factory-review/SKILL.md`, `templates/skills/factory-governance/SKILL.md`, `templates/commands/factory-review.md`, `README.md`, and the generated adapter copies, where they tell the reviewer to create a lockout on rejection.
- `test/` additions, including a red test first. The frozen global help digest does not change, because no new command is added.
- No new dependency. `insights --json` and the printed transition result keep their schema versions and gain fields only. The attempt file keeps its shape and gains `findings` inside an existing review record.

Out of scope:

- Changing who may review, or how reviewer independence is proven. That is `strengthen-reviewer-independence` (#83).
- Removing or raising `REVIEW_REJECTION_CAP`, or making it configurable. The per-attempt cap for a reopened attempt is unchanged.
- Making `findings` mandatory. A notes-only rejection stays legal and still opens a corrective attempt.
- Teaching `attempt preflight` to predict the corrective attempt or the cap lockout. It keeps checking the transition's inputs.
- Any change to how the implementer fixes findings, to the verification profile, or to the red-test rules.
- Issues #71 and later.
