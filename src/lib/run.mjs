import fs from 'node:fs';
import path from 'node:path';
import { setWorkItemTier } from './risk-tiers.mjs';
import {
  assertTriageAllowsImplement,
  triageApprove,
  triageClaim,
  triageRecord,
  triageReject,
  triageStart,
  triageStatus,
} from './triage.mjs';
import { scrapChange } from './scrap.mjs';
import { getAttempt, rejectionOutcomeOf, startAttempt, transitionAttempt } from './attempt.mjs';
import {
  acceptAttempt,
  beginAttempt,
  handoffAttempt,
  readyAttempt,
  rejectAttempt,
} from './attempt-intent.mjs';
import { SELF_RECOVERY_LADDER } from './blocked-states.mjs';
import { recordRecoveryRung } from './run-session.mjs';
import { REPOINT_USAGE, applyRepoint, repointPreview } from './attempt-repoint.mjs';
import { completeWorkItem } from './complete.mjs';
import { approve, createLockout, doctor, hasActiveLockout, orphanAttemptLines, reject, resolveLockout, revokeApproval, status } from './govern.mjs';
import { approvePlan } from './plan-review.mjs';
import { BLOCKED_TABLE, blockedReportForError, buildBlockedReport, codeForError, nextLine, recordStop, resolveSetupStop } from './blocked-states.mjs';
import { getWorkItem, isParked, unparkWorkItem } from './work.mjs';
import { buildAutonomyReport, renderAutonomyText } from './autonomy.mjs';
import { insightsReport, renderInsightsText } from './insights.mjs';
import { pendingApprovals, renderApprovalsText } from './approvals-pending.mjs';
import { ackWatchdog, renderWatchdogText, scanWatchdog } from './watchdog.mjs';
import { notifyReminders } from './notify.mjs';
import { authorizeRequest, renderAuthorizeText } from './authorize.mjs';
import { handleReflect } from './reflect-command.mjs';
import { readShareSetting, shareNoticeLines } from './reflection-consent.mjs';
import { buildStatusDocument } from './read-model.mjs';
import { addCheck } from './checks-add.mjs';
import { syncCheckLines } from './check-report.mjs';
import { previewChecks } from './checks-preview.mjs';
import readline from 'node:readline/promises';
import { formatReport } from './adapter-sync.mjs';
import { setPins } from './adapters.mjs';
import { formatMigrationPlan, formatMigrationResult, initProject, planMigrations, upgradeProject } from './install.mjs';
import { halted, projectDir } from './layout.mjs';
import { EXIT_NEEDS_AGENT, runFactory } from './orchestrate.mjs';
import { buildPacket, syncTasks } from './queue.mjs';
import { scaffoldConsumerCi } from './ci-scaffold.mjs';
import { capturePullRequestComments, commentOnPullRequest, openPullRequest } from './pull-request.mjs';
import { mapsFromSequence, setupProject, setupReadinessErrors, setupStopGaps, setupStopMessage } from './setup.mjs';
import { CHECKS_ADD_USAGE, LOCKOUT_CREATE_USAGE, LOCKOUT_RESOLVE_USAGE } from './usage-lines.mjs';
import { TRANSITION_USAGE, readTransitionEvidence } from './evidence-input.mjs';
import { preflightTransition } from './transition-preflight.mjs';
import { reopenAttempt } from './attempt-reopen.mjs';
import { abandonAttempt } from './attempt-abandon.mjs';
import { applyReconciliation, buildReconciliationPlan, renderPlanText } from './reconcile.mjs';
import { describeDrift } from './reconcile-diff.mjs';
import { listReds, renderRedList } from './red-list.mjs';
import { reuseRed, waiveRed } from './red-exceptions.mjs';
import { recordRedInvalidation } from './red-invalidation.mjs';
import { describeAttemptMethod, describeCoverage, describeMethod, proposeMethod, reviewMethod } from './red-method.mjs';
import { verifyImport, verifyRun } from './verification-evidence.mjs';
import { renderVerifyStatusText, verifyStatus } from './verification-status.mjs';
import { demoStatus, recordDemo, renderDemoStatusText } from './demo-evidence.mjs';
import { recordHumanAcceptance, recordOutcomeVerdict } from './po-acceptance.mjs';
import { recordConfirmation } from './definition-of-done.mjs';
import { answerHelp, resolveTopic } from './command-help.mjs';
import { renderRequirementsText, requirementsDocument } from './requirements-command.mjs';
import { applyStateMove, describeStateMove, planStateMove } from './state-migration.mjs';
import { cliCommandKey, isMutatingCommand, registeredCommandKeys, withWriterLease } from './writer-lease.mjs';
import { appendControlEvent, consumeEventWarning } from './event-log.mjs';
import { closeLatestRunSession } from './run-session.mjs';
import { configureBoard, configureForge } from './integration-config.mjs';
import { claimBoard, commentBoard, publishBoard, reportBoard, transitionBoard } from './board.mjs';
import { ackPlan, formatPlan, pendingPlans, recordOperation } from './mcp-plan.mjs';
import { BlockedError, HALT_MESSAGE, ClassifiedError } from './blocked-error.mjs';
import { readJsonFile } from './json-input-file.mjs';
import { TOOL_IDS, resolveSelection } from './tools.mjs';
import { TOOLS_USAGE, changeSelection, toolsStatus } from './tool-command.mjs';

const HELP = `idefactory — IDE-native software factory

The IDE session model does the work. This CLI installs shared state, manages
the work queue and attempts, and prints orchestration requests. It does not
launch a model, and it does not invent products.

Usage:
  idefactory init [path] [--force-roster] [--with-openspec] [--dry-run] [--json] [--replace <path>] [--force]
  idefactory upgrade [path] [--dry-run] [--json] [--replace <path>] [--force]
  idefactory adapters pin <path>... | unpin <path>... [--path dir]
  idefactory doctor [path]
  idefactory status [--json] [path]
  idefactory checks preview [--path dir]
  ${CHECKS_ADD_USAGE}
  idefactory sync-tasks <change> [--path dir]
  idefactory next [--change name] [--path dir]
  idefactory run --change <name> [--until human-gate] [--max-tasks N] [--max-agent-steps N] [--new-run] [--accept-baseline] [--path dir]
  idefactory attempt start <change> <taskId> [--path dir]
  idefactory attempt transition <attemptId> <state> [--evidence json | --evidence-file path] [--path dir]
  idefactory attempt show <attemptId> [--path dir]
  idefactory verify run <attemptId> --check <kind> [--red]
  idefactory verify import <attemptId> --file <path>
  idefactory demo record <attemptId> --script <file> --artifact <path>...
  idefactory demo status <attemptId> [--json] [--path dir]
  idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id> [--note "<text>"] [--unmet "<criterion>"]... [--follow-up "<draft slice text>"] [--path dir]
  idefactory accept <attemptId> --by <human-po-id> [--note "<text>"] [--principal-provider <id> --principal-subject <id>] [--path dir]
  idefactory confirm-done <attemptId> --item <id> --by <id> --value "<text>" [--note "<text>"] [--path dir]
  idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind>... --note "text" --approver <id> [--principal-provider <id> --principal-subject <id>] [--path dir]
  idefactory red waive <targetAttemptId> --kind <kind>... --note "text" --approver <id> [--acknowledge-not-stuck] [--principal-provider <id> --principal-subject <id>] [--path dir]
  idefactory complete <change> <taskId> --attempt <id> [--path dir]
  idefactory pr open <change> [--path dir]
  idefactory pr comment <attemptId> [--path dir]
  idefactory pr capture <change> [--threads-file <path>] [--path dir]
  idefactory board configure --organization <url> --project <name> [--transport mcp|az] [--work-item-type <type>] [--tag <tag>] [--change-field <ref>] [--state-ready <name>] [six other state flags] [--path dir]
  idefactory board publish <change> [--path dir]
  idefactory board claim <change> --work-item <id> [--snapshot <file>] [--revision N] [--run-url <url>] [--json] [--path dir]
  idefactory board report <change> [--path dir]
  idefactory board comment <change> --message "text" [--key key] [--path dir]
  idefactory board transition <change> --to in-progress|waiting|blocked|in-review|ready-for-human-review [--note "text"] [--path dir]
  idefactory forge configure --provider github|azure-devops [--organization <url> --project <name> --repository <name> --transport mcp|az --target-branch <name>] [--path dir]
  idefactory mcp ack <planId> [--result <json> | --result-file <path>] [--path dir]
  idefactory mcp pending [--json] [--path dir]
  idefactory ci scaffold [path] [--path dir]
  idefactory approve <id> --note "text" --change <name> --task <id> --action <accept|complete> --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso> [--path dir]
  idefactory reject <id> --note "text" [--path dir]
  idefactory lockout create --agent <id> --reviewer <id> --reason "text" [--path dir]
  idefactory lockout --agent <id> --reviewer <id> --reason "text" [--path dir]
  idefactory lockout resolve <id> --resolver <id> --reason "text" [--path dir]
  idefactory setup [--detect] [--governance lightweight|strict] [--map <kind> --argv <part>...] [--no-test] [--verifier-argv <part>...] [--path dir]
  idefactory scrap <change> --dry-run [--json] [--path dir]
  idefactory scrap <change> --by <id> --reason "text" --confirm [--delete-branch] [--principal-provider <id> --principal-subject <id>] [--json] [--path dir]
  idefactory halt [path]
  idefactory resume [path]

Team memory is .factory/. Work queue is .factory/work/.
The human authors OpenSpec changes.
`;

