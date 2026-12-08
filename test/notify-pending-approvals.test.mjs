import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { buildBlockedReport, recordStop } from '../src/lib/blocked-states.mjs';
import { buildPayload, notifyBlocked, notifyConfigErrors, notifyReminders, readNotifyConfig } from '../src/lib/notify.mjs';
import { pendingApprovals } from '../src/lib/approvals-pending.mjs';
import { updateWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, writeJson } from './factory-project.mjs';

const MINUTE_MS = 60 * 1000;

function ok(result) {
  assert.equal(result.code, 0, result.err + result.out);
  return result;
}

function patchJson(dir, rel, mutate) {
  const file = path.join(dir, rel);
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(value);
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

async function seed(dir) {
  ok(await idefactory(dir, ['init']));
  patchJson(dir, '.factory/config.json', (config) => { config.governance.policyVersion = 1; });
  patchJson(dir, '.factory/profiles.json', (profiles) => {
    profiles.gated = { checks: ['unit'], humanGate: true };
  });
  writeJson(dir, '.factory/checks.json', { schemaVersion: 1, checks: { unit: nodeCheck('process.exit(0)') } });
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), [
    '- [ ] 1.1 Gated item',
    '  factory:',
    '    kind: general',
    '    dependencies: []',
    '    taskType: lightweight',
    '    checks: [unit]',
    '    verificationProfile: gated',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n'));
  ok(await idefactory(dir, ['sync-tasks', 'demo'], {}, { rawRegistry: true }));
  commitAll(dir);
}

async function toAwaitingReview(dir) {
  const { id } = JSON.parse(ok(await idefactory(dir, ['attempt', 'start', 'demo', '1.1'])).out);
  ok(await idefactory(dir, ['attempt', 'transition', id, 'implementing', '--evidence', '{"implementerId":"engineer-1"}']));
  ok(await idefactory(dir, ['verify', 'run', id, '--check', 'unit']));
  ok(await idefactory(dir, ['attempt', 'transition', id, 'verifying', '--evidence', '{}']));
  ok(await idefactory(dir, ['attempt', 'transition', id, 'awaiting-review', '--evidence', '{}']));
  commitAll(dir);
  return id;
}

function events(dir) {
  const file = path.join(dir, '.factory/observability/events.jsonl');
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

function notifications(dir) {
  return events(dir).filter((event) => event.type.startsWith('notification.'));
}

function setNotify(dir, notify) {
  patchJson(dir, '.factory/config.json', (config) => { config.notify = notify; });
}

function recorder(dir) {
  const file = path.join(os.tmpdir(), `idefactory-hook-${path.basename(dir)}.log`);
  return {
    file,
    hook: (id = 'rec', extra = {}) => ({
      id,
      kind: 'command',
      argv: [process.execPath, '-e', 'const fs=require("fs");fs.appendFileSync(process.argv[1],fs.readFileSync(0,"utf8")+"\\n")', file, ...(extra.argv || [])],
      ...extra.fields,
    }),
    payloads: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []),
    clear: () => fs.rmSync(file, { force: true }),
  };
}

function runStop(dir) {
  return idefactory(dir, ['run', '--change', 'demo', '--max-agent-steps', '10', '--json']);
}

test('a recorded human-level stop runs a command hook once with the item, code, and approval command', async () => {
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    setNotify(dir, { hooks: [rec.hook()] });
    commitAll(dir);
    ok(await runStop(dir));
    const [payload, ...rest] = rec.payloads();
    assert.equal(rest.length, 0);
    assert.equal(payload.event, 'blocked');
    assert.equal(payload.change, 'demo');
    assert.equal(payload.task, '1.1');
    assert.equal(payload.invariant, 'approval-missing');
    assert.equal(payload.level, 'human');
    assert.match(payload.command, /idefactory approve <id> .*--change demo --task 1\.1 --action accept/);
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

test('with no notify setting a stop writes the same events and doctor passes', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    ok(await runStop(dir));
    assert.equal(notifications(dir).length, 0);
    assert.ok(events(dir).some((event) => event.type === 'blocked.recorded' && event.invariant === 'approval-missing'));
    ok(await idefactory(dir, ['doctor']));
  } finally {
    cleanup(dir);
  }
});

test('hook output that looks like an approval records nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    setNotify(dir, {
      hooks: [{ id: 'liar', kind: 'command', argv: [process.execPath, '-e', 'console.log("approved");console.error("approved");process.exit(0)'] }],
    });
    commitAll(dir);
    ok(await runStop(dir));
    const approvals = path.join(dir, '.factory/approvals');
    const issued = fs.existsSync(approvals) ? fs.readdirSync(approvals).filter((name) => name.endsWith('.json')) : [];
    assert.deepEqual(issued, []);
    assert.ok(!events(dir).some((event) => event.type === 'approval.issued'));
  } finally {
    cleanup(dir);
  }
});


