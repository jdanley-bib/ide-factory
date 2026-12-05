import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { attemptPath } from '../src/lib/attempt.mjs';
import { renderWorkPacket } from '../src/lib/queue.mjs';
import { buildReconciliationPlan } from '../src/lib/reconcile.mjs';
import { requiredChecksFor, resolveRequirements } from '../src/lib/required-checks.mjs';
import { getWorkItem } from '../src/lib/work.mjs';
import { cleanup, idefactory, tempProject } from './helpers.mjs';
import { commitAll, nodeCheck, readJson, writeJson } from './factory-project.mjs';

const RAW = { rawRegistry: true };

function setPolicy(dir, version) {
  const file = path.join(dir, '.factory/config.json');
  const config = readJson(dir, '.factory/config.json');
  config.governance = { ...(config.governance || {}), policyVersion: version };
  fs.writeFileSync(file, JSON.stringify(config, null, 2));
}

const SECURITY_TITLE = '- [ ] 1.1 Harden security of the export\n';

function listedChecks(checks) {
  return [
    '- [ ] 1.1 Add exporter',
    '  factory:',
    '    kind: general',
    `    checks: [${checks.join(', ')}]`,
    '    verificationProfile: cli',
    '    roles: [engineer, reviewer, scribe]',
    '',
  ].join('\n');
}

async function seed(dir, tasks, { registry } = {}) {
  assert.equal((await idefactory(dir, ['init'])).code, 0);
  setPolicy(dir, 1);
  if (registry) writeJson(dir, '.factory/checks.json', registry);
  fs.mkdirSync(path.join(dir, 'openspec/changes/demo'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'openspec/changes/demo/tasks.md'), tasks);
  const synced = await idefactory(dir, ['sync-tasks', 'demo'], {}, RAW);
  assert.equal(synced.code, 0, synced.err + synced.out);
  return synced;
}

function unitOnly(exit = 0) {
  return { schemaVersion: 1, checks: { unit: nodeCheck(`process.exit(${exit})`) } };
}

function attemptFiles(dir) {
  const root = path.join(dir, '.factory/attempts');
  return fs.existsSync(root) ? fs.readdirSync(root).filter((name) => name.endsWith('.json')) : [];
}

test('a security title with nothing registered starts and lists the suggested checks as advisory', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    const result = await idefactory(dir, ['run', '--change', 'demo', '--max-tasks', '1']);
    assert.equal(result.code, 2, result.err + result.out);
    assert.match(result.out, /Orchestration request/);
    assert.equal(attemptFiles(dir).length, 1);
    const packet = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'engineer');
    assert.match(packet, /^Advisory checks: .*dependency-audit/m);
    assert.match(packet, /^Advisory checks: .*threat-review/m);
    assert.match(packet, /^Checks: unit$/m);
    assert.match(packet, /not enforced/);
    assert.match(packet, /A human promotes an advisory check/);
    const reviewer = renderWorkPacket(dir, getWorkItem(dir, 'demo', '1.1'), 'reviewer');
    assert.match(reviewer, /^Advisory checks: .*dependency-audit/m);
  } finally {
    cleanup(dir);
  }
});

test('doctor fails and names the registering command for a listed check with no command', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'threat-review']), { registry: unitOnly() });
    const result = await idefactory(dir, ['doctor']);
    assert.equal(result.code, 1, result.out + result.err);
    assert.match(result.out, /1\.1/);
    assert.match(result.out, /threat-review/);
    assert.match(result.out, /idefactory checks add threat-review --argv <part>/);
  } finally {
    cleanup(dir);
  }
});

test('checks preview lists a listed check with no command as blocking and exits 1', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'threat-review']), { registry: unitOnly() });
    const result = await idefactory(dir, ['checks', 'preview']);
    assert.equal(result.code, 1, result.out + result.err);
    const preview = JSON.parse(result.out);
    assert.deepEqual(preview.blocking.map((row) => [row.change, row.task, row.kind]), [['demo', '1.1', 'threat-review']]);
    assert.match(preview.blocking[0].command, /^idefactory checks add threat-review --argv <part>/);
  } finally {
    cleanup(dir);
  }
});

