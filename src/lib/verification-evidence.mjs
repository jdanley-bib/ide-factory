import { spawn, spawnSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { attemptPath, getAttempt } from './attempt.mjs';
import { BlockedError, ClassifiedError } from './blocked-error.mjs';
import { appendControlEvent } from './event-log.mjs';
import {
  appendRed,
  classifyCheckOutcome,
  describeRedFailure,
  redFailureDiagnostics,
  retryKey,
  spawnFailureDetail,
} from './red-evidence.mjs';
import { laterRedFor, readBoundException } from './red-exceptions.mjs';
import { readJsonFile } from './json-input-file.mjs';
import { closeLatestRunSession, latestRunSession } from './run-session.mjs';
import { halted, writeText } from './layout.mjs';

const SUPPORTED_SCHEMA_VERSION = 1;
const ALLOWED_CWD_POLICY = 'project';
const RUNNER_NAME = 'idefactory';

const PACKAGE_VERSION = JSON.parse(
  fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'),
    'utf8',
  ),
).version;

/**
 * Hash of canonical argv JSON: lowercase sha256: hex.
 */
export function commandDigest(argv) {
  const canonical = JSON.stringify(argv);
  const hex = createHash('sha256').update(canonical, 'utf8').digest('hex');
  return `sha256:${hex}`;
}

/** Security-patterned check kinds (threat-review, sast, secret, audit, …). */
export function isSecurityPatternedCheck(check) {
  return /security|sast|threat|secret|audit/i.test(String(check));
}

/**
 * Canonical JSON for attestation signatures: UTF-8, recursively sorted object
 * keys, no insignificant whitespace. Arrays keep order. Strings and numbers
 * use JSON.stringify. The signature field must be omitted by the caller.
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

function digestBytes(bytes) {
  const hex = createHash('sha256').update(bytes).digest('hex');
  return `sha256:${hex}`;
}

/**
 * Digest of the whole registry entry that shapes a run, so a timeout or artifact
 * change invalidates a record even when argv is unchanged.
 */
export function registryConfigDigest(entry) {
  return digestBytes(Buffer.from(canonicalJson({
    argv: entry.argv,
    cwdPolicy: entry.cwdPolicy,
    timeoutMs: entry.timeoutMs,
    artifacts: entry.artifacts,
  }), 'utf8'));
}

/** Digest of a set of registry entries, keyed by kind, for run-level reuse. */
export function registrySetDigest(entries) {
  const parts = entries
    .map((entry) => ({ kind: entry.kind, configDigest: registryConfigDigest(entry) }))
    .sort((a, b) => (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  return digestBytes(Buffer.from(canonicalJson(parts), 'utf8'));
}

export function runEnvironment() {
  return { node: process.version, platform: process.platform, arch: process.arch };
}

/**
 * Validate a stored check evidence record. Rejects a record with no exitCode.
 *
 * @param {object} record
 */
export function validateCheckRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new ClassifiedError('check-record-invalid', 'check record must be an object');
  }
  if (record.exitCode === undefined || record.exitCode === null) {
    throw new ClassifiedError('check-record-invalid', 'check record requires exitCode');
  }
}

/**
 * Validate a versioned check registry. Rejects unsupported schema versions,
 * shell command strings, empty argv, non-project cwd policy, non-positive
 * timeouts, and artifact paths that escape the project root.
 *
 * @param {object} registry
 * @param {{ projectRoot: string }} options
 * @returns {{ schemaVersion: number, checks: Record<string, object> }}
 */
export function validateCheckRegistry(registry, options = {}) {
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) {
    throw new ClassifiedError('check-registry-invalid', 'check registry must be an object');
  }
  if (registry.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    throw new ClassifiedError('check-registry-invalid', `unsupported check registry schema version: ${registry.schemaVersion}`);
  }

  const projectRoot = options.projectRoot;
  if (!projectRoot || typeof projectRoot !== 'string') {
    throw new ClassifiedError('check-registry-invalid', 'projectRoot is required to validate check registry paths');
  }
  const resolvedRoot = path.resolve(projectRoot);

  const checksIn = registry.checks;
  if (!checksIn || typeof checksIn !== 'object' || Array.isArray(checksIn)) {
    throw new ClassifiedError('check-registry-invalid', 'check registry must include a checks object');
  }

  const checks = {};
  for (const [kind, entry] of Object.entries(checksIn)) {
    checks[kind] = validateCheckEntry(kind, entry, resolvedRoot);
  }

  return { schemaVersion: SUPPORTED_SCHEMA_VERSION, checks };
}