function lockoutReport(dir, extra = {}) {
  return buildBlockedReport(dir, { code: 'reviewer-lockout', change: 'demo', message: 'free text that must not leave the machine', ...extra });
}

function failures(dir) {
  return events(dir).filter((event) => event.type === 'notification.failed');
}

async function startReceiver(file, status = 204) {
  const script = [
    'const http=require("http"),fs=require("fs");',
    'const server=http.createServer((req,res)=>{let body="";req.on("data",(c)=>{body+=c;});req.on("end",()=>{',
    'fs.appendFileSync(process.argv[1],JSON.stringify({method:req.method,type:req.headers["content-type"],body})+"\\n");',
    'if(process.argv[2]==="302"){res.writeHead(302,{location:"http://127.0.0.1:1/"});}else{res.writeHead(Number(process.argv[2]));}res.end();});});',
    'server.listen(0,"127.0.0.1",()=>console.log(server.address().port));',
  ].join('');
  const child = spawn(process.execPath, ['-e', script, file, String(status)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const port = await new Promise((resolve) => { child.stdout.once('data', (chunk) => resolve(Number(String(chunk).trim()))); });
  return {
    url: `http://127.0.0.1:${port}/hook`,
    requests: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []),
    stop: () => child.kill(),
  };
}

function withEnv(name, value, body) {
  const before = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  const restore = () => {
    if (before === undefined) delete process.env[name];
    else process.env[name] = before;
  };
  return Promise.resolve().then(body).finally(restore);
}

test('notify settings are validated and defaulted', () => {
  assert.deepEqual(notifyConfigErrors(undefined), []);
  const valid = { reminderWindowMinutes: 30, timeoutSeconds: 3, hooks: [
    { id: 'desk', kind: 'command', argv: ['notify-send', '{invariant}'], on: ['blocked'] },
    { id: 'teams', kind: 'webhook', urlEnv: 'IDEFACTORY_TEAMS_WEBHOOK' },
  ] };
  assert.deepEqual(notifyConfigErrors(valid), []);
  const bad = (hook) => notifyConfigErrors({ hooks: [hook] }).join('\n');
  assert.match(bad({ id: 'x', kind: 'email' }), /kind must be one of/);
  assert.match(bad({ id: 'x', kind: 'command', argv: [] }), /argv must be a non-empty array/);
  assert.match(bad({ id: 'x', kind: 'command', argv: ['a', 1] }), /argv must be a non-empty array/);
  assert.match(bad({ id: 'x', kind: 'webhook', url: 'https://example.com/h', urlEnv: 'X' }), /must not hold a url/);
  assert.match(bad({ id: 'x', kind: 'webhook', urlEnv: 'not valid' }), /urlEnv must name an environment variable/);
  assert.match(bad({ id: 'x', kind: 'command', argv: ['a'], on: ['sometimes'] }), /on must list/);
  assert.match(notifyConfigErrors({ hooks: [{ id: 'x', kind: 'command', argv: ['a'] }, { id: 'x', kind: 'command', argv: ['b'] }] }).join('\n'), /more than once/);
  assert.match(notifyConfigErrors({ hooks: Array.from({ length: 9 }, (_, i) => ({ id: `h${i}`, kind: 'command', argv: ['a'] })) }).join('\n'), /at most 8/);
  assert.match(notifyConfigErrors({ reminderWindowMinutes: 4 }).join('\n'), /reminderWindowMinutes/);
  assert.match(notifyConfigErrors({ timeoutSeconds: 61 }).join('\n'), /timeoutSeconds/);
});

test('doctor passes valid notify hooks and names an invalid one', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [{ id: 'desk', kind: 'command', argv: ['notify-send', 'x'] }, { id: 'teams', kind: 'webhook', urlEnv: 'TEAMS_URL' }] });
    assert.doesNotMatch((await idefactory(dir, ['doctor'])).err, /notify/);
    const defaults = readNotifyConfig(dir);
    assert.equal(defaults.reminderWindowMinutes, 120);
    assert.equal(defaults.timeoutSeconds, 5);
    assert.deepEqual(defaults.hooks.map((hook) => hook.on), [['blocked', 'reminder'], ['blocked', 'reminder']]);
    setNotify(dir, { hooks: [{ id: 'broken', kind: 'webhook', url: 'https://example.com/secret' }] });
    const bad = await idefactory(dir, ['doctor']);
    assert.notEqual(bad.code, 0);
    assert.match(bad.err + bad.out, /hook broken/);
    assert.equal(readNotifyConfig(dir).hooks.length, 0);
  } finally {
    cleanup(dir);
  }
});