export async function run(argv, io = {}) {
  const stdout = io.stdout || process.stdout;
  const stderr = io.stderr || process.stderr;
  const cwd = io.cwd || process.cwd();
  const env = io.env || process.env;
  const output = [];
  const out = (line) => output.push({ stream: stdout, text: line.endsWith('\n') ? line : `${line}\n` });
  const err = (line) => output.push({ stream: stderr, text: line.endsWith('\n') ? line : `${line}\n` });
  let parsed = { cmd: undefined, rest: [], flags: {}, sequence: [] };
  let project = cwd;
  let commandKey = 'help';
  let failure = null;
  const setFailure = (value) => { failure = value; };
  const isTTY = io.isTTY !== undefined ? Boolean(io.isTTY) : Boolean(process.stdin.isTTY);
  let code;
  try {
    parsed = parseArgs(argv);
    const cmd = parsed.cmd;
    if (!cmd || cmd === 'help' || parsed.flags.help) {
      const answer = answerHelp(argv, { explicitHelp: cmd === 'help', globalText: HELP });
      if (answer.stdout) out(answer.stdout);
      if (answer.stderr) err(answer.stderr);
      code = answer.code;
      if (code) {
        if (typeof parsed.flags.path === 'string') project = path.resolve(cwd, parsed.flags.path);
        setFailure('invalid-usage');
      }
    } else {
      commandKey = cliCommandKey(cmd, parsed.rest, parsed.flags);
      if (parsed.flags.path === true) throw new ClassifiedError('invalid-usage', '--path needs a directory');
      project = projectDir(parsed.flags, parsed.rest, cwd, cmd);
      const execute = () => dispatchCommand(cmd, {
        project, parsed, env, out, err, isTTY, cwd, ask: io.ask, setFailure,
      });
      // HALT bypasses the writer lease so emergency stop cannot be blocked.
      code = cmd !== 'halt' && isMutatingCommand(commandKey)
        ? await withWriterLease(project, commandKey, execute)
        : await execute();
    }
  } catch (error) {
    failure = failureReport(project, error, BLOCKED_COMMANDS.has(commandKey) ? blockedScope(commandKey, parsed) : {}, err);
    if (isMutatingCommand(commandKey) && initialized(project)
      && (error instanceof BlockedError || error?.code === 'HALT' || error?.message === HALT_MESSAGE)) {
      try {
        recordStop(project, failure);
      } catch (recordError) {
        err(`warning: could not record blocked stop: ${recordError.message || String(recordError)}`);
      }
    }
    err(error.message || String(error));
    code = 1;
  }
  if (code !== 0) {
    const failureCode = failure || 'unexpected-failure';
    let report = typeof failure === 'object' && failure !== null
      ? failure
      : failureReport(project, new ClassifiedError(failureCode, BLOCKED_TABLE[failureCode]?.message || 'Unexpected failure.'), {}, err);
    if (report.invariant.code === 'invalid-usage') {
      const words = cmdHelpWords(parsed);
      const command = words.length ? `idefactory help ${words.join(' ')}` : 'idefactory help';
      const option = { id: 'command-help', supported: true, command, actor: 'implementing-agent', authority: { level: 'agent', enforcement: 'advisory', source: 'cli-help' }, requires: 'valid command topic', resolves: true };
      report = { ...report, actor: option.actor, level: 'agent', recovery: { supported: true, options: [option] } };
    }
    if (initialized(project)) {
      const topic = resolveTopic(commandKey.split(' ')).matched.join(' ');
      const command = registeredCommandKeys().includes(commandKey) ? commandKey : (topic || 'unknown');
      appendControlEvent(project, { type: 'command.error', time: new Date().toISOString(), command, code: report.invariant.code });
    }
    const warning = consumeEventWarning();
    if (warning) err(warning);
    if (parsed.flags.json || argv.includes('--json')) {
      const stdoutText = output.filter((item) => item.stream === stdout).map((item) => item.text).join('');
      const stderrText = output.filter((item) => item.stream === stderr).map((item) => item.text).join('').trimEnd();
      let document;
      try {
        document = JSON.parse(stdoutText);
      } catch {
        document = stdoutText ? { text: stdoutText } : { ok: false };
      }
      if (!document || typeof document !== 'object' || Array.isArray(document)) document = { result: document };
      if (stderrText) document.message = document.message ? `${document.message}\n${stderrText}` : stderrText;
      document.blocked = report;
      stdout.write(`${JSON.stringify(document, null, 2)}\n`);
    } else {
      for (const item of output) item.stream.write(item.text);
      stderr.write(`Code: ${report.invariant.code}\nActor: ${report.actor}\nRetry: ${report.retry}\n${nextLine(report)}\n`);
    }
  } else {
    const warning = consumeEventWarning();
    if (warning) err(warning);
    for (const item of output) item.stream.write(item.text);
  }
  return code;
}

function initialized(project) {
  return fs.existsSync(path.join(project, '.factory', 'team.md'));
}

function cmdHelpWords(parsed) {
  const words = parsed.cmd === 'help' ? parsed.rest : [parsed.cmd, ...parsed.rest];
  return resolveTopic(words.filter(Boolean)).matched;
}

function failureReport(project, error, scope, warn) {
  try {
    return blockedReportForError(project, error, scope);
  } catch (reportError) {
    warn(`warning: could not build full failure report: ${reportError.message || String(reportError)}`);
    const code = codeForError(error);
    const row = BLOCKED_TABLE[code] || BLOCKED_TABLE['unexpected-failure'];
    return {
      schemaVersion: 1,
      invariant: { code: BLOCKED_TABLE[code] ? code : 'unexpected-failure', message: error.message || row.message },
      actor: 'human',
      level: 'human',
      recovery: { supported: false, message: 'A person must decide what to do.', options: [] },
      retry: row.retry,
    };
  }
}

const ATTEMPT_INTENT_COMMANDS = new Set([
  'attempt begin',
  'attempt ready',
  'attempt handoff',
  'attempt accept',
  'attempt reject',
]);
const BLOCKED_COMMANDS = new Set([
  'run',
  'next',
  'complete',
  'attempt transition',
  ...ATTEMPT_INTENT_COMMANDS,
  'sync-tasks',
]);

function blockedScope(commandKey, parsed) {
  const scope = {};
  if (commandKey === 'complete') {
    scope.change = parsed.rest[0];
    scope.task = parsed.rest[1];
    scope.attemptId = typeof parsed.flags.attempt === 'string' ? parsed.flags.attempt : undefined;
  } else if (commandKey === 'attempt transition') {
    scope.attemptId = parsed.rest[1];
    scope.targetState = parsed.rest[2];
  } else if (ATTEMPT_INTENT_COMMANDS.has(commandKey)) {
    scope.attemptId = parsed.rest[1];
  } else if (commandKey === 'sync-tasks') {
    scope.change = parsed.rest[0];
  } else {
    scope.change = (typeof parsed.flags.change === 'string' && parsed.flags.change) || parsed.rest[0];
  }
  return scope;
}

function resolveChangeArg(project, flagChange) {
  if (typeof flagChange === 'string' && flagChange.trim()) return flagChange.trim();
  const activeFile = path.join(project, '.factory', 'active-change.json');
  if (!fs.existsSync(activeFile)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(activeFile, 'utf8'));
    return typeof data?.change === 'string' && data.change.trim() ? data.change.trim() : null;
  } catch {
    return null;
  }
}

