# CLI failure inventory

Status: inventoried. Codes below are the implementation map, not a claim that
the current CLI already emits them. Line numbers refer to the source before
implementation; caught sentinels and rethrows are marked as such.

The user resolved the preview lease conflict: `attempt repoint` retains its
writer lease and held-lease refusal. A held-lease failure appends only the
approved classified audit event and changes no operational state.

The user also resolved the tools dry-run lease conflict: `tools add`, `tools
remove`, and `tools set` retain their writer leases and held-lease refusals
when `--dry-run` is present. A held-lease failure appends only the approved
classified audit event and changes no operational state.

Existing required recovery writes on failed mutating commands are retained,
including red-verification diagnostics and retry counts, retry-cap session
closure, and the capped review-rejection retry count. Classification adds no
new operational-state writes.

Existing partial progress on failure is retained: init and upgrade apply
nonconflicting work and stage adapter conflicts on exit 3, while reflect submit
keeps previously published and recorded issues if a later submission fails.
Classification adds no further operational-state writes.

The source search `rg -n 'throw\s+(new\s+)?|Promise\.reject\s*\(' src\lib src\cli.mjs`
finds 687 matching lines in 54 files. This is a candidate list: some throws are
caught locally or rethrow an existing error and are not separate CLI outcomes.
Non-throwing outcomes need a separate inventory.

## Existing classifications

| Source or condition | Code | Notes |
|---|---|---|
| `haltError()` and the existing `HALT_MESSAGE` throws | `halted` | `codeForError` recognizes both the typed error and the exact message. |
| `evidenceInputError(...)` in `evidence-input.mjs` and `attempt.mjs` | `invalid-evidence-input` | Error messages can contain supplied evidence; persisted records must not retain it. |
| `attempt.mjs:179` | `attempt-active` | Current attempt has evidence and cannot be displaced. |
| `attempt.mjs:597` | `checks-unmet` or `evidence-stale` | `classifyHandoffRefusal` chooses according to the actual check states. |
| `complete.mjs:171` | `finalize-failed` | Finalization error after the journaled path has begun. |
| `complete.mjs:200-202` | `completion-unmet` | Unmet completion requirements. |
| `verification-evidence.mjs:286` | `retry-cap` | A capped red verification is refused. |
| `orchestrate.mjs` returned stop reasons | `STOP_REASON_CODES` in `blocked-states.mjs` | Includes non-zero lockout, invalid session, blocked work, rejected attempt and exit-2 handoffs. Some stop reasons are successful and are not CLI failures. |

The helper families above cover `attempt.mjs:247,250,253,259,263,268,273,277,280,283,519,521,525,530,537,548,556,616,620,629,638,646`; `evidence-input.mjs:22,27,38,51,55,57,60,69,73,79,82`; and `board.mjs:283`, `ci-scaffold.mjs:62`, `complete.mjs:46`, `integration-config.mjs:85,207`, `orchestrate.mjs:87`, `pull-request.mjs:38,96,216`, `queue.mjs:91,362`, `reconcile.mjs:586`, and `run.mjs:1071`.

## Identified paths needing specific mapping

| Source or condition | Failure family |
|---|---|
| `attempt.mjs:168-171` | Missing, finished or held work item; each is distinct from an active attempt with evidence. |
| `attempt.mjs:304-308` | Missing attempt or illegal transition. |
| `attempt.mjs:434`, `transition-preflight.mjs:34` | Review rejection retry cap; the transition path persists its retry count before refusing, whereas preflight does not. |
| `attempt.mjs:567-580` | Inapplicable security stage, missing stored red, or security stage required. |
| `attempt.mjs:651` | Security reviewer and implementer identity conflict. |
| `command-help.mjs:1513,1517` | Unknown help topic returned as exit 1 rather than thrown. |
| `checks-preview.mjs` and `run.mjs:300` | Missing check mappings block open work and return exit 1. |
| `transition-preflight.mjs:42-48` | A caught refusal is returned as exit 1 with a report rather than thrown. |
| `run.mjs` init, upgrade and tools branches | Adapter synchronization reports can return exit 3 and must retain their report fields. |

