import { actionHelpLines, actionIds, AUTHORIZATION_REASONS } from './approval-actions.mjs';
import { ACTORS, RETRY_CLASSES } from './blocked-error.mjs';
import { AUTHORITY, actorFor, gateLabel } from './authority.mjs';
import { BLOCKED_TABLE } from './blocked-states.mjs';
import { IDENTITY_FORMAT_TEXT } from './identity.mjs';
import {
  CHECKS_ADD_USAGE,
  LOCKOUT_CREATE_ALIAS_USAGE,
  LOCKOUT_CREATE_USAGE,
  LOCKOUT_RESOLVE_USAGE,
} from './usage-lines.mjs';
import { ATTEMPT_STATES, SUPPLIED_EVIDENCE_TYPES, TRANSITIONS } from './attempt.mjs';
import { FINDING_FIELDS, FINDING_SEVERITIES, MAX_FINDINGS } from './findings.mjs';

export const HELP_SCHEMA_VERSION = 1;

const WRITES = 'writes';
const READ_ONLY = 'read-only';

const PATH_FLAG = {
  name: 'path',
  value: '<dir>',
  required: false,
  description: 'Project directory. Defaults to the current directory.',
};
const JSON_FLAG = (description) => ({ name: 'json', value: null, required: false, description });
const PATH_ARG = (description) => ({ name: 'path', required: false, description });
const ATTEMPT_ARG = { name: 'attemptId', required: true, description: 'Attempt id printed by attempt start.' };
const CHANGE_ARG = { name: 'change', required: true, description: 'OpenSpec change name.' };
const KIND_FLAG = {
  name: 'kind',
  value: '<kind>',
  required: true,
  repeatable: true,
  description: 'Test kind to cover. Repeat the flag for more than one kind.',
};
const NOTE_FLAG = {
  name: 'note',
  value: '"text"',
  required: true,
  description: 'Reason recorded with the decision.',
};
const APPROVER_FLAG = {
  name: 'approver',
  value: '<id>',
  required: true,
  description: 'Id of the identity that authorizes the exception. It must not be the implementer\'s.',
};
const PRINCIPAL_FLAGS = [
  {
    name: 'principal-provider',
    value: '<id>',
    required: false,
    description: 'Principal verifier provider. Give it together with --principal-subject.',
  },
  {
    name: 'principal-subject',
    value: '<id>',
    required: false,
    description: 'Principal verifier subject. Give it together with --principal-provider.',
  },
];

function leaf(path, summary, usage, fields = {}) {
  return {
    path,
    summary,
    usage,
    effects: WRITES,
    arguments: [],
    flags: [],
    examples: [],
    ...fields,
  };
}

function group(path, summary, usage, fields = {}) {
  return leaf(path, summary, usage, { effects: null, ...fields });
}

