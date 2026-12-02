import fs from 'node:fs';
import path from 'node:path';
import {
  digest,
  loadHistory,
  locateSection,
  readManifest,
  renderAdapters,
  writeManifest,
} from './adapters.mjs';
import { NEUTRAL_SKILL_DIR, TOOLS } from './tools.mjs';

const SECTION_SUFFIX = '#section';
const SKILL_DIRS = [...new Set([NEUTRAL_SKILL_DIR, ...TOOLS.flatMap((tool) => tool.skillsRead)])];

function fileDigest(text) {
  return digest(String(text).replace(/\r\n/g, '\n').trim());
}

function knownDigests(key, manifest, history) {
  const recorded = manifest.files[key] || {};
  return new Set([recorded.digest, ...(history.files[key] || [])].filter(Boolean));
}

function removeEmptyParents(project, file, removedDirs) {
  let dir = path.dirname(file);
  while (dir.startsWith(project + path.sep)) {
    if (fs.readdirSync(dir).length > 0) break;
    fs.rmdirSync(dir);
    removedDirs.push(path.relative(project, dir));
    dir = path.dirname(dir);
  }
}

function joinAround(before, after) {
  if (before.trim() === '') return after.replace(/^\s*/, '');
  if (after.trim() === '') return `${before.replace(/\s*$/, '')}\n`;
  return `${before.replace(/\s*$/, '')}\n${after.replace(/^\s*/, '')}`;
}

function retireFile(project, key, state, record) {
  const file = path.join(project, key);
  if (!fs.existsSync(file)) {
    record.drop.push(key);
    return;
  }
  const local = fileDigest(fs.readFileSync(file, 'utf8'));
  if (state.pinned) {
    record.kept.push({ path: key, reason: 'pinned' });
    return;
  }
  if (!state.known.has(local)) {
    record.kept.push({ path: key, reason: 'edited since it was generated; left in place' });
    return;
  }
  if (!record.dryRun) fs.unlinkSync(file);
  record.removed.push(key);
  record.drop.push(key);
  if (!record.dryRun) removeEmptyParents(project, file, record.removedDirs);
}

function retireSection(project, key, state, record) {
  const rel = key.slice(0, -SECTION_SUFFIX.length);
  const file = path.join(project, rel);
  if (!fs.existsSync(file)) {
    record.drop.push(key);
    return;
  }
  const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const found = locateSection(text);
  if (found.kind === 'none') {
    record.drop.push(key);
    return;
  }
  if (found.kind !== 'one') {
    record.kept.push({ path: rel, reason: `malformed factory section: ${found.reason}` });
    return;
  }
  const block = `${text.slice(found.start, found.end)}\n`;
  if (!state.known.has(digest(block))) {
    record.kept.push({ path: rel, reason: 'factory section edited since it was generated; left in place' });
    return;
  }
  const rest = joinAround(text.slice(0, found.start), text.slice(found.end));
  if (!record.dryRun) {
    if (rest.trim() === '') fs.unlinkSync(file);
    else fs.writeFileSync(file, rest);
    if (rest.trim() === '') removeEmptyParents(project, file, record.removedDirs);
  }
  if (rest.trim() === '') record.removed.push(rel);
  else record.sectionRemoved.push(rel);
  record.drop.push(key);
}

/**
 * Retire generated files and instruction sections that the selection no longer renders. Only a
 * copy whose digest matches what the factory generated is removed; an edited or pinned copy is
 * kept and reported. Returns what it removed, what it kept, and the manifest keys to drop.
 * @param {string} project
 * @param {{ selection: string[] | undefined, dryRun?: boolean, history?: object }} options
 */
export function retireUnselected(project, { selection, dryRun = false, history = loadHistory() }) {
  const rendered = renderAdapters(project, { selection });
  const renderedKeys = new Set(rendered.map((item) => item.key));
  const manifest = readManifest(project);
  const candidates = [...new Set([...Object.keys(manifest.files), ...Object.keys(history.files)])].sort();
  const record = {
    dryRun,
    removed: [],
    sectionRemoved: [],
    kept: [],
    removedDirs: [],
    drop: [],
  };

  for (const key of candidates) {
    if (renderedKeys.has(key)) continue;
    const state = {
      known: knownDigests(key, manifest, history),
      pinned: Boolean((manifest.files[key] || {}).pinned),
    };
    if (key.endsWith(SECTION_SUFFIX)) retireSection(project, key, state, record);
    else retireFile(project, key, state, record);
  }

  const kept = record.kept.map((item) => item.path);
  const notes = twoCopyNotes(record.kept, rendered);
  if (!dryRun) {
    for (const key of record.drop) delete manifest.files[key];
    writeManifest(project, manifest);
  }
  return {
    removed: record.removed,
    sectionRemoved: record.sectionRemoved,
    kept: record.kept,
    keptPaths: kept,
    removedDirs: record.removedDirs,
    notes,
  };
}

function twoCopyNotes(kept, rendered) {
  const renderedSkills = new Set();
  for (const item of rendered) {
    if (item.kind === 'skill') renderedSkills.add(item.name);
  }
  const notes = [];
  for (const item of kept) {
    const match = SKILL_DIRS.map((dir) => ({ dir, prefix: `${dir}/` })).find(({ prefix }) => item.path.startsWith(prefix));
    if (!match) continue;
    const name = item.path.slice(match.prefix.length).split('/')[0];
    if (!renderedSkills.has(name)) continue;
    notes.push(`${item.path} is an older copy of skill ${name}; the current copy is in use. Delete the old copy when you no longer need it.`);
  }
  return notes;
}
