import { ClassifiedError } from './blocked-error.mjs';
import { actionIds, actionRow, assertTarget, consentActionIds, consentRow, isExternalEffectAction, unknownActionMessage } from './approval-actions.mjs';
import { effectiveShare } from './reflection-consent.mjs';
import { attemptsForItem } from './reconcile-diff.mjs';
import { readPolicyVersion } from './principal.mjs';
import { authorizes } from './risk-gates.mjs';
import { getWorkItem } from './work.mjs';

const AUTHORIZE_USAGE = 'Usage: idefactory authorize --change <name> [--task <id>] --action <action> [--target <name>] [--json]\n       idefactory authorize --action <consent-action> --target <name> [--json]';

/** The approve command a human would run, with the request's own values filled in. */
export function approveCommandFor(project, request) {
  const parts = ['idefactory approve <id>', '--note "<why>"', `--change ${request.change}`];
  const external = isExternalEffectAction(request.action);
  if (request.task) parts.push(`--task ${request.task}`);
  else if (!external) parts.push('--task <id>');
  parts.push(`--action ${request.action}`);
  if (external) parts.push(`--target ${request.target}`);
  parts.push('--approver <id>');
  if (readPolicyVersion(project) >= 2) parts.push('--principal-provider <id> --principal-subject <id>');
  parts.push('--expiry <iso>');
  return parts.join(' ');
}

function authorizeConsent(project, flags, env) {
  const row = consentRow(flags.action);
  if (flags.change !== undefined || flags.task !== undefined) {
    throw new ClassifiedError('invalid-usage', `--change and --task do not apply to ${row.id}; it is answered by project consent\n${AUTHORIZE_USAGE}`);
  }
  if (typeof flags.target !== 'string') throw new ClassifiedError('invalid-usage', `--target is required for ${row.id}\n${AUTHORIZE_USAGE}`);
  assertTarget(flags.target);
  const request = { action: row.id, target: flags.target };
  if (!row.targets.includes(flags.target)) {
    return { authorized: false, ...request, reason: 'target-not-allowed', allowedTargets: row.targets };
  }
  const state = effectiveShare(project, env);
  if (state.effective === 'on') return { authorized: true, ...request };
  return {
    authorized: false,
    ...request,
    reason: state.effective === 'off' ? 'sharing-off' : 'sharing-undecided',
    command: row.setCommand,
  };
}

/**
 * Answer "am I authorized to do this?" without writing or performing anything.
 * A malformed request throws; both authorized and not-authorized answers are returned.
 */
export function authorizeRequest(project, flags, env = process.env) {
  if (typeof flags.action === 'string' && consentRow(flags.action)) return authorizeConsent(project, flags, env);
  const change = typeof flags.change === 'string' ? flags.change : '';
  const action = typeof flags.action === 'string' ? flags.action : '';
  const task = typeof flags.task === 'string' ? flags.task : undefined;
  const target = typeof flags.target === 'string' ? flags.target : undefined;
  if (!change || !action) throw new ClassifiedError('invalid-usage', AUTHORIZE_USAGE);
  const row = actionRow(action);
  if (!row) throw new ClassifiedError('invalid-usage', `${unknownActionMessage(action)}; consent actions (no --change): ${consentActionIds().join(', ')}\n${AUTHORIZE_USAGE}`);
  if (isExternalEffectAction(action)) {
    if (target === undefined) throw new ClassifiedError('invalid-usage', `--target is required for ${action}\n${AUTHORIZE_USAGE}`);
    assertTarget(target);
  } else {
    if (target !== undefined) throw new ClassifiedError('invalid-usage', `--target applies only to external-effect actions (${actionIds().filter(isExternalEffectAction).join(', ')})`);
    if (!task) throw new ClassifiedError('invalid-usage', `--task is required for ${action}\n${AUTHORIZE_USAGE}`);
  }

  let verificationProfile;
  let implementerId = typeof flags.implementer === 'string' ? flags.implementer : undefined;
  if (task) {
    const item = getWorkItem(project, change, task);
    verificationProfile = item?.factory?.verificationProfile;
    if (!implementerId && item) {
      const attempts = attemptsForItem(project, item);
      implementerId = attempts[attempts.length - 1]?.implementerId;
    }
  }
  const result = authorizes(project, { action, change, task, target, verificationProfile, implementerId });
  const request = { change, action, ...(task ? { task } : {}), ...(target ? { target } : {}) };
  if (result.authorized) {
    return {
      authorized: true,
      ...request,
      ...(result.approvalId ? { approvalId: result.approvalId } : {}),
      ...(result.waived ? { waived: true } : {}),
    };
  }
  return {
    authorized: false,
    ...request,
    reason: result.reason,
    approveCommand: approveCommandFor(project, request),
  };
}

function renderConsentText(doc) {
  const at = ` at ${doc.target}`;
  if (doc.authorized) return `authorized: ${doc.action}${at} by project consent`;
  const lines = [`not authorized: ${doc.action}${at}`, `reason: ${doc.reason}`];
  if (doc.command) lines.push(`A person can allow it with: ${doc.command}`);
  else lines.push(`The only allowed target is ${doc.allowedTargets.join(', ')}`);
  return lines.join('\n');
}

export function renderAuthorizeText(doc) {
  if (doc.change === undefined) return renderConsentText(doc);
  if (doc.authorized) {
    const via = doc.approvalId ? `approval ${doc.approvalId}` : 'the verification profile (humanGate is false)';
    return `authorized: ${doc.action} for ${doc.change}${doc.task ? ` ${doc.task}` : ''}${doc.target ? ` at ${doc.target}` : ''} by ${via}`;
  }
  return [
    `not authorized: ${doc.action} for ${doc.change}${doc.task ? ` ${doc.task}` : ''}${doc.target ? ` at ${doc.target}` : ''}`,
    `reason: ${doc.reason}`,
    `A human can authorize it with: ${doc.approveCommand}`,
  ].join('\n');
}