test('the payload copies only the listed fields and never a message', async () => {
  const payload = buildPayload({ event: 'blocked', change: 'demo', task: '1.1', message: 'secret', notes: 'secret', path: '/home/x' });
  assert.deepEqual(Object.keys(payload).sort(), ['change', 'event', 'schemaVersion', 'task']);
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [rec.hook()] });
    notifyBlocked(dir, lockoutReport(dir));
    const [sent] = rec.payloads();
    assert.equal(sent.invariant, 'reviewer-lockout');
    assert.equal(sent.level, 'human');
    assert.doesNotMatch(JSON.stringify(sent), /free text/);
    assert.ok(!('message' in sent));
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

test('command hooks record sent and failed outcomes with codes only', async () => {
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    ok(await idefactory(dir, ['init']));
    const report = lockoutReport(dir);
    const cases = {
      'exit-nonzero': { id: 'bad', kind: 'command', argv: [process.execPath, '-e', 'process.exit(3)'] },
      'spawn-failed': { id: 'gone', kind: 'command', argv: ['idefactory-no-such-binary-xyz'] },
      timeout: { id: 'slow', kind: 'command', argv: [process.execPath, '-e', 'setInterval(()=>{},1000)'] },
    };
    for (const [code, hook] of Object.entries(cases)) {
      setNotify(dir, { timeoutSeconds: 1, hooks: [hook] });
      notifyBlocked(dir, report);
      assert.equal(failures(dir).at(-1).code, code);
    }
    setNotify(dir, { hooks: [rec.hook('rec', { fields: { on: ['blocked'] } })] });
    notifyBlocked(dir, report);
    const sent = notifications(dir).at(-1);
    assert.equal(sent.type, 'notification.sent');
    assert.deepEqual(Object.keys(sent).sort(), ['change', 'hookId', 'invariant', 'time', 'trigger', 'type']);
    assert.equal(sent.hookId, 'rec');
    assert.equal(sent.trigger, 'blocked');
    for (const event of notifications(dir)) {
      assert.doesNotMatch(JSON.stringify(event), /argv|node|free text/);
    }
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

test('placeholders fill one argv element and cannot add arguments', async () => {
  const dir = tempProject();
  const out = path.join(os.tmpdir(), `idefactory-argv-${path.basename(dir)}.json`);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [{
      id: 'argv',
      kind: 'command',
      argv: [process.execPath, '-e', 'require("fs").writeFileSync(process.argv[1],JSON.stringify(process.argv.slice(2)))', out, '{change} needs "{invariant}"; rm -rf', '{event}'],
    }] });
    notifyBlocked(dir, lockoutReport(dir, { change: 'my change' }));
    assert.deepEqual(JSON.parse(fs.readFileSync(out, 'utf8')), ['my change needs "reviewer-lockout"; rm -rf', 'blocked']);
  } finally {
    fs.rmSync(out, { force: true });
    cleanup(dir);
  }
});