export const COMMANDS = [
  leaf(['help'], 'Print help for the CLI or for one command.', 'idefactory help [command...] [--json]', {
    effects: READ_ONLY,
    arguments: [{
      name: 'command',
      required: false,
      description: 'Command words, such as "attempt transition". Omit to print the full usage list.',
    }],
    flags: [JSON_FLAG('Print structured help. With no command, list every command.')],
    examples: [
      'idefactory help',
      'idefactory help attempt transition',
      'idefactory help verify run --json',
      'idefactory verify run --help',
    ],
  }),
  leaf(
    ['init'],
    'Install .factory/ team state and the IDE adapters.',
    'idefactory init [path] [--force-roster] [--with-openspec] [--dry-run] [--json] [--replace <path>] [--force]',
    {
      arguments: [PATH_ARG('Project directory to install into. Defaults to the current directory.')],
      flags: [
        {
          name: 'tools',
          value: '<list>',
          required: false,
          description: 'Comma-separated tools that will use the factory: grok-build, copilot, claude, cline, or none. Defaults to the detected host tool, else none. Only a new project records it; an existing project keeps its selection.',
        },
        { name: 'force-roster', value: null, required: false, description: 'Rewrite the roster and role charters from the templates even when they exist.' },
        { name: 'with-openspec', value: null, required: false, description: 'Also set up OpenSpec in the project.' },
        { name: 'dry-run', value: null, required: false, description: 'Report what would change and write nothing.' },
        JSON_FLAG('Print the adapter sync report as JSON.'),
        { name: 'replace', value: '<path>', required: false, repeatable: true, description: 'Replace this generated file with the new rendering. The old file is saved under backups.' },
        { name: 'force', value: null, required: false, description: 'Replace every preserved generated file, with backups. Takes no value.' },
        { name: 'share-reflections', value: null, required: false, description: 'Record reflection.share on for a new project without asking.' },
        { name: 'no-share-reflections', value: null, required: false, description: 'Record reflection.share off for a new project without asking.' },
      ],
      examples: ['idefactory init', 'idefactory init --tools grok-build,copilot', 'idefactory init --dry-run', 'idefactory init --no-share-reflections'],
      notes: [
        'A new project records reflection.share undecided unless --share-reflections or --no-share-reflections is given. An interactive init asks once with no as the default; a non-interactive init leaves sharing undecided. Init prints what is shared, that issues are posted under the GitHub account of whoever runs reflect submit, a sample body, and idefactory reflect share on|off.',
        'An existing .factory/config.json is left byte for byte as it is, and the two share flags do not change it.',
        'Init scaffolds missing .factory/product/ templates (vision.md, personas.md, glossary.md, constraints.md, codebase-map.md) marked unfilled without overwriting existing files. Use /factory-product-draft in the IDE session to draft unfilled files from the repo and human-provided material.',
      ],
    },
  ),
  group(
    ['tools'],
    'List or change the tools the factory writes adapters for.',
    'idefactory tools list | add <tool>... | remove <tool>... | set <tool>... | none [--dry-run] [--json] [--path dir]',
  ),
  leaf(
    ['tools', 'list'],
    'Show the recorded selection, the skill directories in use, and the registry. Read-only.',
    'idefactory tools list [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [JSON_FLAG('Print the status as JSON.'), PATH_FLAG],
      examples: ['idefactory tools list', 'idefactory tools list --json'],
    },
  ),
  leaf(
    ['tools', 'add'],
    'Add tools to the selection and write their files. Skill directories shared with a kept tool stay.',
    'idefactory tools add <tool>... [--dry-run] [--json] [--path dir]',
    {
      arguments: [{ name: 'tool', required: true, description: 'Tool id or alias (cursor is grok-build).' }],
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Report what would change and write nothing.' },
        JSON_FLAG('Print the change as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory tools add copilot', 'idefactory tools add grok-build copilot --dry-run'],
    },
  ),
  leaf(
    ['tools', 'remove'],
    'Remove tools from the selection and retire their generated files that are unmodified.',
    'idefactory tools remove <tool>... [--dry-run] [--json] [--path dir]',
    {
      arguments: [{ name: 'tool', required: true, description: 'Tool id or alias.' }],
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Report what would change and write nothing.' },
        JSON_FLAG('Print the change as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory tools remove copilot --dry-run'],
      notes: ['An edited or pinned file is kept and reported. Factory sections are removed only when unmodified.'],
    },
  ),
  leaf(
    ['tools', 'set'],
    'Replace the selection with exactly these tools. Use none for the neutral core.',
    'idefactory tools set <tool>... | none [--dry-run] [--json] [--path dir]',
    {
      arguments: [{ name: 'tool', required: true, description: 'Tool ids or aliases, or none.' }],
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Report what would change and write nothing.' },
        JSON_FLAG('Print the change as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory tools set grok-build claude', 'idefactory tools set none'],
    },
  ),
  leaf(
    ['upgrade'],
    'Refresh unmodified generated adapters, keep your edits, and report conflicts.',
    'idefactory upgrade [path] [--dry-run] [--json] [--replace <path>] [--force]',
    {
      arguments: [PATH_ARG('Project directory to upgrade. Defaults to the current directory.')],
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Report what would change and write nothing.' },
        JSON_FLAG('Print the adapter sync report as JSON.'),
        { name: 'replace', value: '<path>', required: false, repeatable: true, description: 'Replace this generated file with the new rendering. The old file is saved under backups.' },
        { name: 'force', value: null, required: false, description: 'Replace every preserved generated file, with backups. Takes no value.' },
        { name: 'state', value: 'local', required: false, description: 'Move run state out of the worktree into the git common directory, instead of refreshing adapters. Prints the plan first, copies byte for byte, stages the removal of tracked files, and commits nothing. Needs a git worktree.' },
        { name: 'plan-migrations', value: null, required: false, description: 'List the team-state additions a legacy project is missing (role files, product files, tiers.json, absent config keys) and write nothing.' },
        { name: 'apply-migrations', value: null, required: false, description: 'Run the normal upgrade, then create only the absent migration additions and record them in the ledger. Never edits an existing file.' },
      ],
      examples: ['idefactory upgrade --dry-run', 'idefactory upgrade --plan-migrations', 'idefactory upgrade --apply-migrations', 'idefactory upgrade --replace .cursor/skills/factory-build/SKILL.md', 'idefactory upgrade --state local --dry-run'],
      notes: [
        'Exits 3 when a file is preserved or malformed.',
        '.factory/governance.md is generated like the other files. An edited copy is never overwritten: when the shipped governance has changed, it is reported as preserved and the run exits 3. Replace it with --replace .factory/governance.md, which keeps a backup, or pin it with idefactory adapters pin.',
        'Upgrade prints a notice naming reflection.share and its current value. When the setting is absent, a non-interactive upgrade leaves the project undecided and an interactive upgrade asks once and records the answer. A recorded on or off is preserved and never asked again.',
        'Upgrade also scaffolds any missing .factory/product/ templates without overwriting existing files (and writes nothing on --dry-run). Use /factory-product-draft in the IDE session to draft unfilled files.',
        'Upgrade preserves existing .factory/team.md, .factory/routing.md, and .factory/agents/ files and emits a warning when roster files differ from templates or are missing new roles, encouraging `idefactory init --force-roster`.',
        '--plan-migrations writes nothing. --apply-migrations creates only absent files and absent JSON keys (reflection.share only as undecided), records them in the ledger, and writes nothing on a second run. Migrations never rewrite team.md, routing.md, or an existing charter: a deliberate roster rewrite is `idefactory init --force-roster`.',
        'A legacy project with no recorded tool selection keeps its layout under migrations. Record one with: idefactory tools set <tool>... | none',
      ],
    },
  ),
  group(
    ['adapters'],
    'Pin or unpin generated adapter files.',
    'idefactory adapters pin <path>... | unpin <path>... [--path dir]',
  ),
  leaf(
    ['adapters', 'pin'],
    'Keep a generated file as it is on every upgrade.',
    'idefactory adapters pin <path>... [--path dir]',
    {
      arguments: [{ name: 'path', required: true, repeatable: true, description: 'Generated file to pin, relative to the project.' }],
      flags: [PATH_FLAG],
      examples: ['idefactory adapters pin .cursor/rules/factory.mdc'],
    },
  ),
  leaf(
    ['adapters', 'unpin'],
    'Let upgrade refresh a pinned generated file again.',
    'idefactory adapters unpin <path>... [--path dir]',
    {
      arguments: [{ name: 'path', required: true, repeatable: true, description: 'Generated file to unpin, relative to the project.' }],
      flags: [PATH_FLAG],
      examples: ['idefactory adapters unpin .cursor/rules/factory.mdc'],
    },
  ),
  leaf(['doctor'], 'Fail if required team state or adapter files are missing.', 'idefactory doctor [path]', {
    effects: READ_ONLY,
    arguments: [PATH_ARG('Project directory. Defaults to the current directory.')],
    examples: ['idefactory doctor'],
    notes: [
      'Reports missing, unfilled, or pending .draft.md files under .factory/product/ as warnings, not errors. Use /factory-product-draft in the IDE session to draft unfilled files.',
    ],
  }),
  leaf(['status'], 'Show halt, the active change, the roster, and work queue counts.', 'idefactory status [--json] [path]', {
    effects: READ_ONLY,
    arguments: [PATH_ARG('Project directory. Defaults to the current directory.')],
    flags: [JSON_FLAG('Print the status document as JSON.')],
    examples: ['idefactory status', 'idefactory status --json'],
  }),
  group(['approvals'], 'List what is waiting on a person.', 'idefactory approvals pending [--notify] [--json] [--path dir]'),
  group(['work'], 'Manage parked work items in .factory/work/.', 'idefactory work <unpark> ...'),
  leaf(
    ['work', 'unpark'],
    'Unpark a work item parked on an ad-hoc human decision. Refuses to bypass active approvals, lockouts, or unsatisfied dependencies.',
    'idefactory work unpark <taskId> --reason "<decision>" [--change <name>] [--json] [--path dir]',
    {
      effects: WRITES,
      args: [{ name: 'taskId', required: true, description: 'Work item id to unpark.' }],
      flags: [
        { name: 'reason', value: '"decision"', required: true, description: 'Recorded human decision that unparks the item.' },
        { name: 'change', value: '<name>', required: false, description: 'OpenSpec change name (defaults to active change).' },
        JSON_FLAG('Print one JSON object confirming the unpark.'),
        PATH_FLAG,
      ],
      examples: ['idefactory work unpark 1.2 --reason "Use option B" --change demo'],
    },
  ),
  group(['watchdog'], 'Scan for stalled run sessions and record actions taken.', 'idefactory watchdog <scan|ack> ...'),
  leaf(
    ['watchdog', 'scan'],
    'Read-only scan that lists stalled run sessions with age, checkpoint, stop reason, and a recommended action (resume, restart-with-fresh-context, or escalate). Launches no model.',
    'idefactory watchdog scan [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [
        { name: 'json', value: null, required: false, description: 'Print one JSON object (schemaVersion 1).' },
        { name: 'path', value: '<dir>', required: false, description: 'Project directory (default current directory).' },
      ],
      examples: ['idefactory watchdog scan', 'idefactory watchdog scan --json'],
      notes: [
        'Stall threshold is watchdog.stallThresholdMinutes in .factory/config.json (default 30, valid range 5..1440).',
        'Exits 0 with an empty list when no session is stalled.',
      ],
    },
  ),
  leaf(
    ['watchdog', 'ack'],
    'Record the watchdog action taken for a stalled run session so subsequent scans omit it until a new stall occurs.',
    'idefactory watchdog ack <runId> --action <resume|restart-with-fresh-context|escalate> --actor <id> --reason "<why>" [--json] [--path dir]',
    {
      effects: WRITES,
      flags: [
        { name: 'action', value: '<action>', required: true, description: 'One of resume, restart-with-fresh-context, or escalate.' },
        { name: 'actor', value: '<id>', required: true, description: 'Identity of the agent or person acknowledging the stall.' },
        { name: 'reason', value: '<why>', required: true, description: 'Short reason recorded in the local ledger.' },
        { name: 'json', value: null, required: false, description: 'Print one JSON object.' },
        { name: 'path', value: '<dir>', required: false, description: 'Project directory (default current directory).' },
      ],
      examples: ['idefactory watchdog ack <runId> --action resume --actor watchdog-automation --reason "resumed paused session"'],
    },
  ),
  leaf(
    ['approvals', 'pending'],
    'List the stops that wait on a person and the approvals in force with their time left. With --notify, send one reminder per approval and hook.',
    'idefactory approvals pending [--notify] [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [
        { name: 'notify', value: null, required: false, description: 'Send one reminder, per hook that listens for reminder, for each approval within reminderWindowMinutes of its expiry. Without it nothing is sent and nothing is written.' },
        JSON_FLAG('Print one JSON document with schemaVersion, generatedAt, waiting, expiring, and, with --notify, notifications.'),
        PATH_FLAG,
      ],
      examples: ['idefactory approvals pending', 'idefactory approvals pending --json', 'idefactory approvals pending --notify'],
      notes: [
        'waiting lists each open stop whose level is human, with its change, task, invariant code, age, and the command that resolves it. An approval-missing stop is a waiting approval; every other human-level stop is a waiting decision. A stop that live state shows as resolved is not listed.',
        'expiring lists each approval that is not revoked, not expired, and bound to a work item that is not done, plus standing authorizations, with the seconds left.',
        'Without --notify the command is read-only: it writes no file and no event. With --notify it holds the writer lease and appends one notification event per hook run.',
        'Notifier hooks are set in .factory/config.json under notify: hooks (at most 8), reminderWindowMinutes (5 to 1440, default 120), and timeoutSeconds (1 to 60, default 5). A command hook holds an argv array run without a shell, with the payload on standard input and the placeholders {change}, {task}, {invariant}, {command}, and {event}. A webhook hook names an environment variable in urlEnv that holds an https URL (http only for a loopback host); the URL is never stored. A hook listens for blocked, reminder, or both through on.',
        'A hook runs once for each newly recorded stop with level human, and once per approval and hook for a reminder. Standing authorizations are listed and not reminded. A hook that fails, times out, or exits non-zero is recorded as a notification.failed event and changes no exit code, stop, or gate. It is not retried.',
        'The payload holds codes and ids only: event, time, change, task, attemptId, invariant, actor, level, command, and for a reminder approvalId, action, expiry, and minutesLeft. A command hook runs project-configured argv on the machine of whoever runs idefactory, as the check registry does.',
        'The factory runs no background process. To send reminders, schedule idefactory approvals pending --notify with cron, a systemd timer, launchd, or Task Scheduler.',
      ],
    },
  ),
  group(['autonomy'], 'Report how often and why a human was needed.', 'idefactory autonomy report [--change <name>] [--since <iso>] [--json] [--path dir]'),
  leaf(
    ['autonomy', 'report'],
    'Report human interventions, stops handled without a human, and autonomous recoveries from the control event log. Read-only.',
    'idefactory autonomy report [--change <name>] [--since <iso>] [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [
        { name: 'change', value: '<name>', required: false, description: 'Limit the report to one OpenSpec change.' },
        { name: 'since', value: '<iso>', required: false, description: 'Count only events at or after this ISO 8601 time.' },
        JSON_FLAG('Print one JSON document with schemaVersion 2: interventions, decisions, counts, autonomousRecoveries, unrecordedStops, unreadableSessions, eventsRead, noStopEvents, noEvents (an alias of noStopEvents, kept for one release), measurementComplete, routineClean, unclassifiedEvents, and scope.'),
        PATH_FLAG,
      ],
      examples: ['idefactory autonomy report', 'idefactory autonomy report --change add-auth --json'],
      notes: [
        'It reads .factory/observability/events.jsonl and the closed run sessions under .factory/orchestration/runs. It writes no file and appends no event.',
        'Each stop that needs a human is one intervention in one category. policy-decision: an intentional human decision (approval-missing, halted, budget-exhausted, new-run-cap). failure: no supported recovery, or unclassified. redundant: a supported option that resolves the stop and that an agent may run existed. A stop whose option is independent or agent-level is counted as handled.',
        'The order is: a stop below the human level is handled; then an agent-actionable option is redundant; then the policy set is a policy-decision; everything else is a failure.',
        'A human-level decision event (an approval issued or revoked, or a halt resumed) is one policy-decision intervention. An independent or agent-level decision (a lockout resolved, a red waived or reused, a reconciliation applied, a new run opened) is listed under decisions and is not an intervention.',
        'unrecordedStops lists each closed run session whose stop has no blocked.recorded event with the same code. An unreadable session is listed under unreadableSessions. measurementComplete is false while either list is not empty.',
        'An autonomous recovery is a stop with no human actor that a later event resolved with no human decision between them.',
        'routineClean is true only when measurementComplete is true and the range holds no failure and no redundant intervention.',
        'eventsRead counts the events in range. noStopEvents is true when none of them is a stop. noEvents is the same value under its old name.',
        'The report carries codes, ids, and times only. It covers interventions the factory recorded, not prompts typed into an IDE chat.',
      ],
    },
  ),
  leaf(
    ['insights'],
    'Report how long factory work took, how often it retried, where time went, and what a run cost. Read-only.',
    'idefactory insights [--change <name>] [--since <iso>] [--tool <id>] [--by <week|change|tool>] [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [
        { name: 'change', value: '<name>', required: false, description: 'Count only records of one OpenSpec change.' },
        { name: 'since', value: '<iso>', required: false, description: 'Count only records created or recorded at or after this ISO 8601 time.' },
        { name: 'tool', value: '<id>', required: false, description: 'Count only records with this tool label (a tool id, an alias, or unknown).' },
        { name: 'by', value: '<week|change|tool>', required: false, description: 'Group every metric by ISO week of creation, by change, or by tool label.' },
        JSON_FLAG('Print one JSON document with schemaVersion 1: scope, range, idleGapMinutes, coverage, noRecords, and groups, each with attempts, flow, quality, verification, friction, and cost.'),
        PATH_FLAG,
      ],
      examples: ['idefactory insights', 'idefactory insights --change add-auth --json', 'idefactory insights --by week --since 2026-10-01T00:00:00Z'],
      notes: [
        'It reads the attempt files under .factory/attempts, the control event log, and the run sessions under .factory/orchestration/runs. It asks for no input, writes no file, and appends no event.',
        'flow: the count, median, and 90th percentile of elapsed and of active time in each attempt state and from planned to finalized. An attempt that is not finalized or rejected is open and is measured to its last record.',
        'Active time is elapsed time minus every gap between consecutive timestamps of one attempt that is longer than the idle-gap limit; the time a verification run was running always counts. The limit is 30 minutes unless insights.idleGapMinutes in .factory/config.json says otherwise, and the report names the value used.',
        'quality: attempts per task, the share of tasks that needed more than one attempt, the share of reviewed attempts that were rejected, the share whose first verification run passed, and the time from the failing test to the first passing verification.',
        'verification: runs, runs per attempt, failed runs (a timed-out run is failed and also counted as timed out), and run wall time.',
        'friction: stops by invariant code and by run-session stop reason, red exceptions by type, red invalidations, lockouts, repoints, reopens, and failures that carry no blocked-state code by command name, from the recorded events. The human-intervention counts are the ones idefactory autonomy report gives for the same change and since range; the tool filter does not apply to them, and week and tool groups do not carry them.',
        'cost: agent steps and completed tasks per run session and in total. Tokens and cost read as not observable unless a run session recorded host usage; the total then names the source host and the number of sessions. Nothing is estimated or typed in.',
        'A 90th percentile is null when fewer than five values back it, and every statistic shows its sample size. A record that cannot be read or lacks a field is counted and does not stop the report.',
        'A record with no tool label, or an invalid one, is grouped under unknown. An event reaches a tool through its attempt id or run id; with --tool or --by tool an event with neither is left out.',
        'Two runs over the same records print the same bytes. The report carries codes, ids, change and task names, tool labels, times, durations, and counts only. It covers what the factory recorded, not time spent in an IDE chat.',
      ],
    },
  ),
  group(['reflect'], 'Find recurring friction in the factory\'s own records and keep each pattern as a local finding.', 'idefactory reflect run | list | preview <fingerprint> | decline <fingerprint> | share on|off|status | submit [--dry-run]'),
  leaf(
    ['reflect', 'run'],
    'Apply the detectors to the insights and the autonomy report and write one finding per pattern to .factory/reflections.',
    'idefactory reflect run [--json] [--path dir]',
    {
      flags: [
        JSON_FLAG('Print one JSON document with findings, written, and warranted.'),
        PATH_FLAG,
      ],
      examples: ['idefactory reflect run', 'idefactory reflect run --json'],
      notes: [
        'The detectors are recurring-stop, redundant-intervention, unrecorded-stop, new-run-churn, retry-heavy-attempts, finalize-failures, and unclassified-failure. Each describes a mechanism the factory owns, not how fast a project moves.',
        'A finding is observing until its detector\'s bar is met and warranted after. The bar is a count of occurrences and of distinct tasks, or of distinct UTC days for records that name no task.',
        'Counts are recomputed from the records each run and never decrease. Two runs over the same records write the same bytes. A declined finding stays declined.',
        'A finding file holds the detector id, an invariant code or command name, counts, a rate, first and last day seen, the factory version, and tool labels. It holds no change name, task id, attempt id, path, note, reason, or check output.',
        'It launches no model and asks for no input. Each finding that becomes warranted appends one reflection.warranted event with codes only. .factory/reflections is created here, not by init, and is committed with the project.',
      ],
    },
  ),
  leaf(['reflect', 'list'], 'List each finding with its status and counts. Read-only.', 'idefactory reflect list [--json] [--path dir]', {
    effects: READ_ONLY,
    flags: [
      JSON_FLAG('Print the findings and any problems found in a finding file.'),
      PATH_FLAG,
    ],
    examples: ['idefactory reflect list'],
  }),
  leaf(
    ['reflect', 'preview'],
    'Print the exact issue body that submit would send for one finding. Read-only: nothing is written or sent.',
    'idefactory reflect preview <fingerprint> [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [{ name: 'fingerprint', required: true, description: 'Finding fingerprint printed by reflect run or reflect list.' }],
      flags: [
        JSON_FLAG('Print the fingerprint, status, issue title, and body.'),
        PATH_FLAG,
      ],
      examples: ['idefactory reflect preview 0123456789abcdef'],
      notes: [
        'The body is built from a fixed template and a closed vocabulary. A finding file with a field outside it is refused with body-invalid.',
      ],
    },
  ),
  leaf(
    ['reflect', 'decline'],
    'Set one finding to declined, so submit skips it and reflect run never makes it warranted again.',
    'idefactory reflect decline <fingerprint> [--json] [--path dir]',
    {
      arguments: [{ name: 'fingerprint', required: true, description: 'Finding fingerprint.' }],
      flags: [
        JSON_FLAG('Print the fingerprint, the status, and whether it changed.'),
        PATH_FLAG,
      ],
      examples: ['idefactory reflect decline 0123456789abcdef'],
    },
  ),
  leaf(
    ['reflect', 'submit'],
    'File one GitHub issue per warranted finding on the ide-factory repository, or comment on the one that exists, when project consent allows.',
    'idefactory reflect submit [--dry-run] [--json] [--path dir]',
    {
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Print each issue or comment that would be made. Sends nothing, writes nothing, and calls no network.' },
        JSON_FLAG('Print the issue previews, actions taken, or reason it stopped.'),
        PATH_FLAG,
      ],
      examples: ['idefactory reflect submit --dry-run', 'idefactory reflect submit'],
      notes: [
        'Before checking idefactory authorize --action share-report --target github:jdanley-bib/ide-factory, it prints the exact issue title and body for each warranted finding. It sends nothing unless authorized is true. A consent stop (sharing-off or sharing-undecided) exits zero, names the reason, and leaves every finding warranted.',
        'Every field of every warranted finding is checked against its closed vocabulary before anything is sent. A field outside it stops the whole submit with body-invalid. The body is the same text reflect preview prints.',
        'It runs only where the GitHub CLI is signed in, as that person\'s account, and never reads a token. IDEFACTORY_GH names the gh binary. With no gh or no signed-in account it stops with credentials-unavailable, exits non-zero, and changes no finding.',
        'It searches the ide-factory repository, open and closed, for the finding\'s fingerprint marker. A hit gets one comment of new counts at most once per seven days and is never reopened. At most three new issues are created per submit; the rest stay warranted.',
        'Each issue or comment appends one reflection.submitted event with the fingerprint, detector, code or command, issue number, and kind. A cloud run never runs this command; it runs reflect run and commits the findings.',
      ],
    },
  ),
  group(['reflect', 'share'], 'Set or report whether this project shares reflection reports.', 'idefactory reflect share on|off|status [--json] [--path dir]'),
  leaf(
    ['reflect', 'share', 'on'],
    'Record reflection.share on in .factory/config.json. Sends nothing.',
    'idefactory reflect share on [--json] [--path dir]',
    {
      flags: [JSON_FLAG('Print the setting, the kill switch, and the effective state.'), PATH_FLAG],
      examples: ['idefactory reflect share on'],
      notes: [
        'Sharing is a project decision. An agent does not run this command for itself.',
        'idefactory reflect submit still asks idefactory authorize --action share-report before it sends anything.',
      ],
    },
  ),
  leaf(
    ['reflect', 'share', 'off'],
    'Record reflection.share off in .factory/config.json. Makes no network call.',
    'idefactory reflect share off [--json] [--path dir]',
    {
      flags: [JSON_FLAG('Print the setting, the kill switch, and the effective state.'), PATH_FLAG],
      examples: ['idefactory reflect share off'],
    },
  ),
  leaf(
    ['reflect', 'share', 'status'],
    'Report the setting, the IDEFACTORY_REFLECTION_SHARE kill switch, and the effective state. Read-only.',
    'idefactory reflect share status [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [JSON_FLAG('Print setting, variable, effective, and causedByVariable.'), PATH_FLAG],
      examples: ['idefactory reflect share status --json'],
      notes: [
        'The setting is on, off, or undecided; a project with no reflection.share is undecided and stays local.',
        'IDEFACTORY_REFLECTION_SHARE=0 makes the effective state off on that machine whatever the setting says.',
      ],
    },
  ),
  group(['checks'], 'Inspect and register checks.', 'idefactory checks preview [--path dir]'),
  leaf(['checks', 'preview'], 'Preview the registry entries missing for the profiles, and list the kinds that block or only advise open work.', 'idefactory checks preview [--path dir]', {
    effects: READ_ONLY,
    flags: [PATH_FLAG],
    examples: ['idefactory checks preview'],
    notes: [
      'Read-only: it changes no operational state, replaces no entry, and runs no check. A failure in an initialized project appends a classified command.error event when available.',
      'The JSON has missing (profile kinds with no entry, each with its checks add command), blocking (open work items that require a kind with no registered command), and advisory (inferred kinds with no registered command).',
      'It exits 1 only when the blocking list is not empty. Advisory kinds alone exit zero.',
    ],
  }),
  leaf(['checks', 'add'], 'Register one check kind in the check registry.', CHECKS_ADD_USAGE, {
    arguments: [{ name: 'kind', required: true, description: 'Check kind to register, such as sast or threat-review.' }],
    flags: [
      { name: 'argv', value: '<part>', required: false, repeatable: true, description: 'One argument of the command. Repeat for each part. To pass a part that begins with "--", use the equals form: --argv=--filter.' },
      { name: 'argv-file', value: '<path>', required: false, description: 'Path to a file that holds the whole command as one JSON array of strings, stored exactly as given. Not with --argv or --argv-json.' },
      { name: 'argv-json', value: '<json-array>', required: false, description: 'The same JSON array given inline. A shell can remove its quotation marks, so prefer --argv-file. Not with --argv or --argv-file.' },
      PATH_FLAG,
    ],
    examples: [
      'idefactory checks add sast --argv semgrep --argv scan',
      'idefactory checks add dependency-audit --argv-file argv.json',
    ],
    notes: [
      'It adds one entry with the project working directory, a 120000 ms timeout, and no artifacts, and checks it with the same rules as setup.',
      'An existing entry is not replaced. The command fails and leaves checks.json unchanged.',
      'An argv of one element that contains whitespace is refused as a shell string. It changes no governance setting and not the test decision.',
    ],
  }),
  leaf(
    ['requirements'],
    'Print the resolved requirement set for one work item. Read-only; exits zero even when problems exist.',
    'idefactory requirements <change> <task> [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [CHANGE_ARG, { name: 'task', required: true, description: 'Work item id, such as 1.1.' }],
      flags: [
        JSON_FLAG('Print one JSON document with schemaVersion 1: checks, advisory, redKinds, humanDecisions, dependencies, and problems.'),
        PATH_FLAG,
      ],
      examples: ['idefactory requirements my-change 1.1', 'idefactory requirements my-change 1.1 --json'],
      notes: [
        'checks lists every required check with its sources (profile, item, or both) and its basis: explicit (the task or an explicit profile names it) or registered (a command is registered).',
        'advisory lists inferred kinds with no registered command, each with its reason. They are not enforced and are not problems.',
        'redKinds lists the test kinds a failing red may be recorded for. Red is optional evidence: no gate needs it.',
        'humanDecisions lists the accept and complete gates and whether the policy can satisfy them.',
        'problems lists what would stop an attempt from starting: an undefined profile, an unmapped check kind, an unsatisfiable gate, or a missing dependency. Each names the file that fixes it.',
        'Nothing is written.',
      ],
    },
  ),
  leaf(
    ['tier'],
    'Set or override the risk tier (T0-T3) for a work item. Lowering below a matching path rule requires --by and --reason.',
    'idefactory tier set <change> <task> <T0|T1|T2|T3> [--by <who>] [--reason <why>] [--touched <file>] [--json] [--path dir]',
    {
      effects: WRITES,
      arguments: [
        { name: 'set', required: true, description: 'Subcommand: set.' },
        CHANGE_ARG,
        { name: 'task', required: true, description: 'Work item id, such as 1.1.' },
        { name: 'tier', required: true, description: 'Target risk tier: T0, T1, T2, or T3.' },
      ],
      flags: [
        { name: 'by', value: '<who>', required: false, description: 'Human identity recording a tier lowering decision.' },
        { name: 'reason', value: '<why>', required: false, description: 'Rationale for lowering a tier below a path rule floor.' },
        { name: 'touched', value: '<file>', required: false, description: 'Additional touched file path to evaluate against .factory/tiers.json pathRules.' },
        JSON_FLAG('Print the resulting tier override as JSON.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory tier set my-change 1.1 T2',
        'idefactory tier set my-change 1.1 T1 --by jason --reason "copy-only change"',
      ],
      notes: [
        'Raising a tier above the path-rule floor succeeds without a decision record.',
        'Lowering a tier below a matching path rule appends a decision entry to .factory/decisions.md.',
      ],
    },
  ),
  leaf(
    ['sync-tasks'],
    'Create work items from the unchecked boxes of an OpenSpec change, and reconcile a changed task list.',
    'idefactory sync-tasks <change> [--path dir]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'plan', value: null, required: false, description: 'Print what sync would do, every item that needs a decision, in-flight work, drift, dependents, overlapping changes, and a plan digest. Read-only.' },
        JSON_FLAG('With --plan, print one JSON document with schemaVersion 1. Otherwise print {ok, ...}; a failure prints {ok: false, message, blocked} and keeps its exit code.'),
        { name: 'apply', value: null, required: false, description: 'Apply explicit decisions from --decisions-file to the queue. Needs --plan-digest and --decided-by.' },
        { name: 'decisions-file', value: '<path>', required: false, description: 'JSON object keyed by stored item id; each value is a decision name or an object such as {"decision":"drop","dependents":"release"}.' },
        { name: 'plan-digest', value: '<digest>', required: false, description: 'The digest printed by --plan. Apply refuses when the queue or tasks.md changed since.' },
        { name: 'decided-by', value: '<id>', required: false, description: 'Deciding identity. For adopt-classification, drop, split, merge, and move on an item with an attempt past planned it must differ from the attempt implementer, and under policy version 2 it must be a verified principal.' },
        { name: 'principal-provider', value: '<id>', required: false, description: 'Under policy version 2, the verified principal provider.' },
        { name: 'principal-subject', value: '<id>', required: false, description: 'Under policy version 2, the verified principal subject; must equal --decided-by.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory sync-tasks add-auth',
        'idefactory sync-tasks add-auth --plan',
        'idefactory sync-tasks add-auth --apply --decisions-file decisions.json --plan-digest sha256:... --decided-by lead-1',
      ],
      notes: [
        'Appended tasks and checked tasks without items are handled automatically. A wording change on an item that has an attempt updates its title and keeps the earlier text in titleHistory; its classification is never rewritten and a difference is reported as drift.',
        'When sync reports a reconciliation error, run sync-tasks --plan. Do not create a separate change as a workaround.',
        'A task may set factory.specs: [capability-path, ...] to name the delta specs its work packet carries as Scenarios. Without it the packet carries every ADDED and MODIFIED requirement of the change. The packet also states the change Why from proposal.md.',
        'Decisions: keep, renumber ({"to":"1.4"}), defer, resume, drop ({"supersededBy":["1.5"],"dependents":"block|release"}), split ({"into":["1.4","1.5"]}), merge ({"into":"1.3"}), move ({"to":{"change":"other","id":"2.1"}}), adopt-classification, keep-classification.',
        'defer and drop keep the item, its attempts, and its evidence. A held item is never selected by next or run and cannot be completed. resume returns it to its previous status.',
        'Each apply writes a record under .factory/work/reconciliations/ and appends a tasks.reconciled event. Applying the same plan digest and decisions again changes nothing. Nothing infers a mapping from text similarity.',
      ],
    },
  ),
  leaf(
    ['next'],
    'Print one role-scoped work packet. Does not launch a model.',
    'idefactory next [--change name] [--path dir]',
    {
      flags: [
        { name: 'change', value: '<name>', required: false, description: 'Limit the packet to this OpenSpec change.' },
        JSON_FLAG('Print {ok, empty, text, blocked}. blocked is a blocked-state report when no work item is ready. The exit code does not change.'),
        PATH_FLAG,
      ],
      examples: ['idefactory next --change add-auth'],
    },
  ),
  leaf(
    ['run'],
    'Resume the persisted run for a change and print the next request or stop reason.',
    'idefactory run --change <name> [--until human-gate] [--max-tasks N] [--max-agent-steps N] [--new-run] [--accept-baseline] [--path dir]',
    {
      flags: [
        { name: 'change', value: '<name>', required: true, description: 'OpenSpec change to run.' },
        { name: 'until', value: 'human-gate', required: false, description: 'Where to stop. Defaults to human-gate.' },
        { name: 'max-tasks', value: 'N', required: false, description: 'Stop after this many tasks.' },
        { name: 'max-agent-steps', value: 'N', required: false, description: 'Stop after this many agent steps.' },
        { name: 'new-run', value: null, required: false, description: 'Open a new run session after a budget stop or retry-cap, up to run.maxNewRunsPerDay session files per UTC day per change (default 3; legacy run.maxNewRuns still works with a deprecation notice). Spend ceilings are never reset by it. A vacuous-red stop clears on the next run, and other condition stops clear once resolved, without this flag.' },
        { name: 'resume', value: null, required: false, description: 'Continue the latest session for the change: an open, paused, or abandoned session, or one that stopped for a condition that clears. Plain run does the same. Refused, and nothing is created, when there is no session or the session stopped for a budget or spend ceiling. Cannot be combined with --new-run.' },
        { name: 'accept-baseline', value: null, required: false, description: 'Accept a failing baseline for this HEAD only. Needs --reason.' },
        { name: 'reason', value: '"text"', required: false, description: 'Why the baseline is accepted. Required with --accept-baseline; recorded with the HEAD and time, and shown to the reviewer.' },
        JSON_FLAG('Print one JSON object {stopReason, exitCode, request, blocked, text} instead of the text. Exit codes do not change.'),
        PATH_FLAG,
      ],
      examples: ['idefactory run --change add-auth --until human-gate', 'idefactory run --change add-auth --json'],
      notes: [
        'Exit 2 means one IDE role should take the printed request. Exit 0 is a clean stop. Exit 1 is an error.',
        'Run and next check setup first. With no recorded test decision, or no principal verifier under policy version 2, the stop is setup-incomplete: no session is created, no baseline runs, and the text ends with the setup command to run.',
        'A blocked stop in text output ends with a Next: line that names the first supported recovery and who may run it: an agent, an identity other than the implementer, or a person. --json prints the same first option in blocked.recovery.options.',
        'With --json, blocked is null for a clean finish and otherwise a blocked-state report: invariant {code, message}, actor, recovery {supported, options[]}, and retry.',
        `Actors: ${ACTORS.join(', ')}. human means a person must decide. independent-agent means an identity other than the implementer's, or the locked agent's, is required. Each option names its level and enforcement; see the Authority notes.`,
        'Each recovery option has id, supported, command (when supported), actor, authority {level, enforcement, source}, requires, and resolves. supported means the command exists and its precondition holds now, not that it will succeed. When no option that resolves the stop is supported, recovery.supported is false, the message says so, and the actor is human.',
        `Retry classes: ${RETRY_CLASSES.join(', ')}. safe means the condition can clear without a change. only-after-change means the same stop repeats unless something recorded changes. never means a repeat is known to be refused.`,
        'A stop on a work item is also recorded in .factory/blocked/<change>--<task>.json and marked resolved by a later run that finds the condition gone. The record never decides whether work may proceed. The same report is available from next, complete, attempt transition, and sync-tasks with --json.',
        'A packet or request lists Standing decisions: approvals, standing authorizations, red exceptions, methods, and reconciliation decisions still valid for the item. Do not ask for them again. Listing one grants no authority.',
      ],
    },
  ),
  group(
    ['attempt'],
    'Start, transition, reopen, repoint, or show an execution attempt.',
    'idefactory attempt start|transition|reopen|repoint|show ...',
  ),
  leaf(
    ['attempt', 'start'],
    'Start an attempt for one work item.',
    'idefactory attempt start <change> <taskId> [--path dir]',
    {
      arguments: [
        CHANGE_ARG,
        { name: 'taskId', required: true, description: 'Work item task id.' },
      ],
      flags: [PATH_FLAG],
      examples: ['idefactory attempt start add-auth 1.1'],
      notes: [
        'A live attempt with recorded evidence blocks a second start with invariant attempt-active. Continue that attempt instead.',
        'An empty live attempt is returned unchanged with reused: true.',
      ],
    },
  ),
  leaf(
    ['attempt', 'repoint'],
    'Point a work item at a different attempt, after previewing the repair.',
    'idefactory attempt repoint <change> <taskId> --attempt <id> [--apply --plan-digest <digest> --decided-by <id> --reason "<text>"] [--path dir]',
    {
      arguments: [
        CHANGE_ARG,
        { name: 'taskId', required: true, description: 'Work item task id.' },
      ],
      flags: [
        { name: 'attempt', value: '<id>', required: true, description: 'Attempt to make current.' },
        { name: 'apply', value: null, required: false, description: 'Write the repair. Without it the command only previews.' },
        { name: 'plan-digest', value: '<digest>', required: false, description: 'Digest printed by the preview. Required with --apply.' },
        { name: 'decided-by', value: '<id>', required: false, description: 'Identity recording the repair. Required with --apply.' },
        { name: 'reason', value: '<text>', required: false, description: 'Why the pointer is wrong. Required with --apply; stored in the repair record, not in events.' },
        PATH_FLAG,
      ],
      notes: [
        'Only the work item pointer and its history change. No attempt file, and no evidence on any attempt, is edited.',
        'When the attempt being displaced has evidence, --decided-by must differ from its implementer. Under policy version 2 it must also be the verified principal.',
        'The target must belong to the same change and task, must not be the current attempt, and must not be rejected.',
      ],
      examples: ['idefactory attempt repoint add-auth 1.1 --attempt 3f2c'],
    },
  ),
  leaf(
    ['attempt', 'begin'],
    'Move an assigned attempt to implementing with implementer identity and repo baseRev (no JSON).',
    'idefactory attempt begin <attemptId> --by <implementerId> [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'by', value: '<implementerId>', required: true, description: `Implementing agent identity (${IDENTITY_FORMAT_TEXT}).` },
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero. Success prints the updated attempt.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt begin <attemptId> --by engineer-1',
      ],
      notes: [
        'Performs exactly one transition: assigned -> implementing, recording implementerId and baseRev from repository state.',
        'Refuses any state other than assigned.',
      ],
    },
  ),
  leaf(
    ['attempt', 'ready'],
    'Move an implementing or red-confirmed attempt to verifying, gathering baseRev and changedFiles from git (no JSON).',
    'idefactory attempt ready <attemptId> [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero. Success prints the updated attempt.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt ready <attemptId>',
      ],
      notes: [
        'Performs exactly one transition: implementing or red-confirmed -> verifying.',
        'Gathers baseRev (from attempt.startRevision or git HEAD) and sorted, unique changedFiles excluding factory run-state paths. Degrades cleanly to null / [] outside git.',
        'Refuses verifying (directing the caller to idefactory attempt handoff) and assigned (directing the caller to idefactory attempt begin).',
      ],
    },
  ),
  leaf(
    ['attempt', 'handoff'],
    'Move a verifying attempt to security-checking or awaiting-review using stored CLI check records (no JSON).',
    'idefactory attempt handoff <attemptId> [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero. Success prints the updated attempt.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt handoff <attemptId>',
      ],
      notes: [
        'Performs exactly one transition: verifying -> security-checking (when the work item requires a security stage) or verifying -> awaiting-review otherwise.',
        'Enforces the same clean-HEAD check validity and security-stage rules as attempt transition.',
      ],
    },
  ),
  leaf(
    ['attempt', 'accept'],
    'Record an ACCEPT verdict from a reviewer or security reviewer without JSON.',
    'idefactory attempt accept <attemptId> --by <reviewerId> [--outcome <met|partly|not met>] [--proportionality <fine|excessive|insufficient>] [--note <text>] [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'by', value: '<reviewerId>', required: true, description: `Reviewer identity, distinct from implementerId (${IDENTITY_FORMAT_TEXT}).` },
        { name: 'outcome', value: '<met|partly|not met>', required: false, description: 'Outcome verdict against the slice outcome (required in awaiting-review; "not met" blocks acceptance; "partly" requires --note).' },
        { name: 'proportionality', value: '<fine|excessive|insufficient>', required: false, description: 'Verification proportionality for the work item risk tier (required in awaiting-review).' },
        { name: 'note', value: '<text>', required: false, description: 'Review note (required when --outcome is "partly").' },
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero. Success prints the updated attempt.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt accept <attemptId> --by reviewer-1 --outcome met --proportionality fine --note "Slice outcome verified"',
      ],
      notes: [
        'Performs exactly one transition: security-checking -> awaiting-review (setting securityReviewerId) or awaiting-review -> accepted (setting reviewerId, outcome, and proportionality).',
      ],
    },
  ),
  leaf(
    ['attempt', 'reject'],
    'Record a REJECT verdict from a reviewer or security reviewer without JSON.',
    'idefactory attempt reject <attemptId> --by <reviewerId> --note <text> [--outcome <met|partly|not met>] [--proportionality <fine|excessive|insufficient>] [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'by', value: '<reviewerId>', required: true, description: `Reviewer identity, distinct from implementerId (${IDENTITY_FORMAT_TEXT}).` },
        { name: 'note', value: '<text>', required: true, description: 'Required rejection note explaining what failed.' },
        { name: 'outcome', value: '<met|partly|not met>', required: false, description: 'Optional outcome verdict against the slice outcome.' },
        { name: 'proportionality', value: '<fine|excessive|insufficient>', required: false, description: 'Optional verification proportionality for the work item risk tier.' },
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero. Success prints the updated attempt and any nextAttempt or lockout outcome.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt reject <attemptId> --by reviewer-1 --outcome "not met" --proportionality excessive --note "Missing edge case test"',
      ],
      notes: [
        'Performs exactly one transition: security-checking or awaiting-review -> rejected, applying the same corrective-attempt and lockout rules as attempt transition.',
        'For structured multi-finding rejections, use idefactory attempt transition <attemptId> rejected --evidence-file <path>.',
      ],
    },
  ),
  leaf(
    ['attempt', 'transition'],
    'Move an attempt to the next state, with evidence.',
    'idefactory attempt transition <attemptId> <state> [--evidence json | --evidence-file path] [--path dir]',
    {
      arguments: [
        ATTEMPT_ARG,
        { name: 'state', required: true, description: 'Target state. See the lifecycle below.' },
      ],
      flags: [
        { name: 'evidence', value: '<json>', required: false, description: 'Inline JSON object of evidence. Discouraged: a shell can remove its quotation marks, as Windows PowerShell 5.1 does. Prefer --evidence-file. Give only one of --evidence and --evidence-file.' },
        { name: 'evidence-file', value: '<path>', required: false, description: 'Path to a file holding the JSON evidence object. Give only one of --evidence and --evidence-file.' },
        JSON_FLAG('A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero as before. Success prints the attempt as usual.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt transition <attemptId> implementing --evidence-file evidence.json',
        'idefactory attempt transition <attemptId> accepted --evidence-file reviewer.json',
      ],
      notes: [
        'The evidence file holds one JSON object, for example {"reviewerId":"reviewer-1"}. Write it outside the project, such as in the system temporary directory.',
        'Check results (red, verification, security) cannot be supplied. Use idefactory verify run.',
        `Identities (implementerId, reviewerId, securityReviewerId): ${IDENTITY_FORMAT_TEXT}.`,
        `findings (only when moving to rejected): up to ${MAX_FINDINGS} records, each with the string fields ${FINDING_FIELDS.join(', ')}; severity is ${FINDING_SEVERITIES.join(', ')}; id is unique in the list. They are stored with the verdict and listed in the next implementer packet.`,
        'A clean rejection below the rejection cap (a reviewer other than the implementer, trusted check records, no active lockout) opens the next attempt for the work item and needs no lockout. The capping rejection (the 4th rejected attempt of a work item), a reviewer who is the implementer, and untrusted check records are recorded and then write a lockout and open no attempt.',
        'idefactory attempt preflight evaluates the same transition and evidence without changing anything. Run it before repeating a transition that was refused for its evidence.',
      ],
    },
  ),
  leaf(
    ['attempt', 'preflight'],
    'Check a proposed attempt transition and its evidence without changing anything.',
    'idefactory attempt preflight <attemptId> <state> [--evidence json | --evidence-file path] [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [
        ATTEMPT_ARG,
        { name: 'state', required: true, description: 'Target state, as for attempt transition.' },
      ],
      flags: [
        { name: 'evidence', value: '<json>', required: false, description: 'Inline JSON object of evidence. Discouraged: a shell can remove its quotation marks, as Windows PowerShell 5.1 does. Prefer --evidence-file. Give only one of --evidence and --evidence-file.' },
        { name: 'evidence-file', value: '<path>', required: false, description: 'Path to a file holding the JSON evidence object, outside the project. Give only one of --evidence and --evidence-file.' },
        JSON_FLAG('Print one object: schemaVersion, ok, attemptId, attemptState, targetState, halted, lockoutActive, and, when ok is false, message and the blocked-state report.'),
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt preflight <attemptId> rejected --evidence-file /tmp/evidence.json --json',
      ],
      notes: [
        'It runs the checks attempt transition runs before its first write, with the same evidence sources, codes, and message text. It writes no file, appends no event, posts no comment, and records no verdict, approval, or identity.',
        'The exit code is 0 when ok is true and non-zero otherwise. A passing preflight is not an approval, and the transition still enforces every gate when it runs.',
        'It also states whether HALT is present and whether a reviewer lockout is active. It adds no identity rule.',
      ],
    },
  ),
  leaf(
    ['attempt', 'recover'],
    'Record a tried self-recovery ladder rung on the active run session without modifying attempt evidence.',
    'idefactory attempt recover <attemptId> --rung <rungId> [--json] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      effects: WRITES,
      flags: [
        { name: 'rung', value: '<rungId>', required: true, description: 'Ladder rung id: reread-spec-and-packet, shrink-item, fresh-context-role, stronger-model-profile, or ask-reviewer-patch.' },
        { name: 'json', value: null, required: false, description: 'Print one JSON object.' },
        { name: 'path', value: '<dir>', required: false, description: 'Project directory (default current directory).' },
      ],
      examples: ['idefactory attempt recover att-1 --rung reread-spec-and-packet'],
    },
  ),
  leaf(
    ['attempt', 'reopen'],
    'Move an accepted attempt back to awaiting-review so a missing red can be covered by a method or an exception.',
    'idefactory attempt reopen <attemptId> --kind <kind>... --for method|exception --by <id> --reason "text" [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'kind', value: '<kind>', required: true, description: 'A required test kind with no red, method, or exception. Repeatable.' },
        { name: 'for', value: 'method|exception', required: true, description: 'What the amendment will be: a red method (method propose) or a red exception (red reuse or red waive).' },
        { name: 'by', value: '<id>', required: true, description: `Reopening identity; must differ from the implementer. Same format as attempt identities.` },
        { name: 'reason', value: '<text>', required: true, description: 'Why the attempt is reopened.' },
        { name: 'principal-provider', value: '<id>', required: false, description: 'Under governance policy version 2, the verified principal provider.' },
        { name: 'principal-subject', value: '<id>', required: false, description: 'Under governance policy version 2, the verified principal subject; must equal --by.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt reopen <attemptId> --kind contract --for exception --by human-1 --reason "profile added contract after acceptance"',
      ],
      notes: [
        'Only an accepted attempt can be reopened, at most twice, never after finalization starts. Stored reds, verification, and exceptions are unchanged.',
        'The earlier review moves to the review history and does not count. A reviewer must accept the amended attempt again.',
        'While reopened, red reuse, red waive, and method propose accept only the named kinds.',
        'attempt transition still refuses accepted to awaiting-review.',
      ],
    },
  ),
  leaf(
    ['attempt', 'abandon'],
    'End a live attempt without a verdict so a replacement can start.',
    'idefactory attempt abandon <attemptId> --by <id> --reason "text" [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'by', value: '<id>', required: true, description: 'Abandoning identity; must differ from the implementer. Same format as attempt identities.' },
        { name: 'reason', value: '<text>', required: true, description: 'Why the attempt is abandoned. Stored with the attempt, not in events.' },
        { name: 'principal-provider', value: '<id>', required: false, description: 'Under governance policy version 2, the verified principal provider.' },
        { name: 'principal-subject', value: '<id>', required: false, description: 'Under governance policy version 2, the verified principal subject; must equal --by.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory attempt abandon 3f2c --by reviewer-2 --reason "security review cannot finish on this attempt"',
      ],
      notes: [
        'Only a live attempt can be abandoned: planned, assigned, implementing, red-confirmed, verifying, security-checking, or awaiting-review. Rejected, accepted, and finalized attempts are refused.',
        'Abandoned is final. Its evidence stays on the attempt file, and the work item is not changed. Start a new attempt to continue the work.',
        'A reviewer lockout or the review retry cap refuses the command. Under policy version 2 --by must equal the verified principal subject.',
      ],
    },
  ),
  leaf(['attempt', 'show'], 'Print the stored attempt as JSON.', 'idefactory attempt show <attemptId> [--path dir]', {
    effects: READ_ONLY,
    arguments: [ATTEMPT_ARG],
    flags: [PATH_FLAG],
    examples: ['idefactory attempt show <attemptId>'],
  }),
  group(
    ['verify'],
    'Run a registered check, import signed check evidence, or report check states.',
    'idefactory verify run|import|status ...',
  ),
  leaf(
    ['verify', 'run'],
    'Run a registered check and store CLI evidence.',
    'idefactory verify run <attemptId> --check <kind> [--red]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'check', value: '<kind>', required: true, description: 'Registered check kind to run.' },
        { name: 'red', value: null, required: false, description: 'Record the run as a failing red for this kind. Optional evidence; no gate needs it.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory verify run <attemptId> --check test --red',
        'idefactory verify run <attemptId> --check test',
      ],
      notes: [
        'Reds are append-only: a second --red for a kind is kept next to the first, and the later one is the current red.',
        'A kind with a reuse exception or an ordinary waiver refuses --red. After an invalid-red waiver, one later red is allowed and satisfies red when it starts after the waiver.',
      ],
    },
  ),
  leaf(
    ['verify', 'import'],
    'Import signed check evidence from a file.',
    'idefactory verify import <attemptId> --file <path>',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'file', value: '<path>', required: true, description: 'Evidence file to import.' },
        PATH_FLAG,
      ],
      examples: ['idefactory verify import <attemptId> --file evidence.json'],
    },
  ),
  leaf(
    ['verify', 'status'],
    'Report the state of each required check for an attempt. Read-only; exits zero even when a check is not valid.',
    'idefactory verify status <attemptId> [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [ATTEMPT_ARG],
      flags: [JSON_FLAG('Print one JSON document with schemaVersion, allValid, and one entry per check.'), PATH_FLAG],
      examples: ['idefactory verify status <attemptId>', 'idefactory verify status <attemptId> --json'],
    },
  ),
  group(
    ['demo'],
    'Record demo evidence for an attempt, or report its coverage and freshness.',
    'idefactory demo record|status ...',
  ),
  leaf(
    ['demo', 'record'],
    'Record a demo for an attempt: store the script and artifacts by digest, bound to the current clean HEAD.',
    'idefactory demo record <attemptId> --script <file> --artifact <path>...',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'script', value: '<file>', required: true, description: 'Demo script file to store.' },
        { name: 'artifact', value: '<path>', required: true, repeatable: true, description: 'Demo artifact file (screenshot, transcript, recording, or log). Repeat for each artifact.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory demo record <attemptId> --script demo.md --artifact export-log.txt',
        'idefactory demo record <attemptId> --script demo.md --artifact shot.png --artifact transcript.txt',
      ],
      notes: [
        'Requires a resolvable HEAD and a worktree clean outside factory run-state; untracked or dirty inputs are refused with a classified error naming the path.',
        'The script and every artifact are secrets-scanned and size-limited (10 MiB per file, 25 MiB combined) before anything is stored. Binary artifacts are scanned best-effort as text.',
        'Stored bytes live under .factory/demo/ as factory run-state, referenced from the attempt by digest. Recording a demo does not block complete, accept, or run.',
      ],
    },
  ),
  leaf(
    ['demo', 'status'],
    'Report the latest demo record state (valid, stale, or missing) and which acceptance criteria it covers. Read-only; exits zero even when no demo is valid.',
    'idefactory demo status <attemptId> [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [ATTEMPT_ARG],
      flags: [JSON_FLAG('Print one JSON document with schemaVersion 1, the demo state and reason, script and artifact references, and one entry per acceptance criterion.'), PATH_FLAG],
      examples: ['idefactory demo status <attemptId>', 'idefactory demo status <attemptId> --json'],
    },
  ),
  leaf(
    ['accept-outcome'],
    'Record the Product Owner agent verdict on an accepted attempt, judged against its demo and the value brief slice. This records the PO agent judgment; the human PO acceptance is the separate idefactory accept command.',
    'idefactory accept-outcome <attemptId> --verdict <ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME> --by <po-id> [--note "<text>"] [--unmet "<criterion>"]... [--follow-up "<draft slice text>"] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'verdict', value: '<ACCEPT|ACCEPT_WITH_FOLLOWUP|REJECT_OUTCOME>', required: true, description: 'PO outcome verdict against the slice outcome and acceptance criteria.' },
        { name: 'by', value: '<po-id>', required: true, description: 'PO agent identity recording the verdict; must differ from the implementer.' },
        { name: 'note', value: '"<text>"', required: false, description: 'Why this verdict, recorded with it.' },
        { name: 'unmet', value: '"<criterion>"', required: false, repeatable: true, description: 'Unmet acceptance criterion. Required at least once for REJECT_OUTCOME; optional for ACCEPT_WITH_FOLLOWUP.' },
        { name: 'follow-up', value: '"<draft slice text>"', required: false, description: 'Draft follow-up slice text. Required for ACCEPT_WITH_FOLLOWUP; appended to the change value-brief.md.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory accept-outcome <attemptId> --verdict ACCEPT --by po-agent-1 --note "Demo meets the brief outcome"',
        'idefactory accept-outcome <attemptId> --verdict REJECT_OUTCOME --by po-agent-1 --unmet "User can export a report"',
        'idefactory accept-outcome <attemptId> --verdict ACCEPT_WITH_FOLLOWUP --by po-agent-1 --follow-up "Slice: export audit log"',
      ],
      notes: [
        'Requires an accepted attempt and a valid demo record; the verdict binds itself to that demo record (digest and source revision) and to the slice outcome and criteria snapshot. Callers cannot supply digests or revisions.',
        'REJECT_OUTCOME rejects the attempt and returns the work to the implementer with the unmet criteria attached.',
        'Distinct from idefactory attempt accept: that records the reviewer verdict, while accept-outcome records the PO agent outcome verdict for the human PO to accept with idefactory accept.',
      ],
    },
  ),
  leaf(
    ['accept'],
    'Record the human Product Owner acceptance of the latest PO outcome verdict for an attempt. The human PO holds final authority; this is distinct from idefactory attempt accept, which records the reviewer verdict.',
    'idefactory accept <attemptId> --by <human-po-id> [--note "<text>"] [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'by', value: '<human-po-id>', required: true, description: 'Human PO identity. Must differ from the implementer, the PO agent who recorded the verdict, and the product-owner agent identity.' },
        { name: 'note', value: '"<text>"', required: false, description: 'Why the outcome is accepted, recorded with it.' },
        { name: 'principal-provider', value: '<id>', required: false, description: 'Verified principal provider under governance policy version 2.' },
        { name: 'principal-subject', value: '<id>', required: false, description: 'Verified principal subject under governance policy version 2; must equal --by.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory accept <attemptId> --by human-po --note "Outcome accepted"',
      ],
      notes: [
        'Binds the acceptance to the latest PO verdict digest; a newer verdict supersedes it until a human accepts that verdict.',
        'Under governance policy version 2, requires --principal-provider and --principal-subject matching --by. Agents never run accept for themselves.',
        'complete refuses a gated (T1 and above) slice until this acceptance exists for the current verdict.',
      ],
    },
  ),
  leaf(
    ['confirm-done'],
    'Record a manual definition-of-done confirmation on an attempt: what was recorded for one item the project declared for the tier in .factory/definition-of-done.json.',
    'idefactory confirm-done <attemptId> --item <id> --by <id> --value "<text>" [--note "<text>"] [--path dir]',
    {
      arguments: [ATTEMPT_ARG],
      flags: [
        { name: 'item', value: '<id>', required: true, description: 'Manual definition-of-done item id declared for the work item tier. Derived items are evaluated by complete and cannot be confirmed.' },
        { name: 'by', value: '<id>', required: true, description: 'Identity recording the confirmation; must differ from the implementer.' },
        { name: 'value', value: '"<text>"', required: true, description: 'What was recorded, in the confirmer\'s words: the metric name and baseline, the feature flag, the tracker reference, or the release-note path.' },
        { name: 'note', value: '"<text>"', required: false, description: 'Additional context recorded with the confirmation.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory confirm-done <attemptId> --item metric-and-baseline-recorded --by po-agent-1 --value "activation rate baseline 12%"',
        'idefactory confirm-done <attemptId> --item tracker-updated --by po-agent-1 --value "tracker item moved to Done"',
      ],
      notes: [
        'Confirmations are append-only on the attempt; a manual item is satisfied when a confirmation for its id exists.',
        'Derived items (source po-acceptance, path, or change-archived) are evaluated by the CLI from existing records and repo state; confirming one is refused.',
        'complete refuses a slice whose declared complete-time items for its tier are unmet, naming each missing item; items declared after-complete never block complete.',
      ],
    },
  ),
  group(
    ['red'],
    'Record an audited red exception for a verification-only retry.',
    'idefactory red reuse|waive|list ...',
  ),
  leaf(
    ['red', 'list'],
    'List every recorded red for an attempt with its digest, the exception that references it, and what satisfies red.',
    'idefactory red list <attemptId> [--json] [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [ATTEMPT_ARG],
      flags: [JSON_FLAG('Print one JSON document with schemaVersion 1 and one entry per kind.'), PATH_FLAG],
      examples: ['idefactory red list <attemptId>', 'idefactory red list <attemptId> --json'],
    },
  ),
  leaf(
    ['red', 'reuse'],
    'Reuse a rejected attempt\'s red for a replacement attempt. Does not write a red.',
    'idefactory red reuse <targetAttemptId> --from <sourceAttemptId> --kind <kind>... --note "text" --approver <id> [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [{ name: 'targetAttemptId', required: true, description: 'Replacement attempt that receives the exception.' }],
      flags: [
        { name: 'from', value: '<sourceAttemptId>', required: true, description: 'Rejected attempt that holds the genuine red.' },
        KIND_FLAG,
        NOTE_FLAG,
        APPROVER_FLAG,
        ...PRINCIPAL_FLAGS,
        PATH_FLAG,
      ],
      examples: ['idefactory red reuse <target> --from <source> --kind test --note "same failing test" --approver human-1'],
    },
  ),
  leaf(
    ['red', 'invalidate'],
    'Withdraw a stored failing CLI red as not genuine. Grants nothing: the kind still needs a reviewed method, an exception, or a later failing red. Does not edit the red.',
    'idefactory red invalidate <attemptId> --kind <kind> --class <post-implementation|wrong-failure> --note "text" --by <identity> [--path dir]',
    {
      arguments: [{ name: 'attemptId', required: true, description: 'Attempt whose failing red is withdrawn.' }],
      flags: [
        { name: 'kind', value: '<kind>', required: true, description: 'Test kind whose current failing red is withdrawn.' },
        { name: 'class', value: 'post-implementation|wrong-failure', required: true, description: 'post-implementation: the red was recorded after implementation began. wrong-failure: the test failed on a fixture or unrelated fault, not the behavior under test.' },
        { name: 'note', value: '"text"', required: true, description: 'Why the red is not genuine. Kept in the record, never in the event log.' },
        { name: 'by', value: '<identity>', required: true, description: 'Identity recorded with the withdrawal. It need not differ from the implementer.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory red invalidate <attemptId> --kind unit --class post-implementation --note "recorded after the implementation was written" --by engineer-1',
      ],
      notes: [
        'At most two invalidations per kind on an attempt. After that, a human waiver with --invalid-red is the exit.',
        'An invalidated red does not satisfy red and does not block a method proposal. A failing CLI red recorded after the invalidation does satisfy red.',
        'The command is refused while HALT is present and requires the writer lease.',
      ],
    },
  ),
  leaf(
    ['red', 'waive'],
    'Record that no red exists for a kind. Does not write a red.',
    'idefactory red waive <targetAttemptId> --kind <kind>... --note "text" --approver <id> [--acknowledge-not-stuck] [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [{ name: 'targetAttemptId', required: true, description: 'Attempt that receives the waiver.' }],
      flags: [
        KIND_FLAG,
        NOTE_FLAG,
        APPROVER_FLAG,
        { name: 'acknowledge-not-stuck', value: null, required: false, description: 'Waive before the attempt has hit vacuous-red. Discouraged; use it only after the human acknowledges the warning. Required with --invalid-red.' },
        { name: 'invalid-red', value: '"text"', required: false, description: 'Invalidate the failing red already stored for each kind as recorded after implementation. The reason is kept with the waiver; the red does not satisfy red.' },
        ...PRINCIPAL_FLAGS,
        PATH_FLAG,
      ],
      examples: [
        'idefactory red waive <target> --kind test --note "code already passes" --approver human-1',
        'idefactory red waive <target> --kind unit --invalid-red "recorded after implementing" --note "post-hoc red" --approver human-1 --acknowledge-not-stuck',
      ],
      notes: [
        'A waiver is refused while a failing CLI red is stored for the kind. To withdraw a red that is not genuine, use red invalidate first; --invalid-red is the human acceptance of such a red.',
        'A kind can be invalidated once. After that, verify run --red may append one later red, which does not prove the test came first.',
        'A waiver does not replace passing verification, distinct review, or lockouts.',
      ],
    },
  ),
  group(
    ['method'],
    'Record and review an optional no-red method. No attempt needs one; checks alone decide an attempt without it.',
    'idefactory method propose|review|show ...',
  ),
  leaf(
    ['method', 'propose'],
    'Record a no-red method for a code attempt, with a reason class and rationale. No human approval is needed; a different role must review it.',
    'idefactory method propose <attemptId> --choice no-red --reason <class> --rationale "text" --implementer <id> --kind <kind>... [--test-path <path>...] [--path dir]',
    {
      arguments: [{ name: 'attemptId', required: true, description: 'Attempt that has not yet entered red-confirmed or verifying.' }],
      flags: [
        { name: 'choice', value: 'no-red', required: true, description: 'The method to record. An attempt needs no method; this one is optional.' },
        { name: 'reason', value: '<class>', required: true, description: 'One of docs-or-text, configuration, behavior-preserving, mechanical, exploratory, already-satisfied.' },
        { name: 'rationale', value: '"text"', required: true, description: 'Why a failing test cannot specify this change.' },
        { name: 'implementer', value: '<id>', required: true, description: 'Id of the implementer making the proposal.' },
        { ...KIND_FLAG, description: 'Required test kind the method covers. Repeat the flag for more than one kind.' },
        { name: 'test-path', value: '<path>', required: false, repeatable: true, description: 'Existing test file or directory that exercises the behavior. Required for behavior-preserving (a tracked file) and already-satisfied (any path; the only changes allowed).' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory method propose <attempt> --choice no-red --reason configuration --rationale "only edits a config value" --implementer engineer-1 --kind unit',
        'idefactory method propose <attempt> --choice no-red --reason behavior-preserving --rationale "pure rename" --implementer engineer-1 --kind unit --test-path test/parser.test.mjs',
        'idefactory method propose <attempt> --choice no-red --reason already-satisfied --rationale "parser already trims input" --implementer engineer-1 --kind unit --test-path test/parser-trim.test.mjs',
      ],
      notes: [
        'Refused when the work item has an explicit factory.taskType (except for already-satisfied), when a covered kind already has a failing red or an exception, when a kind is not required, or when a reviewer already rejected a no-red method for the item.',
        'already-satisfied answers a vacuous-red for behavior that already exists. Each covered kind needs a vacuous red recorded for its current registered command, and every changed path since the attempt started must lie in the cited tests. The reviewer checks that the tests cover the acceptance criteria.',
        'The record keeps the source revision and the number of changed files so the reviewer can judge. It never counts as a red that ran and is not a red exception.',
        'It does not waive passing verification, distinct review, lockouts, or human gates.',
      ],
    },
  ),
  leaf(
    ['method', 'review'],
    'Record the reviewer\'s ACCEPT or REJECT of an attempt\'s no-red method. The reviewer must differ from the implementer.',
    'idefactory method review <attemptId> --verdict ACCEPT|REJECT --reviewer <id> --note "text" [--principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [{ name: 'attemptId', required: true, description: 'Attempt with a recorded no-red method.' }],
      flags: [
        { name: 'verdict', value: 'ACCEPT|REJECT', required: true, description: 'The reviewer\'s decision on the method.' },
        { name: 'reviewer', value: '<id>', required: true, description: 'Id of the reviewing role. Must not be the implementer.' },
        { name: 'note', value: '"text"', required: true, description: 'Why the method fits or does not fit the diff.' },
        ...PRINCIPAL_FLAGS,
        PATH_FLAG,
      ],
      examples: ['idefactory method review <attempt> --verdict ACCEPT --reviewer reviewer-1 --note "config-only diff"'],
      notes: [
        'An attempt with a no-red method cannot be accepted without an ACCEPT review.',
        'After a REJECT, a new no-red proposal for the item is refused; the attempt is judged on its checks.',
      ],
    },
  ),
  leaf(
    ['method', 'show'],
    'Show the method recorded for an attempt. Read-only.',
    'idefactory method show <attemptId> [--path dir]',
    {
      effects: READ_ONLY,
      arguments: [ATTEMPT_ARG],
      flags: [PATH_FLAG],
      examples: ['idefactory method show <attempt>'],
    },
  ),
  leaf(
    ['complete'],
    'Journal the finalization and mark an accepted attempt done.',
    'idefactory complete <change> <taskId> --attempt <id> [--path dir]',
    {
      arguments: [CHANGE_ARG, { name: 'taskId', required: true, description: 'Work item task id.' }],
      flags: [
        { name: 'attempt', value: '<id>', required: true, description: 'Accepted attempt to finalize.' },
        JSON_FLAG('Print {ok, ...}. A failure prints {ok: false, message, blocked} with a blocked-state report and exits non-zero as before.'),
        PATH_FLAG,
      ],
      examples: ['idefactory complete add-auth 1.1 --attempt <attemptId>'],
    },
  ),
  group(
    ['pr'],
    'Open a pull request, post a verdict comment, or capture review comments.',
    'idefactory pr open|comment|capture ...',
  ),
  leaf(['pr', 'open'], 'Open the pull request for a change.', 'idefactory pr open <change> [--path dir]', {
    arguments: [CHANGE_ARG],
    flags: [PATH_FLAG],
    examples: ['idefactory pr open add-auth'],
  }),
  leaf(['pr', 'comment'], 'Post the stored verdict for an attempt on its pull request.', 'idefactory pr comment <attemptId> [--path dir]', {
    arguments: [ATTEMPT_ARG],
    flags: [PATH_FLAG],
    examples: ['idefactory pr comment <attemptId>'],
  }),
  leaf(['pr', 'capture'], 'Capture review comments from the pull request for a change.', 'idefactory pr capture <change> [--threads-file <path>] [--path dir]', {
    arguments: [CHANGE_ARG],
    flags: [
      { name: 'threads-file', value: '<path>', required: false, description: 'Azure DevOps thread JSON the agent read through the MCP. Only for the mcp transport.' },
      PATH_FLAG,
    ],
    examples: ['idefactory pr capture add-auth'],
  }),
  group(['ci'], 'Manage consumer CI.', 'idefactory ci scaffold [path] [--path dir]'),
  leaf(['ci', 'scaffold'], 'Write the consumer CI workflow.', 'idefactory ci scaffold [path] [--path dir]', {
    arguments: [PATH_ARG('Project directory. Defaults to the current directory.')],
    flags: [PATH_FLAG],
    examples: ['idefactory ci scaffold'],
  }),
  group(['board'], 'Mirror a change to an Azure DevOps board. Optional and off until configured.', 'idefactory board configure|publish|claim|report|comment|transition ...'),
  leaf(
    ['board', 'configure'],
    'Write the board settings to .factory/config.json.',
    'idefactory board configure --organization <url> --project <name> [--transport mcp|az] [--work-item-type <type>] [--tag <tag>] [--change-field <ref>] [--state-ready <name>] [six other state flags] [--path dir]',
    {
      flags: [
        { name: 'organization', value: '<url>', required: true, description: 'Azure DevOps organization URL.' },
        { name: 'project', value: '<name>', required: true, description: 'Azure DevOps project.' },
        { name: 'transport', value: 'mcp|az', required: false, description: 'How plans reach Azure DevOps. Defaults to mcp.' },
        { name: 'work-item-type', value: '<type>', required: false, description: 'Work item type for a change. Defaults to User Story.' },
        { name: 'tag', value: '<tag>', required: false, description: 'Tag on the work item. Defaults to factory.' },
        { name: 'change-field', value: '<ref>', required: false, description: 'Field holding the change name.' },
        { name: 'state-new', value: '<name>', required: false, description: 'Board state name for new work.' },
        { name: 'state-ready', value: '<name>', required: false, description: 'Board state name that requests a run.' },
        { name: 'state-in-progress', value: '<name>', required: false, description: 'Board state name while the factory works.' },
        { name: 'state-waiting', value: '<name>', required: false, description: 'Board state name while a human gate waits.' },
        { name: 'state-blocked', value: '<name>', required: false, description: 'Board state name when the run is blocked.' },
        { name: 'state-in-review', value: '<name>', required: false, description: 'Board state name while review is open.' },
        { name: 'state-ready-for-human-review', value: '<name>', required: false, description: 'Board state name when the pull request is ready for a human.' },
        PATH_FLAG,
      ],
      effects: WRITES,
      examples: ['idefactory board configure --organization https://dev.azure.com/acme --project Factory'],
    },
  ),
  leaf(['board', 'publish'], 'Create or update the work item for a change. With the mcp transport it prints a plan.', 'idefactory board publish <change> [--path dir]', {
    arguments: [CHANGE_ARG],
    flags: [PATH_FLAG],
    examples: ['idefactory board publish add-auth'],
  }),
  leaf(
    ['board', 'claim'],
    'Decide whether an automation start should start, resume, or skip a change.',
    'idefactory board claim <change> --work-item <id> [--snapshot <file>] [--revision N] [--run-url <url>] [--json] [--path dir]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'work-item', value: '<id>', required: true, description: 'Board work item id.' },
        { name: 'snapshot', value: '<file>', required: false, description: 'JSON snapshot of the work item the agent read.' },
        { name: 'revision', value: 'N', required: false, description: 'Work item revision the agent read.' },
        { name: 'run-url', value: '<url>', required: false, description: 'Link to this automation run.' },
        JSON_FLAG('Print the decision as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory board claim add-auth --work-item 1234 --json'],
    },
  ),
  leaf(['board', 'report'], 'Mirror completed tasks and state to the work item.', 'idefactory board report <change> [--path dir]', {
    arguments: [CHANGE_ARG],
    flags: [PATH_FLAG],
    examples: ['idefactory board report add-auth'],
  }),
  leaf(['board', 'comment'], 'Post one comment on the work item, once per key.', 'idefactory board comment <change> --message "text" [--key key] [--path dir]', {
    arguments: [CHANGE_ARG],
    flags: [
      { name: 'message', value: '"text"', required: true, description: 'Comment text.' },
      { name: 'key', value: 'key', required: false, description: 'Idempotency key. The same key posts once.' },
      PATH_FLAG,
    ],
    examples: ['idefactory board comment add-auth --message "Waiting on approval" --key gate-1'],
  }),
  leaf(
    ['board', 'transition'],
    'Move the work item to a state.',
    'idefactory board transition <change> --to in-progress|waiting|blocked|in-review|ready-for-human-review [--note "text"] [--path dir]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'to', value: 'in-progress|waiting|blocked|in-review|ready-for-human-review', required: true, description: 'Target state. The factory never moves a story to ready or done.' },
        { name: 'note', value: '"text"', required: false, description: 'Note recorded with the move.' },
        PATH_FLAG,
      ],
      examples: ['idefactory board transition add-auth --to waiting --note "human gate"'],
    },
  ),
  group(['forge'], 'Choose the forge behind idefactory pr.', 'idefactory forge configure --provider github|azure-devops ...'),
  leaf(
    ['forge', 'configure'],
    'Choose github (default) or azure-devops for pull requests.',
    'idefactory forge configure --provider github|azure-devops [--organization <url> --project <name> --repository <name> --transport mcp|az --target-branch <name>] [--path dir]',
    {
      flags: [
        { name: 'provider', value: 'github|azure-devops', required: true, description: 'Forge provider.' },
        { name: 'organization', value: '<url>', required: false, description: 'Azure DevOps organization URL.' },
        { name: 'project', value: '<name>', required: false, description: 'Azure DevOps project.' },
        { name: 'repository', value: '<name>', required: false, description: 'Azure Repos repository.' },
        { name: 'transport', value: 'mcp|az', required: false, description: 'How plans reach Azure DevOps. Defaults to mcp.' },
        { name: 'target-branch', value: '<name>', required: false, description: 'Branch a pull request targets.' },
        PATH_FLAG,
      ],
      effects: WRITES,
      examples: ['idefactory forge configure --provider azure-devops --organization https://dev.azure.com/acme --project Factory --repository app'],
    },
  ),
  group(['mcp'], 'Record or list plans applied through the Azure DevOps MCP.', 'idefactory mcp ack|record|pending ...'),
  leaf(
    ['mcp', 'ack'],
    'Record that the agent applied a plan through the MCP, with the result.',
    'idefactory mcp ack <planId> [--result <json> | --result-file <path>] [--path dir]',
    {
      arguments: [{ name: 'planId', required: true, description: 'Plan id printed with the plan.' }],
      flags: [
        { name: 'result', value: '<json>', required: false, description: 'Result of the MCP call as inline JSON. Discouraged: a shell can remove its quotation marks, as Windows PowerShell 5.1 does. Prefer --result-file. Not with --result-file.' },
        { name: 'result-file', value: '<path>', required: false, description: 'File holding the result JSON. Not with --result.' },
        PATH_FLAG,
      ],
      effects: WRITES,
      notes: [
        'Ack refuses when the latest record of any operation is failed or unknown. It then changes nothing and the plan stays pending.',
        'Without any records for a plan, ack behaves as it did before records existed.',
      ],
      examples: ['idefactory mcp ack <planId> --result-file result.json'],
    },
  ),
  leaf(['mcp', 'record'], 'Record your judgment about one failed plan operation: what happened, the cause, and the decision.', 'idefactory mcp record <planId> --operation <n> --outcome <applied|failed|unknown> [--cause <code>] --decision <code> [--readback <present|absent|unavailable>] [--note "text"] [--path dir]', {
    arguments: [{ name: 'planId', required: true, description: 'Plan id printed with the plan.' }],
    flags: [
      { name: 'operation', value: '<n>', required: true, description: 'Operation number in the plan, starting at 1.' },
      { name: 'outcome', value: 'applied|failed|unknown', required: true, description: 'What the operation did as far as you can tell. applied means it succeeded, including a retry that succeeded.' },
      { name: 'cause', value: 'transient|conflict|permission|invalid-request|not-found|unknown', required: false, description: 'Why it failed. Required for failed and unknown. Not given with applied.' },
      { name: 'decision', value: 'retry|retry-after-readback|skip-applied|replan|abandon|escalate', required: true, description: 'What you do next. retry, retry-after-readback, and replan repeat the operation. skip-applied records that the effect already landed.' },
      { name: 'readback', value: 'present|absent|unavailable', required: false, description: 'Result of the operation read-back. Required for skip-applied (present) and retry-after-readback (absent).' },
      { name: 'note', value: '"text"', required: false, description: 'Your reasoning. Kept only in the progress file, never in events.' },
      PATH_FLAG,
    ],
    effects: WRITES,
    notes: [
      'Each record appends one line to .factory/mcp/<planId>.progress.jsonl. The plan file is not changed.',
      'check-first operations (creates, comments, links, and thread creates) are retried only after a read-back of absent. A read-back of present allows only skip-applied. A read-back of unavailable allows only escalate. A check-first operation with no read-back defined cannot be retried.',
      'Retries per operation are capped by mcp.maxOperationAttempts in .factory/config.json (default 3, range 1 to 10). Past the cap a retry is refused and the output is a blocked report with operation-retry-cap.',
      'escalate, and abandon with a cause other than conflict, record a stop that needs a human. abandon with cause conflict means another run owns the story and is handled without a human.',
    ],
    examples: [
      'idefactory mcp record plan-0123456789ab --operation 2 --outcome failed --cause transient --decision retry --readback absent',
      'idefactory mcp record plan-0123456789ab --operation 1 --outcome failed --cause conflict --decision abandon',
    ],
  }),
  leaf(['mcp', 'pending'], 'List plans that were printed and not acknowledged, with each operation\'s latest outcome and retry count.', 'idefactory mcp pending [--json] [--path dir]', {
    flags: [JSON_FLAG('Print the plans as JSON.'), PATH_FLAG],
    effects: READ_ONLY,
    examples: ['idefactory mcp pending --json'],
  }),
  leaf(
    ['approve'],
    'Record a scoped human approval or a bounded standing authorization. Does not publish, deploy, or spend.',
    `idefactory approve <id> --note "text" --change <name> --task <id> --action <${actionIds().join('|')}> --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso> [--target <name>] [--standing] [--path dir]`,
    {
      aliasUsages: ['idefactory approve <id> --note "text" --change <name> --task <id> --action <accept|complete> --approver <id> --principal-provider <id> --principal-subject <id> --expiry <iso> [--path dir]'],
      arguments: [{ name: 'id', required: true, description: 'Approval id.' }],
      flags: [
        NOTE_FLAG,
        { name: 'change', value: '<name>', required: true, description: 'OpenSpec change the approval covers.' },
        { name: 'task', value: '<id>', required: true, description: 'Task the approval covers. Omit with --standing.' },
        { name: 'action', value: `<${actionIds().join('|')}>`, required: true, description: 'Action the approval allows.' },
        { name: 'target', value: '<name>', required: false, description: 'What the effect applies to, such as an environment or registry. Required for publish, deploy, spend, and account. Matched exactly.' },
        { name: 'standing', value: null, required: false, description: 'Issue a standing authorization for an external-effect action: bound to the change and target, not to a task or revision. Needs governance policy version 2 and a verified principal. Lifetime is capped by governance.standingMaxHours (default 168).' },
        { name: 'approver', value: '<id>', required: true, description: 'Id of the approving human. Must not be the implementer.' },
        { name: 'principal-provider', value: '<id>', required: true, description: 'Principal verifier provider.' },
        { name: 'principal-subject', value: '<id>', required: true, description: 'Principal verifier subject.' },
        { name: 'expiry', value: '<iso>', required: true, description: 'Expiry time in ISO 8601. Within 24 hours, or within the standing maximum for --standing.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory approve a1 --note "ship it" --change add-auth --task 1.1 --action accept --approver human-1 --principal-provider local --principal-subject human-1 --expiry 2030-01-01T00:00:00Z',
        'idefactory approve d1 --note "staging deploys" --change add-auth --action deploy --target staging --standing --approver human-1 --principal-provider local --principal-subject human-1 --expiry 2030-01-01T00:00:00Z',
      ],
      notes: [
        'Actions and what they bind to:',
        ...actionHelpLines(),
      ],
    },
  ),
  leaf(
    ['authorize'],
    'Ask whether an action is authorized now. Read-only: never writes and never performs the action.',
    'idefactory authorize --change <name> [--task <id>] --action <action> [--target <name>] [--json] [--path dir]',
    {
      effects: READ_ONLY,
      flags: [
        { name: 'change', value: '<name>', required: true, description: 'OpenSpec change.' },
        { name: 'task', value: '<id>', required: false, description: 'Task. Required for accept and complete.' },
        { name: 'action', value: `<${actionIds().join('|')}>`, required: true, description: 'Action to check.' },
        { name: 'target', value: '<name>', required: false, description: 'Target. Required for publish, deploy, spend, and account.' },
        JSON_FLAG('Print one JSON document with authorized, the request, and the approval id or the reason and approve command.'),
        PATH_FLAG,
      ],
      examples: ['idefactory authorize --change add-auth --action deploy --target staging --json'],
      notes: [
        'Exits zero whether or not the action is authorized. A malformed request exits non-zero.',
        'Output has authorized, and the approval id when allowed. When not allowed it has a reason and the approve command a human would run.',
        `Reasons: ${AUTHORIZATION_REASONS.join(', ')}.`,
        'Run it before an external-effect step. Continue when authorized is true. Stop and report the reason when it is false.',
        'share-report is a consent action, answered from reflection.share and not from an approval: give --action share-report --target github:jdanley-bib/ide-factory and no --change or --task. The reasons sharing-off, sharing-undecided, and target-not-allowed apply to it, and it names idefactory reflect share on instead of an approve command. approve rejects it.',
      ],
    },
  ),
  leaf(
    ['revoke'],
    'Revoke an approval or standing authorization. The original record is left unchanged.',
    'idefactory revoke <id> --note "text" [--revoker <id> --principal-provider <id> --principal-subject <id>] [--path dir]',
    {
      arguments: [{ name: 'id', required: true, description: 'Id of the approval to revoke.' }],
      flags: [
        NOTE_FLAG,
        { name: 'revoker', value: '<id>', required: false, description: 'Id of the revoking human. Required with governance policy version 2.' },
        { name: 'principal-provider', value: '<id>', required: false, description: 'Principal verifier provider.' },
        { name: 'principal-subject', value: '<id>', required: false, description: 'Principal verifier subject.' },
        PATH_FLAG,
      ],
      examples: ['idefactory revoke d1 --note "deploy window closed"'],
    },
  ),
  leaf(['reject'], 'Record a human rejection.', 'idefactory reject <id> --note "text" [--path dir]', {
    arguments: [{ name: 'id', required: true, description: 'Id of the decision to reject.' }],
    flags: [NOTE_FLAG, PATH_FLAG],
    examples: ['idefactory reject a1 --note "not safe"'],
  }),
  group(['lockout'], 'Create or resolve a reviewer lockout.', 'idefactory lockout create|resolve ...'),
  leaf(
    ['lockout', 'create'],
    'Lock an implementer out of a reviewer after a failed review.',
    LOCKOUT_CREATE_USAGE,
    {
      aliasUsages: [LOCKOUT_CREATE_ALIAS_USAGE],
      flags: [
        { name: 'agent', value: '<id>', required: true, description: 'Implementer id that was locked out.' },
        { name: 'reviewer', value: '<id>', required: true, description: 'Reviewer id.' },
        { name: 'reason', value: '"text"', required: true, description: 'What failed.' },
        PATH_FLAG,
      ],
      examples: ['idefactory lockout create --agent engineer-1 --reviewer reviewer --reason "failed review twice"'],
      notes: [
        '"idefactory lockout --agent ..." with no subcommand also creates a lockout.',
        `Identities: ${IDENTITY_FORMAT_TEXT}. An id outside that format is accepted only if an attempt already records it exactly.`,
      ],
    },
  ),
  leaf(
    ['lockout', 'resolve'],
    'Resolve a lockout.',
    LOCKOUT_RESOLVE_USAGE,
    {
      arguments: [{ name: 'id', required: true, description: 'Lockout id.' }],
      flags: [
        { name: 'resolver', value: '<id>', required: true, description: 'Identity resolving it, other than the locked agent. Under policy version 2 it must be the verified principal subject. It is recorded as an identity, not verified as a person.' },
        { name: 'reason', value: '"text"', required: true, description: 'What changed.' },
        PATH_FLAG,
      ],
      examples: ['idefactory lockout resolve <id> --resolver reviewer-2 --reason "fixed"'],
      notes: [`Identities: ${IDENTITY_FORMAT_TEXT}. The resolver must differ from the locked agent. Under policy version 2 the verified principal must confirm the resolver.`],
    },
  ),
  leaf(
    ['setup'],
    'Record the test command and the governance mode.',
    'idefactory setup [--detect] [--governance lightweight|strict] [--map <kind> --argv <part>...] [--no-test] [--verifier-argv <part>...] [--path dir]',
    {
      flags: [
        { name: 'detect', value: null, required: false, description: 'Report what setup would detect and write nothing.' },
        { name: 'governance', value: 'lightweight|strict', required: false, description: 'Governance mode to record.' },
        { name: 'map', value: '<kind>', required: false, repeatable: true, description: 'Check kind to register. Follow it with --argv parts or one --argv-file.' },
        { name: 'argv', value: '<part>', required: false, repeatable: true, description: 'One argument of the command for the preceding --map. Repeat for each part. To pass a part that begins with "--", use the equals form: --argv=--filter.' },
        { name: 'argv-file', value: '<path>', required: false, description: 'Path to a file that holds the whole command for the preceding --map as one JSON array of strings, stored exactly as given. Use it for parts with spaces, pipes, quotes, or a leading "--". The file can be UTF-8 or the UTF-16LE that Windows PowerShell writes. Not with --argv or --argv-json for the same --map.' },
        { name: 'argv-json', value: '<json-array>', required: false, description: 'The same JSON array given inline. Discouraged: a shell can remove its quotation marks, as Windows PowerShell 5.1 does. Prefer --argv-file. Not with --argv or --argv-file for the same --map.' },
        { name: 'no-test', value: null, required: false, description: 'Record that the project has no test command.' },
        { name: 'verifier-argv', value: '<part>', required: false, repeatable: true, description: 'One argument of the principal verifier command. Repeat for each part.' },
        PATH_FLAG,
      ],
      examples: [
        'idefactory setup --detect',
        'idefactory setup --governance lightweight --map test --argv npm --argv test',
        'idefactory setup --governance lightweight --map unit --argv-file argv.json',
        'idefactory setup --governance lightweight --map unit --argv dotnet --argv test --argv=--filter --argv "Category=Unit"',
      ],
      notes: [
        'Setup stores each argv exactly as given and runs it without a shell. A flag that needs a value fails instead of storing a placeholder.',
        'An argv of one element that contains whitespace is refused as a shell string. Later elements may contain whitespace, pipes, and quotes.',
        'An argv file holds one JSON array, for example ["dotnet","test","--filter","Category=Unit | Category=Integration"]. Write it outside the project, such as in the system temporary directory.',
      ],
      effectsDetail: 'read-only with --detect',
    },
  ),
  leaf(['halt'], 'Set the kill switch. Mutating factory commands refuse to run.', 'idefactory halt [path]', {
    arguments: [PATH_ARG('Project directory. Defaults to the current directory.')],
    examples: ['idefactory halt'],
  }),
  leaf(['resume'], 'Clear the kill switch.', 'idefactory resume [path]', {
    arguments: [PATH_ARG('Project directory. Defaults to the current directory.')],
    examples: ['idefactory resume'],
  }),
  leaf(
    ['scrap'],
    'Remove an OpenSpec change directory and all per-change factory metadata so starting over begins from scratch.',
    'idefactory scrap <change> --by <id> --reason "text" --confirm [--delete-branch] [--principal-provider <id> --principal-subject <id>] [--json] [--path dir]',
    {
      aliasUsages: ['idefactory scrap <change> --dry-run [--json] [--path dir]'],
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'dry-run', value: null, required: false, description: 'Read-only preview of everything scrap would remove, revoke, close, or warn about. Does not take the writer lease.' },
        { name: 'confirm', value: null, required: false, description: 'Required to execute destructive scrap removal.' },
        { name: 'by', value: '<id>', required: false, description: 'Identity of the human authorizing the scrap (required unless --dry-run).' },
        { name: 'reason', value: '"text"', required: false, description: 'Audit reason recorded in decisions.md and approval revocations (required unless --dry-run).' },
        { name: 'delete-branch', value: null, required: false, description: 'Also delete the local factory/<change> git branch when it is not checked out in any worktree.' },
        ...PRINCIPAL_FLAGS,
        JSON_FLAG('Print the scrap preview or result as JSON.'),
        PATH_FLAG,
      ],
      notes: [
        `Authority: ${gateLabel('scrap-change')}.`,
        'Without --delete-branch, an existing local factory/<change> branch is kept and subsequent board claim, sync-tasks, and run calls for <change> refuse with scrapped-branch-present until a human deletes or renames it.',
        'Preserves append-only logs (.factory/decisions.md, ledger.jsonl, events.jsonl, agent histories), archived changes, project-wide lockouts, and unrelated changes. Never mutates remote trackers or pull requests.',
      ],
      examples: [
        'idefactory scrap my-change --dry-run --json',
        'idefactory scrap my-change --by alice --reason "restart from scratch" --confirm',
        'idefactory scrap my-change --by alice --reason "restart from scratch" --confirm --delete-branch',
      ],
    },
  ),
  group(
    ['triage'],
    'Investigate defects read-only, record a triage packet, and stop at a human gate before implementation.',
    'idefactory triage claim | start | record | status | approve | reject ...',
  ),
  leaf(
    ['triage', 'claim'],
    'Decide whether a cloud triage run starts for a tracker item in the configured triage state.',
    'idefactory triage claim [<change>] --work-item <id> [--snapshot <file>] [--revision N] [--run-url <url>] [--json]',
    {
      arguments: [{ name: 'change', required: false, description: 'OpenSpec change name. Defaults to the work item change field or triage-wi-<id>.' }],
      flags: [
        { name: 'work-item', value: '<id>', required: true, description: 'Tracker work item id.' },
        { name: 'snapshot', value: '<file>', required: false, description: 'Work item JSON snapshot file (required for mcp transport).' },
        { name: 'revision', value: '<N>', required: false, description: 'Work item revision number.' },
        { name: 'run-url', value: '<url>', required: false, description: 'Cloud agent run URL.' },
        JSON_FLAG('Print the claim decision and plan as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory triage claim --work-item 4821 --snapshot /tmp/wi.json --json'],
    },
  ),
  leaf(
    ['triage', 'start'],
    'Start or resume a read-only defect triage session.',
    'idefactory triage start <change> [--work-item <id>] [--triaged-by <id>] [--json]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'work-item', value: '<id>', required: false, description: 'Optional tracker work item id.' },
        { name: 'triaged-by', value: '<id>', required: false, description: 'Identity of the triaging agent.' },
        JSON_FLAG('Print the triage session as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory triage start fix-billing-dup --json'],
    },
  ),
  leaf(
    ['triage', 'record'],
    'Validate and record a structured triage packet, then stop at a human gate.',
    'idefactory triage record <change> --packet-file <file> [--triaged-by <id>] [--json]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        { name: 'packet-file', value: '<file>', required: true, description: 'Path to a triage packet JSON file outside the project worktree.' },
        { name: 'triaged-by', value: '<id>', required: false, description: 'Identity of the triaging agent.' },
        JSON_FLAG('Print the recorded state, blocked report, and any board plan as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory triage record fix-billing-dup --packet-file /tmp/triage-packet.json --json'],
    },
  ),
  leaf(
    ['triage', 'status'],
    'Show triage session state, packet presence, and human-gate status. Read-only.',
    'idefactory triage status [<change>] [--json]',
    {
      effects: READ_ONLY,
      arguments: [{ name: 'change', required: false, description: 'OpenSpec change name. Omit to list all triage records.' }],
      flags: [JSON_FLAG('Print triage status as JSON.'), PATH_FLAG],
      examples: ['idefactory triage status fix-billing-dup --json', 'idefactory triage status --json'],
    },
  ),
  leaf(
    ['triage', 'approve'],
    'Record a human decision to approve a triaged defect for implementation or close it as no-fix.',
    'idefactory triage approve <change> --approver <id> --decision <fix|no-fix> --note "<why>" [--scope <option-id>] [--principal-provider <id> --principal-subject <id>] [--json]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        APPROVER_FLAG,
        { name: 'decision', value: '<fix|no-fix>', required: true, description: 'Human decision: fix unlocks implementation; no-fix closes without implementing.' },
        NOTE_FLAG,
        { name: 'scope', value: '<option-id>', required: false, description: 'Selected fix scope option id from the triage packet.' },
        ...PRINCIPAL_FLAGS,
        JSON_FLAG('Print the approval result as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory triage approve fix-billing-dup --approver lead-human --decision fix --note "Approved minimal option A"'],
    },
  ),
  leaf(
    ['triage', 'reject'],
    'Reject a triage packet and return the change for reinvestigation.',
    'idefactory triage reject <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        APPROVER_FLAG,
        NOTE_FLAG,
        ...PRINCIPAL_FLAGS,
        JSON_FLAG('Print the rejection result as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory triage reject fix-billing-dup --approver lead-human --note "Repro misses retry path"'],
    },
  ),
  group(
    ['plan'],
    'Human plan review gate commands.',
    'idefactory plan approve <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]',
    [['plan', 'approve']],
  ),
  leaf(
    ['plan', 'approve'],
    'Record a human plan approval bound to the current value-brief.md and tasks.md SHA-256 digest.',
    'idefactory plan approve <change> --approver <id> --note "<why>" [--principal-provider <id> --principal-subject <id>] [--json]',
    {
      arguments: [CHANGE_ARG],
      flags: [
        APPROVER_FLAG,
        NOTE_FLAG,
        ...PRINCIPAL_FLAGS,
        JSON_FLAG('Print the plan approval record as JSON.'),
        PATH_FLAG,
      ],
      examples: ['idefactory plan approve add-auth --approver human-po --note "Reviewed value brief and vertical slices"'],
      notes: [
        'Binds the approval to the SHA-256 digest of openspec/changes/<change>/value-brief.md (when present) and tasks.md.',
        'Any subsequent edit to value-brief.md or tasks.md invalidates the approval until re-approved.',
        'Under governance policy version 2, requires --principal-provider and --principal-subject matching --approver.',
      ],
    },
  ),
];

