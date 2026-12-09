import fs from 'node:fs';
import path from 'node:path';

export const UNFILLED_MARKER = '<!-- idefactory:template:unfilled -->';

export const PRODUCT_CONTEXT_FILES = [
  'vision.md',
  'personas.md',
  'glossary.md',
  'constraints.md',
  'codebase-map.md',
];

export const FILE_EXCERPT_LIMIT = 400;
export const TOTAL_EXCERPT_LIMIT = 2000;

export function productContextRelPath(name) {
  return `.factory/product/${name}`;
}

export function productContextDraftRelPath(name) {
  const stem = name.replace(/\.md$/i, '');
  return `.factory/product/${stem}.draft.md`;
}

export function listPendingDrafts(project) {
  const dir = path.join(project, '.factory', 'product');
  if (!fs.existsSync(dir)) return [];
  const drafts = [];
  for (const name of PRODUCT_CONTEXT_FILES) {
    const relPath = productContextDraftRelPath(name);
    const fullPath = path.join(project, relPath);
    if (fs.existsSync(fullPath)) {
      drafts.push({ name, relPath, fullPath });
    }
  }
  return drafts;
}

export function inspectProductContext(project) {
  return PRODUCT_CONTEXT_FILES.map((name) => {
    const relPath = productContextRelPath(name);
    const fullPath = path.join(project, '.factory', 'product', name);
    if (!fs.existsSync(fullPath)) {
      return { name, relPath, fullPath, status: 'missing', content: '' };
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    if (content.includes(UNFILLED_MARKER) || !content.trim()) {
      return { name, relPath, fullPath, status: 'unfilled', content };
    }
    return { name, relPath, fullPath, status: 'filled', content };
  });
}

export function boundedExcerpt(text, limit = FILE_EXCERPT_LIMIT) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim();
  if (normalized.length <= limit) {
    return { text: normalized, truncated: false };
  }
  const slice = normalized.slice(0, limit);
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf(' '));
  const cut = lastBreak > Math.floor(limit / 2) ? slice.slice(0, lastBreak).trimEnd() : slice.trimEnd();
  return { text: `${cut}...`, truncated: true };
}

export function formatProductContextBlock(project) {
  if (!project) return '';
  const entries = inspectProductContext(project);
  const paths = entries.map((entry) => entry.relPath).join(', ');
  const filled = entries.filter((entry) => entry.status === 'filled');
  const lines = [
    'Product context:',
    `Files: ${paths}`,
  ];
  if (filled.length === 0) {
    lines.push('No product context files are filled yet.');
    return lines.join('\n');
  }
  let remaining = TOTAL_EXCERPT_LIMIT;
  for (const entry of filled) {
    if (remaining <= 0) {
      lines.push(`- ${entry.relPath} (excerpt omitted at total limit; full text in ${entry.relPath})`);
      continue;
    }
    const budget = Math.min(FILE_EXCERPT_LIMIT, remaining);
    const excerpt = boundedExcerpt(entry.content, budget);
    remaining -= Math.min(entry.content.replace(/\r\n/g, '\n').trim().length, budget);
    const note = excerpt.truncated ? ` (truncated; full text in ${entry.relPath})` : '';
    lines.push(`- ${entry.relPath}${note}:`);
    for (const line of excerpt.text.split('\n')) {
      lines.push(`  ${line}`);
    }
  }
  return lines.join('\n');
}
