import { standingDecisionsText } from './standing-decisions.mjs';
import { formatProductContextBlock } from './product-context.mjs';
import { haltError, ClassifiedError } from './blocked-error.mjs';
import { blockedReportForStop, buildBlockedReport, focusItem, recordStop, resolveClearedRecords, resolveOpenForChange, resolveSetupStop } from './blocked-states.mjs';
import { setupStopGaps, setupStopMessage } from './setup.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { attemptPath, getAttempt, startAttempt, transitionAttempt } from './attempt.mjs';
import {
  canResumeFinalization,
  finalizationJournalPath,
  readFinalizationJournal,
} from './finalization-recovery.mjs';
import { hasActiveLockout } from './govern.mjs';
import { appendControlEvent } from './event-log.mjs';
import { halted, ledger, readText, writeText } from './layout.mjs';
import { syncTasks } from './queue.mjs';
import { assertNoRetainedScrappedBranch } from './scrap.mjs';
import {
  checkHostUsageBudgets,
  closeLatestRunSession,
  CONDITION_STOP_REASONS,
  ensureItemBudget,
  InvalidBudgetError,
  latestRunSession,
  markItemBudgetStopped,
  maxNewRunsDeprecationNotice,
  newRunRefusal,
  openOrResumeRunSession,
  parseExposedHostMetric,
  pauseRunSession,
  recordItemAgentStep,
  recordItemFingerprint,
  refreshCompletedTasks,
  refreshFailures,
  refreshItemFailures,
  resolveNewSessionBudgets,
  STICKY_STOP_REASONS,
  writeRunSession,
} from './run-session.mjs';
import { buildCheckpoint, describeDrift } from './run-checkpoint.mjs';
import { evaluateConditionStop } from './run-stop.mjs';
import {
  buildStepFingerprint,
  computeDiffHash,
  detectConsecutiveLoop,
  failureCodeForRecord,
  latestFailingCheck,
  resolveLoopRepeatThreshold,
} from './stuck-detection.mjs';
import { classifyCheckOutcome, isRequiredTestKind, retryKey } from './red-evidence.mjs';
import { describeException, listAttemptExceptions } from './red-exceptions.mjs';
import { describeReopens } from './attempt-reopen.mjs';
import { describeAttemptMethod, describeCoverage, describeMethod } from './red-method.mjs';
import { humanGateAllows, requiresSecurityStage } from './risk-gates.mjs';
import { describeProblems, missingChecks, resolveRequirements } from './required-checks.mjs';
import {
  gitSnapshot,
  registrySetDigest,
  revisionReuse,
  validateCheckRegistry,
} from './verification-evidence.mjs';
import {
  describeHold,
  getWorkItem,
  isHeld,
  isUnparkConditionMet,
  listParkedWorkItems,
  listWorkItems,
  parkWorkItem,
  selectReady,
  unparkWorkItem,
  upsertWorkItem,
  workCounts,
} from './work.mjs';

export const EXIT_OK = 0;
export const EXIT_ERROR = 1;
export const EXIT_NEEDS_AGENT = 2;


export function runFactory(project, env, options = {}) {
  const focus = {};
  const result = runFactoryCore(project, env, options, focus);
  const resumeText = resumeNotice(focus);
  if (resumeText) result.text = `${resumeText}${result.text}`;
  if (focus.advisory) result.text = `${focus.advisory}${result.text}`;
  if (focus.deprecationNotice) result.text = `Notice: ${focus.deprecationNotice}\n${result.text}`;
  const scope = { change: options.change, ...(focus.task ? { task: focus.task } : {}), ...(focus.attemptId ? { attemptId: focus.attemptId } : {}), ...(focus.action ? { action: focus.action } : {}) };
  const blocked = blockedReportForStop(project, result, scope);
  if (blocked) {
    result.blocked = blocked;
    recordStop(project, blocked);
  } else if (result.stopReason === 'all-done') {
    resolveOpenForChange(project, options.change, 'work-completed');
  }
  if (result.code !== EXIT_OK) {
    const specific = result.failureCode || (['invalid-budget', 'host-usage-unavailable'].includes(result.stopReason) ? result.stopReason : null);
    if (specific) result.failureReport = buildBlockedReport(project, { ...scope, code: specific, stopReason: result.stopReason });
  }
  return result;
}

