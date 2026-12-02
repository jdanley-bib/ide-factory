import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from './helpers.mjs';

const FAKE_GH = path.join(repoRoot, 'support/fake-gh.mjs');

/**
 * A fake `gh` that records every call and keeps issues in a JSON file. The environment it returns
 * points IDEFACTORY_GH at the fake, so a test can reach no real GitHub.
 */
export function fakeGh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'idefactory-gh-'));
  const log = path.join(dir, 'calls.jsonl');
  const state = path.join(dir, 'state.json');
  fs.writeFileSync(log, '');
  fs.writeFileSync(state, JSON.stringify({ signedOut: false, nextNumber: 1, issues: [] }));
  const read = () => JSON.parse(fs.readFileSync(state, 'utf8'));
  const write = (next) => fs.writeFileSync(state, JSON.stringify(next, null, 2));
  return {
    env: {
      IDEFACTORY_GH: FAKE_GH,
      IDEFACTORY_FAKE_GH_LOG: log,
      IDEFACTORY_FAKE_GH_STATE: state,
    },
    calls() {
      return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    },
    issues() {
      return read().issues;
    },
    seed(issue) {
      const db = read();
      const number = issue.number ?? db.nextNumber;
      db.nextNumber = Math.max(db.nextNumber, number + 1);
      db.issues.push({
        number,
        title: 'seeded',
        body: '',
        state: 'OPEN',
        createdAt: new Date().toISOString(),
        comments: [],
        ...issue,
      });
      write(db);
      return number;
    },
    signOut() {
      write({ ...read(), signedOut: true });
    },
    dispose() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