async function dispatchCommand(cmd, ctx) {
  const { project, parsed, env, out, err, isTTY, cwd, ask, setFailure } = ctx;
  switch (cmd) {
    case 'init': {
      const dryRun = Boolean(parsed.flags['dry-run']);
      const existed = fs.existsSync(path.join(project, '.factory', 'team.md'));
      const selection = await chooseSelection(parsed, env, isTTY, existed);
      const share = await chooseShare(project, parsed, isTTY, ask);
      const { created, sync, selection: effective, reflection } = initProject(project, {
        forceRoster: Boolean(parsed.flags['force-roster']),
        withOpenspec: Boolean(parsed.flags['with-openspec']),
        withBacklog: Boolean(parsed.flags['with-backlog']),
        dryRun,
        selection,
        share,
        ...adapterOptions(parsed),
        env,
      });
      if (sync.report.exitCode) setFailure('adapter-conflicts');
      if (parsed.flags.json) {
        out(JSON.stringify(sync.report, null, 2));
        return sync.report.exitCode;
      }
      if (dryRun) {
        out('Dry run: nothing was written.');
        if (created.length) out(`Would create: ${created.join(', ')}`);
      } else {
        out(`Initialized ${project}`);
        if (created.length) out(`Created: ${created.join(', ')}`);
        else out('Team state already present. Adapters refreshed.');
      }
      for (const line of describeSelection(effective, selection, existed)) out(line);
      for (const line of formatReport(sync.report)) out(line);
      if (!dryRun) {
        const share = reflection?.share ?? readShareSetting(project);
        for (const line of shareNoticeLines(share)) out(line);
      }
      if (!dryRun) reportSetupGaps(project, out);
      return sync.report.exitCode;
    }
    case 'upgrade': {
      const dryRun = Boolean(parsed.flags['dry-run']);
      const planMigrationsOnly = Boolean(parsed.flags['plan-migrations']);
      const applyMigrations = Boolean(parsed.flags['apply-migrations']);
      if (planMigrationsOnly && applyMigrations) {
        throw new ClassifiedError('invalid-usage', '--plan-migrations and --apply-migrations cannot be used together');
      }
      if (parsed.flags.state !== undefined) {
        if (planMigrationsOnly || applyMigrations) {
          throw new ClassifiedError('invalid-usage', 'Usage: idefactory upgrade --state local [--dry-run] [path] (cannot be combined with --plan-migrations or --apply-migrations)');
        }
        if (parsed.flags.state !== 'local') throw new ClassifiedError('invalid-usage', 'Usage: idefactory upgrade --state local [--dry-run] [path]');
        const plan = planStateMove(project);
        for (const line of describeStateMove(plan)) out(line);
        if (dryRun) {
          out('Dry run: nothing was written.');
          return 0;
        }
        const done = applyStateMove(project, plan);
        out(`Moved ${done.moved} file(s) to ${plan.store}; staged removal of ${done.tracked} tracked file(s). Review with git status, then commit.`);
        return 0;
      }
      if (planMigrationsOnly) {
        const plan = planMigrations(project);
        if (parsed.flags.json) {
          out(JSON.stringify({
            command: 'upgrade',
            planMigrations: true,
            legacyTools: plan.legacyTools,
            migrations: plan.items,
          }, null, 2));
        } else {
          out(`Migration plan for ${project}:`);
          for (const line of formatMigrationPlan(plan)) out(line);
          out('Plan only: nothing was written.');
        }
        return 0;
      }
      const asked = await askUpgradeShare(project, parsed, isTTY, dryRun, ask);
      const { sync, reflection, rosterWarnings = [], migrations } = upgradeProject(project, {
        dryRun,
        share: asked,
        ...(applyMigrations ? { applyMigrations: true } : {}),
        ...adapterOptions(parsed),
      });
      if (sync.report.exitCode) setFailure('adapter-conflicts');
      if (parsed.flags.json) {
        const document = migrations
          ? {
            ...sync.report,
            migrations: {
              created: migrations.created,
              skipped: migrations.skipped,
              legacyTools: migrations.plan.legacyTools,
              items: migrations.plan.items,
            },
          }
          : sync.report;
        out(JSON.stringify(document, null, 2));
        return sync.report.exitCode;
      }
      if (dryRun) out('Dry run: nothing was written.');
      else out(`Upgraded adapters in ${project}`);
      for (const line of formatReport(sync.report)) out(line);
      for (const warning of rosterWarnings) out(`Warning: ${warning}`);
      if (migrations) {
        if (dryRun) {
          out('Migrations (dry run):');
          for (const line of formatMigrationPlan(migrations.plan)) out(line);
        } else {
          out('Migrations:');
          for (const line of formatMigrationResult(migrations)) out(line);
          if (!migrations.created.length && !migrations.skipped.length) out('  nothing to migrate');
        }
      }
      if (reflection) out(`reflection.share recorded: ${reflection.share}`);
      for (const line of shareNoticeLines(readShareSetting(project))) out(line);
      if (!dryRun) reportSetupGaps(project, out);
      return sync.report.exitCode;
    }
    case 'tools':
      return runTools(project, parsed, out, setFailure);
    case 'adapters': {
      const mode = parsed.rest[0];
      const paths = parsed.rest.slice(1);
      if ((mode !== 'pin' && mode !== 'unpin') || paths.length === 0) {
        throw new ClassifiedError('invalid-usage',
          'Usage: idefactory adapters pin <path>... | idefactory adapters unpin <path>... [--path dir]',
        );
      }
      const { done, notes } = setPins(project, paths, mode);
      for (const rel of done) out(`${mode === 'pin' ? 'Pinned' : 'Unpinned'} ${rel}`);
      for (const note of notes) out(`note: ${note}`);
      return 0;
    }
    case 'setup':
      return handleSetup(project, parsed, out, isTTY);
    case 'doctor':
      return reportDoctor(project, out, err, env, setFailure);
    case 'status':
      if (parsed.flags.json) {
        out(JSON.stringify(buildStatusDocument(project)));
        return 0;
      }
      out(status(project, env));
      return 0;
    case 'checks': {
      if (parsed.rest[0] === 'add') {
        out(addCheck(project, parsed.rest[1], parsed.sequence || []));
        return 0;
      }
      if (parsed.rest[0] !== 'preview') {
        throw new ClassifiedError('invalid-usage', `Usage: idefactory checks preview [--path dir]\n       ${CHECKS_ADD_USAGE}`);
      }
      const preview = previewChecks(project);
      if (preview.code) setFailure('check-mapping-missing');
      out(preview.text);
      return preview.code;
    }
    case 'autonomy': {
      if (parsed.rest[0] !== 'report') throw new ClassifiedError('invalid-usage', 'Usage: idefactory autonomy report [--change <name>] [--since <iso>] [--json]');
      const report = buildAutonomyReport(project, {
        change: typeof parsed.flags.change === 'string' ? parsed.flags.change : undefined,
        since: typeof parsed.flags.since === 'string' ? parsed.flags.since : (parsed.flags.since === true ? '' : undefined),
      });
      out(parsed.flags.json ? JSON.stringify(report, null, 2) : renderAutonomyText(report));
      return 0;
    }
    case 'approvals': {
      if (parsed.rest[0] !== 'pending' || parsed.rest.length > 1) throw new ClassifiedError('invalid-usage', 'Usage: idefactory approvals pending [--notify] [--json] [--path dir]');
      const report = pendingApprovals(project);
      if (parsed.flags.notify) report.notifications = notifyReminders(project, report.expiring, { env });
      out(parsed.flags.json ? JSON.stringify(report, null, 2) : renderApprovalsText(report));
      return 0;
    }
    case 'watchdog': {
      const sub = parsed.rest[0];
      if (sub === 'scan') {
        if (parsed.rest.length > 1) throw new ClassifiedError('invalid-usage', 'Usage: idefactory watchdog scan [--json] [--path dir]');
        const report = scanWatchdog(project);
        out(parsed.flags.json ? JSON.stringify(report, null, 2) : renderWatchdogText(report));
        return 0;
      }
      if (sub === 'ack') {
        const result = ackWatchdog(project, {
          runId: parsed.rest[1],
          action: parsed.flags.action,
          actor: parsed.flags.actor,
          reason: parsed.flags.reason,
        });
        out(parsed.flags.json ? JSON.stringify(result, null, 2) : `Acknowledged watchdog action ${result.action} for ${result.runId} (${result.change}) by ${result.actor}.`);
        return 0;
      }
      throw new ClassifiedError('invalid-usage', 'Usage: idefactory watchdog <scan|ack> ...');
    }
    case 'insights': {
      if (parsed.rest.length > 0) throw new ClassifiedError('invalid-usage', 'Usage: idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json]');
      const report = insightsReport(project, parsed.flags);
      out(parsed.flags.json ? JSON.stringify(report, null, 2) : renderInsightsText(report));
      return 0;
    }
    case 'reflect':
      return handleReflect(project, parsed, { out, env, err, isTTY, setFailure });
    case 'requirements': {
      const [change, taskId] = parsed.rest;
      if (!change || !taskId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory requirements <change> <task> [--json]');
      const doc = requirementsDocument(project, change, taskId);
      out(parsed.flags.json ? JSON.stringify(doc) : renderRequirementsText(doc));
      return 0;
    }
    case 'tier': {
      const [sub, change, taskId, tier] = parsed.rest;
      if (sub !== 'set' || !change || !taskId || !tier) {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory tier set <change> <task> <T0|T1|T2|T3> [--by <who>] [--reason <why>] [--path <file>...] [--json]');
      }
      const rawPaths = parsed.flags.touched;
      const touchedPaths = Array.isArray(rawPaths) ? rawPaths : (typeof rawPaths === 'string' && rawPaths ? [rawPaths] : []);
      const result = setWorkItemTier(project, change, taskId, tier, {
        by: stringFlag(parsed.flags, 'by'),
        reason: stringFlag(parsed.flags, 'reason'),
        touchedPaths,
      });
      out(parsed.flags.json
        ? JSON.stringify({
            change,
            taskId,
            effectiveTier: result.effectiveTier,
            loweredBelowFloor: result.loweredBelowFloor,
            decisionRecorded: result.decisionRecorded,
          })
        : `Set risk tier for ${change}/${taskId} to ${result.effectiveTier}${result.decisionRecorded ? ' (decision recorded in .factory/decisions.md)' : ''}`);
      return 0;
    }
    case 'sync-tasks': {
      const change = parsed.rest[0]
        || (typeof parsed.flags.plan === 'string' ? parsed.flags.plan : '')
        || (typeof parsed.flags.apply === 'string' ? parsed.flags.apply : '');
      if (parsed.flags.plan && parsed.flags.apply) throw new ClassifiedError('invalid-usage', 'Give only one of --plan and --apply');
      if (parsed.flags.plan) {
        const plan = buildReconciliationPlan(project, change);
        out(parsed.flags.json ? JSON.stringify(plan, null, 2) : renderPlanText(plan));
        return 0;
      }
      if (parsed.flags.apply) {
        const result = applyReconciliation(project, change, {
          decisionsFile: stringFlag(parsed.flags, 'decisions-file') ? path.resolve(cwd, stringFlag(parsed.flags, 'decisions-file')) : '',
          planDigest: stringFlag(parsed.flags, 'plan-digest'),
          decidedBy: stringFlag(parsed.flags, 'decided-by'),
          principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
          principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
        });
        if (parsed.flags.json) {
          out(JSON.stringify({ ok: true, change: result.record.change, reconciliation: result.record.id, unchanged: Boolean(result.unchanged) }, null, 2));
          return 0;
        }
        out(result.unchanged
          ? `Reconciliation ${result.record.id} was already applied; nothing changed.`
          : `Applied reconciliation ${result.record.id} for ${result.record.change}.`);
        return 0;
      }
      if (change) {
        const triageCheck = assertTriageAllowsImplement(project, change);
        if (!triageCheck.allowed) {
          throw triageCheck.code === 'triage-approval-required'
            ? new BlockedError(triageCheck.message, triageCheck.code, { change })
            : new ClassifiedError(triageCheck.code, triageCheck.message, { context: { change } });
        }
      }
      const result = syncTasks(project, change, env);
      if (parsed.flags.json) {
        out(JSON.stringify({
          ok: true,
          change: result.change,
          created: result.created,
          skipped: result.skipped,
          suggestions: result.suggestions || [],
          drift: result.drift || [],
          warnings: result.warnings || [],
        }, null, 2));
        return 0;
      }
      out(`Synced ${result.change}: created ${result.created}, skipped ${result.skipped}.`);
      for (const line of result.suggestions || []) out(line);
      for (const row of result.drift || []) out(describeDrift(row));
      for (const warning of result.warnings || []) err(warning.message);
      for (const line of syncCheckLines(project, result.change)) err(line);
      return 0;
    }
    case 'next': {
      const change = parsed.flags.change || undefined;
      const setupGaps = setupStopGaps(project);
      if (setupGaps.length) {
        const blocked = buildBlockedReport(project, { code: 'setup-incomplete', change, message: setupStopMessage(setupGaps) });
        if (change) recordStop(project, blocked);
        if (parsed.flags.json) {
          out(JSON.stringify({ ok: false, empty: true, text: '', blocked }, null, 2));
        } else {
          out(setupStopMessage(setupGaps));
          out(nextLine(blocked));
        }
        return 0;
      }
      if (change) resolveSetupStop(project, change);
      const packet = buildPacket(project, env, parsed.flags.change || '');
      const blocked = packet.empty
        ? buildBlockedReport(project, { code: 'no-ready-work', change })
        : null;
      if (parsed.flags.json) {
        out(JSON.stringify({
          ok: !packet.empty,
          empty: Boolean(packet.empty),
          text: packet.text,
          ...(packet.item ? { change: packet.item.change, task: packet.item.id } : {}),
          ...(packet.empty ? { waiting: packet.waiting || [] } : {}),
          blocked,
        }, null, 2));
        return 0;
      }
      out(packet.text);
      if (blocked) out(nextLine(blocked));
      return 0;
    }
    case 'run': {
      if (parsed.flags['accept-baseline'] && !stringFlag(parsed.flags, 'reason')) {
        throw new ClassifiedError('invalid-usage', 'run --accept-baseline needs --reason "<text>" to record why the baseline is accepted');
      }
      const runChange = parsed.flags.change || parsed.rest[0];
      if (runChange) {
        const triageCheck = assertTriageAllowsImplement(project, runChange);
        if (!triageCheck.allowed) {
          throw triageCheck.code === 'triage-approval-required'
            ? new BlockedError(triageCheck.message, triageCheck.code, { change: runChange })
            : new ClassifiedError(triageCheck.code, triageCheck.message, { context: { change: runChange } });
        }
      }
      const result = runFactory(project, env, {
        change: parsed.flags.change || parsed.rest[0],
        until: parsed.flags.until || 'human-gate',
        maxTasks: parsed.flags['max-tasks'],
        maxAgentSteps: parsed.flags['max-agent-steps'],
        maxTokens: parsed.flags['max-tokens'],
        maxCost: parsed.flags['max-cost'],
        hostTokens: parsed.flags['host-tokens'],
        hostCost: parsed.flags['host-cost'],
        newRun: Boolean(parsed.flags['new-run']),
        resume: Boolean(parsed.flags.resume),
        acceptBaseline: Boolean(parsed.flags['accept-baseline']),
        acceptReason: stringFlag(parsed.flags, 'reason') || undefined,
      });
      if (result.code) setFailure(result.failureReport || result.blocked || 'unexpected-failure');
      if (parsed.flags.json) {
        out(JSON.stringify({
          stopReason: result.stopReason,
          exitCode: result.code,
          request: result.request ?? null,
          blocked: result.blocked ?? null,
          ...(result.parkedItems ? { parkedItems: result.parkedItems } : {}),
          text: result.text,
        }, null, 2));
        return result.code;
      }
      const orphans = orphanAttemptLines(project, parsed.flags.change || parsed.rest[0] || undefined);
      if (orphans.length) out(['Orphan attempts:', ...orphans].join('\n'));
      out(result.text);
      if (result.blocked) out(nextLine(result.blocked));
      return result.code === EXIT_NEEDS_AGENT ? EXIT_NEEDS_AGENT : result.code;
    }
    case 'attempt':
      return handleAttempt(project, parsed, env, out, cwd, setFailure);
    case 'verify':
      return await handleVerify(project, parsed, out);
    case 'demo':
      return await handleDemo(project, parsed, out);
    case 'accept-outcome':
      return handleAcceptOutcome(project, parsed, out);
    case 'accept':
      return handleAccept(project, parsed, out);
    case 'confirm-done':
      return handleConfirmDone(project, parsed, out);
    case 'red':
      return handleRed(project, parsed, out);
    case 'method':
      return handleMethod(project, parsed, out);
    case 'complete': {
      const [change, taskId] = parsed.rest;
      const attemptId = parsed.flags.attempt;
      if (!change || !taskId || !attemptId) {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory complete <change> <taskId> --attempt <id>');
      }
      const result = completeWorkItem(project, change, taskId, attemptId, env);
      if (parsed.flags.json) {
        out(JSON.stringify({ ok: true, change, task: taskId, attemptId: result.attempt.id, blocked: null }, null, 2));
        return 0;
      }
      out(`Completed ${change}/${taskId} attempt ${result.attempt.id}`);
      return 0;
    }
    case 'pr':
      return handlePr(project, parsed, env, out);
    case 'ci':
      return handleCi(project, parsed, out);
    case 'board':
      return handleBoard(project, parsed, env, out);
    case 'triage':
      return handleTriage(project, parsed, env, cwd, out);
    case 'scrap':
      return handleScrap(project, parsed, out);
    case 'mcp':
      return handleMcp(project, parsed, out, setFailure);
    case 'forge': {
      if (parsed.rest[0] !== 'configure') {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory forge configure --provider github|azure-devops [--organization <url> --project <name> --repository <name> --transport mcp|az --target-branch <name>]');
      }
      const forge = configureForge(project, parsed.flags);
      out(JSON.stringify(forge, null, 2));
      return 0;
    }
    case 'approve': {
      const file = approve(project, parsed.rest[0], parsed.flags.note || '', {
        change: parsed.flags.change,
        task: parsed.flags.task,
        action: parsed.flags.action,
        approver: parsed.flags.approver,
        expiry: parsed.flags.expiry,
        target: parsed.flags.target,
        standing: parsed.flags.standing === true,
        principalProvider: parsed.flags['principal-provider'],
        principalSubject: parsed.flags['principal-subject'],
      });
      out(`Recorded approval ${file}`);
      return 0;
    }
    case 'plan': {
      const sub = parsed.rest[0];
      if (sub !== 'approve') {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory plan approve <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]');
      }
      const change = parsed.rest[1];
      const { file, record } = approvePlan(project, change, {
        approver: parsed.flags.approver,
        note: parsed.flags.note,
        principalProvider: parsed.flags['principal-provider'],
        principalSubject: parsed.flags['principal-subject'],
      });
      if (parsed.flags.json) {
        out(JSON.stringify({ file, record }, null, 2));
      } else {
        out(`Recorded plan approval for ${record.change} (${record.planDigest}) at ${file}`);
      }
      return 0;
    }
    case 'revoke': {
      const file = revokeApproval(project, parsed.rest[0], parsed.flags.note || '', {
        revoker: parsed.flags.revoker,
        principalProvider: parsed.flags['principal-provider'],
        principalSubject: parsed.flags['principal-subject'],
      });
      out(`Recorded revocation ${file}`);
      return 0;
    }
    case 'authorize': {
      const doc = authorizeRequest(project, parsed.flags, env);
      out(parsed.flags.json ? JSON.stringify(doc, null, 2) : renderAuthorizeText(doc));
      return 0;
    }
    case 'reject': {
      const file = reject(project, parsed.rest[0], parsed.flags.note || '');
      out(`Recorded rejection ${file}`);
      return 0;
    }
    case 'work': {
      const sub = parsed.rest[0];
      if (sub !== 'unpark') {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory work unpark <taskId> --reason "<decision>" [--change <name>] [--path dir]');
      }
      const taskId = parsed.rest[1];
      const reason = typeof parsed.flags.reason === 'string' ? parsed.flags.reason.trim() : '';
      if (!taskId || !reason) {
        throw new ClassifiedError('invalid-usage', 'Usage: idefactory work unpark <taskId> --reason "<decision>" [--change <name>] [--path dir]');
      }
      const change = resolveChangeArg(project, parsed.flags.change);
      if (!change) {
        throw new ClassifiedError('invalid-usage', 'No active change found; pass --change <name>');
      }
      const item = getWorkItem(project, change, taskId);
      if (!item) {
        throw new ClassifiedError('work-item-not-found', `Work item not found: ${change}/${taskId}`);
      }
      if (!isParked(item)) {
        throw new ClassifiedError('invalid-usage', `Work item ${change}/${taskId} is not parked.`);
      }
      const condKind = item.parked?.unparkCondition?.kind || 'human-decision';
      if (condKind === 'approval') {
        throw new BlockedError('approval-missing', `Cannot manually unpark ${change}/${taskId}: waiting on an approval. Record an approval with idefactory approve instead.`);
      }
      if (condKind === 'dependency-change') {
        throw new BlockedError('no-ready-work', `Cannot manually unpark ${change}/${taskId}: waiting on an unsatisfied dependency. Complete the dependency instead.`);
      }
      if (hasActiveLockout(project)) {
        throw new BlockedError('reviewer-lockout', `Cannot manually unpark ${change}/${taskId}: an active reviewer lockout must be resolved first.`);
      }
      const updated = unparkWorkItem(project, change, taskId, { reason, resolvedBy: 'human-decision' });
      appendControlEvent(project, { type: 'work-item.unparked', change, task: taskId, resolvedBy: 'human-decision' });
      if (parsed.flags.json) {
        out(JSON.stringify({ ok: true, change, task: taskId, status: updated.status, resolvedBy: 'human-decision' }, null, 2));
      } else {
        out(`Unparked ${change}/${taskId}: ${reason}`);
      }
      return 0;
    }
    case 'lockout': {
      const sub = parsed.rest[0];
      if (sub === 'resolve') {
        const id = parsed.rest[1];
        if (!id) {
          throw new ClassifiedError('invalid-usage', `Usage: ${LOCKOUT_RESOLVE_USAGE}`);
        }
        const result = resolveLockout(project, id, {
          resolver: parsed.flags.resolver,
          reason: parsed.flags.reason,
        });
        out(`Resolved lockout ${result.id}`);
        return 0;
      }
      if (sub && sub !== 'create') {
        throw new ClassifiedError('invalid-usage',
          `Usage: ${LOCKOUT_CREATE_USAGE}\n`
          + `       ${LOCKOUT_RESOLVE_USAGE}`,
        );
      }
      const result = createLockout(project, {
        agent: parsed.flags.agent,
        reviewer: parsed.flags.reviewer,
        reason: parsed.flags.reason,
      });
      out(`Created lockout ${result.id}`);
      return 0;
    }
    case 'halt':
      fs.writeFileSync(path.join(project, 'HALT'), 'stop\n');
      out('HALT is set. Factory mutating commands will refuse to run.');
      return 0;
    case 'resume': {
      const haltFile = path.join(project, 'HALT');
      if (fs.existsSync(haltFile)) {
        fs.unlinkSync(haltFile);
        appendControlEvent(project, { type: 'halt.resumed', time: new Date().toISOString() });
      }
      out('HALT removed.');
      return 0;
    }
    default:
      err(`Unknown command: ${cmd}`);
      err(HELP);
      setFailure('invalid-usage');
      return 1;
  }
}