function runFactoryCore(project, env, {
  change,
  until = 'human-gate',
  maxTasks,
  maxAgentSteps,
  maxTokens,
  maxCost,
  hostTokens,
  hostCost,
  newRun = false,
  resume = false,
  acceptBaseline = false,
  acceptReason,
} = {}, focus = {}) {
  if (halted(project)) {
    throw haltError();
  }
  if (!change) throw new ClassifiedError('invalid-usage', 'Usage: idefactory run --change <name>');
  if (resume && newRun) throw new ClassifiedError('invalid-usage', 'run --resume and --new-run cannot be combined');
  assertNoRetainedScrappedBranch(project, change);
  const setupGaps = setupStopGaps(project);
  if (setupGaps.length) {
    const message = setupStopMessage(setupGaps);
    return { code: EXIT_OK, text: `${message}\n`, stopReason: 'setup-incomplete', request: null, blocked: { message } };
  }
  resolveSetupStop(project, change);
  resolveClearedRecords(project, change);
  if (hasActiveLockout(project)) {
    const focusItemRow = focusItem(project, change);
    if (focusItemRow) {
      focus.task = focusItemRow.id;
      if (focusItemRow.attemptId) focus.attemptId = focusItemRow.attemptId;
    }
    return {
      code: EXIT_ERROR,
      text: 'Active lockout present. Resolve before run.\n',
      stopReason: 'lockout',
    };
  }

  const config = readConfig(project);
  let sessionBudgets;
  let hostUsage;
  try {
    sessionBudgets = resolveNewSessionBudgets(config, {
      maxTasks,
      maxAgentSteps,
      maxTokens,
      maxCost,
    });
    hostUsage = {
      hostTokens: parseExposedHostMetric(hostTokens, env.IDEFACTORY_HOST_TOKENS, {
        label: 'host-tokens',
        integer: true,
      }),
      hostCost: parseExposedHostMetric(hostCost, env.IDEFACTORY_HOST_COST, {
        label: 'host-cost',
        integer: false,
      }),
    };
  } catch (err) {
    if (err instanceof InvalidBudgetError) {
      const latest = latestRunSession(project, change);
      if (latest?.status === 'open') closeLatestRunSession(project, change, 'invalid-budget');
      return {
        code: EXIT_ERROR,
        text: `Run stopped (invalid-budget) for ${change}.\n`,
        stopReason: 'invalid-budget',
        request: null,
      };
    }
    throw err;
  }
  const now = new Date();
  const deprecationNotice = maxNewRunsDeprecationNotice(config);
  if (deprecationNotice) focus.deprecationNotice = deprecationNotice;
  const existingSession = latestRunSession(project, change);
  const refusal = newRun ? newRunRefusal(project, change, existingSession, config, { now }) : null;
  if (refusal) {
    return {
      code: EXIT_ERROR,
      text: refusal.text,
      stopReason: refusal.stopReason,
      request: null,
    };
  }
  if (resume) {
    const nothing = resumeRefusal(change, existingSession);
    if (nothing) return nothing;
  }
  const priorRunId = existingSession?.runId ?? null;
  const transition = {};
  let session = openOrResumeRunSession(project, {
    change,
    budgets: sessionBudgets,
    now,
    newRun,
    resumeFlags: { maxTasks, maxAgentSteps },
    config,
    env,
    transition,
    condition: (candidate) => evaluateConditionStop(project, candidate, {
      budgets: sessionBudgets,
      hostUsage,
    }),
  });
  if (transition.kind) focus.resume = { ...transition, runId: session.runId, change };
  const createdNow = session.runId !== priorRunId && !transition.kind;
  if (session.status === 'closed' && (STICKY_STOP_REASONS.has(session.stopReason) || CONDITION_STOP_REASONS.has(session.stopReason))) {
    return {
      code: EXIT_OK,
      text: `Run stopped (${session.stopReason}) for ${change}.\n`,
      stopReason: session.stopReason,
      request: null,
    };
  }
  if (session.status === 'closed' && (session.stopReason === 'infrastructure-failure' || session.stopReason === 'baseline')) {
    session = writeRunSession(project, {
      ...session,
      status: 'open',
      stopReason: null,
      lastObservedAt: new Date().toISOString(),
    });
  }
  const hostStop = checkHostUsageBudgets(session, hostUsage);
  if (hostStop) {
    session = closeRunSession(project, session, hostStop.stopReason, hostStop.patch);
    return {
      code: hostStop.code,
      text: `Run stopped (${hostStop.stopReason}) for ${change}.\n`,
      stopReason: hostStop.stopReason,
      request: null,
    };
  }
  const startedMs = Date.parse(session.segmentStartedAt ?? session.startedAt);
  const nowMs = now.getTime();
  if (Number.isFinite(startedMs) && nowMs < startedMs) {
    session = closeRunSession(project, session, 'invalid-session');
    return {
      code: EXIT_ERROR,
      text: `Run stopped (invalid-session) for ${change}.\n`,
      stopReason: 'invalid-session',
      request: null,
    };
  }
  if (Number.isFinite(startedMs) && nowMs - startedMs >= session.budgets.maxWallClockMs) {
    session = pauseRunSession(project, session, { cause: 'wall-clock', now });
    return {
      code: EXIT_OK,
      text: `Run paused (wall-clock) for ${change}. Run idefactory run --change ${change} to continue this session.\n`,
      stopReason: 'paused',
      request: null,
    };
  }
  const changeMaxAgentSteps = session.budgets.changeMaxAgentSteps ?? session.budgets.maxAgentSteps;
  if (session.agentSteps >= changeMaxAgentSteps) {
    session = closeRunSession(project, session, 'max-agent-steps');
    return {
      code: EXIT_OK,
      text: `Run stopped (max-agent-steps) for ${change}.\n`,
      stopReason: 'max-agent-steps',
      request: null,
    };
  }

  syncTasks(project, change, env);
  if (createdNow) {
    const advisory = lowBudgetAdvisory(project, change, session.budgets.maxAgentSteps);
    if (advisory) focus.advisory = advisory;
  }
  session = refreshCompletedTasks(project, session);
  if (session.budgets.maxTasks !== null && session.completedTasks >= session.budgets.maxTasks) {
    session = closeRunSession(project, session, 'max-tasks');
    return {
      code: EXIT_OK,
      text: `Run stopped (max-tasks) for ${change}.\n`,
      stopReason: 'max-tasks',
      request: null,
    };
  }
  session = refreshFailures(project, session);
  const changeMaxFailures = session.budgets.changeMaxFailures ?? session.budgets.maxFailures;
  if (session.failureCount >= changeMaxFailures) {
    session = closeRunSession(project, session, 'max-failures');
    return {
      code: EXIT_OK,
      text: `Run stopped (max-failures) for ${change}.\n`,
      stopReason: 'max-failures',
      request: null,
    };
  }

  const limit = session.budgets.maxTasks ?? Number.POSITIVE_INFINITY;
  let progressed = 0;

  evaluateParkedItems(project, change, { now });

  while (progressed < limit) {
    const counts = workCounts(project, change);
    if (counts.todo === 0 && counts.in_progress === 0) {
      if (counts.parked > 0) {
        const parkedItems = listParkedWorkItems(project, change);
        const singleHumanGate = parkedItems.length === 1
          && counts.blocked === 0
          && parkedItems[0].parked?.unparkCondition?.kind === 'approval';
        const summary = renderParkedFirstSummary(parkedItems);
        if (singleHumanGate) {
          const single = parkedItems[0];
          const singleAttempt = single.attemptId ? getAttempt(project, single.attemptId) : null;
          focus.task = single.id;
          if (single.attemptId) focus.attemptId = single.attemptId;
          focus.action = single.parked?.unparkCondition?.ref || 'accept';
          return {
            code: EXIT_OK,
            text: `${summary}${singleAttempt ? renderStop('human-gate', singleAttempt, single) : `No ready work items for ${change}. Remaining items are parked.\n`}`,
            stopReason: 'human-gate',
            parkedItems: parkedItems.map(formatParkedSummary),
            request: null,
          };
        }
        return {
          code: EXIT_OK,
          text: `${summary}No ready work items for ${change}. Remaining items are parked${counts.blocked > 0 ? ' or blocked' : ''}.\n${heldCauseText(project, change)}`,
          stopReason: 'blocked',
          parkedItems: parkedItems.map(formatParkedSummary),
          request: null,
        };
      }
      if (counts.blocked > 0) {
        return {
          code: EXIT_OK,
          text: `No ready work items for ${change}. Remaining items are blocked.\n${heldCauseText(project, change)}`,
          stopReason: 'blocked',
          request: null,
        };
      }
      ledger(project, 'run-complete', { change, reason: 'all-done' });
      return {
        code: EXIT_OK,
        text: `Run complete for ${change}: all work items done.\n`,
        stopReason: 'all-done',
      };
    }

    const inProgress = listWorkItems(project, change).find((item) => item.status === 'in_progress');
    let item = inProgress || selectReady(project, change);
    if (item) {
      focus.task = item.id;
      if (item.attemptId) focus.attemptId = item.attemptId;
    }
    if (!item) {
      const parkedItems = listParkedWorkItems(project, change);
      const summary = parkedItems.length ? renderParkedFirstSummary(parkedItems) : '';
      return {
        code: EXIT_ERROR,
        text: `${summary}No ready work items for ${change}. Remaining todos may be blocked by dependencies.\n${heldCauseText(project, change)}`,
        stopReason: 'blocked',
        ...(parkedItems.length ? { parkedItems: parkedItems.map(formatParkedSummary) } : {}),
      };
    }

    session = ensureItemBudget(project, session, item.id, { now });
    session = refreshItemFailures(project, session, item.id, { now });
    const itemBudget = session.itemBudgets?.[item.id];
    const itemBudgetStop = itemBudget?.failureCount >= session.budgets.maxFailures
      ? 'max-failures'
      : itemBudget?.elapsedMs >= session.budgets.maxWallClockMs
        ? 'wall-clock'
        : null;
    if (itemBudgetStop) {
      session = markItemBudgetStopped(project, session, item.id, itemBudgetStop, { now });
      item = { ...item, status: 'blocked', budgetStop: { reason: itemBudgetStop, at: now.toISOString(), runId: session.runId } };
      upsertWorkItem(project, item);
      ledger(project, 'work-item-budget-stopped', { change, taskId: item.id, reason: itemBudgetStop, runId: session.runId });
      continue;
    }

    let attempt = item.attemptId ? getAttempt(project, item.attemptId) : null;
    if (!attempt) {
      const { problems } = resolveRequirements(project, item);
      if (problems.length) {
        return {
          code: EXIT_ERROR,
          failureCode: 'task-configuration-invalid',
          text: `Run stopped (blocked) for ${change}: ${item.id} has requirement problems; no attempt started.\n${describeProblems(problems).join('\n')}\n`,
          stopReason: 'blocked',
          request: null,
        };
      }
      const role = primaryRole(item);
      const modelProfile = item.factory?.modelProfile || profileForRole(config, role);
      attempt = startAttempt(project, change, item.id, { role, modelProfile, env });
      item = getWorkItem(project, change, item.id);
    }
    focus.attemptId = attempt.id;

    if (attempt.state === 'rejected' || attempt.state === 'abandoned') {
      return {
        code: EXIT_ERROR,
        text: renderStop('rejected', attempt, item),
        stopReason: 'rejected',
        request: null,
      };
    }

    if (attempt.state === 'accepted' || needsCompleteForUnfinishedJournal(project, attempt, item)) {
      const fingerprint = {
        action: 'complete',
        role: 'scribe',
        taskId: item.id,
        attemptId: attempt.id,
        attemptState: attempt.state,
        workItemStatus: item.status,
      };
      if (fingerprintsEqual(session.lastRequestFingerprint, fingerprint)) {
        session = closeRunSession(project, session, 'unchanged-state');
        return {
          code: EXIT_OK,
          text: `Run stopped (unchanged-state) for ${change}.\n`,
          stopReason: 'unchanged-state',
          request: null,
        };
      }
      if (focus.resume) focus.resume.liveFingerprint = fingerprint;
      session = recordPendingStopCleared(project, session);
      session = persistCompleteBeforeRequest(project, session, fingerprint);
      const message = attempt.state === 'accepted'
        ? 'Attempt accepted. Run idefactory complete to finalize.'
        : 'Finalization journal unfinished. Run idefactory complete to resume.';
      return {
        code: EXIT_NEEDS_AGENT,
        text: renderRequest({
          action: 'complete',
          role: 'scribe',
          item,
          attempt,
          modelProfile: profileForRole(config, 'scribe'),
          message,
          standing: standingDecisionsText(project, item),
        }),
        stopReason: 'needs-complete',
        request: { action: 'complete', change, taskId: item.id, attemptId: attempt.id },
      };
    }

    const stage = stageForState(attempt.state, item, { project, attempt });
    if (stage.needsAgent) {
      if (
        stage.nextState === 'accepted'
        && !humanGateAllows(project, {
          action: 'accept',
          verificationProfile: item.factory?.verificationProfile,
          change: attempt.change || change,
          task: item.id,
          implementerId: attempt.implementerId,
        })
      ) {
        focus.action = 'accept';
        const question = `Approval required to accept ${item.id} (${attempt.id}).`;
        const parkedItem = parkWorkItem(project, change, item.id, {
          reasonCode: 'approval-missing',
          question,
          unparkCondition: { kind: 'approval', ref: 'accept' },
          runId: session.runId,
          now,
        });
        appendControlEvent(project, {
          type: 'work-item.parked',
          change,
          task: item.id,
          reasonCode: 'approval-missing',
          unparkConditionKind: 'approval',
          runId: session.runId,
        });
        const nextReady = listWorkItems(project, change).find((w) => w.status === 'in_progress') || selectReady(project, change);
        if (nextReady) {
          const parkedReport = buildBlockedReport(project, {
            code: 'approval-missing',
            change,
            task: item.id,
            attemptId: attempt.id,
            action: 'accept',
            stopReason: 'human-gate',
            parked: parkedItem.parked,
          });
          recordStop(project, parkedReport);
          continue;
        }
        const parkedItems = listParkedWorkItems(project, change);
        const countsAfter = workCounts(project, change);
        const singleHumanGate = parkedItems.length === 1 && countsAfter.blocked === 0;
        const summary = renderParkedFirstSummary(parkedItems);
        return {
          code: EXIT_OK,
          text: `${summary}${renderStop('human-gate', attempt, item)}`,
          stopReason: singleHumanGate ? 'human-gate' : 'blocked',
          parkedItems: parkedItems.map(formatParkedSummary),
          request: null,
        };
      }
      if ((session.itemBudgets?.[item.id]?.agentSteps ?? 0) >= session.budgets.maxAgentSteps) {
        session = markItemBudgetStopped(project, session, item.id, 'max-agent-steps', { now });
        item = { ...item, status: 'blocked', budgetStop: { reason: 'max-agent-steps', at: now.toISOString(), runId: session.runId } };
        upsertWorkItem(project, item);
        ledger(project, 'work-item-budget-stopped', { change, taskId: item.id, reason: 'max-agent-steps', runId: session.runId });
        continue;
      }
      if (session.agentSteps >= changeMaxAgentSteps) {
        session = closeRunSession(project, session, 'max-agent-steps');
        return {
          code: EXIT_OK,
          text: `Run stopped (max-agent-steps) for ${change}.\n`,
          stopReason: 'max-agent-steps',
          request: null,
        };
      }
      if ((attempt.state === 'planned' || attempt.state === 'assigned') && stage.nextState === 'implementing') {
        const baseline = applyTestBaseline(project, session, attempt, { acceptBaseline, acceptReason });
        session = baseline.session;
        if (baseline.stop) {
          session = closeRunSession(project, session, baseline.stop);
          const extra = baseline.stop === 'infrastructure-failure'
            ? 'Run idefactory setup to map a test command.\n'
            : '';
          return {
            code: EXIT_OK,
            text: `Run stopped (${baseline.stop}) for ${change}.\n${extra}`,
            stopReason: baseline.stop,
            request: null,
          };
        }
      }
      const resolved = resolveRequirements(project, item);
      const request = {
        action: 'agent-step',
        role: stage.role,
        change,
        taskId: item.id,
        attemptId: attempt.id,
        state: attempt.state,
        nextState: stage.nextState,
        modelProfile: item.factory?.modelProfile || profileForRole(config, stage.role),
        charter: `.factory/agents/${stage.role}/charter.md`,
        history: `.factory/agents/${stage.role}/history.md`,
        checks: resolved.checks.map((entry) => entry.kind),
        advisoryChecks: resolved.advisory.map((entry) => entry.kind),
        verificationProfile: item.factory?.verificationProfile,
        productContext: formatProductContextBlock(project),
      };
      const fingerprint = {
        action: 'agent-step',
        role: stage.role,
        taskId: item.id,
        attemptId: attempt.id,
        attemptState: attempt.state,
        workItemStatus: item.status,
      };
      if (fingerprintsEqual(session.lastRequestFingerprint, fingerprint)) {
        session = closeRunSession(project, session, 'unchanged-state');
        return {
          code: EXIT_OK,
          text: `Run stopped (unchanged-state) for ${change}.\n`,
          stopReason: 'unchanged-state',
          request: null,
        };
      }
      const failing = latestFailingCheck(attempt);
      if (failing) {
        const threshold = resolveLoopRepeatThreshold(config);
        const stepFp = buildStepFingerprint({
          checkKind: failing.kind || 'none',
          failureCode: failureCodeForRecord(failing),
          diffHash: computeDiffHash(project),
          commandDigest: failing.commandDigest || 'none',
        });
        session = recordItemFingerprint(project, session, item.id, stepFp, { maxEntries: threshold, now });
        const loop = detectConsecutiveLoop(session.itemBudgets?.[item.id]?.recentFingerprints, threshold);
        if (loop.detected) {
          const shortDiff = stepFp.diffHash.slice(0, 19);
          session = closeRunSession(project, session, 'loop-detected', {
            stopContext: {
              task: item.id,
              attemptId: attempt.id,
              attemptState: attempt.state,
              checkKind: stepFp.checkKind,
              failureCode: stepFp.failureCode,
              diffHash: stepFp.diffHash,
              commandDigest: stepFp.commandDigest,
              repeatCount: loop.repeatCount,
            },
          });
          appendControlEvent(project, {
            type: 'loop-detected',
            time: now.toISOString(),
            change,
            task: item.id,
            attemptId: attempt.id,
            runId: session.runId,
            checkKind: stepFp.checkKind,
            failureCode: stepFp.failureCode,
            diffHash: stepFp.diffHash,
            commandDigest: stepFp.commandDigest,
            repeatCount: loop.repeatCount,
          });
          return {
            code: EXIT_OK,
            text: `Run stopped (loop-detected) for ${change} on ${item.id}: check ${stepFp.checkKind} repeated ${loop.repeatCount} times with diff ${shortDiff}.\n`,
            stopReason: 'loop-detected',
            request: null,
          };
        }
      }
      if (focus.resume) focus.resume.liveFingerprint = fingerprint;
      session = recordPendingStopCleared(project, session);
      session = recordItemAgentStep(project, session, item.id, fingerprint, { now });
      ledger(project, 'run-needs-agent', { change, taskId: item.id, role: stage.role, state: attempt.state });
      return {
        code: EXIT_NEEDS_AGENT,
        text: renderRequest({ ...request, item, attempt, message: withRedExceptions(project, attempt, stage), standing: standingDecisionsText(project, item) }),
        stopReason: 'needs-agent',
        request,
      };
    }

    // Pure file advances are limited; if we cannot advance, stop.
    progressed += 1;
  }

  return {
    code: EXIT_OK,
    text: `Stopped after max-tasks=${limit} for ${change}.\n`,
    stopReason: 'max-tasks',
  };
}

