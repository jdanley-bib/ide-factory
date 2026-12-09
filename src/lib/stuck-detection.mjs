import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_LOOP_REPEAT_THRESHOLD = 3;
const MIN_LOOP_REPEAT_THRESHOLD = 2;
const MAX_LOOP_REPEAT_THRESHOLD = 10;

export function resolveLoopRepeatThreshold(config = {}) {
  const raw = config.run?.loopRepeatThreshold;
  if (Number.isInteger(raw) && raw >= MIN_LOOP_REPEAT_THRESHOLD && raw <= MAX_LOOP_REPEAT_THRESHOLD) {
    return raw;
  }
  return DEFAULT_LOOP_REPEAT_THRESHOLD;
}

export function computeDiffHash(project) {
  const diff = spawnSync('git', ['diff', 'HEAD', '--', '.', ':(exclude).factory'], {
    cwd: project,
    encoding: 'buffer',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (diff.error || diff.status !== 0) return 'no-git';
  const hash = createHash('sha256');
  hash.update('diff:');
  hash.update(diff.stdout || Buffer.alloc(0));
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
    cwd: project,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  });
  if (!untracked.error && untracked.status === 0 && untracked.stdout) {
    const files = untracked.stdout.split('\0').filter((rel) => rel && !rel.startsWith('.factory/')).sort();
    for (const rel of files) {
      hash.update(`\0untracked:${rel}:`);
      try {
        hash.update(fs.readFileSync(path.join(project, rel)));
      } catch {
        hash.update('unreadable');
      }
    }
  }
  return `sha256:${hash.digest('hex')}`;
}

export function latestFailingCheck(attempt) {
  const records = attempt?.evidence?.verification;
  if (!Array.isArray(records) || records.length === 0) return null;
  const red = attempt.evidence?.red;
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const rec = records[i];
    if (!rec || typeof rec !== 'object') continue;
    if (rec.timedOut !== true && rec.passed !== false) continue;
    if (red && ((red.id && rec.id && red.id === rec.id) || (red.startedAt && red.startedAt === rec.startedAt && red.commandDigest === rec.commandDigest))) {
      continue;
    }
    return rec;
  }
  return null;
}

export function failureCodeForRecord(record) {
  if (!record || typeof record !== 'object') return 'none';
  if (record.timedOut === true) return 'timeout';
  if (typeof record.failureCode === 'string' && record.failureCode) return record.failureCode;
  if (typeof record.failingTest === 'string' && record.failingTest) return record.failingTest;
  if (Number.isInteger(record.exitCode)) return `exit:${record.exitCode}`;
  return 'failed';
}

export function buildStepFingerprint({
  checkKind = 'none',
  failureCode = 'none',
  diffHash = 'no-git',
  commandDigest = 'none',
} = {}) {
  const normalized = {
    checkKind: String(checkKind || 'none'),
    failureCode: String(failureCode || 'none'),
    diffHash: String(diffHash || 'no-git'),
    commandDigest: String(commandDigest || 'none'),
  };
  const hash = `sha256:${createHash('sha256').update(JSON.stringify([
    normalized.checkKind,
    normalized.failureCode,
    normalized.diffHash,
    normalized.commandDigest,
  ])).digest('hex')}`;
  return { ...normalized, hash };
}

export function detectConsecutiveLoop(fingerprints = [], threshold = DEFAULT_LOOP_REPEAT_THRESHOLD) {
  const limit = Number.isInteger(threshold) && threshold >= MIN_LOOP_REPEAT_THRESHOLD && threshold <= MAX_LOOP_REPEAT_THRESHOLD
    ? threshold
    : DEFAULT_LOOP_REPEAT_THRESHOLD;
  if (!Array.isArray(fingerprints) || fingerprints.length < limit) {
    return { detected: false, repeatCount: fingerprints?.length ? 1 : 0, fingerprint: null };
  }
  const last = fingerprints[fingerprints.length - 1];
  if (!last?.hash) return { detected: false, repeatCount: 0, fingerprint: null };
  let streak = 1;
  for (let i = fingerprints.length - 2; i >= 0; i -= 1) {
    if (fingerprints[i]?.hash === last.hash) streak += 1;
    else break;
  }
  return {
    detected: streak >= limit,
    repeatCount: streak,
    fingerprint: last,
  };
}