function handleAttempt(project, parsed, env, out, cwd, setFailure) {
  if (halted(project) && parsed.rest[0] !== 'show' && parsed.rest[0] !== 'preflight') {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const sub = parsed.rest[0];
  if (sub === 'preflight') {
    const result = preflightTransition(project, {
      attemptId: parsed.rest[1],
      state: parsed.rest[2],
      flags: parsed.flags,
      cwd,
    });
    out(parsed.flags.json ? JSON.stringify(result.document, null, 2) : result.text);
    if (result.code) setFailure(result.document.report);
    return result.code;
  }
  if (sub === 'start') {
    const change = parsed.rest[1];
    const taskId = parsed.rest[2];
    if (!change || !taskId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory attempt start <change> <taskId>');
    const attempt = startAttempt(project, change, taskId, { env });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'repoint') {
    const change = parsed.rest[1];
    const taskId = parsed.rest[2];
    const targetId = stringFlag(parsed.flags, 'attempt');
    if (!change || !taskId || !targetId) throw new ClassifiedError('invalid-usage', REPOINT_USAGE);
    const principalFlags = {
      principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
      principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
    };
    if (!parsed.flags.apply) {
      const plan = repointPreview(project, change, taskId, targetId);
      const shown = {
        change: plan.change,
        task: plan.task,
        currentAttemptId: plan.currentAttemptId,
        targetAttemptId: plan.targetAttemptId,
        current: plan.current,
        target: plan.target,
        planDigest: plan.planDigest,
        applyWith: `idefactory attempt repoint ${change} ${taskId} --attempt ${targetId} --apply --plan-digest ${plan.planDigest} --decided-by <id> --reason "<text>"`,
      };
      out(JSON.stringify(shown, null, 2));
      return 0;
    }
    const result = applyRepoint(project, {
      change,
      task: taskId,
      attemptId: targetId,
      planDigest: stringFlag(parsed.flags, 'plan-digest'),
      decidedBy: stringFlag(parsed.flags, 'decided-by'),
      reason: stringFlag(parsed.flags, 'reason'),
      ...principalFlags,
    });
    out(JSON.stringify(result, null, 2));
    return 0;
  }
  if (sub === 'begin') {
    const attempt = beginAttempt(project, parsed.rest[1], {
      by: stringFlag(parsed.flags, 'by'),
      env,
    });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'ready') {
    const attempt = readyAttempt(project, parsed.rest[1], { env });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'handoff') {
    const attempt = handoffAttempt(project, parsed.rest[1], { env });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'accept') {
    const attempt = acceptAttempt(project, parsed.rest[1], {
      by: stringFlag(parsed.flags, 'by'),
      note: stringFlag(parsed.flags, 'note') || '',
      outcome: stringFlag(parsed.flags, 'outcome') || '',
      proportionality: stringFlag(parsed.flags, 'proportionality') || '',
      env,
    });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'reject') {
    const attemptId = parsed.rest[1];
    let attempt;
    try {
      attempt = rejectAttempt(project, attemptId, {
        by: stringFlag(parsed.flags, 'by'),
        note: stringFlag(parsed.flags, 'note'),
        outcome: stringFlag(parsed.flags, 'outcome') || '',
        proportionality: stringFlag(parsed.flags, 'proportionality') || '',
        env,
      });
    } catch (error) {
      if (String(error?.message || '').startsWith('retry-cap')) {
        const current = getAttempt(project, attemptId);
        if (current?.change) closeLatestRunSession(project, current.change, 'retry-cap');
      }
      throw error;
    }
    const outcome = rejectionOutcomeOf(attempt);
    if (outcome?.lockout?.cause === 'retry-cap') closeLatestRunSession(project, attempt.change, 'retry-cap');
    out(JSON.stringify(outcome ? { ...attempt, ...outcome } : attempt, null, 2));
    return 0;
  }
  if (sub === 'transition') {
    const attemptId = parsed.rest[1];
    const state = parsed.rest[2];
    if (!attemptId || !state) {
      throw new ClassifiedError('invalid-usage', TRANSITION_USAGE);
    }
    const evidence = readTransitionEvidence(parsed.flags, { cwd, project });
    let attempt;
    try {
      attempt = transitionAttempt(project, attemptId, state, {
        evidence,
        actorId: evidence.implementerId || evidence.reviewerId || null,
        env,
        supplied: true,
      });
    } catch (error) {
      if (String(error?.message || '').startsWith('retry-cap')) {
        const current = getAttempt(project, attemptId);
        if (current?.change) closeLatestRunSession(project, current.change, 'retry-cap');
      }
      throw error;
    }
    const outcome = rejectionOutcomeOf(attempt);
    if (outcome?.lockout?.cause === 'retry-cap') closeLatestRunSession(project, attempt.change, 'retry-cap');
    out(JSON.stringify(outcome ? { ...attempt, ...outcome } : attempt, null, 2));
    return 0;
  }
  if (sub === 'abandon') {
    const attemptId = parsed.rest[1];
    const by = stringFlag(parsed.flags, 'by');
    const reason = stringFlag(parsed.flags, 'reason');
    if (!attemptId || !by || !reason) throw new ClassifiedError('invalid-usage', ABANDON_USAGE);
    const attempt = abandonAttempt(project, {
      attemptId,
      by,
      reason,
      principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
      principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
    });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'recover') {
    const attemptId = parsed.rest[1];
    const rungId = stringFlag(parsed.flags, 'rung');
    if (!attemptId || !rungId) {
      throw new ClassifiedError('invalid-usage', 'Usage: idefactory attempt recover <attemptId> --rung <rungId> [--json] [--path dir]');
    }
    if (!SELF_RECOVERY_LADDER.some((r) => r.id === rungId)) {
      throw new ClassifiedError('invalid-usage', `Unknown recovery rung: ${rungId}`);
    }
    const attempt = getAttempt(project, attemptId);
    if (!attempt) throw new ClassifiedError('invalid-attempt', `Attempt not found: ${attemptId}`);
    const res = recordRecoveryRung(project, { change: attempt.change, taskId: attempt.taskId, rungId });
    out(parsed.flags.json ? JSON.stringify(res, null, 2) : `Recorded recovery rung ${res.rungId} for ${res.change}/${res.taskId} (${res.rungsTried.length} tried).`);
    return 0;
  }
  if (sub === 'reopen') {
    const attemptId = parsed.rest[1];
    const kinds = (parsed.sequence || [])
      .filter((entry) => entry.key === 'kind' && typeof entry.value === 'string')
      .map((entry) => entry.value);
    const purpose = stringFlag(parsed.flags, 'for');
    const by = stringFlag(parsed.flags, 'by');
    const reason = stringFlag(parsed.flags, 'reason');
    if (!attemptId || kinds.length === 0 || !purpose || !by || !reason) throw new ClassifiedError('invalid-usage', REOPEN_USAGE);
    const attempt = reopenAttempt(project, {
      attemptId,
      kinds,
      purpose,
      by,
      reason,
      principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
      principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
    });
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  if (sub === 'show') {
    const attemptId = parsed.rest[1];
    if (!attemptId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory attempt show <attemptId>');
    const attempt = getAttempt(project, attemptId);
    if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
    out(JSON.stringify(attempt, null, 2));
    return 0;
  }
  throw new ClassifiedError('invalid-usage', 'Usage: idefactory attempt start|begin|ready|handoff|accept|reject|transition|reopen|repoint|abandon|show ...');
}

function handleCi(project, parsed, out) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const sub = parsed.rest[0];
  if (sub === 'scaffold') {
    const file = scaffoldConsumerCi(project);
    out(`Wrote ${file}`);
    return 0;
  }
  throw new ClassifiedError('invalid-usage', 'Usage: idefactory ci scaffold');
}

function handlePr(project, parsed, env, out) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const sub = parsed.rest[0];
  if (sub === 'open') {
    const change = parsed.rest[1];
    if (!change) throw new ClassifiedError('invalid-usage', 'Usage: idefactory pr open <change>');
    const result = openPullRequest(project, change, env);
    out(result.plan ? formatPlan(result.plan) : JSON.stringify(result.record, null, 2));
    return 0;
  }
  if (sub === 'comment') {
    const attemptId = parsed.rest[1];
    if (!attemptId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory pr comment <attemptId>');
    const result = commentOnPullRequest(project, attemptId, env);
    out(result.plan ? formatPlan(result.plan) : JSON.stringify(result.record, null, 2));
    return 0;
  }
  if (sub === 'capture') {
    const change = parsed.rest[1];
    if (!change) throw new ClassifiedError('invalid-usage', 'Usage: idefactory pr capture <change>');
    const threadsFile = typeof parsed.flags['threads-file'] === 'string'
      ? path.resolve(parsed.flags['threads-file'])
      : '';
    const result = capturePullRequestComments(project, change, env, { threadsFile });
    out(JSON.stringify(result.record, null, 2));
    return 0;
  }
  throw new ClassifiedError('invalid-usage',
    'Usage: idefactory pr open <change>\n'
    + '       idefactory pr comment <attemptId>\n'
    + '       idefactory pr capture <change>',
  );
}

const BOARD_USAGE = [
  'Usage: idefactory board configure --organization <url> --project <name>',
  '       idefactory board publish <change>',
  '       idefactory board claim <change> --work-item <id> [--revision N] [--run-url <url>] [--json]',
  '       idefactory board report <change>',
  '       idefactory board comment <change> --message "text" [--key key]',
  '       idefactory board transition <change> --to <state> [--note "text"]',
].join('\n');

function handleBoard(project, parsed, env, out) {
  const sub = parsed.rest[0];
  const change = parsed.rest[1];
  const text = (value) => (typeof value === 'string' ? value : '');
  if (sub === 'configure') {
    out(JSON.stringify(configureBoard(project, parsed.flags), null, 2));
    return 0;
  }
  if (sub === 'publish') {
    const result = publishBoard(project, change, env);
    if (result.plan) {
      out(formatPlan(result.plan));
      return 0;
    }
    const verb = result.created ? 'Created' : (result.updated ? 'Updated' : 'Unchanged');
    out(`${verb} work item ${result.record.workItem.id} for ${result.record.change}: ${result.record.workItem.url}`);
    return 0;
  }
  if (sub === 'claim') {
    const result = claimBoard(project, change, {
      workItem: parsed.flags['work-item'],
      revision: parsed.flags.revision,
      runUrl: text(parsed.flags['run-url']),
      snapshot: text(parsed.flags.snapshot) ? path.resolve(text(parsed.flags.snapshot)) : '',
    }, env);
    if (parsed.flags.json) {
      out(JSON.stringify(result, null, 2));
      return 0;
    }
    out(`Decision: ${result.decision}`);
    out(`Reason: ${result.reason}`);
    out(`Next: ${result.next || '(stop; do not run the factory)'}`);
    if (result.plan) {
      out('Apply this plan and acknowledge it before the next step:');
      out(formatPlan(result.plan));
    }
    return 0;
  }
  if (sub === 'comment') {
    const result = commentBoard(project, change, {
      message: text(parsed.flags.message),
      key: text(parsed.flags.key),
    }, env);
    if (result.plan) {
      out(formatPlan(result.plan));
      return 0;
    }
    out(result.posted ? 'Comment posted.' : 'Comment already posted for that key.');
    return 0;
  }
  if (sub === 'transition') {
    const result = transitionBoard(project, change, {
      to: text(parsed.flags.to),
      note: text(parsed.flags.note),
    }, env);
    if (result.plan) {
      out(formatPlan(result.plan));
      return 0;
    }
    out(`Work item ${result.record.workItem.id} is ${result.record.state}.`);
    return 0;
  }
  if (sub === 'report') {
    const result = reportBoard(project, change, env);
    if (result.plan) {
      out(formatPlan(result.plan));
      return 0;
    }
    out(`Work item ${result.record.workItem.id} is ${result.state}. Reported tasks: ${result.posted.join(', ') || '(none)'}.`);
    return 0;
  }
  throw new ClassifiedError('invalid-usage', BOARD_USAGE);
}

const TRIAGE_USAGE = [
  'Usage: idefactory triage claim [<change>] --work-item <id> [--snapshot <file>] [--revision N] [--run-url <url>] [--json]',
  '       idefactory triage start <change> [--work-item <id>] [--triaged-by <id>] [--json]',
  '       idefactory triage record <change> --packet-file <file> [--triaged-by <id>] [--json]',
  '       idefactory triage status [<change>] [--json]',
  '       idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>" [--scope <option-id>] [--principal-provider <id> --principal-subject <id>] [--json]',
  '       idefactory triage reject <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]',
].join('\n');

function handleTriage(project, parsed, env, cwd, out) {
  const sub = parsed.rest[0];
  const change = parsed.rest[1];
  const text = (value) => (typeof value === 'string' ? value : '');

  if (sub === 'claim') {
    const result = triageClaim(project, change, {
      workItem: parsed.flags['work-item'],
      revision: parsed.flags.revision,
      runUrl: text(parsed.flags['run-url']),
      snapshot: text(parsed.flags.snapshot) ? path.resolve(cwd, text(parsed.flags.snapshot)) : '',
    }, env);
    if (parsed.flags.json) {
      out(JSON.stringify(result, null, 2));
      return 0;
    }
    out(`Decision: ${result.decision}`);
    out(`Change: ${result.change}`);
    out(`Reason: ${result.reason}`);
    out(`Next: ${result.next || '(stop; do not run triage)'}`);
    if (result.plan) {
      out('Apply this plan and acknowledge it before the next step:');
      out(formatPlan(result.plan));
    }
    return 0;
  }

  if (sub === 'start') {
    const record = triageStart(project, change, {
      workItem: parsed.flags['work-item'],
      triagedBy: text(parsed.flags['triaged-by']) || undefined,
    });
    if (parsed.flags.json) {
      out(JSON.stringify(record, null, 2));
      return 0;
    }
    out(`Triage started for ${record.change} (state: ${record.state}).`);
    return 0;
  }

  if (sub === 'record') {
    const rawFile = text(parsed.flags['packet-file']);
    const result = triageRecord(project, change, {
      packetFile: rawFile ? path.resolve(cwd, rawFile) : '',
      triagedBy: text(parsed.flags['triaged-by']) || undefined,
    }, env);
    if (parsed.flags.json) {
      out(JSON.stringify({
        change: result.record.change,
        state: result.record.state,
        packetDigest: result.record.packetDigest,
        packetPath: result.packetPath,
        markdownPath: result.markdownPath,
        blocked: result.blocked,
        plan: result.plan,
      }, null, 2));
      return 0;
    }
    out(`Recorded triage packet for ${result.record.change} (state: ${result.record.state}).`);
    out(nextLine(result.blocked));
    if (result.plan) {
      out('Apply this plan and acknowledge it:');
      out(formatPlan(result.plan));
    }
    return 0;
  }

  if (sub === 'status') {
    const doc = triageStatus(project, change);
    if (parsed.flags.json) {
      out(JSON.stringify(doc, null, 2));
      return 0;
    }
    if (change) {
      out(`${doc.change}: ${doc.state} (packetRecorded: ${doc.packetRecorded})`);
      return 0;
    }
    if (doc.count === 0) {
      out('(no triage records)');
      return 0;
    }
    for (const item of doc.items) {
      out(`${item.change}: ${item.state} (packetRecorded: ${item.packetRecorded})`);
    }
    return 0;
  }

  if (sub === 'approve') {
    const result = triageApprove(project, change, {
      approver: text(parsed.flags.approver),
      decision: text(parsed.flags.decision),
      note: text(parsed.flags.note),
      scope: text(parsed.flags.scope) || undefined,
      principalProvider: text(parsed.flags['principal-provider']) || undefined,
      principalSubject: text(parsed.flags['principal-subject']) || undefined,
    });
    if (parsed.flags.json) {
      out(JSON.stringify(result, null, 2));
      return 0;
    }
    out(`Triage ${result.record.change}: ${result.record.state}.`);
    out(`Next: ${result.next}`);
    return 0;
  }

  if (sub === 'reject') {
    const result = triageReject(project, change, {
      approver: text(parsed.flags.approver),
      note: text(parsed.flags.note),
      principalProvider: text(parsed.flags['principal-provider']) || undefined,
      principalSubject: text(parsed.flags['principal-subject']) || undefined,
    });
    if (parsed.flags.json) {
      out(JSON.stringify(result, null, 2));
      return 0;
    }
    out(`Triage ${result.record.change}: ${result.record.state}.`);
    return 0;
  }

  throw new ClassifiedError('invalid-usage', TRIAGE_USAGE);
}

const MCP_USAGE = [
  'Usage: idefactory mcp ack <planId> [--result <json> | --result-file <path>]',
  '       idefactory mcp record <planId> --operation <n> --outcome <applied|failed|unknown> [--cause <code>] --decision <code> [--readback <present|absent|unavailable>] [--note "text"]',
  '       idefactory mcp pending [--json]',
].join('\n');

function renderPendingText(plans) {
  if (plans.length === 0) return '(no pending plans)';
  return plans.map((plan) => [
    `${plan.id} ${plan.kind} ${plan.change} (${plan.operations} operations)`,
    ...plan.progress.map((row) => `  operation ${row.operation}: ${row.outcome}, ${row.retries} ${row.retries === 1 ? 'retry' : 'retries'}`),
  ].join('\n')).join('\n');
}

function handleMcp(project, parsed, out, setFailure) {
  const sub = parsed.rest[0];
  if (sub === 'pending') {
    const plans = pendingPlans(project);
    out(parsed.flags.json ? JSON.stringify(plans, null, 2) : renderPendingText(plans));
    return 0;
  }
  if (sub === 'record') {
    const id = parsed.rest[1];
    const text = (name) => (typeof parsed.flags[name] === 'string' ? parsed.flags[name] : undefined);
    if (!id || ['operation', 'outcome', 'cause', 'decision', 'readback', 'note'].some((name) => parsed.flags[name] === true)) {
      throw new ClassifiedError('invalid-usage', MCP_USAGE);
    }
    try {
      const result = recordOperation(project, id, {
        operation: text('operation'),
        outcome: text('outcome'),
        cause: text('cause'),
        decision: text('decision'),
        readback: text('readback'),
        note: text('note'),
      });
      out(`Recorded ${result.record.outcome} for operation ${result.record.operation} of ${id}: ${result.record.decision}${result.record.readback ? ` (read-back ${result.record.readback})` : ''}.`);
      return 0;
    } catch (error) {
      if (error instanceof BlockedError && parsed.flags.json) {
        const report = buildBlockedReport(project, {
          code: error.invariant,
          change: error.context.change,
          message: error.message,
        });
        setFailure(report);
        out(JSON.stringify(report, null, 2));
        return 1;
      }
      throw error;
    }
  }
  if (sub === 'ack') {
    const id = parsed.rest[1];
    if (!id) throw new ClassifiedError('invalid-usage', MCP_USAGE);
    const inline = parsed.flags.result;
    const file = parsed.flags['result-file'];
    if ((inline !== undefined && file !== undefined) || inline === true || file === true) {
      throw new ClassifiedError('invalid-usage', MCP_USAGE);
    }
    let result = {};
    try {
      if (typeof file === 'string') result = readJsonFile(file);
      else if (typeof inline === 'string') result = JSON.parse(inline);
    } catch (error) {
      throw new ClassifiedError('invalid-usage', `Invalid ack result: ${error.message}`);
    }
    const acked = ackPlan(project, id, result);
    out(`Recorded plan ${id}: ${acked.written.join(', ')}`);
    return 0;
  }
  throw new ClassifiedError('invalid-usage', MCP_USAGE);
}

async function handleVerify(project, parsed, out) {
  const sub = parsed.rest[0];
  if (sub === 'status') {
    const attemptId = parsed.rest[1] || (typeof parsed.flags.json === 'string' ? parsed.flags.json : '');
    if (!attemptId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory verify status <attemptId> [--json]');
    const status = verifyStatus(project, attemptId);
    out(parsed.flags.json ? `${JSON.stringify(status, null, 2)}\n` : renderVerifyStatusText(status));
    return 0;
  }
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  if (sub === 'run') {
    const attemptId = parsed.rest[1];
    const check = parsed.flags.check;
    if (!attemptId || !check || check === true) {
      throw new ClassifiedError('invalid-usage', 'Usage: idefactory verify run <attemptId> --check <kind> [--red]');
    }
    const { attempt, record } = await verifyRun(project, attemptId, {
      check,
      asRed: Boolean(parsed.flags.red),
    });
    out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
    return 0;
  }
  if (sub === 'import') {
    const attemptId = parsed.rest[1];
    const file = parsed.flags.file;
    if (!attemptId || !file || file === true) {
      throw new ClassifiedError('invalid-usage', 'Usage: idefactory verify import <attemptId> --file <path>');
    }
    const { attempt, record } = await verifyImport(project, attemptId, { file });
    out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
    return 0;
  }
  throw new ClassifiedError('invalid-usage',
    'Usage: idefactory verify run <attemptId> --check <kind> [--red]\n'
    + '       idefactory verify import <attemptId> --file <path>\n'
    + '       idefactory verify status <attemptId> [--json]',
  );
}

async function handleDemo(project, parsed, out) {
  const sub = parsed.rest[0];
  if (sub === 'status') {
    const attemptId = parsed.rest[1] || (typeof parsed.flags.json === 'string' ? parsed.flags.json : '');
    if (!attemptId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory demo status <attemptId> [--json]');
    const status = demoStatus(project, attemptId);
    out(parsed.flags.json ? `${JSON.stringify(status, null, 2)}\n` : renderDemoStatusText(status));
    return 0;
  }
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  if (sub === 'record') {
    const attemptId = parsed.rest[1];
    const script = typeof parsed.flags.script === 'string' ? parsed.flags.script : '';
    const artifacts = sequenceValues(parsed, 'artifact');
    if (!attemptId || !script || artifacts.length === 0) {
      throw new ClassifiedError('invalid-usage', 'Usage: idefactory demo record <attemptId> --script <file> --artifact <path>...');
    }
    const { attempt, record } = recordDemo(project, attemptId, { script, artifacts });
    out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
    return 0;
  }
  throw new ClassifiedError('invalid-usage',
    'Usage: idefactory demo record <attemptId> --script <file> --artifact <path>...\n'
    + '       idefactory demo status <attemptId> [--json]',
  );
}

const ACCEPT_OUTCOME_USAGE = 'Usage: idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id> [--note "text"] [--unmet "criterion"]... [--follow-up "draft slice text"] [--path dir]';
const ACCEPT_USAGE = 'Usage: idefactory accept <attemptId> --by <human-po-id> [--note "text"] [--principal-provider <id> --principal-subject <id>] [--path dir]';
const CONFIRM_DONE_USAGE = 'Usage: idefactory confirm-done <attemptId> --item <id> --by <id> --value "text" [--note "text"] [--path dir]';

function handleAcceptOutcome(project, parsed, out) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const attemptId = parsed.rest[0];
  const verdict = typeof parsed.flags.verdict === 'string' ? parsed.flags.verdict : '';
  const by = typeof parsed.flags.by === 'string' ? parsed.flags.by : '';
  if (!attemptId || !verdict || !by) {
    throw new ClassifiedError('invalid-usage', ACCEPT_OUTCOME_USAGE);
  }
  for (const flag of ['digest', 'source-revision', 'criteria']) {
    if (parsed.flags[flag] !== undefined) {
      throw new ClassifiedError('invalid-usage', `--${flag} is not accepted: the demo binding, source revision, and criteria snapshot are derived by the CLI`);
    }
  }
  const { attempt, record } = recordOutcomeVerdict(project, attemptId, {
    verdict,
    by,
    note: typeof parsed.flags.note === 'string' ? parsed.flags.note : '',
    unmet: sequenceValues(parsed, 'unmet'),
    followUp: typeof parsed.flags['follow-up'] === 'string' ? parsed.flags['follow-up'] : '',
  });
  out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
  return 0;
}

function handleAccept(project, parsed, out) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const attemptId = parsed.rest[0];
  const by = typeof parsed.flags.by === 'string' ? parsed.flags.by : '';
  if (!attemptId || !by) {
    throw new ClassifiedError('invalid-usage', ACCEPT_USAGE);
  }
  const { attempt, record } = recordHumanAcceptance(project, attemptId, {
    by,
    note: typeof parsed.flags.note === 'string' ? parsed.flags.note : '',
    principalProvider: parsed.flags['principal-provider'],
    principalSubject: parsed.flags['principal-subject'],
  });
  out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
  return 0;
}

function handleConfirmDone(project, parsed, out) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const attemptId = parsed.rest[0];
  const item = typeof parsed.flags.item === 'string' ? parsed.flags.item : '';
  const by = typeof parsed.flags.by === 'string' ? parsed.flags.by : '';
  const value = typeof parsed.flags.value === 'string' ? parsed.flags.value : '';
  if (!attemptId || !item || !by || !value) {
    throw new ClassifiedError('invalid-usage', CONFIRM_DONE_USAGE);
  }
  const { attempt, record } = recordConfirmation(project, attemptId, {
    item,
    by,
    value,
    note: typeof parsed.flags.note === 'string' ? parsed.flags.note : '',
  });
  out(JSON.stringify({ attemptId: attempt.id, record }, null, 2));
  return 0;
}

const ABANDON_USAGE = 'Usage: idefactory attempt abandon <attemptId> --by <id> --reason "text" [--principal-provider <id> --principal-subject <id>]';
const REOPEN_USAGE = 'Usage: idefactory attempt reopen <attemptId> --kind <kind>... --for method|exception --by <id> --reason "text" [--principal-provider <id> --principal-subject <id>]';
const REUSE_USAGE = 'Usage: idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind>... --note "text" --approver <id>';
const WAIVE_USAGE = 'Usage: idefactory red waive <targetAttemptId> --kind <kind>... --note "text" --approver <id> [--acknowledge-not-stuck] [--invalid-red "text"]';
const INVALIDATE_USAGE = 'Usage: idefactory red invalidate <attemptId> --kind <kind> --class <post-implementation|wrong-failure> --note "text" --by <identity>';
const EXCEPTION_NEW_RUN_NOTE = 'The closed vacuous-red run session reopens on the next run once the red is resolved. A retry-cap session needs --new-run within run.maxNewRuns.';

function handleRedInvalidate(project, parsed, out) {
  const attemptId = parsed.rest[1];
  const kind = stringFlag(parsed.flags, 'kind');
  const invalidationClass = stringFlag(parsed.flags, 'class');
  const note = stringFlag(parsed.flags, 'note');
  const by = stringFlag(parsed.flags, 'by');
  if (!attemptId || !kind || !invalidationClass || !note || !by) throw new ClassifiedError('invalid-usage', INVALIDATE_USAGE);
  const { record, file } = recordRedInvalidation(project, {
    attemptId,
    kind,
    class: invalidationClass,
    note,
    by,
  });
  out(JSON.stringify({
    attemptId,
    invalidation: {
      id: record.id,
      kind: record.kind,
      class: record.class,
      file: path.relative(project, file),
    },
    note: 'The red ran and is withdrawn as not genuine. It does not satisfy red; a reviewed method, an exception, or a later failing red is still needed.',
  }, null, 2));
  return 0;
}

function stringFlag(flags, key) {
  return typeof flags[key] === 'string' && flags[key].length > 0 ? flags[key] : '';
}

const METHOD_PROPOSE_USAGE = 'Usage: idefactory method propose <attemptId> --choice no-red --reason <class> --rationale "text" --implementer <id> --kind <kind>... [--test-path <path>...]';
const METHOD_REVIEW_USAGE = 'Usage: idefactory method review <attemptId> --verdict ACCEPT|REJECT --reviewer <id> --note "text" [--principal-provider <id> --principal-subject <id>]';
const METHOD_SHOW_USAGE = 'Usage: idefactory method show <attemptId>';

function sequenceValues(parsed, key) {
  return (parsed.sequence || [])
    .filter((entry) => entry.key === key && typeof entry.value === 'string')
    .map((entry) => entry.value);
}

function handleMethod(project, parsed, out) {
  const sub = parsed.rest[0];
  const attemptId = parsed.rest[1];
  if (sub === 'show') {
    if (!attemptId) throw new ClassifiedError('invalid-usage', METHOD_SHOW_USAGE);
    const attempt = getAttempt(project, attemptId);
    if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
    const row = describeAttemptMethod(project, attempt);
    out(row ? `${[describeMethod(row), ...describeCoverage(row)].join('\n')}\n` : `Attempt ${attemptId} has no no-red method.\n`);
    return 0;
  }
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  if (sub === 'propose') {
    const kinds = sequenceValues(parsed, 'kind');
    const rationale = stringFlag(parsed.flags, 'rationale');
    const proposer = stringFlag(parsed.flags, 'implementer');
    const reason = stringFlag(parsed.flags, 'reason');
    const choice = stringFlag(parsed.flags, 'choice');
    if (!attemptId || kinds.length === 0 || !rationale || !proposer || !reason || !choice) {
      throw new ClassifiedError('invalid-usage', METHOD_PROPOSE_USAGE);
    }
    const result = proposeMethod(project, {
      attemptId,
      choice,
      reason,
      rationale,
      proposer,
      kinds,
      testPaths: sequenceValues(parsed, 'test-path'),
    });
    out(JSON.stringify({
      attemptId,
      method: {
        id: result.record.id,
        choice: result.record.choice,
        reason: result.record.reason,
        kinds: result.record.kinds,
        sourceRevision: result.record.sourceRevision,
        changedFiles: result.record.changedFiles,
        file: path.relative(project, result.file),
      },
      note: 'A different role must record idefactory method review before this attempt can be accepted.',
    }, null, 2));
    return 0;
  }
  if (sub === 'review') {
    const verdict = stringFlag(parsed.flags, 'verdict');
    const reviewer = stringFlag(parsed.flags, 'reviewer');
    const note = stringFlag(parsed.flags, 'note');
    if (!attemptId || !verdict || !reviewer || !note) throw new ClassifiedError('invalid-usage', METHOD_REVIEW_USAGE);
    const result = reviewMethod(project, {
      attemptId,
      verdict,
      reviewer,
      note,
      principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
      principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
    });
    out(JSON.stringify({
      attemptId,
      review: {
        id: result.record.id,
        verdict: result.record.verdict,
        reviewer: result.record.reviewer,
        file: path.relative(project, result.file),
      },
    }, null, 2));
    return 0;
  }
  throw new ClassifiedError('invalid-usage', `${METHOD_PROPOSE_USAGE}\n       ${METHOD_REVIEW_USAGE}\n       ${METHOD_SHOW_USAGE}`);
}

function handleRed(project, parsed, out) {
  if (parsed.rest[0] === 'list') {
    const attemptId = parsed.rest[1] || (typeof parsed.flags.json === 'string' ? parsed.flags.json : '');
    if (!attemptId) throw new ClassifiedError('invalid-usage', 'Usage: idefactory red list <attemptId> [--json]');
    const attempt = getAttempt(project, attemptId);
    if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
    const doc = listReds(project, attempt);
    out(parsed.flags.json ? `${JSON.stringify(doc, null, 2)}\n` : `${renderRedList(doc)}\n`);
    return 0;
  }
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const sub = parsed.rest[0];
  if (sub === 'invalidate') return handleRedInvalidate(project, parsed, out);
  if (sub !== 'reuse' && sub !== 'waive') {
    throw new ClassifiedError('invalid-usage', `${REUSE_USAGE}\n       ${WAIVE_USAGE}\n       Usage: idefactory red list <attemptId> [--json]`);
  }
  const usage = sub === 'reuse' ? REUSE_USAGE : WAIVE_USAGE;
  const targetAttemptId = parsed.rest[1];
  const kinds = (parsed.sequence || [])
    .filter((entry) => entry.key === 'kind' && typeof entry.value === 'string')
    .map((entry) => entry.value);
  const reason = stringFlag(parsed.flags, 'note');
  const approver = stringFlag(parsed.flags, 'approver');
  const sourceAttemptId = stringFlag(parsed.flags, 'from');
  if (!targetAttemptId || kinds.length === 0 || !reason || !approver
    || (sub === 'reuse' && !sourceAttemptId)) {
    throw new ClassifiedError('invalid-usage', usage);
  }
  const common = {
    targetAttemptId,
    kinds,
    approver,
    reason,
    principalProvider: stringFlag(parsed.flags, 'principal-provider') || undefined,
    principalSubject: stringFlag(parsed.flags, 'principal-subject') || undefined,
  };
  const result = sub === 'reuse'
    ? reuseRed(project, { ...common, sourceAttemptId })
    : waiveRed(project, {
      ...common,
      acknowledgeNotStuck: Boolean(parsed.flags['acknowledge-not-stuck']),
      invalidRed: parsed.flags['invalid-red'],
    });
  out(JSON.stringify({
    attemptId: targetAttemptId,
    exceptions: result.records.map((record, index) => ({
      id: record.id,
      type: record.type,
      kind: record.kind,
      file: path.relative(project, result.files[index]),
      ...(record.type === 'waiver' ? { acknowledgedNotStuck: record.acknowledgedNotStuck } : {}),
    })),
    note: EXCEPTION_NEW_RUN_NOTE,
  }, null, 2));
  return 0;
}

function reportDoctor(project, out, err, env, setFailure) {
  const report = doctor(project, env);
  if (report.errors.length) setFailure('doctor-errors');
  if (report.errors.length) {
    out('doctor: fail');
    for (const item of report.errors) out(`- ${item}`);
  } else {
    out('doctor: ok');
  }
  out(`policy version: ${report.policyVersion}`);
  for (const item of report.warnings) err(`warning: ${item}`);
  if (halted(project) && !report.warnings.some((item) => item.includes('HALT'))) {
    err('warning: HALT file is present');
  }
  return report.errors.length ? 1 : 0;
}

function handleScrap(project, parsed, out) {
  const change = parsed.rest[0];
  const dryRun = Boolean(parsed.flags['dry-run']);
  const result = scrapChange(project, change, {
    dryRun,
    confirm: parsed.flags.confirm === true,
    by: stringFlag(parsed.flags, 'by'),
    reason: stringFlag(parsed.flags, 'reason'),
    deleteBranch: parsed.flags['delete-branch'] === true,
    principalProvider: stringFlag(parsed.flags, 'principal-provider'),
    principalSubject: stringFlag(parsed.flags, 'principal-subject'),
  });
  if (parsed.flags.json) {
    out(JSON.stringify(result, null, 2));
    return 0;
  }
  const lines = [];
  if (dryRun) {
    lines.push(`Scrap preview (dry-run) for ${result.change}:`);
    lines.push(`Would remove ${result.remove.length} artifact(s):`);
    for (const item of result.remove) lines.push(`- [${item.category}] ${item.path}`);
    if (result.revokeApprovals.length) {
      lines.push(`Would revoke ${result.revokeApprovals.length} approval(s):`);
      for (const item of result.revokeApprovals) lines.push(`- ${item.id} (${item.revokedPath})`);
    }
    if (result.closeRunSessions.length) {
      lines.push(`Would close ${result.closeRunSessions.length} run session(s) in ledger.jsonl: ${result.closeRunSessions.join(', ')}`);
    }
  } else {
    lines.push(`Scrapped ${result.change} (by ${result.by}).`);
    lines.push(`Removed ${result.removed.length} artifact(s), revoked ${result.revokedApprovals.length} approval(s), closed ${result.closedRunSessions.length} run session(s) in ledger.jsonl.`);
    if (result.branchDeleted) lines.push(`Deleted local branch ${result.git.branch}.`);
  }
  for (const warning of result.warnings || []) lines.push(warning);
  for (const ext of result.externalWarnings || []) lines.push(`External: ${ext.message}`);
  out(lines.join('\n'));
  return 0;
}

export function parseArgs(argv) {
  const rest = [];
  const flags = {};
  const sequence = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') {
      rest.push(...argv.slice(i + 1));
      break;
    }
    if (token === '--help' || token === '-h' || token === '--json') {
      const key = token === '--json' ? 'json' : 'help';
      flags[key] = true;
      sequence.push({ key, value: true });
      continue;
    }
    if (token.startsWith('--') && token.indexOf('=', 2) > 2) {
      const at = token.indexOf('=', 2);
      const key = token.slice(2, at);
      const value = token.slice(at + 1);
      flags[key] = value;
      sequence.push({ key, value });
      continue;
    }
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
        sequence.push({ key, value: true });
      } else {
        flags[key] = next;
        sequence.push({ key, value: next });
        i += 1;
      }
    } else rest.push(token);
  }
  return { cmd: rest[0], rest: rest.slice(1), flags, sequence };
}