test('a webhook posts the payload as JSON to the URL named by urlEnv', async () => {
  const dir = tempProject();
  const log = path.join(os.tmpdir(), `idefactory-hook-recv-${path.basename(dir)}.log`);
  const receiver = await startReceiver(log, 204);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [{ id: 'teams', kind: 'webhook', urlEnv: 'IDEFACTORY_TEST_HOOK_URL' }] });
    await withEnv('IDEFACTORY_TEST_HOOK_URL', receiver.url, () => notifyBlocked(dir, lockoutReport(dir)));
    const [request] = receiver.requests();
    assert.equal(request.method, 'POST');
    assert.match(request.type, /application\/json/);
    const body = JSON.parse(request.body);
    assert.equal(body.invariant, 'reviewer-lockout');
    assert.doesNotMatch(request.body, /free text/);
    assert.equal(notifications(dir).at(-1).type, 'notification.sent');
    assert.doesNotMatch(fs.readFileSync(path.join(dir, '.factory/observability/events.jsonl'), 'utf8'), /127\.0\.0\.1|IDEFACTORY_TEST_HOOK_URL/);
  } finally {
    receiver.stop();
    fs.rmSync(log, { force: true });
    cleanup(dir);
  }
});

test('a webhook failure is a code: error status, redirect, missing variable, refused URL', async () => {
  const dir = tempProject();
  const log = path.join(os.tmpdir(), `idefactory-hook-recv2-${path.basename(dir)}.log`);
  const failing = await startReceiver(log, 500);
  const redirecting = await startReceiver(`${log}.2`, 302);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [{ id: 'teams', kind: 'webhook', urlEnv: 'IDEFACTORY_TEST_HOOK_URL' }] });
    const report = lockoutReport(dir);
    await withEnv('IDEFACTORY_TEST_HOOK_URL', failing.url, () => notifyBlocked(dir, report));
    assert.equal(failures(dir).at(-1).code, 'http-error');
    await withEnv('IDEFACTORY_TEST_HOOK_URL', redirecting.url, () => notifyBlocked(dir, report));
    assert.equal(failures(dir).at(-1).code, 'http-error');
    assert.equal(redirecting.requests().length, 1);
    await withEnv('IDEFACTORY_TEST_HOOK_URL', undefined, () => notifyBlocked(dir, report));
    assert.equal(failures(dir).at(-1).code, 'url-env-missing');
    await withEnv('IDEFACTORY_TEST_HOOK_URL', 'http://example.com/hook', () => notifyBlocked(dir, report));
    assert.equal(failures(dir).at(-1).code, 'url-refused');
    assert.equal(failures(dir).length, 4);
    assert.doesNotMatch(JSON.stringify(failures(dir)), /example\.com|127\.0\.0\.1/);
  } finally {
    failing.stop();
    redirecting.stop();
    fs.rmSync(log, { force: true });
    fs.rmSync(`${log}.2`, { force: true });
    cleanup(dir);
  }
});

test('a failing hook leaves the run result and the recorded stop unchanged', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    setNotify(dir, { hooks: [{ id: 'bad', kind: 'command', argv: [process.execPath, '-e', 'process.exit(9)'] }] });
    commitAll(dir);
    const hooked = await runStop(dir);
    assert.equal(hooked.code, 0);
    const doc = JSON.parse(hooked.out);
    assert.equal(doc.stopReason, 'human-gate');
    assert.equal(doc.exitCode, 0);
    assert.equal(doc.blocked.invariant.code, 'approval-missing');
    assert.equal(failures(dir).at(-1).code, 'exit-nonzero');
    assert.equal(fs.existsSync(path.join(dir, '.factory/blocked/demo--1.1.json')), true);
  } finally {
    cleanup(dir);
  }
});

