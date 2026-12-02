#!/usr/bin/env node
/**
 * Stub GitHub CLI for unit tests. It never opens a network socket.
 * Env:
 *   IDEFACTORY_FAKE_GH_LOG   append one JSON line per call: the argv and any standard input
 *   IDEFACTORY_FAKE_GH_STATE JSON state: { signedOut, nextNumber, issues: [...] }
 */
import fs from 'node:fs';

const logPath = process.env.IDEFACTORY_FAKE_GH_LOG;
const statePath = process.env.IDEFACTORY_FAKE_GH_STATE;
const args = process.argv.slice(2);
const REPO = 'jdanley-bib/ide-factory';

function loadState() {
  if (statePath && fs.existsSync(statePath)) return JSON.parse(fs.readFileSync(statePath, 'utf8'));
  return { signedOut: false, nextNumber: 1, issues: [] };
}

function saveState(state) {
  if (statePath) fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
}

function flag(name) {
  const at = args.indexOf(`--${name}`);
  return at === -1 ? undefined : args[at + 1];
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

const wantsStdin = flag('body-file') === '-';
const stdin = wantsStdin ? readStdin() : '';
if (logPath) fs.appendFileSync(logPath, `${JSON.stringify({ args, ...(wantsStdin ? { stdin } : {}) })}\n`);

function pick(issue, fields) {
  const row = {};
  for (const field of fields) row[field] = issue[field];
  return row;
}

function fieldsOf() {
  const value = flag('json');
  return value ? value.split(',') : ['number', 'state'];
}

const [command, sub] = args;
const state = loadState();

if (command === 'auth' && sub === 'status') {
  if (state.signedOut) {
    process.stderr.write('You are not logged into any GitHub hosts.\n');
    process.exit(1);
  }
  process.stdout.write('Logged in to github.com\n');
  process.exit(0);
}

if (command === 'issue') {
  if (state.signedOut) {
    process.stderr.write('gh: not logged in\n');
    process.exit(4);
  }
  if (flag('repo') !== REPO) {
    process.stderr.write(`unexpected repository: ${flag('repo')}\n`);
    process.exit(2);
  }
  if (sub === 'list') {
    const query = flag('search') || '';
    const token = (query.match(/[0-9a-f]{16}/) || [''])[0];
    const found = state.issues.filter((issue) => token && issue.body.includes(token));
    process.stdout.write(`${JSON.stringify(found.map((issue) => pick(issue, fieldsOf())))}\n`);
    process.exit(0);
  }
  if (sub === 'view') {
    const issue = state.issues.find((row) => String(row.number) === args[2]);
    if (!issue) {
      process.stderr.write('issue not found\n');
      process.exit(1);
    }
    process.stdout.write(`${JSON.stringify(pick(issue, fieldsOf()))}\n`);
    process.exit(0);
  }
  if (sub === 'create') {
    const number = state.nextNumber;
    state.nextNumber = number + 1;
    state.issues.push({
      number,
      title: flag('title'),
      body: stdin,
      state: 'OPEN',
      createdAt: new Date().toISOString(),
      comments: [],
    });
    saveState(state);
    process.stdout.write(`https://github.com/${REPO}/issues/${number}\n`);
    process.exit(0);
  }
  if (sub === 'comment') {
    const issue = state.issues.find((row) => String(row.number) === args[2]);
    if (!issue) {
      process.stderr.write('issue not found\n');
      process.exit(1);
    }
    issue.comments.push({ createdAt: new Date().toISOString(), body: stdin });
    saveState(state);
    process.stdout.write(`https://github.com/${REPO}/issues/${issue.number}#issuecomment-1\n`);
    process.exit(0);
  }
}

process.stderr.write(`unsupported gh argv: ${args.join(' ')}\n`);
process.exit(1);