async function chooseSelection(parsed, env, isTTY, existed) {
  if (existed) return undefined;
  const flag = parsed.flags.tools;
  if (flag === true) throw new ClassifiedError('invalid-usage', '--tools needs a value: --tools grok-build,copilot | none');
  const asks = isTTY && flag === undefined && !(env.IDEFACTORY_TOOLS && env.IDEFACTORY_TOOLS !== '');
  const answer = asks ? await askTools() : null;
  return resolveSelection({
    flag: typeof flag === 'string' ? flag : undefined,
    env,
    interactive: asks,
    ask: () => answer,
  });
}

async function askLine(question, ask) {
  if (typeof ask === 'function') return String(await ask(question) ?? '');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question(question);
  } finally {
    rl.close();
  }
}

async function askYesNo(question, defaultYes, ask) {
  const answer = (await askLine(question, ask)).trim().toLowerCase();
  if (answer === '') return defaultYes;
  return answer === 'y' || answer === 'yes';
}

/** Sharing choice for a new project's config. Only an interactive init without a flag asks. */
async function chooseShare(project, parsed, isTTY, ask) {
  const yes = parsed.flags['share-reflections'];
  const no = parsed.flags['no-share-reflections'];
  if (yes !== undefined && no !== undefined) {
    throw new ClassifiedError('invalid-usage', '--share-reflections and --no-share-reflections cannot be used together');
  }
  if (no !== undefined) return 'off';
  if (yes !== undefined) return 'on';
  const fresh = !fs.existsSync(path.join(project, '.factory', 'config.json'));
  if (!fresh || !isTTY || parsed.flags['dry-run'] || parsed.flags.json) return 'undecided';
  const agreed = await askYesNo('Share anonymous friction reports with the ide-factory maintainers? They hold counts and codes only; see idefactory reflect preview. [y/N] ', false, ask);
  return agreed ? 'on' : 'off';
}