test('doctor and checks preview report inferred checks with no command as advisory and exit zero', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    const doctor = await idefactory(dir, ['doctor']);
    assert.equal(doctor.code, 0, doctor.out + doctor.err);
    assert.match(doctor.err, /advisory.*threat-review/);
    const preview = await idefactory(dir, ['checks', 'preview']);
    assert.equal(preview.code, 0, preview.out + preview.err);
    const parsed = JSON.parse(preview.out);
    assert.deepEqual(parsed.blocking || [], []);
    const kinds = parsed.advisory.map((row) => row.kind);
    assert.ok(kinds.includes('threat-review'), kinds.join());
    assert.ok(kinds.includes('dependency-audit'), kinds.join());
  } finally {
    cleanup(dir);
  }
});

test('a listed check with no command still stops an attempt from starting', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'build']), { registry: unitOnly() });
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.notEqual(started.code, 0);
    assert.match(started.err, /requirement problems/);
    assert.match(started.err, /build/);
    assert.equal(attemptFiles(dir).length, 0);
  } finally {
    cleanup(dir);
  }
});

function commitClean(dir) {
  fs.writeFileSync(path.join(dir, '.gitignore'), [
    '.factory/attempts/*',
    '!.factory/attempts/.gitkeep',
    '.factory/work/',
    '.factory/ledger.jsonl',
    '.factory/orchestration/*',
    '!.factory/orchestration/.gitkeep',
    '',
  ].join('\n'));
  commitAll(dir);
}

function forceAccepted(dir, attemptId) {
  const file = attemptPath(dir, attemptId);
  const attempt = JSON.parse(fs.readFileSync(file, 'utf8'));
  attempt.state = 'accepted';
  attempt.implementerId = 'engineer-1';
  attempt.reviewerId = 'reviewer-1';
  fs.writeFileSync(file, `${JSON.stringify(attempt, null, 2)}\n`);
}

test('complete fails naming a registered listed check that has no passing record', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'build']), {
      registry: { schemaVersion: 1, checks: { unit: nodeCheck('process.exit(0)'), build: nodeCheck('process.exit(0)') } },
    });
    commitClean(dir);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    const attemptId = JSON.parse(started.out).id;
    forceAccepted(dir, attemptId);
    const done = await idefactory(dir, ['complete', 'demo', '1.1', '--attempt', attemptId]);
    assert.notEqual(done.code, 0, done.out);
    assert.match(done.err, /build/);
    assert.notEqual(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

test('complete fails naming a registered listed check whose record failed', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'build']), {
      registry: { schemaVersion: 1, checks: { unit: nodeCheck('process.exit(0)'), build: nodeCheck('process.exit(1)') } },
    });
    commitClean(dir);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    const attemptId = JSON.parse(started.out).id;
    await idefactory(dir, ['verify', 'run', attemptId, '--check', 'unit']);
    await idefactory(dir, ['verify', 'run', attemptId, '--check', 'build']);
    forceAccepted(dir, attemptId);
    const done = await idefactory(dir, ['complete', 'demo', '1.1', '--attempt', attemptId]);
    assert.notEqual(done.code, 0, done.out);
    assert.match(done.err, /build/);
    assert.notEqual(getWorkItem(dir, 'demo', '1.1').status, 'done');
  } finally {
    cleanup(dir);
  }
});

function itemFile(dir, id = '1.1') {
  return path.join(dir, '.factory/work/items', `demo--${id}.json`);
}

function rewriteItem(dir, mutate) {
  const file = itemFile(dir);
  const item = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(item);
  fs.writeFileSync(file, `${JSON.stringify(item, null, 2)}\n`);
}

test('classification records the values it inferred, and only those', async () => {
  const plain = tempProject();
  const listed = tempProject();
  const quick = tempProject();
  try {
    await seed(plain, SECURITY_TITLE, { registry: unitOnly() });
    assert.deepEqual(getWorkItem(plain, 'demo', '1.1').factory.inferred, ['checks', 'verificationProfile', 'securityProfile']);

    await seed(listed, listedChecks(['unit']), { registry: unitOnly() });
    assert.deepEqual(getWorkItem(listed, 'demo', '1.1').factory.inferred, ['securityProfile']);

    await seed(quick, '- [ ] 1.1 Harden security of the export\n  factory:\n    route: quick\n', { registry: unitOnly() });
    const item = getWorkItem(quick, 'demo', '1.1');
    assert.deepEqual(item.factory.inferred, ['checks', 'verificationProfile', 'securityProfile']);
    assert.equal(item.factory.checks.some((check) => /threat|audit/.test(check)), false);
  } finally {
    cleanup(plain);
    cleanup(listed);
    cleanup(quick);
  }
});

