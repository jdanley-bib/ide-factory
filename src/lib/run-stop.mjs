import { checkHostUsageBudgets } from './run-session.mjs';

/**
 * Whether a closed condition stop still holds for the current project state.
 *
 * @returns {{ holds: boolean, resolution?: string }}
 */
export function evaluateConditionStop(project, session, { budgets, hostUsage } = {}) {
  switch (session.stopReason) {
    case 'vacuous-red':
      return { holds: false, resolution: 'red-not-required' };
    case 'host-usage-unavailable':
      return hostUsageVerdict(budgets, hostUsage);
    case 'invalid-budget':
      return { holds: false, resolution: 'config-fixed' };
    default:
      return { holds: false, resolution: 'state-changed' };
  }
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