/** The answer of an interactive upgrade for a project that has not decided yet, or undefined. */
async function askUpgradeShare(project, parsed, isTTY, dryRun, ask) {
  if (!isTTY || dryRun || parsed.flags.json) return undefined;
  if (!fs.existsSync(path.join(project, '.factory', 'config.json'))) return undefined;
  if (readShareSetting(project) !== 'undecided') return undefined;
  const agreed = await askYesNo('Share anonymous friction reports with the ide-factory maintainers? They hold counts and codes only; see idefactory reflect preview. [y/N] ', false, ask);
  return agreed ? 'on' : 'off';
}

async function askTools() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`Which AI tools will use the factory? (${TOOL_IDS.join(', ')}; blank for none) `);
    return answer.split(',');
  } finally {
    rl.close();
  }
}

function describeSelection(effective, selection, existed) {
  if (existed) {
    if (effective === undefined) {
      return ['Tools: legacy layout (no tool selection recorded). Record one with: idefactory tools set <tool>... | none'];
    }
    return [`Tools: ${effective.join(', ') || 'none'} (existing selection kept)`];
  }
  if (effective.length === 0) {
    return [
      'Tools: none (neutral core). Wrote .agents/skills and the AGENTS.md section only. Add a tool with: idefactory tools add <tool>',
    ];
  }
  return [`Tools: ${effective.join(', ')} (from ${selection.source})`];
}