const GROUP_PATHS = new Set(
  COMMANDS.filter((entry) => COMMANDS.some(
    (other) => other.path.length > entry.path.length
      && entry.path.every((word, index) => other.path[index] === word),
  )).map((entry) => entry.path.join(' ')),
);

export const ATTEMPT_PRECONDITIONS = [
  {
    state: 'red-confirmed',
    text: 'Needs a stored failing red from "verify run --red". A red cannot be supplied in the transition payload.',
  },
  {
    state: 'security-checking',
    text: 'From verifying it is only for work that requires the security stage: securityProfile security-sensitive, or a security-patterned check. Other work goes from verifying to awaiting-review.',
  },
  {
    state: 'awaiting-review',
    text: 'Needs passing check evidence for every required check. Security-sensitive work cannot go straight from verifying; it goes through security-checking, whose exit needs verdict ACCEPT and a securityReviewerId that differs from the implementer.',
  },
  {
    state: 'accepted',
    text: 'Needs a reviewerId (in evidence or already on the attempt) and a verdict of ACCEPT if a verdict is given. An attempt with a no-red method also needs an ACCEPT "method review" from a reviewer other than the implementer.',
  },
  {
    state: 'rejected',
    text: 'From awaiting-review it needs a reviewerId. From security-checking it needs verdict REJECT and a securityReviewerId that differs from the implementer. Optional findings are stored with the verdict. A clean rejection below the cap opens the next attempt; the capping rejection and integrity violations write a lockout.',
  },
];