function validateCheckEntry(kind, entry, projectRoot) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" must be an object`);
  }

  if (typeof entry.command === 'string') {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" rejects shell command string; use argv array`);
  }

  const { argv } = entry;
  if (typeof argv === 'string') {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" rejects shell command string; argv must be a string array`);
  }
  if (!Array.isArray(argv)) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" requires a non-empty argv string array`);
  }
  if (argv.length === 0) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" rejects empty argv`);
  }
  if (!argv.every((part) => typeof part === 'string' && part.length > 0)) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" argv entries must be non-empty strings`);
  }

  if (entry.cwdPolicy !== ALLOWED_CWD_POLICY) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" cwdPolicy must be "${ALLOWED_CWD_POLICY}"`);
  }

  const timeoutMs = entry.timeoutMs;
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" timeoutMs must be a positive integer`);
  }

  if (!Array.isArray(entry.artifacts)) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" artifacts must be an array`);
  }
  const artifacts = entry.artifacts.map((artifact) =>
    validateArtifactPath(kind, artifact, projectRoot));

  return {
    argv: [...argv],
    cwdPolicy: ALLOWED_CWD_POLICY,
    timeoutMs,
    artifacts,
    commandDigest: commandDigest(argv),
  };
}

/**
 * A red for an excepted kind is refused, except one later red after an invalid-red waiver.
 * Throws before any check process starts.
 */
function assertLaterRedAllowed(project, attempt, kind) {
  const refusal = `red for ${kind} on attempt ${attempt.id} is already excepted; a new red cannot replace it`;
  const bound = readBoundException(project, attempt, kind);
  if (!bound?.invalidRed) throw new ClassifiedError('attempt-state-conflict', refusal);
  if (laterRedFor(attempt, kind, bound)) {
    throw new ClassifiedError('attempt-state-conflict',
      `a later red for ${kind} on attempt ${attempt.id} was already recorded after the invalid-red waiver ${bound.id}`,
    );
  }
}

/**
 * Run a registered check and store derived evidence on the attempt.
 * `passed` is always derived from exitCode, timedOut, and artifact presence.
 * Caller-supplied `red` objects are ignored. `--red` stores an assertion
 * failure at evidence.reds[kind] and does not write evidence.red.
 *
 * @param {string} project
 * @param {string} attemptId
 * @param {{ check: string, asRed?: boolean, red?: unknown }} options
 */