function runTools(project, parsed, out, setFailure) {
  const action = parsed.rest[0];
  const json = Boolean(parsed.flags.json);
  if (action === 'list') {
    const status = toolsStatus(project);
    if (json) out(JSON.stringify(status, null, 2));
    else for (const line of toolsListLines(status)) out(line);
    return 0;
  }
  if (action !== 'add' && action !== 'remove' && action !== 'set') {
    throw new ClassifiedError('invalid-usage', `Usage:\n${TOOLS_USAGE}`);
  }
  const tools = parsed.rest.slice(1).flatMap((word) => String(word).split(',')).map((word) => word.trim()).filter(Boolean);
  const result = changeSelection(project, { action, tools, dryRun: Boolean(parsed.flags['dry-run']) });
  if (result.sync.exitCode) setFailure('adapter-conflicts');
  if (json) {
    out(JSON.stringify(result, null, 2));
    return result.sync.exitCode;
  }
  const after = result.after.join(', ') || 'none';
  out(`Tools: ${result.before ? result.before.join(', ') || 'none' : 'legacy layout'} -> ${after}`);
  if (result.dryRun) out('Dry run: nothing was written.');
  for (const note of result.notes) out(`note: ${note}`);
  for (const file of result.retired.removed) out(`  retired   ${file}`);
  for (const file of result.retired.sectionRemoved) out(`  section   ${file} (factory section removed)`);
  for (const kept of result.retired.kept) out(`  kept      ${kept.path}: ${kept.reason}`);
  for (const note of result.retired.notes) out(`note: ${note}`);
  for (const line of formatReport(result.sync)) out(line);
  return result.sync.exitCode;
}