## Proposed mappings: initial source segment

These are planned codes, not implemented codes. A code is shared only where
the refusal and recovery family are the same; it must retain the original
diagnostic and must not imply that changing an input bypasses a gate.

| Source lines or condition | Proposed code |
|---|---|
| `adapters.mjs:271,274,277,447` | `adapter-state-invalid` |
| `adapters.mjs:599,830`; `approval-actions.mjs:79` | `invalid-usage` |
| `adapters.mjs:636` | `unexpected-failure` (internal plan invariant) |
| `adapters.mjs:777` | propagate the original filesystem error |
| `attempt.mjs:168`; `attempt-reopen.mjs:83`; `attempt-repoint.mjs:36`; `complete.mjs:57` | `work-item-not-found` |
| `attempt.mjs:169` | `work-item-complete` |
| `attempt.mjs:171`; `complete.mjs:59` | `work-item-held` |
| `attempt.mjs:304`; `attempt-abandon.mjs:38`; `attempt-reopen.mjs:64`; `attempt-repoint.mjs:38`; `complete.mjs:62` | `attempt-not-found` |
| `attempt.mjs:308` | `illegal-transition` |
| `attempt.mjs:434`; `attempt-abandon.mjs:56` | `review-rejection-cap` (a new run does not reset the attempt's review cap) |
| `attempt.mjs:567,580` | `security-stage-mismatch` |
| `attempt.mjs:572` | `stored-red-required` |
| `attempt.mjs:651`; `attempt-abandon.mjs:45,61`; `attempt-reopen.mjs:79,101`; `attempt-repoint.mjs:92,100`; `complete.mjs:96` | `identity-conflict` |
| `attempt-abandon.mjs:21`; `attempt-reopen.mjs:18,56,61`; `attempt-repoint.mjs:62`; `authorize.mjs:27,29,55,57,59,62,63`; `autonomy.mjs:45,109` | `invalid-usage` |
| `attempt-abandon.mjs:40`; `attempt-reopen.mjs:66,69,72,76,87,91`; `attempt-repoint.mjs:40,43,46`; `complete.mjs:64,72` | `attempt-state-conflict` |
| `attempt-abandon.mjs:48`; `complete.mjs:49` | `reviewer-lockout` |
| `attempt-repoint.mjs:86` | `stale-plan` |
| `authority.mjs:146,164`; `azure-cli.mjs:47` | `unexpected-failure` (internal caller invariant) |
| `azure-cli.mjs:69,71,78`; `backlog.mjs:80,83,86`; `board.mjs:223` | `external-tool-failed`; preserve the underlying cause on rethrow |
| `board.mjs:61` | `board-not-configured` |
| `board.mjs:67,339,363,379,489,515` | `invalid-usage` |
| `board.mjs:77` | `board-record-missing` |
| `board.mjs:287,517` | `change-not-found` |
| `board.mjs:474,481,495,521,528,531,538,541` | `board-snapshot-invalid` |
| `checks-add.mjs:18,21,22` | `invalid-usage` |
| `checks-add.mjs:25` | `factory-not-initialized` |
| `checks-add.mjs:28` | `check-registry-invalid` |
| `checks-add.mjs:31` | `check-already-registered` |
| `ci-scaffold.mjs:49` | `unsafe-target` |
| `ci-scaffold.mjs:66` | `target-already-exists` |
| `classify.mjs:60,65` | `task-configuration-invalid` |
| `complete.mjs:83` | `approval-missing` |
| `complete.mjs:93` | `review-identity-missing` |
| `complete.mjs:170` | propagate the typed blocked error |
| `complete.mjs:180,183` | `worktree-not-clean` |
| `complete.mjs:190` | `finalize-failed` |

## Proposed mappings: finalization, governance and integrations

| Source lines or condition | Proposed code |
|---|---|
| `finalization-recovery.mjs:58,61,263,467,545,637,751` | `unexpected-failure` (missing internal call context) |
| `finalization-recovery.mjs:93,142,147,152,164,173,177,186,211,302,305,327,330,353,356,470,476,489,510,585,588,659,662,673,709,794,800,820,826,831,838,851,857,861,867,879,891,894,898,912,923,939,950,967,976,995,1031,1037,1040` | `finalization-state-invalid` (do not claim a blind retry is safe) |
| `finalization-recovery.mjs:494` | `finalization-conflict` |
| `finalization-recovery.mjs:929` | propagate the original path-boundary error |
| `forge.mjs:24` | `unsafe-forge-operation` |
| `forge.mjs:170` | `unexpected-failure` (internal argv invariant) |
| `forge.mjs:193` | `external-tool-failed` |
| `govern.mjs:234,237,239,241,244,249,251,252,331,332,407,412,452,456,669,738,740`; `identity.mjs:28,31`; `insights.mjs:504,516,522`; `integration-config.mjs:100,237` | `invalid-usage` |
| `govern.mjs:255,338,742`; `install.mjs:82`; `integration-config.mjs:15` | `factory-not-initialized` |
| `govern.mjs:259` | `verified-principal-required` |
| `govern.mjs:265` | `worktree-not-clean` |
| `govern.mjs:278,349,473,551` | `identity-conflict` |
| `govern.mjs:334` | `approval-not-found` |
| `govern.mjs:336` | `approval-already-revoked` |
| `govern.mjs:466` | `lockout-not-found` |
| `govern.mjs:470,578,585,598,607,612,680` | `lockout-record-conflict` |
| `insights.mjs:33,51` | locally caught malformed-record sentinels, not CLI failures |
| `install.mjs:174` | propagate the original missing OpenSpec error |
| `install.mjs:175` | `external-tool-failed` |
| `issue-port.mjs:53,67` | `credentials-unavailable` |
| `issue-port.mjs:37,68,74,115` | `external-tool-failed` |
| `layout.mjs:138` | `local-store-unavailable` |
| `mcp-plan.mjs:112,113,117,124,229` | `unsafe-plan` |
| `mcp-plan.mjs:160,219,267,271` | `invalid-usage` |
| `mcp-plan.mjs:162` | `plan-not-found` |
| `mcp-plan.mjs:165` | `plan-modified` |
| `mcp-plan.mjs:213` | `plan-decision-required` |

## Proposed mappings: orchestration and evidence

| Source lines or condition | Proposed code |
|---|---|
| `mcp-plan.mjs:274`; `orchestrate.mjs:89,90`; `pull-request.mjs:42,99,220`; `queue.mjs:655`; `reconcile.mjs:50,588,589`; `red-exceptions.mjs:210,217,327,463,467`; `red-invalidation.mjs:134,136,138,139`; `red-method.mjs:232,288,291,296` | `invalid-usage` |
| `mcp-plan.mjs:293` | existing `problem.code`, including `operation-retry-cap` |
| `mcp-plan.mjs:295` | `plan-decision-invalid` |
| `openspec-cli.mjs:56,63,66`; `pull-request.mjs:460,467,475,484,494,530` | `external-tool-failed`; preserve the underlying cause on rethrow |
| `orchestrate.mjs:142` | propagate the original error |
| `orchestrate.mjs:551` | `run-session-not-found` |
| `principal.mjs:32,36,50,56,60,77,83,88` | `verified-principal-required` |
| `pull-request.mjs:101,129`; `red-exceptions.mjs:90,206,208,471`; `red-invalidation.mjs:141`; `red-method.mjs:299` | `attempt-not-found` |
| `pull-request.mjs:107` | `review-evidence-missing` |
| `pull-request.mjs:132,224` | `pull-request-record-missing` |
| `pull-request.mjs:696,704,708,726` | `thread-snapshot-invalid` |
| `queue.mjs:40` | `task-configuration-invalid` |
| `queue.mjs:80` | `change-not-found` |
| `queue.mjs:134` | `reconciliation-required` |
| `reconcile.mjs:227,230,236,239,249,331,335,342,360,363,379,381,384,386,418,419,443,445,446,453,454,459,465,468,477,561` | `reconciliation-decision-invalid` |
| `reconcile.mjs:300,310`; `red-exceptions.mjs:230,238` | `identity-conflict` |
| `reconcile.mjs:604` | `stale-plan` |
| `red-exceptions.mjs:60,64,68,71,87`; `red-invalidation.mjs:172` | `red-record-invalid` |
| `red-exceptions.mjs:92,249,256,263,268,332,335,338,346,477`; `red-invalidation.mjs:147,151` | `attempt-state-conflict` |
| `red-exceptions.mjs:261` | `work-item-not-found` |
| `red-exceptions.mjs:276,281,285` | `check-registry-invalid` |
| `red-exceptions.mjs:350,355,359,376,484`; `red-invalidation.mjs:144`; `red-method.mjs:254` | `red-evidence-unmet` |
| `red-exceptions.mjs:368` | `worktree-not-clean` |
| `red-exceptions.mjs:486,491,498` | `red-waiver-decision-required` |
| `red-exceptions.mjs:503`; `red-method.mjs:191,238` | `revision-unavailable` |
| `red-invalidation.mjs:155` | `red-invalidation-limit` (human waiver, not a new-run retry) |
| `red-method.mjs:154` | `unsafe-target` |
| `red-method.mjs:235` | `test-path-not-found` |
| `red-method.mjs:262` | `method-scope-conflict` |

## Proposed mappings: method, reflection and dispatch

| Source lines or condition | Proposed code |
|---|---|
| `red-method.mjs:43,349,403`; `reflect-command.mjs:36,93,218,275`; `reflection.mjs:508`; `reflection-consent.mjs:40` | `invalid-usage` |
| `red-method.mjs:304,308,311,319,330,333,336,409,411,413` | `attempt-state-conflict` |
| `red-method.mjs:313,416,426,483` | `identity-conflict` |
| `red-method.mjs:317`; `requirements-command.mjs:7` | `work-item-not-found` |
| `red-method.mjs:322` | `task-classification-protected` |
| `red-method.mjs:341,479` | `method-rejected` |
| `red-method.mjs:352,353` | `test-path-not-found` |
| `red-method.mjs:362,491` | `revision-unavailable` |
| `red-method.mjs:407`; `run.mjs:685,992,1065` | `attempt-not-found` |
| `red-method.mjs:470` | `method-record-invalid` |
| `red-method.mjs:474` | `method-review-required` |
| `red-method.mjs:495` | `method-scope-conflict` |
| `reflect-command.mjs:239` | `credentials-unavailable` |
| `reflect-command.mjs:241,248`; `reflection.mjs:569`; `run.mjs:638,871` | propagate the original error |
| `reflection.mjs:510` | `finding-not-found` |
| `reflection.mjs:515,517` | `finding-invalid` |
| `required-checks.mjs:25,190,211` | `task-configuration-invalid` |
| `required-checks.mjs:220,226,229,276,279,282`; `risk-gates.mjs:399,405,426,429` | `check-registry-invalid` |
| `risk-gates.mjs:64,70,75,86,90,95,131,134,137,144,148,159,162,163,165,167,169,172,208,218` | `approval-record-invalid` |
| `risk-gates.mjs:106,152` | `identity-conflict` |
| `risk-gates.mjs:414` | `worktree-not-clean` |
| `risk-gates.mjs:423,463` | `security-evidence-unmet` |
| `run.mjs:239,270,296,303,312,321,330,407,451,471,516,526,577,586,622,649,668,683,689,702,712,719,726,734,821,849,876,880,887,893,900,912,925,931,951,990,1007,1037,1057,1063,1076,1088,1177,1209,1263,1300,1306` | `invalid-usage` |

## Proposed mappings: session, setup, verification and state

| Source lines or condition | Proposed code |
|---|---|
| `run.mjs:561,694,707,906,998`; `reflect-command.mjs:41,219`; `verification-evidence.mjs:217,368` | `halted` |
| `run-checkpoint.mjs:47` | `unexpected-failure` (internal trigger invariant) |
| `run-session.mjs:101,104,112,117,121,130,133,202,784,794,1020,1026` | `invalid-session` |
| `run-session.mjs:401,406,409,974,983,987,996,1000,1009,1013` | `invalid-budget` |
| `run-session.mjs:662,718` | `invalid-usage` |
| `setup.mjs:145,152,162,172,187,194,195,200,201,206,251,254,263,295`; `tool-command.mjs:49,66`; `tools.mjs:80`; `transition-preflight.mjs:20`; `verification-evidence.mjs:221,372` | `invalid-usage` |
| `tool-command.mjs:62` | `tool-selection-required` |
| `setup.mjs:86`; `verification-evidence.mjs:118,121,126,132,145,149,154,157,160,163,167,172,176,234,239,380,387,430,834,837,842,855` | `check-registry-invalid` |
| `setup.mjs:99` | `invalid-usage` |
| `setup.mjs:220`; `state-migration.mjs:71`; `tools.mjs:210` | `factory-not-initialized` |
| `setup.mjs:233,257,260,288` | `setup-decision-required` |
| `state-migration.mjs:23` | `external-tool-failed` |
| `state-migration.mjs:66` | `git-worktree-required` |
| `state-migration.mjs:90,127` | `state-migration-conflict` |
| `transition-preflight.mjs:31` | `halted` |
| `transition-preflight.mjs:34` | `review-rejection-cap` |
| `verification-evidence.mjs:100,103` | `check-record-invalid` |
| `verification-evidence.mjs:197,199` | `attempt-state-conflict` |
| `verification-evidence.mjs:227,376`; `verification-status.mjs:19` | `attempt-not-found` |
| `verification-evidence.mjs:247` | `check-infrastructure-failure` |
| `verification-evidence.mjs:286,294` | existing `retry-cap`, `vacuous-red` |
| `verification-evidence.mjs:300` | `check-infrastructure-failure`, including a timeout or missing executable; don't represent it as an assertion failure |
| `verification-evidence.mjs:394,398,403,414,418,422,427,432,443,447,863,867` | `attestation-invalid` |
| `verification-evidence.mjs:437` | `worktree-not-clean` |
| `verification-evidence.mjs:440` | `revision-unavailable` |
| `work.mjs:79` | `unexpected-failure` (internal work-item invariant) |
| `work.mjs:96` | `work-item-not-found` |
| `writer-lease.mjs:340,466,483` | propagate the original error |
| `writer-lease.mjs:358` | `lease-ownership-lost` |
| `writer-lease.mjs:398,406,413,429,445,538` | `lease-held` |
| `writer-lease.mjs:540,546,549` | `lease-recovery-required` |
| `writer-lease.mjs:390` | `unexpected-failure` (internal read-only command assertion) |

## Non-throwing non-zero outcomes to classify

| Source or condition | Proposed code and constraints |
|---|---|
| `command-help.mjs:1513,1517` | `invalid-usage` for an unknown help topic, including early exit before dispatch |
| `run.mjs:555` | `invalid-usage` for an unknown command; preserve its diagnostic and help |
| `checks-preview.mjs:50` | `check-mapping-missing`; blocking entries are unmapped required kinds, not malformed registry records; preserve the preview |
| `run.mjs:1132` | `doctor-errors`; doctor aggregates missing files, configuration, setup and check problems, so preserve every diagnostic rather than select one as the sole cause |
| `transition-preflight.mjs:46` | retain the caught error's specific code and document fields |
| `run.mjs:869` | use the caught `BlockedError` invariant and retain the MCP report |
| `reflect-command.mjs:222` | `finding-invalid` for invalid issue body; retain fields |
| `reflect-command.mjs:242,249` | map `credentials-unavailable` and `gh-error` to `credentials-unavailable` and `external-tool-failed` respectively; retain the original reason, partial actions and previews |
| `run.mjs:217,234,254,262,1269,1280` | `adapter-conflicts` when preserved or malformed files produce exit 3; retain all per-file details and report fields |
| `orchestrate.mjs:105,136,149,208,281,292,307,555`; `run-session.mjs:425,433` | map lockout, invalid budget, new-run refusal, invalid session, rejected attempt and `host-usage-unavailable` by actual cause; distinguish `no-ready-work` from `task-configuration-invalid` in the two `blocked` branches, and preserve run state and reports |
| `orchestrate.mjs:339,437` | classify `needs-complete` / `needs-agent` exit-2 handoffs; retain request and actor |
| `orchestrate.mjs` other zero exits | not failures, even when they have a stop reason; preserve output |
| `attempt.mjs:415`; `verification-evidence.mjs:543` | nested outcomes, not necessarily process exits; inspect their callers before deciding whether an outer CLI outcome failed |

`attempt.mjs:415` is nested in an otherwise successful rejection and reports
failure to start a corrective attempt in `nextAttemptFailed`; it does not set
the process exit status. `verification-evidence.mjs:543` is a child-process
check result, classified by `classifyCheckOutcome`, not itself a CLI exit.

## Code and recovery semantics to implement

The following are proposed, not yet implemented. `only-after-change` means
the failed invocation must not be blindly repeated; it does not grant
authority to change the condition. `never` means the same operation cannot
recover by retry alone. Actor and supported command must be selected from
the actual context and existing authority table. Where those cannot be
established, identify a human decision and say no supported recovery is
known, rather than inventing a command. Existing blocked-state codes retain
their established descriptions and conditional recovery options, except
where an existing mapping would misidentify the cause or imply bypassing a
gate. Preserve the original diagnostic for the caller.

| Code family | Meaning and recovery direction | Default retry |
|---|---|---|
| `invalid-usage`, `invalid-evidence-input` | Correct the invocation or evidence; point to existing command help or preflight where applicable. | `only-after-change` |
| `factory-not-initialized`, `setup-decision-required`, `board-not-configured`, `tool-selection-required` | A project or human setup decision is missing; use the corresponding existing init, setup, board configure, or tools set command as applicable. | `only-after-change` |
| `work-item-not-found`, `change-not-found`, `attempt-not-found`, `plan-not-found`, `run-session-not-found`, `finding-not-found`, `approval-not-found`, `lockout-not-found`, `board-record-missing`, `pull-request-record-missing` | Referenced state is absent; inspect the identifier and current status before using an existing supported command. | `only-after-change` |
| `work-item-complete`, `work-item-held`, `attempt-active`, `attempt-state-conflict`, `illegal-transition`, `security-stage-mismatch` | Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release. | `only-after-change` |
| `halted` | HALT blocks the operation; only the existing human-controlled resume path can clear it. | `never` |
| `no-ready-work` | No item is currently ready; inspect status and dependencies, and use existing task synchronization or reconciliation if applicable. | `only-after-change` |
| `identity-conflict`, `review-identity-missing`, `verified-principal-required`, `approval-missing`, `reviewer-lockout` | The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass. | `only-after-change` |
| `review-rejection-cap`, `red-invalidation-limit`, `operation-retry-cap`, `new-run-cap` | A specific cap was reached; a person must use the existing permitted decision path. A new run does not reset an attempt or invalidation cap. | `never` |
| `retry-cap` | A red verification or run cap was reached; the applicable existing recovery is conditional on the actual cap and authority. | `never` |
| `checks-unmet`, `completion-unmet`, `evidence-stale`, `red-evidence-unmet`, `stored-red-required`, `security-evidence-unmet`, `review-evidence-missing` | Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met. | `only-after-change` |
| `vacuous-red`, `check-infrastructure-failure` | The red check did not establish the needed assertion failure; inspect the check and available method or waiver procedures without treating infrastructure failure as a failing assertion. | `only-after-change` |
| `method-review-required`, `method-rejected`, `method-record-invalid`, `method-scope-conflict`, `red-record-invalid`, `red-waiver-decision-required` | A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable. | `only-after-change` |
| `check-mapping-missing`, `check-registry-invalid`, `check-record-invalid`, `check-already-registered`, `task-configuration-invalid`, `task-classification-protected` | Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class. | `only-after-change` |
| `plan-decision-required`, `plan-decision-invalid`, `plan-modified`, `unsafe-plan`, `reconciliation-required`, `reconciliation-decision-invalid`, `stale-plan` | Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan. | `only-after-change` |
| `approval-record-invalid`, `approval-already-revoked`, `lockout-record-conflict`, `attestation-invalid` | The submitted or stored authorization, lockout, or attestation is invalid or conflicts; inspect the record and obtain a valid authorized decision. | `only-after-change` |
| `adapter-conflicts`, `adapter-state-invalid`, `target-already-exists`, `unsafe-target`, `state-migration-conflict`, `finalization-conflict`, `finalization-state-invalid` | Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path. | `only-after-change` |
| `finalize-failed` | Existing journaled finalization failed; use the existing complete command only when its journal and preconditions permit recovery. | `safe` |
| `board-snapshot-invalid`, `thread-snapshot-invalid`, `finding-invalid` | Refresh or correct the invalid snapshot or finding before retrying; retain the detailed report. | `only-after-change` |
| `invalid-budget`, `invalid-session`, `git-worktree-required`, `revision-unavailable`, `worktree-not-clean`, `local-store-unavailable` | Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority. | `only-after-change` |
| `host-usage-unavailable` | A budget requires host usage that was not provided; supply the required usage without misrepresenting it as an exhausted budget. | `only-after-change` |
| `test-path-not-found` | Supply an existing tracked test where the method requires one. | `only-after-change` |
| `doctor-errors` | Doctor found one or more actionable configuration or state errors; retain every diagnostic, including its existing remedy. | `only-after-change` |
| `credentials-unavailable`, `external-tool-failed`, `check-infrastructure-failure` | Resolve the named local credential or tool problem; do not assume an external side effect is safe to repeat. | `only-after-change` |
| `unsafe-forge-operation` | The operation is not safe for this transport or context; use only an existing permitted flow. | `never` |
| `needs-agent`, `needs-complete` | Exit-2 handoff names the requested role and next action, not an infrastructure error; preserve the request. | `only-after-change` |
| `unexpected-failure` | Unknown internal or operating-system failure; retain the diagnostic, name a human decision, and do not claim a supported recovery or safe retry. | `never` |
| `lease-held`, `lease-recovery-required`, `lease-ownership-lost` | Distinguish an active writer from invalid lease state and lost ownership; preserve the current lease and use only the existing safe recovery behavior. | `only-after-change` |

## Inventory verification

The throw and rejection search above found 687 candidates. A second search for
every `throw` token found no additional executable throw; the sole extra match
was a documentation comment. Comparing the candidate file and line numbers
against the entries above found no unreferenced candidate. Searches for
`process.exit`, `exitCode`, non-zero constants and returned codes identified
the non-throwing outcomes listed above. `src/cli.mjs` is the only file directly
under `src`; unexpected runtime and operating-system exceptions outside the
explicit source paths use the conservative unexpected-failure classification.