export async function verifyRun(project, attemptId, options = {}) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const kind = options.check;
  if (!kind || typeof kind !== 'string') {
    throw new ClassifiedError('invalid-usage', 'verify run requires --check <kind>');
  }
  const asRed = Boolean(options.asRed);
  // Caller-supplied red payloads are intentionally ignored.

  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);
  if (asRed && attempt.evidence?.redExceptions?.[kind]) {
    assertLaterRedAllowed(project, attempt, kind);
  }

  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(registryPath)) {
    throw new ClassifiedError('check-registry-invalid', 'missing check registry: .factory/checks.json');
  }
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const validated = validateCheckRegistry(registry, { projectRoot: project });
  const entry = validated.checks[kind];
  if (!entry) throw new ClassifiedError('check-registry-invalid', `Unknown check kind: ${kind}`);

  const startedAt = new Date().toISOString();
  const { exitCode, timedOut, stdout, stderr, spawnError } = await spawnCheck(entry.argv, {
    cwd: project,
    timeoutMs: entry.timeoutMs,
  });
  if (spawnError && !asRed) {
    throw new ClassifiedError('check-infrastructure-failure',
      `infrastructure-failure: ${spawnFailureDetail(entry.argv[0], String(spawnError.code || 'UNKNOWN'))}`,
      { cause: spawnError },
    );
  }
  const finishedAt = new Date().toISOString();
  const output = Buffer.concat([stdout, stderr]).toString('utf8');
  const classification = classifyCheckOutcome({
    spawnError,
    timedOut,
    exitCode,
    output,
    asRed,
  });

  const logDigest = digestBytes(Buffer.concat([stdout, stderr]));

  if (asRed && classification !== 'assertion-failure') {
    const diagnostics = redFailureDiagnostics({
      kind,
      classification,
      timedOut,
      timeoutMs: entry.timeoutMs,
      startedAt,
      finishedAt,
      exitCode,
      spawnError,
      executable: entry.argv[0],
      logDigest,
      recordedAt: finishedAt,
      commandDigest: commandDigest(entry.argv),
      sourceRevision: resolveGitBinding(project).sourceRevision ?? null,
    });
    const detail = describeRedFailure(diagnostics);
    const count = noteRetry(attempt, classification, kind);
    attempt.evidence.redFailures = [...(attempt.evidence.redFailures || []), diagnostics];
    writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
    if (count >= 4) {
      closeLatestRunSession(project, attempt.change, 'retry-cap', {}, { attemptId });
      throw new BlockedError(`retry-cap: ${classification} for ${kind} (${detail})`, 'retry-cap', { attemptId });
    }
    if (classification === 'vacuous-red') {
      const prior = latestRunSession(project, attempt.change)?.stopContext;
      const priorKinds = prior?.attemptId === attemptId ? prior.kinds : [];
      closeLatestRunSession(project, attempt.change, 'vacuous-red', {
        stopContext: { attemptId, kinds: [...new Set([...priorKinds, kind])].sort() },
      }, { attemptId });
      throw new BlockedError(
        `${classification}: red run did not record an assertion failure for ${kind} (${detail})`,
        'vacuous-red',
        { attemptId },
      );
    }
    throw new ClassifiedError('check-infrastructure-failure', `${classification}: red run did not record an assertion failure for ${kind} (${detail})`);
  }

  const { artifactDigests, allPresent } = hashArtifacts(project, entry.artifacts);
  const { sourceRevision, worktreeClean } = resolveGitBinding(project);

  const passed = exitCode === 0
    && !timedOut
    && allPresent
    && worktreeClean
    && sourceRevision !== undefined;
  const record = {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    kind,
    runner: { name: RUNNER_NAME, version: PACKAGE_VERSION },
    argv: [...entry.argv],
    commandDigest: entry.commandDigest,
    exitCode,
    startedAt,
    finishedAt,
    logDigest,
    artifactDigests,
    attemptId,
    passed,
    issuer: 'cli',
    timedOut,
    worktreeClean,
    configDigest: registryConfigDigest(entry),
    environment: runEnvironment(),
  };
  if (sourceRevision !== undefined) {
    record.sourceRevision = sourceRevision;
  }

  validateCheckRecord(record);

  if (asRed) {
    appendRed(attempt, kind, record);
  } else if (isSecurityPatternedCheck(kind)) {
    attempt.evidence.security = [...(attempt.evidence.security || []), record];
  } else {
    attempt.evidence.verification = [...(attempt.evidence.verification || []), record];
  }

  attempt.updatedAt = new Date().toISOString();
  writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
  appendControlEvent(project, {
    type: 'verification.recorded',
    time: finishedAt,
    attemptId,
    commandDigest: record.commandDigest,
    exitCode: record.exitCode,
  });
  return { attempt, record };
}

/**
 * Import a signature-valid attestation onto an attempt. Fail closed when
 * importKeys are missing, the key id is unknown, the signature is invalid,
 * attemptId/commandDigest/sourceRevision do not bind, or the worktree is dirty.
 * Never writes evidence.red. `passed` is derived from exitCode === 0.
 *
 * @param {string} project
 * @param {string} attemptId
 * @param {{ file: string }} options
 */
