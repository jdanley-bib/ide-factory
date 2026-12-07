import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readText, writeText } from './layout.mjs';
import { CHECKS_ADD_USAGE } from './usage-lines.mjs';
import { SHELL_STRING_MESSAGE, isShellString, mapsFromSequence } from './setup.mjs';
import { validateCheckRegistry } from './verification-evidence.mjs';

const USAGE = `Usage: ${CHECKS_ADD_USAGE}`;

/**
 * Register one check kind. Adds one entry to checks.json and writes nothing else.
 *
 * @param {string} project
 * @param {string} kind
 * @param {{ key: string, value: string|boolean }[]} sequence ordered flags from the command line
 */
export function addCheck(project, kind, sequence) {
  if (!kind) throw new ClassifiedError('invalid-usage', USAGE);
  const { maps } = mapsFromSequence([{ key: 'map', value: kind }, ...sequence]);
  const argv = maps[0].argv;
  if (argv.length === 0) throw new ClassifiedError('invalid-usage', USAGE);
  if (isShellString(argv)) throw new ClassifiedError('invalid-usage', SHELL_STRING_MESSAGE);

  const registryPath = path.join(project, '.factory', 'checks.json');
  if (!fs.existsSync(registryPath)) throw new ClassifiedError('factory-not-initialized', 'No .factory/ team state. Run idefactory init first.');
  const registry = JSON.parse(readText(registryPath));
  if (!registry.checks || typeof registry.checks !== 'object' || Array.isArray(registry.checks)) {
    throw new ClassifiedError('check-registry-invalid', 'check registry must include a checks object');
  }
  if (Object.prototype.hasOwnProperty.call(registry.checks, kind)) {
    throw new ClassifiedError('check-already-registered', `check kind ${kind} is already registered; checks add does not replace an entry`);
  }
  const checks = {
    ...registry.checks,
    [kind]: { argv: [...argv], cwdPolicy: 'project', timeoutMs: 120000, artifacts: [] },
  };
  validateCheckRegistry({ schemaVersion: registry.schemaVersion ?? 1, checks }, { projectRoot: project });
  writeText(registryPath, `${JSON.stringify({ ...registry, checks }, null, 2)}\n`);
  return `Registered check kind ${kind}: ${argv.join(' ')}`;
}