function needsCompleteForUnfinishedJournal(project, attempt, item) {
  if (!attempt || !item || item.status === 'done') return false;
  if (attempt.state !== 'finalized' && attempt.state !== 'finalize-failed') return false;
  const file = finalizationJournalPath(project, attempt.id);
  if (!fs.existsSync(file)) return false;
  try {
    const journal = readFinalizationJournal(project, attempt.id, {
      change: attempt.change,
      taskId: attempt.taskId,
      attemptId: attempt.id,
    });
    return canResumeFinalization(attempt, item, journal);
  } catch {
    return false;
  }
}

function fingerprintsEqual(a, b) {
  if (!a || !b) return false;
  return a.action === b.action
    && a.role === b.role
    && a.taskId === b.taskId
    && a.attemptId === b.attemptId
    && a.attemptState === b.attemptState
    && a.workItemStatus === b.workItemStatus;
}

function persistAgentStepBeforeRequest(project, session, fingerprint) {
  const now = new Date();
  const agentSteps = session.agentSteps + 1;
  const written = writeRunSession(project, {
    ...session,
    agentSteps,
    lastObservedAt: now.toISOString(),
    lastRequestFingerprint: fingerprint,
    checkpoint: buildCheckpoint(project, session, { trigger: 'request', fingerprint, agentSteps, now }),
  });
  // Best-effort: ledger() must not block a valid session write.
  ledger(project, 'run-agent-step', {
    change: written.change,
    runId: written.runId,
    agentSteps: written.agentSteps,
  });
  return written;
}