const GATED_COMMANDS = {
  approve: 'record-approval',
  resume: 'resume',
  'lockout resolve': 'resolve-lockout',
  'red waive': 'waive-red',
  'red reuse': 'reuse-red',
  'red invalidate': 'red-invalidate',
  'attempt reopen': 'reopen-attempt',
  'attempt repoint': 'attempt-repoint',
  'attempt abandon': 'abandon-attempt',
  'attempt accept': 'review-attempt',
  'attempt reject': 'review-attempt',
  'method review': 'method-review',
  'triage approve': 'triage-approve',
  'plan approve': 'plan-approve',
  'accept-outcome': 'accept-outcome',
  accept: 'outcome-accept',
  'confirm-done': 'confirm-done',
  'triage reject': 'triage-reject',
};

const GATED_NOTES = {
  'sync-tasks': [`--apply, which decides a reconciliation: ${gateLabel('apply-reconciliation')}.`],
  'attempt transition': [`accepted or rejected by a reviewer: ${gateLabel('review-attempt')}.`],
  run: [
    'Authority levels: agent means the agent doing the work may take the action. independent means an identity other than the implementer\'s is required, which may be an agent. human means a person must decide.',
    'Enforcement labels: none means the CLI checks nothing about who acts. identity means the CLI checks that the supplied identity differs from the implementer\'s or the locked agent\'s, which does not prove a person. principal means the policy version 2 verifier confirms the identity.',
    `--new-run within run.maxNewRunsPerDay: ${gateLabel('new-run')}.`,
    `--new-run after max-tokens or max-cost: ${gateLabel('new-run-spend')}.`,
    `--accept-baseline with --reason: ${gateLabel('accept-baseline')}.`,
  ],
};

