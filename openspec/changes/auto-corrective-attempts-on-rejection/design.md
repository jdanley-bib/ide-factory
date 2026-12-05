## Context

Today a rejection is the attempt state `rejected`, reached from `awaiting-review` (reviewer) or `security-checking` (security reviewer). The state is terminal. The CLI writes nothing else. The lockout, the resolution, and the next attempt are three separate manual steps, and the first one is a convention in the reviewer's guidance, not something the CLI does.

What the code does now, which this design depends on:

- `transitionAttempt` stores `evidence.review` (`verdict`, `reviewerId`, `notes`, `at`) or `evidence.securityReview`, counts `evidence.retryCounts['review-rejection']` on that attempt, and refuses the fourth with `retry-cap`. Because `rejected` has no outgoing transition, the counter on one attempt cannot pass 1 except for an attempt that was reopened from `accepted`.
- `startAttempt` replaces a `rejected` or `abandoned` attempt: it writes a new attempt in `planned`, moves it to `assigned`, appends a history entry (`after-rejection` or `after-abandon`) to the work item, and points the item at it.
- `queue.mjs` already prints the notes of earlier rejections to the implementer, and only to the implementer.
- `hasActiveLockout` is project-wide. `run` (stop reason `lockout`), `complete`, `attempt abandon`, and the board all read it. `createLockout` writes an immutable `created.json`, and `isValidCreatedRecord` ignores fields it does not know.
- `complete` refuses when the reviewer and the implementer are the same identity (`governance.reviewerMustDiffer`, default on).
- `insights` already counts `lockout.created` events in its friction metrics, but not per completed item.

## Goals / Non-Goals

**Goals:**

- A rejection below the cap needs no human, no `lead`, and no lockout step. The next implementer packet carries the findings.
- A lockout appears only for the cap and for integrity violations. The cap asks a person.
- The effect is visible in `insights`.

**Non-Goals:**

- Changing who may review, or removing, raising, or configuring the cap.
- Making findings mandatory, or having the factory judge whether a finding is right.
- Predicting the consequence in `attempt preflight`.

## Decisions

### D1. The cap counts rejections per work item

A work item's rejection count is the number of attempts of that change and task whose state is `rejected`. It is read from the attempt files named by the item's attempt history, plus the current attempt, so it needs no new stored counter. The cap stays `REVIEW_REJECTION_CAP` (4). Rejections 1 to 3 are below the cap. The fourth is the cap rejection.

Abandoned attempts do not count. The existing per-attempt `retryCounts` check stays as it is, so a reopened attempt is still refused at its own fourth rejection, and the existing tests that edit the counter keep their meaning.

Alternative considered: raise the per-attempt counter on the next attempt. Rejected, because the counter lives in `evidence`, which a new attempt starts empty, and copying it would blur what an attempt's evidence records.

### D2. The corrective attempt is opened inside the rejection

When `transitionAttempt` writes `rejected` and the rejection is clean and below the cap, it calls one function that does what `startAttempt` does for a `rejected` current attempt, with the rejected attempt's `implementerRole` and `modelProfile`. The caller sees one command, one writer lease, and one result. The function lives in `attempt.mjs`, because `startAttempt` and `transitionAttempt` are there and a separate module would import it back.

Order of writes: the rejected attempt file (already today), then the new attempt file, then the work item, then the event. A failure after the first write leaves the item pointing at the rejected attempt. That is a state the manual path already handles (`attempt-rejected` stop, then `attempt start`), so no step needs to be undone. The failure is caught, the rejection stays recorded, and the printed result says why no attempt was opened (`next-attempt-failed` with the error code, for example a requirement problem or a held item).

Alternative considered: let `run` or `next` open the attempt the first time it finds a `rejected` current attempt. Rejected, because then the reviewer's command and the next step disagree about what a rejection did, and a `run` that was never called leaves the item in a state the board shows as stuck.

### D3. What a clean rejection is

A rejection is clean when all three hold:

1. The rejecting identity (`reviewerId`, or `securityReviewerId`) differs from `attempt.implementerId`. The security path already refuses equal ids. The review path does not check at rejection today, only at `complete`, so this is new for review rejections.
2. No stored verification or security record of the attempt has the verdict kind `untrusted`, as `verification-evidence.mjs` computes it (an attestation that names another attempt, or a command digest that no longer matches the registry). A `failed` or `stale` record is not an integrity violation. Those are the ordinary reasons for a rejection.
3. No lockout is active. An active lockout is a hard stop that wins over automation, so the rejection is recorded and no attempt is opened.

A rejection that fails 1 or 2 is recorded, opens no attempt, and writes a lockout with cause `identity-conflict` or `untrusted-evidence`. It names the implementer as the locked agent and the rejecting identity as the reviewer. Failing 3 writes nothing more, because a lockout already exists.

### D4. A lockout at the cap is recorded after the rejection, with a cause

When the rejection makes the count equal the cap, the rejection is recorded in full, then a lockout with cause `retry-cap` is written for the implementer, and no attempt is opened. Recording the rejection first keeps its findings, which the person deciding will need. The command exits 0, prints the lockout id and cause in its result, and closes the latest run session for the change with `retry-cap`, as the thrown refusal does today.