/**
 * A session reopened from `unchanged-state` is cleared once the next request
 * differs from the stored one; the same request closes it again without a clear.
 */
function recordPendingStopCleared(project, session) {
  if (!session.pendingStopCheck) return session;
  const clearedAt = new Date().toISOString();
  const written = writeRunSession(project, {
    ...session,
    pendingStopCheck: null,
    clearedStops: [
      ...(session.clearedStops || []),
      { stopReason: session.pendingStopCheck, clearedAt, resolution: 'state-changed' },
    ],
    lastObservedAt: clearedAt,
  });
  appendControlEvent(project, {
    type: 'run.stop-cleared',
    time: clearedAt,
    runId: written.runId,
    change: written.change,
    stopReason: session.pendingStopCheck,
    resolution: 'state-changed',
  });
  return written;
}

function lowBudgetAdvisory(project, change, maxAgentSteps) {
  const pending = listWorkItems(project, change).filter((item) => item.status !== 'done').length;
  if (pending === 0 || maxAgentSteps >= 4 * pending) return null;
  return `advisory: agent-step budget ${maxAgentSteps} is low for ${pending} pending tasks (suggest at least ${4 * pending})\n`;
}

function persistCompleteBeforeRequest(project, session, fingerprint) {
  const now = new Date();
  return writeRunSession(project, {
    ...session,
    lastObservedAt: now.toISOString(),
    lastRequestFingerprint: fingerprint,
    checkpoint: buildCheckpoint(project, session, { trigger: 'request', fingerprint, now }),
  });
}

