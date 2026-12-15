import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { attemptPath, getAttempt } from './attempt.mjs';
import { ClassifiedError } from './blocked-error.mjs';
import { appendControlEvent } from './event-log.mjs';
import { factoryPath, writeText } from './layout.mjs';
import { changedSince, gitSnapshot, isFactoryRunStatePath } from './verification-evidence.mjs';
import { getWorkItem } from './work.mjs';

export const DEMO_SCHEMA_VERSION = 1;
export const MAX_DEMO_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_DEMO_TOTAL_BYTES = 25 * 1024 * 1024;

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

// High-confidence secret shapes, checked before bytes are stored. Rule ids are
// reported in errors; matched text is never printed, stored, or logged.
const SECRET_PATTERNS = [
  { id: 'pem-private-key', pattern: new RegExp(['-----BEGIN ', '(?:[A-Z]+ )?', 'PRIVATE KEY-----'].join('')) },
  { id: 'aws-access-key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: 'github-token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/ },
  { id: 'github-fine-grained-token', pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { id: 'slack-token', pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'google-api-key', pattern: /\bAIza[0-9A-Za-z_-]{20,}\b/ },
  { id: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { id: 'bearer-token', pattern: /\bBearer\s+[A-Za-z0-9._-]{20,}\b/ },
];

function digestBytes(bytes) {
  const hex = createHash('sha256').update(bytes).digest('hex');
  return `sha256:${hex}`;
}

function resolveInputFile(project, input, label) {
  if (typeof input !== 'string' || input.length === 0 || input.includes('\0')) {
    throw new ClassifiedError('demo-artifact-invalid', `demo ${label} path must be a non-empty file path`);
  }
  const segments = input.split(/[/\\]/).filter((part) => part.length > 0);
  if (segments.some((part) => part === '..')) {
    throw new ClassifiedError('demo-artifact-invalid', `demo ${label} path rejects parent-directory segments: ${input}`);
  }
  const projectRoot = path.resolve(project);
  const resolved = path.isAbsolute(input) ? path.resolve(input) : path.resolve(projectRoot, input);
  const rel = path.relative(projectRoot, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new ClassifiedError('demo-artifact-invalid', `demo ${label} path is outside the project: ${input}`);
  }
  const display = rel.replace(/\\/g, '/');
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch {
    throw new ClassifiedError('demo-artifact-invalid', `demo ${label} file does not exist: ${display}`);
  }
  if (!stat.isFile()) {
    throw new ClassifiedError('demo-artifact-invalid', `demo ${label} path is not a file: ${display}`);
  }
  return { resolved, display, sizeBytes: stat.size };
}

function scanForSecret(bytes, display) {
  const text = bytes.toString('utf8');
  for (const { id, pattern } of SECRET_PATTERNS) {
    if (pattern.test(text)) {
      throw new ClassifiedError(
        'demo-secret-detected',
        `demo file ${display} failed the secrets scan (${id}); nothing was stored`,
      );
    }
  }
}

function sanitizeBasename(name) {
  const cleaned = String(name || '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80);
  return cleaned && cleaned !== '.' && cleaned !== '..' ? cleaned : 'artifact';
}

function storedNameFor(digest, basename) {
  return `${digest.slice('sha256:'.length)}-${sanitizeBasename(basename)}`;
}

/**
 * Record a demo for an attempt: scan and size-check the script and every
 * artifact, copy them into factory run-state storage, and append a
 * digest-bound record at the current clean HEAD. Nothing is stored when any
 * check fails.
 */
export function recordDemo(project, attemptId, { script, artifacts } = {}) {
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Unknown attempt: ${attemptId}`);
  if (!Array.isArray(artifacts) || artifacts.length === 0) {
    throw new ClassifiedError('demo-artifact-invalid', 'demo record requires at least one --artifact');
  }

  const scriptInput = resolveInputFile(project, script, 'script');
  const artifactInputs = artifacts.map((artifact) => resolveInputFile(project, artifact, 'artifact'));

  const snapshot = gitSnapshot(project);
  if (!snapshot.head) {
    throw new ClassifiedError('demo-source-unbound', `demo source revision is unbound: ${snapshot.error || 'git HEAD is unresolvable'}`);
  }
  if (snapshot.error) {
    throw new ClassifiedError('demo-source-unbound', `demo source revision is unbound: ${snapshot.error}`);
  }
  if (snapshot.dirtyPath) {
    throw new ClassifiedError('demo-source-unbound', `demo requires a clean worktree outside factory run-state; dirty path: ${snapshot.dirtyPath}`);
  }
  const sourceRevision = snapshot.head;

  const files = [
    { label: 'script', ...scriptInput },
    ...artifactInputs.map((input) => ({ label: 'artifact', ...input })),
  ];
  let totalBytes = 0;
  for (const file of files) {
    if (file.sizeBytes > MAX_DEMO_FILE_BYTES) {
      throw new ClassifiedError(
        'demo-artifact-too-large',
        `demo ${file.label} file ${file.display} exceeds the per-file limit of ${MAX_DEMO_FILE_BYTES} bytes`,
      );
    }
    totalBytes += file.sizeBytes;
  }
  if (totalBytes > MAX_DEMO_TOTAL_BYTES) {
    throw new ClassifiedError(
      'demo-artifact-too-large',
      `demo files exceed the combined limit of ${MAX_DEMO_TOTAL_BYTES} bytes`,
    );
  }
  for (const file of files) {
    file.bytes = fs.readFileSync(file.resolved);
    scanForSecret(file.bytes, file.display);
    file.digest = digestBytes(file.bytes);
  }

  const demoDir = factoryPath(project, 'demo', attempt.id);
  fs.mkdirSync(demoDir, { recursive: true });
  const storedFor = (file) => {
    const name = storedNameFor(file.digest, path.basename(file.resolved));
    fs.writeFileSync(path.join(demoDir, name), file.bytes);
    return {
      storedPath: `.factory/demo/${attempt.id}/${name}`,
      digest: file.digest,
      sizeBytes: file.bytes.length,
    };
  };
  const scriptRef = storedFor(files[0]);
  const artifactRefs = files.slice(1).map(storedFor);

  const record = {
    schemaVersion: DEMO_SCHEMA_VERSION,
    attemptId: attempt.id,
    recordedAt: new Date().toISOString(),
    sourceRevision,
    script: scriptRef,
    artifacts: artifactRefs,
  };
  attempt.evidence = attempt.evidence && typeof attempt.evidence === 'object' ? attempt.evidence : {};
  attempt.evidence.demo = [...(Array.isArray(attempt.evidence.demo) ? attempt.evidence.demo : []), record];
  attempt.updatedAt = record.recordedAt;
  writeText(attemptPath(project, attemptId), `${JSON.stringify(attempt, null, 2)}\n`);
  appendControlEvent(project, {
    type: 'demo.recorded',
    time: record.recordedAt,
    attemptId: attempt.id,
    revision: sourceRevision,
  });
  return { attempt, record };
}

function isFileRef(value) {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && typeof value.storedPath === 'string'
    && value.storedPath.length > 0
    && typeof value.digest === 'string'
    && DIGEST_PATTERN.test(value.digest)
    && Number.isFinite(value.sizeBytes)
    && value.sizeBytes >= 0;
}

function storedNameFromPath(attemptId, storedPath) {
  const prefix = `.factory/demo/${attemptId}/`;
  if (typeof storedPath !== 'string' || !storedPath.startsWith(prefix)) return null;
  const name = storedPath.slice(prefix.length);
  if (!name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') return null;
  return name;
}

function resolveStoredFile(project, attemptId, storedPath) {
  const name = storedNameFromPath(attemptId, storedPath);
  if (!name) return null;
  return factoryPath(project, 'demo', attemptId, name);
}

/**
 * Report the latest demo record's freshness and per-criterion coverage.
 * Read-only: writes nothing and never throws for stale or missing evidence.
 */
export function demoStatus(project, attemptId, { exemptPaths = [] } = {}) {
  const exempt = new Set(exemptPaths.map((entry) => String(entry).replace(/\\/g, '/')));
  const attempt = getAttempt(project, attemptId);
  if (!attempt) throw new ClassifiedError('attempt-not-found', `Unknown attempt: ${attemptId}`);
  const item = getWorkItem(project, attempt.change, attempt.taskId);
  const criteriaTexts = Array.isArray(item?.acceptanceCriteria)
    ? item.acceptanceCriteria.filter((entry) => typeof entry === 'string')
    : [];
  const records = Array.isArray(attempt.evidence?.demo) ? attempt.evidence.demo : [];
  const latest = records.length > 0 ? records[records.length - 1] : null;

  const uncovered = () => criteriaTexts.map((text, index) => ({
    index,
    text,
    state: 'missing',
    artifactDigests: [],
  }));
  const base = {
    schemaVersion: DEMO_SCHEMA_VERSION,
    attemptId: attempt.id,
    change: attempt.change,
    taskId: attempt.taskId,
    state: 'missing',
    reason: null,
    sourceRevision: null,
    recordedAt: null,
    script: null,
    artifacts: [],
    criteria: uncovered(),
  };
  if (!latest) return base;

  const stale = (reason) => ({
    ...base,
    state: 'stale',
    reason,
    sourceRevision: typeof latest?.sourceRevision === 'string' ? latest.sourceRevision : null,
    recordedAt: typeof latest?.recordedAt === 'string' ? latest.recordedAt : null,
    script: isFileRef(latest?.script) ? latest.script : null,
    artifacts: Array.isArray(latest?.artifacts) ? latest.artifacts.filter(isFileRef) : [],
  });

  const malformed = !latest
    || typeof latest !== 'object'
    || Array.isArray(latest)
    || latest.schemaVersion !== DEMO_SCHEMA_VERSION
    || latest.attemptId !== attempt.id
    || typeof latest.sourceRevision !== 'string'
    || latest.sourceRevision.length === 0
    || typeof latest.recordedAt !== 'string'
    || !isFileRef(latest.script)
    || !Array.isArray(latest.artifacts)
    || latest.artifacts.length === 0
    || !latest.artifacts.every(isFileRef);
  if (malformed) return stale('demo record is malformed or untrusted');

  base.sourceRevision = latest.sourceRevision;
  base.recordedAt = latest.recordedAt;
  base.script = latest.script;
  base.artifacts = latest.artifacts;

  const refs = [latest.script, ...latest.artifacts];
  for (const ref of refs) {
    if (!resolveStoredFile(project, attempt.id, ref.storedPath)) {
      return stale(`stored demo path escapes demo storage: ${ref.storedPath}`);
    }
  }

  const snapshot = gitSnapshot(project, { exemptPaths });
  if (!snapshot.head || snapshot.error) {
    return stale(`git could not verify the revision (${snapshot.error || 'git HEAD is unresolvable'})`);
  }
  if (snapshot.dirtyPath) {
    return stale(`worktree dirty outside factory run-state: ${snapshot.dirtyPath}`);
  }
  if (latest.sourceRevision !== snapshot.head) {
    const changed = changedSince(project, latest.sourceRevision, snapshot.head);
    if (changed.error) return stale(`git could not verify the revision (${changed.error})`);
    if (!changed.ancestor) return stale('recorded revision is not an ancestor of HEAD');
    const productPaths = changed.paths
      .filter((candidate) => !isFactoryRunStatePath(candidate, project) && !exempt.has(String(candidate).replace(/\\/g, '/')))
      .sort();
    if (productPaths.length > 0) return stale(`source changed since demo: ${productPaths[0]}`);
  }

  for (const ref of refs) {
    const resolved = resolveStoredFile(project, attempt.id, ref.storedPath);
    let bytes;
    try {
      if (!fs.statSync(resolved).isFile()) throw new Error('not a file');
      bytes = fs.readFileSync(resolved);
    } catch {
      return stale(`stored demo file missing: ${ref.storedPath}`);
    }
    if (digestBytes(bytes) !== ref.digest) {
      return stale(`stored demo file digest mismatch: ${ref.storedPath}`);
    }
  }

  const digests = latest.artifacts.map((artifact) => artifact.digest);
  return {
    ...base,
    state: 'valid',
    criteria: criteriaTexts.map((text, index) => ({
      index,
      text,
      state: 'covered',
      artifactDigests: digests,
    })),
  };
}

export function renderDemoStatusText(status) {
  const lines = [`Demo status for attempt ${status.attemptId} (${status.change} ${status.taskId})`];
  lines.push(`  state: ${status.state}`);
  if (status.reason) lines.push(`  reason: ${status.reason}`);
  if (status.sourceRevision) lines.push(`  sourceRevision: ${status.sourceRevision}`);
  if (status.recordedAt) lines.push(`  recordedAt: ${status.recordedAt}`);
  if (status.script) lines.push(`  script: ${status.script.storedPath} (${status.script.digest})`);
  for (const artifact of status.artifacts || []) {
    lines.push(`  artifact: ${artifact.storedPath} (${artifact.digest})`);
  }
  for (const criterion of status.criteria || []) {
    lines.push(`  criterion ${criterion.index + 1}: ${criterion.state} — ${criterion.text}`);
  }
  return `${lines.join('\n')}\n`;
}
