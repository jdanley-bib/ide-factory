export const FAILURE_CATALOG = Object.freeze({
  "invalid-usage": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "invalid-evidence-input": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "factory-not-initialized": {
    "retry": "only-after-change",
    "message": "A project or human setup decision is missing; use the corresponding existing init, setup, board configure, or tools set command as applicable."
  },
  "setup-decision-required": {
    "retry": "only-after-change",
    "message": "A project or human setup decision is missing; use the corresponding existing init, setup, board configure, or tools set command as applicable."
  },
  "board-not-configured": {
    "retry": "only-after-change",
    "message": "A project or human setup decision is missing; use the corresponding existing init, setup, board configure, or tools set command as applicable."
  },
  "tool-selection-required": {
    "retry": "only-after-change",
    "message": "A project or human setup decision is missing; use the corresponding existing init, setup, board configure, or tools set command as applicable."
  },
  "work-item-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "change-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "attempt-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "plan-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "run-session-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "finding-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "approval-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "lockout-not-found": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "board-record-missing": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "pull-request-record-missing": {
    "retry": "only-after-change",
    "message": "Referenced state is absent; inspect the identifier and current status before using an existing supported command."
  },
  "work-item-complete": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "work-item-held": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "attempt-active": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "attempt-state-conflict": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "illegal-transition": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "security-stage-mismatch": {
    "retry": "only-after-change",
    "message": "Current state does not permit the requested action; inspect state and requirements and follow the permitted transition or an authorized release."
  },
  "halted": {
    "retry": "never",
    "message": "HALT blocks the operation; only the existing human-controlled resume path can clear it."
  },
  "no-ready-work": {
    "retry": "only-after-change",
    "message": "No item is currently ready; inspect status and dependencies, and use existing task synchronization or reconciliation if applicable."
  },
  "identity-conflict": {
    "retry": "only-after-change",
    "message": "The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass."
  },
  "review-identity-missing": {
    "retry": "only-after-change",
    "message": "The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass."
  },
  "verified-principal-required": {
    "retry": "only-after-change",
    "message": "The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass."
  },
  "approval-missing": {
    "retry": "only-after-change",
    "message": "The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass."
  },
  "plan-approval-missing": {
    "retry": "only-after-change",
    "message": "A human plan approval is required before syncing or starting work on this change; run idefactory plan approve <change>."
  },
  "plan-approval-stale": {
    "retry": "only-after-change",
    "message": "The change's value-brief.md or tasks.md changed after plan approval; review what changed and re-approve with idefactory plan approve <change>."
  },
  "outcome-acceptance-missing": {
    "retry": "only-after-change",
    "message": "The PO acceptance gate is enabled and no current PO outcome verdict is recorded; record the verdict with idefactory accept-outcome <attemptId>."
  },
  "outcome-human-missing": {
    "retry": "only-after-change",
    "message": "The PO verdict is recorded but no human PO has accepted it; record the human acceptance with idefactory accept <attemptId> --by <human-po-id>."
  },
  "outcome-demo-missing": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "outcome-demo-stale": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "outcome-brief-missing": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "outcome-verdict-missing": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "outcome-rejected": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "definition-of-done-unmet": {
    "retry": "only-after-change",
    "message": "A definition-of-done item declared for the tier is unmet; record each missing manual item with idefactory confirm-done <attemptId> --item <id> --by <id> --value \"<text>\", or satisfy the derived item named in the refusal."
  },
  "definition-of-done-invalid": {
    "retry": "only-after-change",
    "message": "Fix .factory/definition-of-done.json; idefactory doctor names the invalid tier and item."
  },
  "done-item-unknown": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "done-item-derived": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "done-confirmation-invalid": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "reviewer-lockout": {
    "retry": "only-after-change",
    "message": "The required human or independent identity, verified principal, approval, or lockout decision must be satisfied; never suggest impersonation or bypass."
  },
  "review-rejection-cap": {
    "retry": "never",
    "message": "A specific cap was reached; a person must use the existing permitted decision path. A new run does not reset an attempt or invalidation cap."
  },
  "red-invalidation-limit": {
    "retry": "never",
    "message": "A specific cap was reached; a person must use the existing permitted decision path. A new run does not reset an attempt or invalidation cap."
  },
  "operation-retry-cap": {
    "retry": "never",
    "message": "A specific cap was reached; a person must use the existing permitted decision path. A new run does not reset an attempt or invalidation cap."
  },
  "new-run-cap": {
    "retry": "never",
    "message": "A specific cap was reached; a person must use the existing permitted decision path. A new run does not reset an attempt or invalidation cap."
  },
  "retry-cap": {
    "retry": "never",
    "message": "A red verification or run cap was reached; the applicable existing recovery is conditional on the actual cap and authority."
  },
  "checks-unmet": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "completion-unmet": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "evidence-stale": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "red-evidence-unmet": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "stored-red-required": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "security-evidence-unmet": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "review-evidence-missing": {
    "retry": "only-after-change",
    "message": "Required evidence or checks are absent or stale; use existing status, requirements and verification commands only when their preconditions are met."
  },
  "vacuous-red": {
    "retry": "only-after-change",
    "message": "The red check did not establish the needed assertion failure; inspect the check and available method or waiver procedures without treating infrastructure failure as a failing assertion."
  },
  "check-infrastructure-failure": {
    "retry": "only-after-change",
    "message": "The red check did not establish the needed assertion failure; inspect the check and available method or waiver procedures without treating infrastructure failure as a failing assertion."
  },
  "method-review-required": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "method-rejected": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "method-record-invalid": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "method-scope-conflict": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "red-record-invalid": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "red-waiver-decision-required": {
    "retry": "only-after-change",
    "message": "A no-red method, red record or waiver needs review, correction, or an authorized human decision; use existing method, red and verification commands where applicable."
  },
  "check-mapping-missing": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "check-registry-invalid": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "check-record-invalid": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "check-already-registered": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "demo-secret-detected": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "demo-artifact-invalid": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "demo-artifact-too-large": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "demo-source-unbound": {
    "retry": "only-after-change",
    "message": "Correct the invocation or evidence; point to existing command help or preflight where applicable."
  },
  "task-configuration-invalid": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "task-classification-protected": {
    "retry": "only-after-change",
    "message": "Setup or the selected task/check configuration conflicts with requirements; inspect requirements and existing setup/check commands without overriding a human-set task class."
  },
  "plan-decision-required": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "plan-decision-invalid": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "plan-modified": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "unsafe-plan": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "reconciliation-required": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "reconciliation-decision-invalid": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "stale-plan": {
    "retry": "only-after-change",
    "message": "Plan, review, and if authorized record a fresh decision against current inputs; never execute an unsafe or changed plan."
  },
  "approval-record-invalid": {
    "retry": "only-after-change",
    "message": "The submitted or stored authorization, lockout, or attestation is invalid or conflicts; inspect the record and obtain a valid authorized decision."
  },
  "approval-already-revoked": {
    "retry": "only-after-change",
    "message": "The submitted or stored authorization, lockout, or attestation is invalid or conflicts; inspect the record and obtain a valid authorized decision."
  },
  "lockout-record-conflict": {
    "retry": "only-after-change",
    "message": "The submitted or stored authorization, lockout, or attestation is invalid or conflicts; inspect the record and obtain a valid authorized decision."
  },
  "attestation-invalid": {
    "retry": "only-after-change",
    "message": "The submitted or stored authorization, lockout, or attestation is invalid or conflicts; inspect the record and obtain a valid authorized decision."
  },
  "adapter-conflicts": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "adapter-state-invalid": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "target-already-exists": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "unsafe-target": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "state-migration-conflict": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "finalization-conflict": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "finalization-state-invalid": {
    "retry": "only-after-change",
    "message": "Preserve local bytes and inspect conflict details or finalization state; use only the documented applicable replacement or recovery path."
  },
  "finalize-failed": {
    "retry": "safe",
    "message": "Existing journaled finalization failed; use the existing complete command only when its journal and preconditions permit recovery."
  },
  "board-snapshot-invalid": {
    "retry": "only-after-change",
    "message": "Refresh or correct the invalid snapshot or finding before retrying; retain the detailed report."
  },
  "thread-snapshot-invalid": {
    "retry": "only-after-change",
    "message": "Refresh or correct the invalid snapshot or finding before retrying; retain the detailed report."
  },
  "finding-invalid": {
    "retry": "only-after-change",
    "message": "Refresh or correct the invalid snapshot or finding before retrying; retain the detailed report."
  },
  "invalid-budget": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "invalid-session": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "git-worktree-required": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "revision-unavailable": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "worktree-not-clean": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "local-store-unavailable": {
    "retry": "only-after-change",
    "message": "Correct the identified run, git, or store condition; session repair and new runs remain subject to existing caps and authority."
  },
  "host-usage-unavailable": {
    "retry": "only-after-change",
    "message": "A budget requires host usage that was not provided; supply the required usage without misrepresenting it as an exhausted budget."
  },
  "test-path-not-found": {
    "retry": "only-after-change",
    "message": "Supply an existing tracked test where the method requires one."
  },
  "doctor-errors": {
    "retry": "only-after-change",
    "message": "Doctor found one or more actionable configuration or state errors; retain every diagnostic, including its existing remedy."
  },
  "credentials-unavailable": {
    "retry": "only-after-change",
    "message": "Resolve the named local credential or tool problem; do not assume an external side effect is safe to repeat."
  },
  "external-tool-failed": {
    "retry": "only-after-change",
    "message": "Resolve the named local credential or tool problem; do not assume an external side effect is safe to repeat."
  },
  "unsafe-forge-operation": {
    "retry": "never",
    "message": "The operation is not safe for this transport or context; use only an existing permitted flow."
  },
  "needs-agent": {
    "retry": "only-after-change",
    "message": "Exit-2 handoff names the requested role and next action, not an infrastructure error; preserve the request."
  },
  "needs-complete": {
    "retry": "only-after-change",
    "message": "Exit-2 handoff names the requested role and next action, not an infrastructure error; preserve the request."
  },
  "unexpected-failure": {
    "retry": "never",
    "message": "Unknown internal or operating-system failure; retain the diagnostic, name a human decision, and do not claim a supported recovery or safe retry."
  },
  "lease-held": {
    "retry": "only-after-change",
    "message": "Distinguish an active writer from invalid lease state and lost ownership; preserve the current lease and use only the existing safe recovery behavior."
  },
  "lease-recovery-required": {
    "retry": "only-after-change",
    "message": "Distinguish an active writer from invalid lease state and lost ownership; preserve the current lease and use only the existing safe recovery behavior."
  },
  "lease-ownership-lost": {
    "retry": "only-after-change",
    "message": "Distinguish an active writer from invalid lease state and lost ownership; preserve the current lease and use only the existing safe recovery behavior."
  },
  "triage-packet-invalid": {
    "retry": "only-after-change",
    "message": "Correct the triage packet JSON so every required RCA, reproduction, introducing candidate confidence, recommendation, open question, and out-of-scope field is valid."
  },
  "triage-state-conflict": {
    "retry": "only-after-change",
    "message": "Current triage state does not permit the requested action; inspect triage status before retrying."
  },
  "triage-record-missing": {
    "retry": "only-after-change",
    "message": "No triage record exists for this change; start or claim triage first."
  },
  "scrap-branch-in-use": {
    "retry": "only-after-change",
    "message": "The local factory/<change> branch is checked out in a worktree; switch branches or remove the worktree before passing --delete-branch."
  },
  "scrapped-branch-present": {
    "retry": "only-after-change",
    "message": "A local factory/<change> branch retained from an earlier scrap still exists; delete or rename it before starting this change again."
  }
});
