import { spawnSync } from 'node:child_process';
import { resolveToolInvocation } from './azure-cli.mjs';
import { SHARE_REPOSITORY } from './reflection-consent.mjs';
import { bodyMarker } from './reflection.mjs';

const SEARCH_LIMIT = 10;
const TIMEOUT_MS = 60_000;

export class PortError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PortError';
    this.code = code;
  }
}

function newestComment(comments) {
  const stamps = (Array.isArray(comments) ? comments : [])
    .map((comment) => Date.parse(comment?.createdAt))
    .filter((value) => !Number.isNaN(value));
  return stamps.length ? new Date(Math.max(...stamps)).toISOString() : null;
}

function normalize(row) {
  return {
    number: row.number,
    state: String(row.state || '').toLowerCase(),
    createdAt: typeof row.createdAt === 'string' ? row.createdAt : null,
    lastCommentAt: newestComment(row.comments),
  };
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new PortError('gh-error', 'gh returned output that is not JSON');
  }
}

/**
 * The GitHub issue port. It calls the `gh` binary named by IDEFACTORY_GH, or `gh` when that is
 * unset, with the shell off, and reads no token: whatever account `gh` is signed in to posts the
 * issue. A test run that names no IDEFACTORY_GH is refused, so no test can reach GitHub.
 *
 * @param {NodeJS.ProcessEnv} env
 * @param {{ cwd?: string }} [options]
 */
export function createIssuePort(env = process.env, { cwd } = {}) {
  const configured = env.IDEFACTORY_GH;
  const underTest = Boolean(env.NODE_TEST_CONTEXT || process.env.NODE_TEST_CONTEXT);
  if ((typeof configured !== 'string' || configured === '') && underTest) {
    throw new PortError('credentials-unavailable', 'refusing to run gh in a test run: set IDEFACTORY_GH to a fake gh');
  }

  function invoke(args, input) {
    const { cmd, args: argv } = resolveToolInvocation(configured, 'gh', args);
    const result = spawnSync(cmd, argv, {
      cwd,
      env: { ...env, GH_PROMPT_DISABLED: '1' },
      input,
      encoding: 'utf8',
      shell: false,
      timeout: TIMEOUT_MS,
    });
    if (result.error) {
      if (result.error.code === 'ENOENT') throw new PortError('credentials-unavailable', 'the GitHub CLI (gh) was not found');
      throw new PortError('gh-error', 'gh could not be run');
    }
    return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
  }

  function expectOk(result) {
    if (result.status !== 0) throw new PortError('gh-error', `gh exited ${result.status}`);
    return result.stdout;
  }

  return {
    authenticated() {
      return invoke(['auth', 'status']).status === 0;
    },

    /** The issue that carries a fingerprint marker, open or closed, or null. */
    find(fingerprint) {
      const rows = parseJson(expectOk(invoke([
        'issue', 'list',
        '--repo', SHARE_REPOSITORY,
        '--state', 'all',
        '--search', `${fingerprint} in:body`,
        '--json', 'number,state,createdAt,body,comments',
        '--limit', String(SEARCH_LIMIT),
      ])));
      const marker = bodyMarker(fingerprint);
      const match = (Array.isArray(rows) ? rows : [])
        .filter((row) => typeof row?.body === 'string' && row.body.includes(marker))
        .sort((a, b) => a.number - b.number)[0];
      return match ? normalize(match) : null;
    },

    /** One issue by number, or null when gh cannot show it. */
    view(number) {
      const result = invoke(['issue', 'view', String(number), '--repo', SHARE_REPOSITORY, '--json', 'number,state,createdAt,comments']);
      if (result.status !== 0) return null;
      return normalize(parseJson(result.stdout));
    },

    create({ title, body }) {
      const stdout = expectOk(invoke([
        'issue', 'create',
        '--repo', SHARE_REPOSITORY,
        '--title', title,
        '--body-file', '-',
      ], body));
      const match = /\/issues\/(\d+)\s*$/.exec(stdout.trim());
      if (!match) throw new PortError('gh-error', 'gh did not print the issue number');
      return { number: Number(match[1]) };
    },

    comment(number, body) {
      expectOk(invoke(['issue', 'comment', String(number), '--repo', SHARE_REPOSITORY, '--body-file', '-'], body));
    },
  };
}