/**
 * Why `run --resume` has nothing to continue: no session, or a closed stop that only a bounded
 * `--new-run` clears. A thrown error covers no session; the sticky stop is a result so the stop is
 * reported like any other.
 */
function resumeRefusal(change, existing) {
  if (!existing) {
    throw new ClassifiedError('run-session-not-found', `run --resume found no run session for ${change}. Run without --resume to open one.`);
  }
  if (existing.status === 'closed' && STICKY_STOP_REASONS.has(existing.stopReason)) {
    return {
      code: EXIT_ERROR,
      text: `Run not resumed for ${change}: the latest session stopped (${existing.stopReason}). Pass --new-run to open a new session, within run.maxNewRuns.\n`,
      stopReason: existing.stopReason,
      request: null,
    };
  }
  return null;
}

/** The lines `run` prints when it continued a paused or abandoned session. */
function resumeNotice(focus) {
  const resume = focus.resume;
  if (!resume) return '';
  const how = resume.kind === 'abandoned'
    ? `Resumed ${resume.change} in run ${resume.runId} after abandoning idle run ${resume.abandonedRunId} (resume ${resume.resumeCount}).\n`
    : `Resumed ${resume.change} in run ${resume.runId} (resume ${resume.resumeCount}).\n`;
  const drift = describeDrift(resume.checkpoint, resume.liveFingerprint);
  return drift ? `${how}State changed since the checkpoint: ${drift}.\n` : how;
}