test('a sync with no drift gives an item without an attempt the record it lacks', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    rewriteItem(dir, (item) => { delete item.factory.inferred; });
    const stripped = JSON.parse(fs.readFileSync(itemFile(dir), 'utf8'));
    const synced = await idefactory(dir, ['sync-tasks', 'demo'], {}, RAW);
    assert.equal(synced.code, 0, synced.err + synced.out);
    const after = JSON.parse(fs.readFileSync(itemFile(dir), 'utf8'));
    assert.deepEqual(after.factory.inferred, ['checks', 'verificationProfile', 'securityProfile']);
    delete after.factory.inferred;
    delete after.updatedAt;
    delete stripped.updatedAt;
    assert.deepEqual(after, stripped);
  } finally {
    cleanup(dir);
  }
});

test('an attempted item without a record reports no drift and stays unchanged', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit']), { registry: unitOnly() });
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.equal(started.code, 0, started.err);
    rewriteItem(dir, (item) => { delete item.factory.inferred; });
    const before = fs.readFileSync(itemFile(dir), 'utf8');
    const synced = await idefactory(dir, ['sync-tasks', 'demo'], {}, RAW);
    assert.equal(synced.code, 0, synced.err + synced.out);
    assert.doesNotMatch(synced.out + synced.err, /drift/);
    assert.equal(buildReconciliationPlan(dir, 'demo').needsDecisions, false);
    assert.equal(fs.readFileSync(itemFile(dir), 'utf8'), before);
  } finally {
    cleanup(dir);
  }
});

test('adopting a promoted classification rewrites the record', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    fs.writeFileSync(
      path.join(dir, 'openspec/changes/demo/tasks.md'),
      '- [ ] 1.1 Harden security of the export\n  factory:\n    checks: [unit, threat-review]\n',
    );
    const plan = buildReconciliationPlan(dir, 'demo');
    assert.equal(plan.needsDecisions, true);
    const decisions = path.join(dir, 'decisions.json');
    fs.writeFileSync(decisions, JSON.stringify({ '1.1': 'adopt-classification' }));
    const applied = await idefactory(dir, [
      'sync-tasks', 'demo', '--apply', '--decisions-file', decisions,
      '--plan-digest', plan.digest, '--decided-by', 'lead-1',
    ], {}, RAW);
    assert.equal(applied.code, 0, applied.err + applied.out);
    const item = getWorkItem(dir, 'demo', '1.1');
    assert.deepEqual(item.factory.inferred, ['verificationProfile', 'securityProfile']);
    assert.deepEqual(item.factory.checks, ['unit', 'threat-review']);
  } finally {
    cleanup(dir);
  }
});

function registry(kinds) {
  return { schemaVersion: 1, checks: Object.fromEntries(kinds.map((kind) => [kind, nodeCheck('process.exit(0)')])) };
}

function problemKinds(resolved) {
  return resolved.problems.filter((problem) => problem.id.startsWith('unmapped-kind:')).map((problem) => problem.id.slice('unmapped-kind:'.length));
}

test('an inferred kind is required only when it has a registered command', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: registry(['unit', 'dependency-audit']) });
    const item = getWorkItem(dir, 'demo', '1.1');
    const resolved = resolveRequirements(dir, item);
    assert.deepEqual(resolved.checks.map((entry) => [entry.kind, entry.basis]), [
      ['unit', 'registered'],
      ['dependency-audit', 'registered'],
    ]);
    assert.deepEqual(resolved.advisory.map((entry) => entry.kind), ['build', 'secret-scan', 'sast', 'threat-review']);
    assert.ok(resolved.advisory.every((entry) => entry.basis === 'inferred' && entry.reason));
    assert.deepEqual(resolved.problems, []);
    assert.deepEqual(requiredChecksFor(dir, item), ['unit', 'dependency-audit']);
  } finally {
    cleanup(dir);
  }
});