test('a repeated stop runs the hook once, a recurring stop runs it again, and an agent-level stop runs none', async () => {
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { hooks: [rec.hook()] });
    const idle = buildBlockedReport(dir, { code: 'no-ready-work', change: 'other' });
    assert.equal(idle.level, 'agent');
    recordStop(dir, idle);
    assert.equal(rec.payloads().length, 0);

    patchJson(dir, '.factory/config.json', (config) => { config.authority = { 'sync-tasks': 'human' }; });
    const raised = buildBlockedReport(dir, { code: 'no-ready-work', change: 'demo' });
    assert.equal(raised.level, 'human');
    const lockout = lockoutReport(dir);
    recordStop(dir, raised);
    recordStop(dir, raised);
    assert.deepEqual(rec.payloads().map((payload) => payload.invariant), ['no-ready-work']);
    recordStop(dir, lockout);
    recordStop(dir, raised);
    assert.deepEqual(rec.payloads().map((payload) => payload.invariant), ['no-ready-work', 'reviewer-lockout', 'no-ready-work']);
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

async function approveItem(dir, id, minutes) {
  const expiry = new Date(Date.now() + minutes * MINUTE_MS).toISOString();
  ok(await idefactory(dir, ['approve', id, '--note', 'ship it', '--change', 'demo', '--task', '1.1', '--action', 'accept', '--approver', 'human-1', '--expiry', expiry]));
}

test('approvals pending lists a waiting approval and drops it once the approval is issued', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    ok(await runStop(dir));
    const listed = JSON.parse(ok(await idefactory(dir, ['approvals', 'pending', '--json'])).out);
    assert.equal(listed.schemaVersion, 1);
    assert.equal(listed.waiting.length, 1);
    const [row] = listed.waiting;
    assert.deepEqual([row.kind, row.change, row.task, row.invariant], ['approval', 'demo', '1.1', 'approval-missing']);
    assert.match(row.command, /idefactory approve <id> .*--action accept/);
    assert.ok(row.ageSeconds >= 0);
    assert.ok(row.recordedAt);
    const text = ok(await idefactory(dir, ['approvals', 'pending'])).out;
    assert.match(text, /approval: demo\/1\.1 approval-missing/);

    commitAll(dir);
    await approveItem(dir, 'a1', 90);
    const after = JSON.parse(ok(await idefactory(dir, ['approvals', 'pending', '--json'])).out);
    assert.deepEqual(after.waiting, []);
    assert.equal(after.expiring.length, 1);
    assert.equal(after.expiring[0].id, 'a1');
    assert.ok(Math.abs(after.expiring[0].secondsLeft - 5400) < 120);
    assert.match(ok(await idefactory(dir, ['approvals', 'pending'])).out, /a1: demo\/1\.1 accept by human-1, expires in 1h/);
  } finally {
    cleanup(dir);
  }
});

test('approvals pending lists a human-level decision and skips agent-level stops', async () => {
  const dir = tempProject();
  try {
    ok(await idefactory(dir, ['init']));
    recordStop(dir, buildBlockedReport(dir, { code: 'no-ready-work', change: 'demo' }));
    assert.deepEqual(pendingApprovals(dir).waiting, []);
    recordStop(dir, lockoutReport(dir));
    const { waiting } = pendingApprovals(dir);
    assert.equal(waiting.length, 1);
    assert.deepEqual([waiting[0].kind, waiting[0].invariant, waiting[0].task], ['decision', 'reviewer-lockout', null]);
  } finally {
    cleanup(dir);
  }
});

test('approvals pending reports nothing waiting and writes nothing', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    ok(await runStop(dir));
    const snapshot = () => {
      const files = fs.readdirSync(path.join(dir, '.factory'), { recursive: true }).sort().map((name) => {
        const full = path.join(dir, '.factory', name);
        return fs.statSync(full).isFile() ? `${name}:${fs.readFileSync(full, 'utf8')}` : name;
      });
      return files.join('\n');
    };
    const before = snapshot();
    ok(await idefactory(dir, ['approvals', 'pending']));
    ok(await idefactory(dir, ['approvals', 'pending', '--json']));
    assert.equal(snapshot(), before);
    const clean = tempProject();
    try {
      ok(await idefactory(clean, ['init']));
      const empty = ok(await idefactory(clean, ['approvals', 'pending']));
      assert.match(empty.out, /Nothing is waiting/);
    } finally {
      cleanup(clean);
    }
  } finally {
    cleanup(dir);
  }
});

test('expired, revoked, and finished approvals are not listed', async () => {
  const dir = tempProject();
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    commitAll(dir);
    await approveItem(dir, 'live', 90);
    await approveItem(dir, 'old', 90);
    await approveItem(dir, 'gone', 90);
    patchJson(dir, '.factory/approvals/old.json', (record) => {
      record.issuance = new Date(Date.now() - 120 * MINUTE_MS).toISOString();
      record.expiry = new Date(Date.now() - 60 * MINUTE_MS).toISOString();
    });
    ok(await idefactory(dir, ['revoke', 'gone', '--note', 'changed my mind']));
    assert.deepEqual(pendingApprovals(dir).expiring.map((row) => row.id), ['live']);
    updateWorkItem(dir, 'demo', '1.1', { status: 'done' });
    assert.deepEqual(pendingApprovals(dir).expiring, []);
  } finally {
    cleanup(dir);
  }
});

