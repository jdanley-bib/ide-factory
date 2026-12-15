import { ClassifiedError } from './blocked-error.mjs';
import fs from 'node:fs';
import { configPath, readFactoryConfig, writeFactoryConfig } from './integration-config.mjs';
import { sampleBody } from './reflection.mjs';

export const SHARE_VALUES = ['on', 'off', 'undecided'];
export const SHARE_ENV = 'IDEFACTORY_REFLECTION_SHARE';
export const SHARE_TARGET = 'github:jdanley-bib/ide-factory';
export const SHARE_REPOSITORY = 'jdanley-bib/ide-factory';

/** The recorded setting: `on`, `off`, or `undecided` for an absent or unrecognized value. */
export function readShareSetting(project) {
  const file = configPath(project);
  if (!fs.existsSync(file)) return 'undecided';
  let value;
  try {
    value = JSON.parse(fs.readFileSync(file, 'utf8'))?.reflection?.share;
  } catch {
    return 'undecided';
  }
  return value === 'on' || value === 'off' ? value : 'undecided';
}

/**
 * The setting, the kill switch, and the state they give together. `IDEFACTORY_REFLECTION_SHARE=0`
 * makes the effective state `off` whatever the setting says.
 */
export function effectiveShare(project, env = process.env) {
  const setting = readShareSetting(project);
  const variable = env?.[SHARE_ENV] === '0';
  return {
    setting,
    variable,
    effective: variable ? 'off' : setting,
    causedByVariable: variable && setting !== 'off',
  };
}

/** Write `reflection.share` and leave every other key of config.json as it was. */
export function writeShareSetting(project, value) {
  if (value !== 'on' && value !== 'off') throw new ClassifiedError('invalid-usage', 'reflection.share must be on or off');
  const config = readFactoryConfig(project);
  const reflection = config.reflection && typeof config.reflection === 'object' && !Array.isArray(config.reflection)
    ? config.reflection
    : {};
  writeFactoryConfig(project, { ...config, reflection: { ...reflection, share: value } });
}

/**
 * Add `reflection.share: undecided` only when the key is absent, leaving every other key
 * (including an existing `reflection.share` of any value) as it was. Returns whether it wrote.
 * A non-object `reflection` value is left alone and reported as not written.
 */
export function addUndecidedShareSetting(project) {
  const config = readFactoryConfig(project);
  if (config.reflection !== undefined
    && (!config.reflection || typeof config.reflection !== 'object' || Array.isArray(config.reflection))) {
    return false;
  }
  const reflection = config.reflection ?? {};
  if ('share' in reflection) return false;
  writeFactoryConfig(project, { ...config, reflection: { ...reflection, share: 'undecided' } });
  return true;
}

export function describeShare(state) {
  const lines = [
    `reflection.share: ${state.setting}`,
    `${SHARE_ENV}: ${state.variable ? '0' : 'not set to 0'}`,
    `effective: ${state.effective}`,
  ];
  if (state.causedByVariable) lines.push(`${SHARE_ENV}=0 turns sharing off on this machine.`);
  if (state.effective === 'undecided') {
    lines.push('Findings stay local. Decide with: idefactory reflect share on | idefactory reflect share off');
  }
  return lines;
}

const WHAT_IS_SHARED = [
  'The factory looks for friction that repeats in its own records and can file an anonymous report as a GitHub issue on the ide-factory repository.',
  'A report holds only: a detector name, a stop code or command name, counts and rates, dates without a time, the factory version, and tool labels.',
  'It holds no project, change, task, path, URL, person, note, or free text.',
  'Issues are posted under the GitHub account of whoever runs idefactory reflect submit. A cloud run never submits.',
];

/**
 * The notice printed when init or upgrade deals with the setting: what is shared, whose account
 * posts it, a sample body, and the commands that change it.
 */
export function shareNoticeLines(state) {
  const lead = state === 'on'
    ? 'Reflection sharing is on for this project (reflection.share: on).'
    : state === 'off'
      ? 'Reflection sharing is off for this project (reflection.share: off).'
      : 'Reflection sharing is undecided for this project (reflection.share: undecided), so findings stay local and nothing is sent.';
  const commands = state === 'on'
    ? ['Turn it off with: idefactory reflect share off', `Turn it off on one machine with: ${SHARE_ENV}=0`]
    : state === 'off'
      ? ['Turn it on with: idefactory reflect share on']
      : ['Turn it on with: idefactory reflect share on', 'Turn it off with: idefactory reflect share off'];
  return [
    lead,
    ...WHAT_IS_SHARED,
    'Sample report body:',
    ...sampleBody().split('\n').map((line) => `  ${line}`),
    'See a real one before anything is sent with: idefactory reflect preview <fingerprint>',
    ...commands,
  ];
}