function closeRunSession(project, session, stopReason, extra = {}) {
  const written = writeRunSession(project, {
    ...session,
    ...extra,
    status: 'closed',
    stopReason,
    pendingStopCheck: null,
    lastObservedAt: new Date().toISOString(),
  });
  appendControlEvent(project, {
    type: 'run.stopped',
    time: written.lastObservedAt,
    runId: written.runId,
    change: written.change,
    stopReason,
  });
  return written;
}

function stageForState(state, item, { project, attempt } = {}) {
  const roles = item.factory?.roles || ['engineer', 'reviewer', 'scribe'];
  const implementer = item.factory?.route === 'quick'
    ? 'engineer'
    : roles.find((role) => !['reviewer', 'scribe', 'security-reviewer'].includes(role))
      || 'engineer';
  switch (state) {
    case 'planned':
    case 'assigned':
      return {
        needsAgent: true,
        role: implementer,
        nextState: 'implementing',
        message: 'Begin implementation. Record implementerId, then transition to implementing.',
      };
    case 'implementing':
      return {
        needsAgent: true,
        role: implementer,
        nextState: 'verifying',
        message: 'Implement the scenarios in the work packet, add or update tests that validate them, run the verification profile checks, and move to verifying. Red evidence is optional.',
      };
    case 'red-confirmed':
      return {
        needsAgent: true,
        role: implementer,
        nextState: 'verifying',
        message: 'Implement until green and run verification profile checks.',
      };
    case 'verifying': {
      if (project && attempt) {
        const missing = missingChecks(project, attempt, item);
        if (missing.length) {
          const commands = missing
            .map((kind) => `idefactory verify run ${attempt.id} --check ${kind}`)
            .join('; ');
          return {
            needsAgent: true,
            role: implementer,
            nextState: 'awaiting-review',
            message: `Record a passing verify run for: ${missing.join(', ')}. Run ${commands}, then hand off for review.`,
          };
        }
      }
      if (requiresSecurityStage(item)) {
        return {
          needsAgent: true,
          role: 'security-reviewer',
          nextState: 'security-checking',
          message: 'Run security profile checks and record security evidence.',
        };
      }
      return {
        needsAgent: true,
        role: 'reviewer',
        nextState: 'awaiting-review',
        message: 'Hand off for review with verification evidence recorded.',
      };
    }
    case 'security-checking':
      return {
        needsAgent: true,
        role: 'reviewer',
        nextState: 'awaiting-review',
        message: 'Security evidence recorded. Reviewer reviews the change.',
      };
    case 'awaiting-review':
      return {
        needsAgent: true,
        role: 'reviewer',
        nextState: 'accepted',
        message: 'Reviewer returns ACCEPT or REJECT with reviewerId different from implementer.',
      };
    default:
      return { needsAgent: false };
  }
}