for (const entry of COMMANDS) {
  const key = pathKey(entry);
  if (GATED_COMMANDS[key]) entry.authority = GATED_COMMANDS[key];
  if (GATED_NOTES[key]) entry.notes = [...(entry.notes || []), ...GATED_NOTES[key]];
}

export function pathKey(entry) {
  return entry.path.join(' ');
}

export function isGroup(entry) {
  return GROUP_PATHS.has(pathKey(entry));
}

export function findEntry(words) {
  const key = words.join(' ');
  return COMMANDS.find((entry) => pathKey(entry) === key) || null;
}

/**
 * Resolve leading words to the longest matching command path. Words after the
 * match are ignored; they are values such as an attempt id.
 * @param {string[]} words
 * @returns {{ entry: object|null, matched: string[], unknown: string }}
 */
export function resolveTopic(words) {
  let entry = null;
  let matched = [];
  for (let size = Math.min(words.length, 3); size >= 1; size -= 1) {
    const candidate = findEntry(words.slice(0, size));
    if (candidate) {
      entry = candidate;
      matched = words.slice(0, size);
      break;
    }
  }
  return { entry, matched, unknown: words[0] || '' };
}

export function subcommandsOf(entry) {
  return COMMANDS.filter((other) => other.path.length === entry.path.length + 1
    && entry.path.every((word, index) => other.path[index] === word));
}