`createLockout` takes an optional internal `cause`. The field is added to `created.json` only when it is set, so a lockout written by `idefactory lockout create` has the same bytes as before and old lockouts stay valid. `lockout.created` events gain the same `cause` code.

### D5. A capped lockout is resolved at the `human` level

The authority table gets a gate `resolve-capped-lockout` at level `human`, enforcement `none`, like `new-run-human`. The `reviewer-lockout` blocked-state report picks it, instead of `resolve-lockout`, when the active lockout has cause `retry-cap`. The report's actor is then `human`, the report says the work item was rejected four times, and it quotes the lockout id and the resolve command. Lockouts with the other causes, and lockouts with no cause, keep `resolve-lockout` at `independent`.

Enforcement stays `none` because `lockout resolve` can check that the resolver differs from the locked agent and, under policy version 2, that the resolver is a verified principal, but it cannot tell a person from an agent. The `human` level makes agents stop and quote the report, as for every other human gate.

This is the point that most needs Jason's decision. See the questions below.

### D6. The finding record

`findings` is a supplied evidence key of type array of finding objects, accepted only when moving to `rejected`. Each finding has exactly these string fields, all required and non-empty:

- `id`: 1 to 32 characters from `A-Z a-z 0-9 . _ -`, unique within the list.
- `location`: a path, with an optional `:line`, or a short name for a non-file location, up to 200 characters.
- `severity`: one of `blocker`, `major`, `minor`.
- `evidence`: a reference that supports the finding, such as a check record id, a `path:line`, or a command, up to 500 characters.
- `requiredChange`: what must change for the finding to clear, up to 1000 characters.

At most 50 findings. Unknown fields, a duplicate id, a bad severity, or a non-string value refuse the transition before it changes anything, as the other evidence errors do, and name the finding and the field. The list is stored as given under `evidence.review.findings` or `evidence.securityReview.findings`. It is data for a later reader. Nothing in the factory treats a finding as cleared, so a finding never authorizes accept or complete.

`findings` is optional so that every existing reviewer flow and test keeps working. Reviewer guidance asks for it.

### D7. The packet

The implementer packet's `Prior rejections` section lists, for each earlier rejected attempt of the work item in attempt order, its id and then one line per finding, blockers first and then in the order given:

`- <attemptId> <id> [<severity>] <location>: <requiredChange> (evidence: <evidence>)`

An attempt with notes and no findings prints its notes line as today. An attempt with both prints the notes line and the findings. A security rejection's lines are marked `security review`, as today. Other roles still get nothing. The existing sentence that rejection notes do not authorize accept or complete is extended to findings.

### D8. Insights

The friction group gains `lockoutsPerCompletedItem` as `{ lockouts, completedItems, perItem }`, where `completedItems` is the number of distinct change and task pairs with a finalized attempt in the range, and `perItem` is null when that number is 0. It also gains `correctiveAttempts`, the count of `attempt.corrective-opened` events. The existing `lockouts` count stays. Text output prints one line for each. The JSON `schemaVersion` stays and gains fields only.

### D9. Reviewer guidance

The reviewer and security-reviewer charters, the review skill and command, and `ceremonies.md` say: record findings with the rejection, and do not create a lockout. The governance skill's Lockout section says when the factory writes one and that a person can still create one by hand. The generated adapter copies are regenerated with the repo's own commands, not edited.

## Risks / Trade-offs

- The cap becomes reachable for the first time. A work item that today can be rejected any number of times across attempts stops for a person at the fourth. That is the intended meaning of the issue's cap, and it is a behavior change that Jason should confirm.
- A reviewer who used the lockout as a pause now gets none after a rejection. A manual `lockout create` still gives one.
- The identity check on a review rejection is new. A reviewer that reuses the implementer's id now causes a lockout where the rejection used to succeed and `complete` failed later. This moves the failure earlier.
- The existing tests that reject an attempt and then expect the current attempt to be `rejected`, or the `attempt-rejected` stop, now see a new `assigned` attempt. Those tests are updated in the same change. Tests that edit `retryCounts` are not affected.
- `attempt preflight` reports `ok` for a rejection that will write a lockout. That is stated as out of scope, and the cap lockout is a deliberate, explained stop.
- Two caps now exist (per attempt for a reopened attempt, per work item across attempts) with the same value. The per-attempt one is kept so that nothing that depends on it changes. Merging them is not needed for this issue.

## Migration Plan

No data migration. An existing `rejected` current attempt keeps its manual path. An existing lockout has no `cause` and keeps `independent` resolution. The new fields are optional. The help text and templates ship with the change, and `idefactory upgrade` updates a consumer's adapter copies as for any template change.

## Open Questions

For Jason, before implementation:

1. Should a lockout at the cap need a person (`human`, new gate `resolve-capped-lockout`), or the existing `independent` level? The issue says "human-level blocked state", so this design chooses `human`, with the enforcement caveat in D5.
2. Is "the cap-reaching rejection is recorded, then locks out" right, or should the fourth rejection be refused as the per-attempt cap is today? Refusing loses the findings and does not leave a lockout, so this design records it.
3. Should `identity-conflict` and `untrusted-evidence` lockouts be written automatically, as here, or only reported while the reviewer's command fails? The issue says to keep a hard lockout for them, which the code does not do today.
4. Is a notes-only rejection still allowed to open a corrective attempt? This design says yes, so that nothing existing breaks and findings can be adopted by guidance first.