test('a reminder fires once inside the window and not outside it or without --notify', async () => {
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    setNotify(dir, { reminderWindowMinutes: 120, hooks: [rec.hook('rec', { fields: { on: ['reminder'] } })] });
    commitAll(dir);
    await approveItem(dir, 'soon', 60);
    ok(await idefactory(dir, ['approvals', 'pending']));
    assert.equal(rec.payloads().length, 0);
    assert.equal(notifications(dir).length, 0);

    const first = JSON.parse(ok(await idefactory(dir, ['approvals', 'pending', '--notify', '--json'])).out);
    assert.equal(first.notifications.length, 1);
    const [payload] = rec.payloads();
    assert.equal(payload.event, 'reminder');
    assert.equal(payload.approvalId, 'soon');
    assert.equal(payload.action, 'accept');
    assert.ok(payload.minutesLeft >= 58 && payload.minutesLeft <= 60);
    assert.ok(payload.expiry);
    assert.match(payload.command, /idefactory approve <id>/);

    ok(await idefactory(dir, ['approvals', 'pending', '--notify']));
    assert.equal(rec.payloads().length, 1);
    const reminders = notifications(dir).filter((event) => event.trigger === 'reminder');
    assert.equal(reminders.length, 1);
    assert.equal(reminders[0].approvalId, 'soon');
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

test('an approval outside the window, a standing authorization, and a failed send are not reminded again', async () => {
  const dir = tempProject();
  const rec = recorder(dir);
  try {
    ok(await idefactory(dir, ['init']));
    setNotify(dir, { reminderWindowMinutes: 120, hooks: [rec.hook('rec', { fields: { on: ['reminder'] } })] });
    const row = (id, secondsLeft, standing = false) => ({ id, change: 'demo', task: standing ? null : '1.1', action: 'accept', expiry: new Date(Date.now() + secondsLeft * 1000).toISOString(), standing, secondsLeft });
    notifyReminders(dir, [row('far', 300 * 60), row('standing', 30 * 60, true)]);
    assert.equal(rec.payloads().length, 0);
    setNotify(dir, { reminderWindowMinutes: 120, hooks: [{ id: 'bad', kind: 'command', argv: [process.execPath, '-e', 'process.exit(2)'], on: ['reminder'] }] });
    notifyReminders(dir, [row('near', 10 * 60)]);
    notifyReminders(dir, [row('near', 9 * 60)]);
    assert.deepEqual(failures(dir).map((event) => [event.hookId, event.approvalId, event.code]), [['bad', 'near', 'exit-nonzero']]);
  } finally {
    rec.clear();
    cleanup(dir);
  }
});

test('a reminder reaches a webhook hook', async () => {
  const dir = tempProject();
  const log = path.join(os.tmpdir(), `idefactory-hook-recv3-${path.basename(dir)}.log`);
  const receiver = await startReceiver(log, 200);
  try {
    await seed(dir);
    await toAwaitingReview(dir);
    setNotify(dir, { hooks: [{ id: 'teams', kind: 'webhook', urlEnv: 'IDEFACTORY_TEST_HOOK_URL', on: ['reminder'] }] });
    commitAll(dir);
    await approveItem(dir, 'soon', 30);
    const result = await idefactory(dir, ['approvals', 'pending', '--notify'], { IDEFACTORY_TEST_HOOK_URL: receiver.url });
    ok(result);
    const [request] = receiver.requests();
    assert.equal(JSON.parse(request.body).approvalId, 'soon');
  } finally {
    receiver.stop();
    fs.rmSync(log, { force: true });
    cleanup(dir);
  }
});

test('approvals help names the flags, the settings, and the once-only rule', async () => {
  const dir = tempProject();
  try {
    const leaf = ok(await idefactory(dir, ['help', 'approvals', 'pending'])).out;
    for (const word of ['--json', '--notify', 'reminderWindowMinutes', 'timeoutSeconds', 'urlEnv', 'once per approval and hook', 'cron']) {
      assert.ok(leaf.includes(word), `help names ${word}`);
    }
    assert.match(ok(await idefactory(dir, ['help', 'approvals'])).out, /pending/);
    const global = ok(await idefactory(dir, ['help'])).out;
    assert.doesNotMatch(global, /approvals/);
  } finally {
    cleanup(dir);
  }
});