export function effectsOf(entry) {
  if (entry.effects) return entry.effects;
  const kinds = new Set(subcommandsOf(entry).map(effectsOf));
  return kinds.size === 1 ? [...kinds][0] : 'varies';
}

export function effectsLine(entry) {
  if (entry.effectsDetail) return `${entry.effects === READ_ONLY ? 'read-only' : 'writes project state'}, ${entry.effectsDetail}`;
  return entry.effects === READ_ONLY ? 'read-only' : 'writes project state';
}

export function attemptLifecycle() {
  const guarded = new Set(ATTEMPT_PRECONDITIONS.map((item) => item.state));
  return {
    states: [...ATTEMPT_STATES],
    transitions: ATTEMPT_STATES.map((state) => ({ from: state, to: [...(TRANSITIONS[state] || [])] })),
    evidence: Object.entries(SUPPLIED_EVIDENCE_TYPES).map(([key, type]) => ({ key, type })),
    preconditions: ATTEMPT_PRECONDITIONS
      .filter((item) => guarded.has(item.state))
      .map((item) => ({ state: item.state, text: item.text })),
  };
}

function hasLifecycle(entry) {
  return pathKey(entry) === 'attempt transition';
}

function describeFlag(flag) {
  const name = flag.value ? `--${flag.name} ${flag.value}` : `--${flag.name}`;
  const tags = [flag.required ? 'required' : 'optional'];
  if (flag.repeatable) tags.push('repeatable');
  return { label: name, text: `(${tags.join(', ')}) ${flag.description}` };
}