function primaryRole(item) {
  if (item.factory?.route === 'quick') return 'engineer';
  const roles = item.factory?.roles || ['engineer'];
  return roles.find((role) => !['reviewer', 'scribe'].includes(role)) || 'engineer';
}

function profileForRole(config, role) {
  return config.roles?.[role]?.modelProfile
    || config.modelProfiles && 'coding-standard'
    || 'coding-standard';
}

function withRedExceptions(project, attempt, stage) {
  const method = describeAttemptMethod(project, attempt);
  let message = stage.message;
  if (method) {
    const methodLines = [describeMethod(method), ...describeCoverage(method)].map((line) => `- ${line}`);
    if (stage.role === 'reviewer' || stage.role === 'security-reviewer') {
      methodLines.push(
        `- Record a method review: idefactory method review ${attempt.id} --verdict ACCEPT|REJECT --reviewer <id> --note "text". Reject it when the reason class does not fit the diff.`,
      );
    } else if (!method.review) {
      methodLines.push('- A different role must record a method review before this attempt can be accepted.');
    }
    message = `${message}\n\nRed method:\n${methodLines.join('\n')}`;
  }
  if (stage.role !== 'reviewer' && stage.role !== 'security-reviewer') return message;
  const reopenLines = describeReopens(attempt);
  if (reopenLines.length > 0) {
    message = `${message}\n\nReopened attempt (the earlier verdict does not cover the amended evidence):\n${reopenLines.map((line) => `- ${line}`).join('\n')}`;
  }
  const lines = listAttemptExceptions(project, attempt).map((row) => `- ${describeException(row)}`);
  if (lines.length === 0) return message;
  return `${message}\n\nRed exceptions:\n${lines.join('\n')}`;
}

function renderRequest(request) {
  const lines = [
    '# Orchestration request',
    '',
    `Action: ${request.action}`,
    `Role: ${request.role}`,
    `Model profile: ${request.modelProfile || 'coding-standard'}`,
    `Change: ${request.change || request.item?.change}`,
    `Work item: ${request.taskId || request.item?.id}`,
    `Attempt: ${request.attemptId || request.attempt?.id}`,
    `State: ${request.state || request.attempt?.state || ''}`,
    `Next state: ${request.nextState || ''}`,
    `Charter: ${request.charter || `.factory/agents/${request.role}/charter.md`}`,
    `History: ${request.history || `.factory/agents/${request.role}/history.md`}`,
    '',
    ...(request.productContext ? [request.productContext, ''] : []),
    request.message || '',
    '',
    ...(request.standing ? [request.standing, ''] : []),
    '```json',
    JSON.stringify({
      action: request.action,
      role: request.role,
      change: request.change || request.item?.change,
      taskId: request.taskId || request.item?.id,
      attemptId: request.attemptId || request.attempt?.id,
      state: request.state || request.attempt?.state,
      nextState: request.nextState,
      modelProfile: request.modelProfile,
      checks: request.checks,
      advisoryChecks: request.advisoryChecks,
      verificationProfile: request.verificationProfile,
    }, null, 2),
    '```',
    '',
    'The IDE session model does the work. Do not start a model process from the CLI.',
    '',
  ];
  return lines.join('\n');
}

function renderStop(reason, attempt, item) {
  return [
    `# Run stopped (${reason})`,
    '',
    `Change: ${item.change}`,
    `Work item: ${item.id}`,
    `Attempt: ${attempt.id}`,
    `State: ${attempt.state}`,
    '',
  ].join('\n');
}

function readConfig(project) {
  const file = path.join(project, '.factory', 'config.json');
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(readText(file));
  } catch {
    return {};
  }
}