test('a listed kind and an explicit profile kind are required even with no command', async () => {
  const listed = tempProject();
  const named = tempProject();
  try {
    await seed(listed, listedChecks(['unit', 'threat-review']), { registry: unitOnly() });
    const resolved = resolveRequirements(listed, getWorkItem(listed, 'demo', '1.1'));
    assert.deepEqual(problemKinds(resolved), ['threat-review']);
    assert.deepEqual(resolved.advisory, []);

    await seed(named, [
      '- [ ] 1.1 Add exporter',
      '  factory:',
      '    checks: [unit]',
      '    verificationProfile: security-sensitive',
      '',
    ].join('\n'), { registry: unitOnly() });
    const profiled = resolveRequirements(named, getWorkItem(named, 'demo', '1.1'));
    assert.deepEqual(problemKinds(profiled), ['build', 'dependency-audit', 'secret-scan', 'sast', 'threat-review']);
  } finally {
    cleanup(listed);
    cleanup(named);
  }
});

test('an inferred profile that does not exist is not a problem and an explicit one is', async () => {
  const inferred = tempProject();
  const explicit = tempProject();
  try {
    await seed(inferred, SECURITY_TITLE, { registry: unitOnly() });
    const profiles = readJson(inferred, '.factory/profiles.json');
    delete profiles['security-sensitive'];
    writeJson(inferred, '.factory/profiles.json', profiles);
    const resolved = resolveRequirements(inferred, getWorkItem(inferred, 'demo', '1.1'));
    assert.deepEqual(resolved.problems, []);
    assert.deepEqual(requiredChecksFor(inferred, getWorkItem(inferred, 'demo', '1.1')), ['unit']);
    assert.deepEqual(resolved.advisory.map((entry) => entry.kind), ['build', 'dependency-audit', 'threat-review']);

    await seed(explicit, '- [ ] 1.1 Add exporter\n  factory:\n    verificationProfile: no-such-profile\n', { registry: unitOnly() });
    const item = getWorkItem(explicit, 'demo', '1.1');
    assert.match(resolveRequirements(explicit, item).problems[0].message, /no-such-profile/);
    assert.throws(() => requiredChecksFor(explicit, item), /no-such-profile/);
  } finally {
    cleanup(inferred);
    cleanup(explicit);
  }
});

test('a stored item with no inferred record keeps every kind required', async () => {
  const dir = tempProject();
  try {
    await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    rewriteItem(dir, (item) => { delete item.factory.inferred; });
    const resolved = resolveRequirements(dir, getWorkItem(dir, 'demo', '1.1'));
    assert.deepEqual(resolved.advisory, []);
    assert.deepEqual(problemKinds(resolved).sort(), ['build', 'dependency-audit', 'sast', 'secret-scan', 'threat-review']);
  } finally {
    cleanup(dir);
  }
});

test('every requirement problem for an unmapped kind names the registering command', async () => {
  const dir = tempProject();
  try {
    await seed(dir, listedChecks(['unit', 'threat-review']), { registry: unitOnly() });
    const command = 'idefactory checks add threat-review --argv <part>...';
    const requirements = await idefactory(dir, ['requirements', 'demo', '1.1']);
    assert.equal(requirements.code, 0, requirements.err);
    assert.ok(requirements.out.includes(command), requirements.out);
    const started = await idefactory(dir, ['attempt', 'start', 'demo', '1.1']);
    assert.notEqual(started.code, 0);
    assert.ok(started.err.includes(command), started.err);
    const run = await idefactory(dir, ['run', '--change', 'demo', '--max-tasks', '1']);
    assert.equal(run.code, 1, run.out + run.err);
    assert.ok((run.out + run.err).includes(command), run.out + run.err);
    assert.equal(attemptFiles(dir).length, 0);
  } finally {
    cleanup(dir);
  }
});

test('sync-tasks warns with the registering command for a listed kind and exits zero', async () => {
  const dir = tempProject();
  try {
    const synced = await seed(dir, listedChecks(['unit', 'threat-review']), { registry: unitOnly() });
    assert.match(
      synced.err,
      /warning: requirement problem for 1\.1: .*threat-review.*idefactory checks add threat-review --argv <part>\.\.\./,
    );
    assert.doesNotMatch(synced.err, /advisory checks for 1\.1: [^\n]*threat-review/);
  } finally {
    cleanup(dir);
  }
});

test('sync-tasks lists inferred kinds with no command as advisory, not as problems, and exits zero', async () => {
  const dir = tempProject();
  try {
    const synced = await seed(dir, SECURITY_TITLE, { registry: unitOnly() });
    assert.match(synced.err, /advisory checks for 1\.1: .*dependency-audit.*threat-review.*not enforced/);
    assert.doesNotMatch(synced.err, /requirement problem/);
  } finally {
    cleanup(dir);
  }
});