function table(rows) {
  const width = Math.max(...rows.map((row) => row.label.length));
  return rows.map((row) => `  ${row.label.padEnd(width)}  ${row.text}`);
}

export function renderText(entry) {
  const lines = [`idefactory ${pathKey(entry)} - ${entry.summary}`, '', 'Usage:', `  ${entry.usage}`];
  for (const alias of entry.aliasUsages || []) lines.push(`  ${alias}`);
  if (isGroup(entry)) {
    lines.push('', 'Subcommands:');
    lines.push(...table(subcommandsOf(entry).map((sub) => ({
      label: sub.path[sub.path.length - 1],
      text: sub.summary,
    }))));
    lines.push('', `Run "idefactory help ${pathKey(entry)} <subcommand>" for details.`);
    return `${lines.join('\n')}\n`;
  }
  lines.push('', `Effects: ${effectsLine(entry)}`);
  if (entry.authority) lines.push(`Authority: ${gateLabel(entry.authority)}.`);
  if (entry.arguments.length) {
    lines.push('', 'Arguments:');
    lines.push(...table(entry.arguments.map((arg) => ({
      label: arg.repeatable ? `<${arg.name}>...` : `<${arg.name}>`,
      text: `(${arg.required ? 'required' : 'optional'}) ${arg.description}`,
    }))));
  }
  if (entry.flags.length) {
    lines.push('', 'Flags:');
    lines.push(...table(entry.flags.map(describeFlag)));
  }
  if (entry.notes?.length) {
    lines.push('', 'Notes:');
    for (const note of entry.notes) lines.push(`  ${note}`);
  }
  if (entry.examples.length) {
    lines.push('', 'Examples:');
    for (const example of entry.examples) lines.push(`  ${example}`);
  }
  if (hasLifecycle(entry)) lines.push('', ...lifecycleText());
  return `${lines.join('\n')}\n`;
}

