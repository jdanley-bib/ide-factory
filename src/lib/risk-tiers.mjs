import fs from 'node:fs';
import path from 'node:path';
import { ClassifiedError } from './blocked-error.mjs';
import { readText, writeText } from './layout.mjs';
import { getWorkItem, updateWorkItem } from './work.mjs';

export const TIER_ORDER = ['T0', 'T1', 'T2', 'T3'];

export const DEFAULT_TIER_REVIEW = Object.freeze({
  T0: Object.freeze({ humanCodeReview: false, verifiedApproval: false, requirePolicyV2: false }),
  T1: Object.freeze({ humanCodeReview: false, verifiedApproval: false, requirePolicyV2: false }),
  T2: Object.freeze({ humanCodeReview: true, verifiedApproval: false, requirePolicyV2: false }),
  T3: Object.freeze({ humanCodeReview: true, verifiedApproval: true, requirePolicyV2: true }),
});

export const DEFAULT_TIER_PLAN_REVIEW = Object.freeze({
  T0: false,
  T1: true,
  T2: true,
  T3: true,
});

export const DEFAULT_TIER_OUTCOME_ACCEPTANCE = Object.freeze({
  T0: false,
  T1: true,
  T2: true,
  T3: true,
});

const REVIEW_BOOLEAN_FIELDS = ['humanCodeReview', 'verifiedApproval', 'requirePolicyV2'];

export function resolveTierPlanReview(tierId, entry) {
  if (typeof entry?.planReview === 'boolean') return entry.planReview;
  return DEFAULT_TIER_PLAN_REVIEW[tierId] ?? true;
}

export function resolveTierOutcomeAcceptance(tierId, entry) {
  if (typeof entry?.outcomeAcceptance === 'boolean') return entry.outcomeAcceptance;
  return DEFAULT_TIER_OUTCOME_ACCEPTANCE[tierId] ?? true;
}

export function resolveTierReview(tierId, entry) {
  const defaults = DEFAULT_TIER_REVIEW[tierId] || DEFAULT_TIER_REVIEW.T1;
  const raw = entry?.review;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...defaults };
  }
  return {
    humanCodeReview: typeof raw.humanCodeReview === 'boolean' ? raw.humanCodeReview : defaults.humanCodeReview,
    verifiedApproval: typeof raw.verifiedApproval === 'boolean' ? raw.verifiedApproval : defaults.verifiedApproval,
    requirePolicyV2: typeof raw.requirePolicyV2 === 'boolean' ? raw.requirePolicyV2 : defaults.requirePolicyV2,
  };
}

export function isValidTier(tier) {
  return typeof tier === 'string' && TIER_ORDER.includes(tier);
}

export function normalizeTier(tier) {
  if (typeof tier !== 'string') return null;
  const upper = tier.trim().toUpperCase();
  return TIER_ORDER.includes(upper) ? upper : null;
}

export function compareTiers(a, b) {
  const ia = TIER_ORDER.indexOf(a);
  const ib = TIER_ORDER.indexOf(b);
  if (ia === -1 && ib === -1) return 0;
  if (ia === -1) return -1;
  if (ib === -1) return 1;
  return ia - ib;
}

export function maxTier(...tiers) {
  let best = null;
  for (const tier of tiers) {
    if (!isValidTier(tier)) continue;
    if (best === null || compareTiers(tier, best) > 0) best = tier;
  }
  return best;
}

export function tiersConfigPath(project) {
  return path.join(project, '.factory', 'tiers.json');
}

