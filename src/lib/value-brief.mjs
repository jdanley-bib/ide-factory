import fs from 'node:fs';
import path from 'node:path';
import { normalizeSlice } from './classify.mjs';

/**
 * Parse the `## Slices` section of `openspec/changes/<change>/value-brief.md` when present.
 * Read-only; returns `{ exists: false, slices: [] }` when no value brief exists.
 */
export function readValueBriefSlices(project, change) {
  const file = path.join(project, 'openspec', 'changes', change, 'value-brief.md');
  if (!fs.existsSync(file)) return { exists: false, slices: [] };
  const markdown = fs.readFileSync(file, 'utf8');
  return { exists: true, slices: parseValueBriefSlices(markdown) };
}

export function parseValueBriefSlices(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const sectionLines = extractSlicesSection(lines);
  if (!sectionLines.length) return [];

  const entries = [];
  let current = null;

  const pushCurrent = () => {
    if (!current) return;
    const finalized = finalizeBriefSlice(current);
    if (finalized) entries.push(finalized);
    current = null;
  };

  for (const raw of sectionLines) {
    const line = raw.trimEnd();
    const headingMatch = line.match(/^###\s+([A-Za-z0-9._-]+)(?:\s*[:\-–—]\s*(.*))?$/);
    if (headingMatch) {
      pushCurrent();
      current = { id: headingMatch[1].trim(), wsjf: {} };
      continue;
    }
    const bulletHeaderMatch = line.match(/^-\s+\*\*([A-Za-z0-9._-]+)\*\*(?:\s*[:\-–—]\s*(.*))?$/);
    if (bulletHeaderMatch) {
      pushCurrent();
      current = { id: bulletHeaderMatch[1].trim(), wsjf: {} };
      continue;
    }
    if (!current) continue;

    const fieldMatch = line.match(/^\s*(?:-\s+)?([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!fieldMatch) continue;
    const key = fieldMatch[1].toLowerCase().replace(/[-_]/g, '');
    const value = stripQuotes(fieldMatch[2].trim());
    applyBriefField(current, key, value);
  }

  pushCurrent();
  return entries;
}

/**
 * Resolve a task's effective slice by matching ONLY via explicit `taskSlice.id`
 * against `briefSlices` (case-insensitive), with no positional or major-group fallback.
 * Task-level fields override brief fields per property.
 */
export function resolveTaskSlice(taskSlice, briefSlices = []) {
  const normalizedTask = taskSlice ? normalizeSlice(taskSlice) : null;
  if (!normalizedTask?.id || !Array.isArray(briefSlices) || briefSlices.length === 0) {
    return normalizedTask;
  }
  const targetId = normalizedTask.id.toLowerCase();
  const briefMatch = briefSlices.find((entry) => entry.id && entry.id.toLowerCase() === targetId);
  if (!briefMatch) return normalizedTask;

  const merged = { ...briefMatch };
  for (const [key, value] of Object.entries(normalizedTask)) {
    if (value !== undefined) merged[key] = value;
  }
  return normalizeSlice(merged);
}

function extractSlicesSection(lines) {
  let inSection = false;
  const collected = [];
  for (const line of lines) {
    if (/^##\s+Slices\s*$/i.test(line.trim())) {
      inSection = true;
      continue;
    }
    if (inSection && /^##\s+/.test(line.trim())) break;
    if (inSection) collected.push(line);
  }
  return collected;
}

function applyBriefField(target, key, value) {
  switch (key) {
    case 'id':
      if (value) target.id = value;
      break;
    case 'outcome':
      if (value) target.outcome = value;
      break;
    case 'demo':
    case 'demoscript':
      if (value) target.demo = value;
      break;
    case 'priority':
    case 'priorityscore':
      if (value !== '') target.priority = value;
      break;
    case 'risktier':
      if (value) target.riskTier = value;
      break;
    case 'dependson':
      target.dependsOn = parseBriefList(value);
      break;
    case 'businessvalue':
      target.wsjf.businessValue = Number(value);
      break;
    case 'timecriticality':
      target.wsjf.timeCriticality = Number(value);
      break;
    case 'riskreduction':
      target.wsjf.riskReduction = Number(value);
      break;
    case 'jobsize':
      target.wsjf.jobSize = Number(value);
      break;
    default:
      break;
  }
}

function finalizeBriefSlice(raw) {
  const { wsjf, ...fields } = raw;
  if (fields.priority === undefined && hasPositiveWsjf(wsjf)) {
    const score = (wsjf.businessValue + wsjf.timeCriticality + wsjf.riskReduction) / wsjf.jobSize;
    fields.priority = Number(score.toFixed(2));
  }
  return normalizeSlice(fields);
}

function hasPositiveWsjf(wsjf) {
  return wsjf
    && Number.isFinite(wsjf.businessValue) && wsjf.businessValue > 0
    && Number.isFinite(wsjf.timeCriticality) && wsjf.timeCriticality > 0
    && Number.isFinite(wsjf.riskReduction) && wsjf.riskReduction > 0
    && Number.isFinite(wsjf.jobSize) && wsjf.jobSize > 0;
}

function parseBriefList(value) {
  if (!value) return [];
  const inner = value.startsWith('[') && value.endsWith(']')
    ? value.slice(1, -1)
    : value;
  return inner
    .split(',')
    .map((part) => stripQuotes(part.trim()))
    .filter(Boolean);
}

function stripQuotes(value) {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