function lifecycleText() {
  const lifecycle = attemptLifecycle();
  const lines = ['Attempt lifecycle:', '', 'States and allowed transitions:'];
  const width = Math.max(...lifecycle.transitions.map((item) => item.from.length));
  for (const item of lifecycle.transitions) {
    lines.push(`  ${item.from.padEnd(width)}  ->  ${item.to.length ? item.to.join(', ') : '(final)'}`);
  }
  lines.push('', 'Evidence keys (JSON object passed to --evidence or --evidence-file):');
  const keyWidth = Math.max(...lifecycle.evidence.map((item) => item.key.length));
  for (const item of lifecycle.evidence) lines.push(`  ${item.key.padEnd(keyWidth)}  ${item.type}`);
  lines.push('', 'Entering a state:');
  for (const item of lifecycle.preconditions) lines.push(`  ${item.state}: ${item.text}`);
  return lines;
}

function jsonFlag(flag) {
  return {
    name: flag.name,
    value: flag.value || null,
    required: Boolean(flag.required),
    repeatable: Boolean(flag.repeatable),
    description: flag.description,
  };
}

export function renderJson(entry) {
  const doc = {
    schemaVersion: HELP_SCHEMA_VERSION,
    command: pathKey(entry),
    summary: entry.summary,
    usage: entry.usage,
    effects: effectsOf(entry),
    arguments: entry.arguments.map((arg) => ({
      name: arg.name,
      required: Boolean(arg.required),
      repeatable: Boolean(arg.repeatable),
      description: arg.description,
    })),
    flags: entry.flags.map(jsonFlag),
    examples: [...entry.examples],
  };
  if (entry.aliasUsages?.length) doc.aliasUsages = [...entry.aliasUsages];
  if (entry.notes?.length) doc.notes = [...entry.notes];
  if (isGroup(entry)) {
    doc.subcommands = subcommandsOf(entry).map((sub) => ({
      command: pathKey(sub),
      summary: sub.summary,
      usage: sub.usage,
    }));
  }
  if (hasLifecycle(entry)) doc.lifecycle = attemptLifecycle();
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export function renderCommandList() {
  return `${JSON.stringify({
    schemaVersion: HELP_SCHEMA_VERSION,
    commands: COMMANDS.map((entry) => ({
      command: pathKey(entry),
      summary: entry.summary,
      usage: entry.usage,
    })),
  }, null, 2)}\n`;
}

function failureHelp() {
  const codes = Object.entries(BLOCKED_TABLE).map(([code, row]) => {
    const recovery = row.options.map((entry) => ({
      command: entry.command,
      actor: actorFor(AUTHORITY[entry.id]),
      requires: entry.requires,
    }));
    return {
      code,
      retry: row.retry,
      actors: [...new Set(['human', ...recovery.map((option) => option.actor)])],
      description: row.message,
      recovery,
    };
  });
  return {
    schemaVersion: HELP_SCHEMA_VERSION,
    command: 'help failures',
    codes,
    guidance: [
      'Actors and recovery commands depend on current state and project authority; the failure report identifies what is supported now.',
      'For invalid usage, run idefactory help <command> to inspect the invocation; any user may read help.',
      'Text failures include a Next: line; JSON failures include a blocked report with actor, retry and recovery.',
      'If no recovery is supported, a person must decide what to do. Do not blindly retry an unexpected failure.',
      'A failed command in an initialized project appends a sanitized command.error event when available; successful read-only commands write nothing.',
    ],
  };
}

function renderFailureHelp(json) {
  const help = failureHelp();
  if (json) return `${JSON.stringify(help, null, 2)}\n`;
  const lines = ['Failure codes:', ...help.codes.map((row) => {
    const commands = row.recovery.map((entry) => entry.command).join('; ') || 'no generally supported recovery';
    return `  ${row.code}: retry ${row.retry}; actors ${row.actors.join(', ')}; ${commands}`;
  }), '', ...help.guidance];
  return `${lines.join('\n')}\n`;
}

export function unknownTopicMessage(words) {
  const { entry, matched } = resolveTopic(words);
  if (entry && isGroup(entry)) {
    const names = subcommandsOf(entry).map((sub) => sub.path[sub.path.length - 1]);
    return `Unknown help topic: ${words.slice(0, matched.length + 1).join(' ')}\n`
      + `Subcommands of ${pathKey(entry)}: ${names.join(', ')}`;
  }
  const names = COMMANDS.filter((item) => item.path.length === 1).map((item) => item.path[0]);
  return `Unknown help topic: ${words[0]}\nCommands: ${names.join(', ')}`;
}

/**
 * Collect help topic words from argv: skip flags, the value of --path, and
 * the "help" command word when present.
 * @param {string[]} argv
 */
export function topicWords(argv) {
  const words = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--') break;
    if (token === '--path') {
      i += 1;
      continue;
    }
    if (token.startsWith('-')) continue;
    words.push(token);
  }
  return words;
}

/**
 * Answer a help request.
 * @param {string[]} argv
 * @param {{ explicitHelp: boolean, globalText: string }} options
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
export function answerHelp(argv, { explicitHelp, globalText }) {
  const json = argv.slice(0, argv.indexOf('--') === -1 ? argv.length : argv.indexOf('--')).includes('--json');
  let words = topicWords(argv);
  if (words[0] === 'help') words = words.slice(1);
  if (words.length === 0) {
    return { code: 0, stdout: json ? renderCommandList() : `${globalText}\nRun idefactory help failures for failure codes and recovery guidance.\n`, stderr: '' };
  }
  if (explicitHelp && words.length === 1 && words[0] === 'failures') {
    return { code: 0, stdout: renderFailureHelp(json), stderr: '' };
  }
  const { entry, matched } = resolveTopic(words);
  if (!entry) {
    if (explicitHelp) return { code: 1, stdout: '', stderr: `${unknownTopicMessage(words)}\n` };
    return { code: 0, stdout: `${globalText}\nRun idefactory help failures for failure codes and recovery guidance.\n`, stderr: '' };
  }
  if (explicitHelp && isGroup(entry) && words.length > matched.length) {
    return { code: 1, stdout: '', stderr: `${unknownTopicMessage(words)}\n` };
  }
  return { code: 0, stdout: json ? renderJson(entry) : renderText(entry), stderr: '' };
}