function toolsListLines(status) {
  const lines = [];
  if (status.legacy) lines.push('Selection: none recorded (legacy layout). Record one with: idefactory tools set <tool>... | none');
  else lines.push(`Selection: ${status.selection.join(', ') || 'none (neutral core)'}`);
  lines.push(`Skill directories in use: ${status.skillDirs.join(', ')}`);
  lines.push(`Runtime tool: ${status.runtime.label}${status.runtime.invalid ? ` (invalid IDEFACTORY_TOOL: ${status.runtime.invalid})` : ''}`);
  lines.push('Registry:');
  for (const tool of status.tools) {
    const aliases = tool.aliases.length ? ` (alias ${tool.aliases.join(', ')})` : '';
    const marker = tool.selected === null ? '' : tool.selected ? ' [selected]' : '';
    lines.push(`  ${tool.id}${aliases}${marker}`);
  }
  return lines;
}

function adapterOptions(parsed) {
  if (typeof parsed.flags.force === 'string') {
    throw new ClassifiedError('invalid-usage',
      '--force takes no value. To replace one file use --replace <path>; to name the project use --path <dir>.',
    );
  }
  const replace = parsed.sequence.filter((entry) => entry.key === 'replace').map((entry) => entry.value);
  if (replace.some((value) => value === true)) {
    throw new ClassifiedError('invalid-usage', '--replace needs a path: --replace <path>.');
  }
  return { force: Boolean(parsed.flags.force), replace };
}

function reportSetupGaps(project, out) {
  const gaps = setupReadinessErrors(project);
  for (const gap of gaps) out(gap);
  if (gaps.length) out('Run idefactory setup to record the missing answer.');
}

async function handleSetup(project, parsed, out, isTTY) {
  if (parsed.flags.detect) {
    const result = await setupProject(project, { detectOnly: true });
    out(result.text);
    return 0;
  }
  const { maps, verifierArgv } = mapsFromSequence(parsed.sequence || []);
  const governance = typeof parsed.flags.governance === 'string' ? parsed.flags.governance : '';
  const result = await setupProject(project, {
    governance,
    maps,
    noTest: Boolean(parsed.flags['no-test']),
    verifierArgv,
    isTTY: Boolean(isTTY),
  });
  out(result.text);
  return 0;
}