export async function verifyImport(project, attemptId, options = {}) {
  if (halted(project)) {
    throw new Error('HALT file present. Factory commands are stopped. Remove it with idefactory resume.');
  }
  const filePath = options.file;
  if (!filePath || typeof filePath !== 'string' || filePath === true) {
    throw new ClassifiedError('invalid-usage', 'verify import requires --file <path>');
  }

  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Attempt not found: ${attemptId}`);

  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(registryPath)) {
    throw new ClassifiedError('check-registry-invalid', 'missing check registry: .factory/checks.json');
  }
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const validated = validateCheckRegistry(registry, { projectRoot: project });

  const importKeys = registry.importKeys;
  if (!Array.isArray(importKeys) || importKeys.length === 0) {
    throw new ClassifiedError('check-registry-invalid', 'importKeys missing from check registry');
  }

  const attestation = readAttestationFile(filePath);

  const keyId = attestation.keyId;
  if (!keyId || typeof keyId !== 'string') {
    throw new ClassifiedError('attestation-invalid', 'attestation requires keyId');
  }
  const keyEntry = importKeys.find((entry) => entry && entry.id === keyId);
  if (!keyEntry || typeof keyEntry.publicKeyPem !== 'string') {
    throw new ClassifiedError('attestation-invalid', `unknown import key id: ${keyId}`);
  }

  const signature = attestation.signature;
  if (!signature || typeof signature !== 'string') {
    throw new ClassifiedError('attestation-invalid', 'attestation requires base64 signature');
  }

  const signedPayload = { ...attestation };
  delete signedPayload.signature;
  const data = Buffer.from(canonicalJson(signedPayload), 'utf8');
  const signatureBytes = Buffer.from(signature, 'base64');
  let publicKey;
  try {
    publicKey = createPublicKey(keyEntry.publicKeyPem);
  } catch {
    throw new ClassifiedError('attestation-invalid', `invalid import public key for id: ${keyId}`);
  }
  const signatureValid = verify(null, data, publicKey, signatureBytes);
  if (!signatureValid) {
    throw new ClassifiedError('attestation-invalid', 'invalid attestation signature');
  }

  if (attestation.attemptId !== attemptId) {
    throw new ClassifiedError('attestation-invalid', `attestation attemptId does not match target attempt: ${attemptId}`);
  }

  const kind = attestation.kind;
  if (!kind || typeof kind !== 'string') {
    throw new ClassifiedError('attestation-invalid', 'attestation requires kind');
  }
  const entry = validated.checks[kind];
  if (!entry) throw new ClassifiedError('check-registry-invalid', `Unknown check kind: ${kind}`);
  if (attestation.commandDigest !== entry.commandDigest) {
    throw new ClassifiedError('attestation-invalid', 'attestation commandDigest does not match registry argv');
  }

  const { sourceRevision, worktreeClean } = resolveGitBinding(project);
  if (!worktreeClean) {
    throw new ClassifiedError('worktree-not-clean', 'import rejected: worktree is dirty');
  }
  if (sourceRevision === undefined) {
    throw new ClassifiedError('revision-unavailable', 'import rejected: git HEAD is unresolvable');
  }
  if (attestation.sourceRevision !== sourceRevision) {
    throw new ClassifiedError('attestation-invalid', 'attestation sourceRevision does not match current clean HEAD');
  }

  if (attestation.exitCode === undefined || attestation.exitCode === null) {
    throw new ClassifiedError('attestation-invalid', 'attestation requires exitCode');
  }

  const passed = attestation.exitCode === 0;
  const record = {
    schemaVersion: attestation.schemaVersion ?? SUPPORTED_SCHEMA_VERSION,
    kind,
    runner: attestation.runner,
    argv: Array.isArray(attestation.argv) ? [...attestation.argv] : [...entry.argv],
    commandDigest: entry.commandDigest,
    cwdPolicy: attestation.cwdPolicy ?? 'project',
    exitCode: attestation.exitCode,
    timedOut: Boolean(attestation.timedOut),
    startedAt: attestation.startedAt,
    finishedAt: attestation.finishedAt,
    sourceRevision,
    worktreeClean: true,
    logDigest: attestation.logDigest,
    artifactDigests: Array.isArray(attestation.artifactDigests)
      ? attestation.artifactDigests
      : [],
    attemptId,
    passed,
    issuer: 'import',
  };
  if (attestation.id !== undefined) {
    record.id = attestation.id;
  }

  validateCheckRecord(record);

  attempt.evidence.verification = [...(attempt.evidence.verification || []), record];
  // Import never writes evidence.red.

  attempt.updatedAt = new Date().toISOString();
  writeText(attemptPath(project, attemptId), JSON.stringify(attempt, null, 2));
  appendControlEvent(project, {
    type: 'verification.recorded',
    time: record.finishedAt,
    attemptId,
    commandDigest: record.commandDigest,
    exitCode: record.exitCode,
  });
  return { attempt, record };
}

function noteRetry(attempt, classification, kind) {
  if (classification !== 'infrastructure-failure' && classification !== 'vacuous-red') return 0;
  const key = retryKey(classification, kind);
  const counts = { ...(attempt.evidence.retryCounts || {}) };
  counts[key] = (counts[key] || 0) + 1;
  attempt.evidence.retryCounts = counts;
  attempt.updatedAt = new Date().toISOString();
  return counts[key];
}

function spawnCheck(argv, { cwd, timeoutMs }) {
  return new Promise((resolve) => {
    const child = spawn(argv[0], argv.slice(1), {
      cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on('data', (chunk) => {
      stdoutChunks.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderrChunks.push(chunk);
    });

    let timedOut = false;
    let settled = false;
    const finish = (payload) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(payload);
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    child.on('error', (error) => {
      finish({
        exitCode: null,
        timedOut,
        spawnError: error,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks),
      });
    });
    child.on('close', (code) => {
      finish({
        exitCode: typeof code === 'number' ? code : 1,
        timedOut,
        spawnError: null,
        stdout: Buffer.concat(stdoutChunks),
        stderr: Buffer.concat(stderrChunks),
      });
    });
  });
}

function hashArtifacts(projectRoot, artifacts) {
  const artifactDigests = [];
  let allPresent = true;
  for (const artifact of artifacts) {
    const fullPath = path.resolve(projectRoot, artifact);
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      allPresent = false;
      continue;
    }
    const bytes = fs.readFileSync(fullPath);
    artifactDigests.push({ path: artifact, digest: digestBytes(bytes) });
  }
  return { artifactDigests, allPresent };
}

/**
 * Factory run-state paths that verify/complete mutate. Dirt here must not
 * block a source-revision pass; source, tests, OpenSpec, and checks.json still do.
 */
const FACTORY_RUN_STATE_PREFIXES = [
  '.factory/attempts/',
  '.factory/work/',
  '.factory/orchestration/',
  '.factory/observability/',
  '.factory/approvals/',
  '.factory/exceptions/',
  '.factory/boards/',
  '.factory/pull-requests/',
  '.factory/mcp/',
  '.factory/methods/',
  '.factory/blocked/',
  '.factory/demo/',
];
const FACTORY_RUN_STATE_FILES = new Set([
  '.factory/ledger.jsonl',
  '.factory/active-change.json',
  '.factory/decisions.md',
]);

function normalizeGitPath(relPath) {
  return String(relPath || '')
    .replace(/\\/g, '/')
    .replace(/^\.\//, '');
}

function unquoteGitPath(value) {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\([\\"ntr])/g, (_, ch) => {
      if (ch === 'n') return '\n';
      if (ch === 't') return '\t';
      if (ch === 'r') return '\r';
      return ch;
    });
  }
  return trimmed;
}

function porcelainPaths(line) {
  if (!line || line.length < 3) return [];
  const rest = line.slice(3);
  if (rest.includes(' -> ')) {
    return rest.split(' -> ').map(unquoteGitPath).map(normalizeGitPath);
  }
  return [normalizeGitPath(unquoteGitPath(rest))];
}

const AGENT_HISTORY_RUN_STATE = /^\.factory\/agents\/[^/]+\/history\.md$/;
const AGENT_ROLE_DIR_RUN_STATE = /^\.factory\/agents\/([^/]+)\/?$/;

function isHistoryOnlyRoleDirectory(projectCwd, relPath) {
  const normalized = normalizeGitPath(relPath);
  const match = AGENT_ROLE_DIR_RUN_STATE.exec(normalized);
  if (!match) return false;
  const role = match[1];
  if (!role || role === '.' || role === '..') return false;

  const roleDir = path.join(projectCwd, '.factory', 'agents', role);
  let entries;
  try {
    entries = fs.readdirSync(roleDir, { withFileTypes: true });
  } catch {
    return false;
  }
  if (entries.length !== 1) return false;
  const [only] = entries;
  return only.isFile() && only.name === 'history.md';
}

export function isFactoryRunStatePath(relPath, projectCwd) {
  const normalized = normalizeGitPath(relPath);
  if (FACTORY_RUN_STATE_FILES.has(normalized)) return true;
  if (AGENT_HISTORY_RUN_STATE.test(normalized)) return true;
  if (isHistoryOnlyRoleDirectory(projectCwd, normalized)) return true;
  return FACTORY_RUN_STATE_PREFIXES.some(
    (prefix) => normalized === prefix.slice(0, -1) || normalized.startsWith(prefix),
  );
}

/**
 * Resolve HEAD and worktree cleanliness for source-revision binding.
 * A pass requires a resolvable HEAD and no dirty non-run-state paths.
 */
function exemptPathSet(exemptPaths) {
  return new Set((exemptPaths || []).map((entry) => normalizeGitPath(entry)));
}

export function resolveGitBinding(cwd, { exemptPaths = [] } = {}) {
  const exempt = exemptPathSet(exemptPaths);
  const headResult = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd,
    encoding: 'utf8',
    shell: false,
  });
  if (headResult.status !== 0) {
    return { sourceRevision: undefined, worktreeClean: false };
  }
  const sha = (headResult.stdout || '').trim();
  if (!sha) {
    return { sourceRevision: undefined, worktreeClean: false };
  }

  const statusResult = spawnSync('git', ['status', '--porcelain'], {
    cwd,
    encoding: 'utf8',
    shell: false,
  });
  if (statusResult.status !== 0) {
    return { sourceRevision: sha, worktreeClean: false };
  }
  const lines = (statusResult.stdout || '').split('\n').filter((line) => line.length > 0);
  const worktreeClean = lines.every((line) => {
    const paths = porcelainPaths(line);
    return paths.length > 0 && paths.every((p) => isFactoryRunStatePath(p, cwd) || exempt.has(p));
  });
  return { sourceRevision: sha, worktreeClean };
}

const COMMIT_ID = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/**
 * One read of git state for every validity decision in a single command:
 * HEAD, and the first dirty path that is not factory run-state.
 */
export function gitSnapshot(project, { exemptPaths = [] } = {}) {
  const exempt = exemptPathSet(exemptPaths);
  const { sourceRevision: head } = resolveGitBinding(project, { exemptPaths });
  if (head === undefined) {
    return { head: undefined, error: 'git HEAD is unresolvable', dirtyPath: null, worktreeClean: false };
  }
  const status = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain'], {
    cwd: project,
    encoding: 'utf8',
    shell: false,
  });
  if (status.status !== 0) {
    return { head, error: 'git status failed', dirtyPath: null, worktreeClean: false };
  }
  let dirtyPath = null;
  for (const line of (status.stdout || '').split('\n')) {
    if (!line) continue;
    dirtyPath = porcelainPaths(line).find((item) => !isFactoryRunStatePath(item, project) && !exempt.has(item)) || null;
    if (dirtyPath) break;
  }
  return { head, error: null, dirtyPath, worktreeClean: dirtyPath === null };
}

/**
 * Collect `baseRev` and sorted, unique repo-relative `changedFiles` (excluding factory run-state
 * paths) from git state for an intent transition. Outside a git worktree (or with no commits),
 * degrades cleanly to `{ baseRev: null, changedFiles: [] }`.
 *
 * @param {string} project
 * @param {object|null} [attempt]
 * @returns {{ baseRev: string|null, changedFiles: string[] }}
 */
export function collectRepoEvidence(project, attempt = null) {
  const { sourceRevision: head } = resolveGitBinding(project);
  const startRev = typeof attempt?.startRevision === 'string' && attempt.startRevision.trim()
    ? attempt.startRevision.trim()
    : null;
  if (!head) {
    return { baseRev: startRev, changedFiles: [] };
  }
  const baseRev = startRev || head;
  const found = new Set();

  if (COMMIT_ID.test(baseRev) && baseRev !== head) {
    const diff = spawnSync('git', ['--no-optional-locks', 'diff', '--name-only', '-z', '--no-renames', baseRev, head], {
      cwd: project,
      encoding: 'utf8',
      shell: false,
    });
    if (diff.status === 0 && diff.stdout) {
      for (const raw of diff.stdout.split('\0')) {
        if (!raw) continue;
        const rel = normalizeGitPath(raw);
        if (rel && !isFactoryRunStatePath(rel, project)) found.add(rel);
      }
    }
  }

  const status = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain', '-uall'], {
    cwd: project,
    encoding: 'utf8',
    shell: false,
  });
  if (status.status === 0 && status.stdout) {
    for (const line of status.stdout.split('\n')) {
      if (!line) continue;
      for (const rel of porcelainPaths(line)) {
        if (rel && !isFactoryRunStatePath(rel, project)) found.add(rel);
      }
    }
  }

  return { baseRev, changedFiles: [...found].sort() };
}

/**
 * The path, relative to the project, that the verification gate would report as an uncommitted
 * change outside factory run-state for one file, or null. Null also when the project is not a
 * git worktree, the file is ignored or unchanged, or git cannot answer.
 */
export function worktreeDirtyPath(project, absolutePath) {
  const rel = normalizeGitPath(path.relative(project, absolutePath));
  if (!rel || rel === '..' || rel.startsWith('../') || path.isAbsolute(rel)) return null;
  const status = spawnSync('git', ['--no-optional-locks', 'status', '--porcelain', '--', `:(literal)${rel}`], {
    cwd: project,
    encoding: 'utf8',
    shell: false,
  });
  if (status.status !== 0) return null;
  for (const line of (status.stdout || '').split('\n')) {
    if (!line) continue;
    const dirty = porcelainPaths(line).find((item) => !isFactoryRunStatePath(item, project));
    if (dirty) return dirty;
  }
  return null;
}

export function changedSince(project, revision, head) {
  if (typeof revision !== 'string' || !COMMIT_ID.test(revision)) {
    return { error: 'record revision is not a commit id' };
  }
  const ancestor = spawnSync('git', ['merge-base', '--is-ancestor', revision, head], {
    cwd: project,
    encoding: 'utf8',
    shell: false,
  });
  if (ancestor.status === 1) return { ancestor: false, paths: [] };
  if (ancestor.status !== 0) return { error: 'ancestor check failed' };
  const diff = spawnSync('git', ['diff', '--name-only', '-z', '--no-renames', revision, head], {
    cwd: project,
    encoding: 'utf8',
    shell: false,
  });
  if (diff.status !== 0) return { error: 'changed-path listing failed' };
  return { ancestor: true, paths: diff.stdout.split('\0').filter((item) => item.length > 0) };
}

/**
 * Decide whether one stored record still proves its check at the snapshot HEAD.
 * Returns { valid, kind, reason }. kind is one of valid, failed, untrusted, stale.
 * A CLI record stays valid across commits that touch only factory run-state.
 * An import is valid only at its exact revision. Any git error fails closed.
 *
 * @param {object} record
 * @param {{
 *   project: string,
 *   attemptId: string,
 *   entry: { argv: string[], commandDigest: string, cwdPolicy: string, timeoutMs: number, artifacts: string[] },
 *   snapshot: ReturnType<typeof gitSnapshot>,
 *   requireCleanWorktree?: boolean,
 * }} context
 */
export function recordValidity(record, context) {
  const { project, attemptId, entry, snapshot } = context;
  const requireCleanWorktree = context.requireCleanWorktree !== false;
  const verdict = (valid, kind, reason = null) => ({ valid, kind, reason });

  if (!record || typeof record !== 'object') return verdict(false, 'untrusted', 'record is not an object');
  if (record.issuer !== 'cli' && record.issuer !== 'import') {
    return verdict(false, 'untrusted', 'verification record requires issuer cli or import');
  }
  if (record.attemptId !== attemptId) {
    return verdict(false, 'untrusted', 'attestation attemptId does not match attempt');
  }
  if (record.commandDigest !== entry.commandDigest) {
    return verdict(false, 'untrusted', 'commandDigest does not match current registry argv');
  }
  if (record.exitCode !== 0) {
    return verdict(false, 'failed', `exit code ${record.exitCode} for: ${record.kind || 'check'}`);
  }
  if (record.timedOut !== false) return verdict(false, 'failed', 'check timed out');
  if (record.passed !== true) return verdict(false, 'failed', 'check record did not pass');

  if (record.issuer === 'import') {
    if (snapshot.error) return verdict(false, 'stale', `git could not verify the revision: ${snapshot.error}`);
    if (requireCleanWorktree && snapshot.dirtyPath) {
      return verdict(false, 'stale', `uncommitted change outside factory run-state: ${snapshot.dirtyPath}`);
    }
    if (record.sourceRevision !== snapshot.head) {
      return verdict(false, 'stale', 'import is reused only at its exact revision');
    }
    return verdict(true, 'valid');
  }

  if (!record.configDigest || !record.environment) {
    return verdict(false, 'stale', 're-run verify: record has no reuse fingerprint');
  }
  if (record.configDigest !== registryConfigDigest(entry)) {
    return verdict(false, 'stale', 'registry entry changed since the record');
  }
  return revisionReuse(project, record.sourceRevision, snapshot, { requireCleanWorktree, exemptPaths: context.exemptPaths || [] });
}

/**
 * Whether work proven at `revision` still holds at the snapshot HEAD. Valid when
 * the revision is HEAD, or an ancestor of HEAD with only factory run-state changed
 * since, and the worktree has no dirty non-run-state path (unless the caller allows it).
 */
export function revisionReuse(project, revision, snapshot, { requireCleanWorktree = true, exemptPaths = [] } = {}) {
  const exempt = exemptPathSet(exemptPaths);
  const verdict = (valid, kind, reason = null) => ({ valid, kind, reason });
  if (snapshot.error) return verdict(false, 'stale', `git could not verify the revision: ${snapshot.error}`);
  if (requireCleanWorktree && snapshot.dirtyPath) {
    return verdict(false, 'stale', `uncommitted change outside factory run-state: ${snapshot.dirtyPath}`);
  }
  if (revision === snapshot.head) return verdict(true, 'valid');

  const changed = changedSince(project, revision, snapshot.head);
  if (changed.error) return verdict(false, 'stale', `git could not verify the revision: ${changed.error}`);
  if (!changed.ancestor) return verdict(false, 'stale', 'revision is not an ancestor of HEAD');
  const product = changed.paths.find((item) => !isFactoryRunStatePath(item, project) && !exempt.has(normalizeGitPath(item)));
  if (product) return verdict(false, 'stale', `changed since the record: ${product}`);
  return verdict(true, 'valid');
}

function validateArtifactPath(kind, artifact, projectRoot) {
  if (typeof artifact !== 'string' || artifact.length === 0) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" artifact paths must be non-empty strings`);
  }
  if (artifact.includes('\0')) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" artifact path is invalid`);
  }

  const segments = artifact.split(/[/\\]/).filter((part) => part.length > 0);
  if (segments.some((part) => part === '..')) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" artifact path rejects parent-directory segments: ${artifact}`);
  }

  const resolved = path.isAbsolute(artifact)
    ? path.resolve(artifact)
    : path.resolve(projectRoot, artifact);
  const relative = path.relative(projectRoot, resolved);
  if (
    relative === ''
    || relative.startsWith(`..${path.sep}`)
    || relative === '..'
    || path.isAbsolute(relative)
  ) {
    throw new ClassifiedError('check-registry-invalid', `check "${kind}" artifact path is outside the project: ${artifact}`);
  }

  return artifact;
}

export function readAttestationFile(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new ClassifiedError('attestation-invalid', `attestation file not found: ${filePath}`);
  }
  const attestation = readJsonFile(filePath);
  if (!attestation || typeof attestation !== 'object' || Array.isArray(attestation)) {
    throw new ClassifiedError('attestation-invalid', 'attestation must be an object');
  }
  return attestation;
}
