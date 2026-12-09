import { getAttempt } from './attempt.mjs';
import { checkHostUsageBudgets } from './run-session.mjs';
import { computeDiffHash } from './stuck-detection.mjs';

/**
 * Whether a closed condition stop still holds for the current project state.
 *
 * @returns {{ holds: boolean, resolution?: string }}
 */
export function evaluateConditionStop(project, session, { budgets, hostUsage } = {}) {
  switch (session.stopReason) {
    case 'vacuous-red':
      return { holds: false, resolution: 'red-not-required' };
    case 'loop-detected':
      return loopDetectedVerdict(project, session);
    case 'host-usage-unavailable':
      return hostUsageVerdict(budgets, hostUsage);
    case 'invalid-budget':
      return { holds: false, resolution: 'config-fixed' };
    default:
      return { holds: false, resolution: 'state-changed' };
  }
}

function loopDetectedVerdict(project, session) {
  const ctx = session.stopContext;
  if (!ctx) return { holds: false, resolution: 'state-changed' };
  const currentDiff = computeDiffHash(project);
  if (ctx.diffHash && currentDiff !== ctx.diffHash) {
    return { holds: false, resolution: 'diff-changed' };
  }
  if (ctx.attemptId && ctx.attemptState) {
    const attempt = getAttempt(project, ctx.attemptId);
    if (!attempt || attempt.state !== ctx.attemptState) {
      return { holds: false, resolution: 'state-changed' };
    }
  }
  return { holds: true };
}

function hostUsageVerdict(budgets = {}, hostUsage = {}) {
  const hasCeiling = budgets.maxTokens !== undefined || budgets.maxCost !== undefined;
  const exposed = hostUsage.hostTokens !== undefined || hostUsage.hostCost !== undefined;
  if (hasCeiling) {
    const stop = checkHostUsageBudgets({ budgets }, hostUsage);
    if (stop?.stopReason === 'host-usage-unavailable') return { holds: true };
  }
  return { holds: false, resolution: exposed ? 'metric-exposed' : 'config-fixed' };
}