function applyTestBaseline(project, session, attempt, { acceptBaseline, acceptReason }) {
  const mapped = mappedTestChecks(project);
  if (mapped.length === 0) return { session, stop: null };
  const snapshot = gitSnapshot(project);
  const revision = snapshot.head || '';
  const configDigest = registrySetDigest(mapped);
  const current = session.testBaseline;
  if (
    current
    && (current.result === 'passed' || current.result === 'accepted')
    && current.configDigest === configDigest
    && revisionReuse(project, current.sourceRevision, snapshot).valid
  ) {
    return { session, stop: null };
  }

  for (const entry of mapped) {
    const classification = runMappedCheck(project, entry);
    if (classification === 'infrastructure-failure') {
      const count = bumpAttemptRetry(project, attempt, classification, entry.kind);
      return { session, stop: count >= 4 ? 'retry-cap' : 'infrastructure-failure' };
    }
    if (classification === 'assertion-failure') {
      if (acceptBaseline) {
        return {
          session: writeRunSession(project, {
            ...session,
            testBaseline: {
              sourceRevision: revision,
              configDigest,
              result: 'accepted',
              reason: acceptReason,
              acceptedAt: new Date().toISOString(),
            },
          }),
          stop: null,
        };
      }
      return { session, stop: 'baseline' };
    }
  }

  return {
    session: writeRunSession(project, {
      ...session,
      testBaseline: { sourceRevision: revision, configDigest, result: 'passed' },
    }),
    stop: null,
  };
}

function mappedTestChecks(project) {
  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(registryPath)) return [];
  try {
    const registry = validateCheckRegistry(JSON.parse(readText(registryPath)), { projectRoot: project });
    return Object.entries(registry.checks)
      .filter(([kind]) => isRequiredTestKind(kind))
      .map(([kind, entry]) => ({ kind, ...entry }));
  } catch {
    return [];
  }
}

function runMappedCheck(project, entry) {
  const result = spawnSync(entry.argv[0], entry.argv.slice(1), {
    cwd: project,
    shell: false,
    timeout: entry.timeoutMs,
    encoding: 'buffer',
  });
  const timedOut = Boolean(result.error && result.error.code === 'ETIMEDOUT');
  const spawnError = result.error && !timedOut ? result.error : null;
  const stdout = result.stdout || Buffer.alloc(0);
  const stderr = result.stderr || Buffer.alloc(0);
  return classifyCheckOutcome({
    spawnError,
    timedOut,
    exitCode: typeof result.status === 'number' ? result.status : null,
    output: Buffer.concat([stdout, stderr]).toString('utf8'),
    asRed: false,
  });
}

function bumpAttemptRetry(project, attempt, classification, kind) {
  const fresh = getAttempt(project, attempt.id) || attempt;
  const key = retryKey(classification, kind);
  const counts = { ...(fresh.evidence?.retryCounts || {}) };
  counts[key] = (counts[key] || 0) + 1;
  fresh.evidence = fresh.evidence || {};
  fresh.evidence.retryCounts = counts;
  fresh.updatedAt = new Date().toISOString();
  writeText(attemptPath(project, fresh.id), JSON.stringify(fresh, null, 2));
  return counts[key];
}

export { getWorkItem, transitionAttempt };

function heldCauseText(project, change) {
  const items = listWorkItems(project, change);
  const held = items.filter(isHeld);
  if (held.length === 0) return '';
  const lines = held.map((item) => {
    const blocked = items
      .filter((entry) => entry.status === 'todo' && (entry.dependencies || []).includes(item.id))
      .map((entry) => entry.id);
    return `- ${item.id} is ${describeHold(item)}${blocked.length ? `; blocks ${blocked.join(', ')}` : ''}`;
  });
  return `Held items:\n${lines.join('\n')}\nResume or release them with idefactory sync-tasks ${change} --plan.\n`;
}

function evaluateParkedItems(project, change, { now = new Date() } = {}) {
  const allItems = listWorkItems(project, change);
  const parked = listParkedWorkItems(project, change);
  for (const item of parked) {
    const check = isUnparkConditionMet(project, item, allItems, {
      isApproved: (it, cond) => humanGateAllows(project, {
        action: cond.ref || 'accept',
        verificationProfile: it.factory?.verificationProfile,
        change: it.change,
        task: it.id,
      }),
      hasLockout: (p) => hasActiveLockout(p),
    });
    if (!check.met) continue;
    unparkWorkItem(project, change, item.id, { resolvedBy: check.resolution, now });
    appendControlEvent(project, {
      type: 'work-item.unparked',
      change,
      task: item.id,
      resolvedBy: check.resolution,
    });
    resolveClearedRecords(project, change, { task: item.id, resolution: check.resolution });
  }
}

function formatParkedSummary(item) {
  return {
    change: item.change,
    task: item.id,
    reasonCode: item.parked?.reasonCode || 'human-decision',
    question: item.parked?.question || '',
    unparkCondition: item.parked?.unparkCondition || { kind: 'human-decision' },
    parkedAt: item.parked?.parkedAt || null,
  };
}

function renderParkedFirstSummary(parkedItems) {
  if (!parkedItems.length) return '';
  const lines = parkedItems.map((item) => {
    const cond = item.parked?.unparkCondition || { kind: 'human-decision' };
    const condLabel = cond.ref ? `${cond.kind}:${cond.ref}` : cond.kind;
    const question = item.parked?.question ? ` — ${item.parked.question}` : '';
    return `- ${item.id} [${item.parked?.reasonCode || 'human-decision'}] (unpark: ${condLabel})${question}`;
  });
  return `Parked items:\n${lines.join('\n')}\n`;
}
