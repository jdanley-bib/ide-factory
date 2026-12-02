import fs from 'node:fs';
import path from 'node:path';
import { evidenceInputError } from './blocked-error.mjs';
import { decodeJsonBytes } from './json-input-file.mjs';
import { worktreeDirtyPath } from './verification-evidence.mjs';

export const TRANSITION_USAGE = 'Usage: idefactory attempt transition <attemptId> <state> [--evidence json | --evidence-file path]';

/**
 * Resolve attempt transition evidence from `--evidence <json>` or
 * `--evidence-file <path>`. Exactly one source may be given. Any failure
 * throws before the caller changes attempt state.
 * A relative file path resolves from `cwd`.
 * @param {Record<string, string|boolean|undefined>} flags
 * @param {{ cwd?: string }} [options]
 * @returns {object}
 */
export function readTransitionEvidence(flags, { cwd = process.cwd(), project } = {}) {
  const inline = flags.evidence;
  const file = flags['evidence-file'];
  if (inline === true || file === true || file === '') {
    throw evidenceInputError(TRANSITION_USAGE);
  }
  const hasInline = typeof inline === 'string' && inline.length > 0;
  const hasFile = typeof file === 'string';
  if (hasInline && hasFile) {
    throw evidenceInputError('attempt transition accepts only one of --evidence and --evidence-file; remove one.');
  }
  if (hasFile) return readEvidenceFile(file, cwd, project);
  if (hasInline) return parseInline(inline);
  return {};
}

function parseInline(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw evidenceInputError(
      `Invalid --evidence JSON: ${error.message}. Pass the JSON with --evidence-file <path> to avoid shell quoting.`,
    );
  }
}

function readEvidenceFile(file, cwd, project) {
  const resolved = path.resolve(cwd, file);
  let stat;
  try {
    stat = fs.statSync(resolved);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      throw evidenceInputError(
        `evidence file not found: ${file}. --evidence-file takes a path; --evidence takes inline JSON.`,
      );
    }
    throw evidenceInputError(`cannot read evidence file ${file}: ${error.message}`);
  }
  if (stat.isDirectory()) throw evidenceInputError(`evidence file is a directory: ${file}`);
  const dirty = project ? worktreeDirtyPath(path.resolve(project), resolved) : null;
  if (dirty) {
    throw evidenceInputError(
      `evidence file ${file} is inside the project and would leave the worktree dirty (uncommitted change outside factory run-state: ${dirty}), which makes recorded check evidence stale. Write it outside the project, such as the system temporary directory, or under a git-ignored path.`,
    );
  }

  let bytes;
  try {
    bytes = fs.readFileSync(resolved);
  } catch (error) {
    throw evidenceInputError(`cannot read evidence file ${file}: ${error.message}`);
  }

  const text = decodeJsonBytes(bytes);
  if (text.trim().length === 0) throw evidenceInputError(`evidence file is empty: ${file}`);

  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw evidenceInputError(`evidence file ${file} is not valid JSON: ${error.message}`);
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw evidenceInputError(`evidence file ${file} must hold a JSON object`);
  }
  return value;
}