export function readTiersConfig(project) {
  const file = tiersConfigPath(project);
  if (!fs.existsSync(file)) return { exists: false, config: null, error: null };
  let parsed;
  try {
    parsed = JSON.parse(readText(file));
  } catch {
    return { exists: true, config: null, error: 'invalid JSON in .factory/tiers.json' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { exists: true, config: null, error: '.factory/tiers.json must be a JSON object' };
  }
  if (!parsed.tiers || typeof parsed.tiers !== 'object' || Array.isArray(parsed.tiers)) {
    return { exists: true, config: null, error: '.factory/tiers.json must define a tiers object' };
  }
  for (const [tierId, entry] of Object.entries(parsed.tiers)) {
    if (!isValidTier(tierId)) {
      return { exists: true, config: null, error: `unknown tier id "${tierId}" in .factory/tiers.json` };
    }
    if (!entry || typeof entry !== 'object' || !Array.isArray(entry.checks) || !entry.checks.every((c) => typeof c === 'string')) {
      return { exists: true, config: null, error: `tier "${tierId}" in .factory/tiers.json must define a checks string array` };
    }
    if (entry.review !== undefined) {
      if (!entry.review || typeof entry.review !== 'object' || Array.isArray(entry.review)) {
        return { exists: true, config: null, error: `tier "${tierId}" in .factory/tiers.json review must be an object` };
      }
      for (const field of REVIEW_BOOLEAN_FIELDS) {
        if (entry.review[field] !== undefined && typeof entry.review[field] !== 'boolean') {
          return { exists: true, config: null, error: `tier "${tierId}" in .factory/tiers.json review.${field} must be a boolean` };
        }
      }
    }
    if (entry.planReview !== undefined && typeof entry.planReview !== 'boolean') {
      return { exists: true, config: null, error: `tier "${tierId}" in .factory/tiers.json planReview must be a boolean` };
    }
    if (entry.outcomeAcceptance !== undefined && typeof entry.outcomeAcceptance !== 'boolean') {
      return { exists: true, config: null, error: `tier "${tierId}" in .factory/tiers.json outcomeAcceptance must be a boolean` };
    }
  }
  const pathRules = parsed.pathRules ?? [];
  if (!Array.isArray(pathRules)) {
    return { exists: true, config: null, error: '.factory/tiers.json pathRules must be an array' };
  }
  for (const rule of pathRules) {
    if (!rule || typeof rule !== 'object' || typeof rule.pattern !== 'string' || !rule.pattern.trim()) {
      return { exists: true, config: null, error: 'each pathRule in .factory/tiers.json must have a non-empty pattern' };
    }
    if (!isValidTier(rule.tier)) {
      return { exists: true, config: null, error: `unknown tier id "${rule.tier}" in .factory/tiers.json pathRules` };
    }
  }
  return { exists: true, config: { ...parsed, pathRules }, error: null };
}

export function matchGlob(pattern, filePath) {
  const normPattern = String(pattern || '').replace(/\\/g, '/').replace(/^\.\//, '');
  const normPath = String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normPattern || !normPath) return false;

  let regexStr = '^';
  let i = 0;
  while (i < normPattern.length) {
    if (normPattern.startsWith('**/', i)) {
      regexStr += '(?:.*/)?';
      i += 3;
    } else if (normPattern.startsWith('/**', i)) {
      regexStr += '(?:/.*)?';
      i += 3;
    } else if (normPattern.startsWith('**', i)) {
      regexStr += '.*';
      i += 2;
    } else if (normPattern[i] === '*') {
      regexStr += '[^/]*';
      i += 1;
    } else if (normPattern[i] === '?') {
      regexStr += '[^/]';
      i += 1;
    } else {
      regexStr += normPattern[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  regexStr += '$';
  return new RegExp(regexStr).test(normPath);
}

export function matchPathRules(paths = [], pathRules = []) {
  const normalized = [...new Set((paths || []).filter((p) => typeof p === 'string' && p.trim()))];
  const matchedRules = [];
  let floorTier = null;

  for (const rule of pathRules || []) {
    const matchedPaths = normalized.filter((filePath) => matchGlob(rule.pattern, filePath));
    if (matchedPaths.length > 0) {
      matchedRules.push({
        pattern: rule.pattern,
        tier: rule.tier,
        ...(rule.reason ? { reason: rule.reason } : {}),
        paths: matchedPaths,
      });
      floorTier = maxTier(floorTier, rule.tier);
    }
  }

  return { floorTier, matchedRules };
}

export function inferTierFromTask({ title = '', body = '', kind = 'general', risk = 'medium', taskType = 'code' } = {}) {
  const text = `${title}\n${body}`;
  if (/\brelease\b|\bregulatory\b/i.test(text)) return 'T3';
  if (risk === 'high' || /\bsecurity\b|\bpayments?\b|\bauth(?:entication|orization)?\b|\bpii\b/i.test(text)) return 'T2';
  if (kind === 'docs' || taskType === 'lightweight') return 'T0';
  return 'T1';
}

export function resolveEffectiveTier(project, item, { touchedPaths = [] } = {}) {
  const loaded = readTiersConfig(project);
  if (!loaded.exists) {
    return {
      exists: false,
      error: null,
      effectiveTier: null,
      proposedTier: null,
      proposedSource: null,
      explicit: false,
      pathFloor: { floorTier: null, matchedRules: [] },
      override: null,
      tierConfig: null,
      review: null,
      testEffortGuideline: null,
    };
  }
  if (loaded.error) {
    return {
      exists: true,
      error: loaded.error,
      effectiveTier: null,
      proposedTier: null,
      proposedSource: null,
      explicit: false,
      pathFloor: { floorTier: null, matchedRules: [] },
      override: null,
      tierConfig: null,
      review: null,
      testEffortGuideline: null,
    };
  }

  const factory = item?.factory || {};
  const inferredSet = new Set(Array.isArray(factory.inferred) ? factory.inferred : []);
  const itemTier = normalizeTier(factory.tier);
  const briefTier = normalizeTier(factory.slice?.riskTier);

  let proposedTier = null;
  let proposedSource = 'classifier';
  let explicit = false;

  if (itemTier && !inferredSet.has('tier')) {
    proposedTier = itemTier;
    proposedSource = 'item';
    explicit = true;
  } else if (briefTier) {
    proposedTier = briefTier;
    proposedSource = 'value-brief';
    explicit = true;
  } else if (itemTier) {
    proposedTier = itemTier;
    proposedSource = 'classifier';
    explicit = false;
  } else {
    proposedTier = inferTierFromTask({
      title: item?.title || '',
      body: item?.body || '',
      kind: factory.kind,
      risk: factory.risk,
      taskType: factory.taskType,
    });
    proposedSource = 'classifier';
    explicit = false;
  }

  const declaredPaths = Array.isArray(factory.paths) ? factory.paths : [];
  const allPaths = [...declaredPaths, ...(Array.isArray(touchedPaths) ? touchedPaths : [])];
  const pathFloor = matchPathRules(allPaths, loaded.config.pathRules);
  if (pathFloor.floorTier) explicit = true;

  let effectiveTier = maxTier(proposedTier, pathFloor.floorTier) || 'T1';
  const override = factory.tierOverride && typeof factory.tierOverride === 'object' ? factory.tierOverride : null;
  const overrideTier = normalizeTier(override?.tier);

  if (overrideTier) {
    const belowFloor = pathFloor.floorTier !== null && compareTiers(overrideTier, pathFloor.floorTier) < 0;
    if (!belowFloor) {
      effectiveTier = overrideTier;
      explicit = true;
    } else if (override.decisionRecorded === true && typeof override.by === 'string' && override.by.trim() && typeof override.reason === 'string' && override.reason.trim()) {
      effectiveTier = overrideTier;
      explicit = true;
    }
  }

  const tierConfig = loaded.config.tiers[effectiveTier] || null;
  const review = tierConfig ? resolveTierReview(effectiveTier, tierConfig) : null;
  const testEffortGuideline = typeof tierConfig?.testEffortGuideline === 'string' ? tierConfig.testEffortGuideline : null;

  return {
    exists: true,
    error: null,
    effectiveTier,
    proposedTier,
    proposedSource,
    explicit,
    pathFloor,
    override,
    tierConfig,
    review,
    testEffortGuideline,
  };
}

export function setWorkItemTier(project, change, taskId, rawTier, { by = '', reason = '', touchedPaths = [], now = new Date() } = {}) {
  const tier = normalizeTier(rawTier);
  if (!tier) {
    throw new ClassifiedError('task-configuration-invalid', `unknown risk tier "${rawTier}"; expected one of ${TIER_ORDER.join(', ')}`);
  }
  const item = getWorkItem(project, change, taskId);
  if (!item) {
    throw new ClassifiedError('work-item-not-found', `work item ${change}/${taskId} not found`);
  }
  const loaded = readTiersConfig(project);
  if (!loaded.exists) {
    throw new ClassifiedError('task-configuration-invalid', 'missing .factory/tiers.json');
  }
  if (loaded.error) {
    throw new ClassifiedError('task-configuration-invalid', loaded.error);
  }

  const declaredPaths = Array.isArray(item.factory?.paths) ? item.factory.paths : [];
  const allPaths = [...declaredPaths, ...(Array.isArray(touchedPaths) ? touchedPaths : [])];
  const pathFloor = matchPathRules(allPaths, loaded.config.pathRules);
  const loweredBelowFloor = pathFloor.floorTier !== null && compareTiers(tier, pathFloor.floorTier) < 0;
  const recordedAt = (now instanceof Date ? now : new Date(now)).toISOString();

  let decisionRecorded = false;
  if (loweredBelowFloor) {
    const cleanBy = String(by || '').trim();
    const cleanReason = String(reason || '').trim();
    if (!cleanBy || !cleanReason) {
      throw new ClassifiedError(
        'tier-lowering-requires-decision',
        `lowering ${change}/${taskId} below path-rule floor ${pathFloor.floorTier} to ${tier} requires --by <who> and --reason <why> to record a decision in .factory/decisions.md`,
      );
    }
    const decisionsFile = path.join(project, '.factory', 'decisions.md');
    const existing = fs.existsSync(decisionsFile) ? readText(decisionsFile) : '# Decisions\n\n';
    const patterns = pathFloor.matchedRules.map((r) => r.pattern).join(', ');
    const entry = [
      '',
      `## Tier Lowering: ${change}/${taskId} (${recordedAt})`,
      `- **By:** ${cleanBy}`,
      `- **Floor:** ${pathFloor.floorTier} (path rules: ${patterns})`,
      `- **New tier:** ${tier}`,
      `- **Reason:** ${cleanReason}`,
      '',
    ].join('\n');
    writeText(decisionsFile, `${existing.trimEnd()}\n${entry}`);
    decisionRecorded = true;
  }

  const tierOverride = {
    tier,
    ...(String(by || '').trim() ? { by: String(by).trim() } : {}),
    ...(String(reason || '').trim() ? { reason: String(reason).trim() } : {}),
    ...(pathFloor.floorTier ? { floorTier: pathFloor.floorTier } : {}),
    decisionRecorded,
    recordedAt,
  };

  const updated = updateWorkItem(project, change, taskId, {
    factory: {
      ...(item.factory || {}),
      tierOverride,
    },
  });

  return {
    item: updated,
    effectiveTier: tier,
    loweredBelowFloor,
    decisionRecorded,
    pathFloor,
  };
}

export function isTestFilePath(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  return /(^|\/)(test|tests|__tests__)\//.test(norm) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(norm);
}

const EXISTENCE_PRIMITIVE_RE = /\b(existsSync|statSync|accessSync|lstatSync|toExist)\b|promises\.(stat|access)\b|\bfs\.exists\b/;
const ASSERTION_LINE_RE = /\b(assert\.[A-Za-z0-9_]+|expect\s*\(|should\.)/;

export function detectExistenceOnlyTest(sourceText) {
  const stripped = String(sourceText || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
  const lines = stripped.split(/\r?\n/);
  let assertionCount = 0;
  let existenceAssertionCount = 0;

  for (const line of lines) {
    if (!ASSERTION_LINE_RE.test(line)) continue;
    assertionCount += 1;
    if (EXISTENCE_PRIMITIVE_RE.test(line)) {
      existenceAssertionCount += 1;
    }
  }

  return assertionCount > 0 && assertionCount === existenceAssertionCount;
}

export function scanExistenceOnlyTests(project, filePaths = []) {
  const flagged = [];
  for (const rel of filePaths || []) {
    if (!isTestFilePath(rel)) continue;
    const abs = path.isAbsolute(rel) ? rel : path.join(project, rel);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
    const content = readText(abs);
    if (detectExistenceOnlyTest(content)) {
      flagged.push({
        path: rel,
        reason: 'Test asserts only that a file exists without behavioral assertions.',
      });
    }
  }
  return flagged;
}
