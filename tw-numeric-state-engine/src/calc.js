import {
  ACTION_TIERS,
  BUFF_IDS,
  FIXED_SCALE,
  TIER_ZERO_NAMES,
  WEAK_BINDINGS,
  WEAK_IDS,
  WEAK_RATE_KEY,
  WEAK_TIER,
} from './constants.js';
import { getValues } from './config.js';

const BUFF_INDEX = Object.fromEntries(BUFF_IDS.map((id, index) => [id, index + 1]));
const WEAK_SET = new Set(WEAK_IDS);
const MAX_SAFE_BIG = BigInt(Number.MAX_SAFE_INTEGER);
const ACTION_BASE_KEYS = Object.freeze({ 1: 'actionWeak', 2: 'actionNormal', 3: 'actionStrong' });

/** Exact non-negative integer multiply/divide, rounded down. */
export function mulDivFloor(value, multiplier, divisor) {
  const result = (BigInt(value) * BigInt(multiplier)) / BigInt(divisor);
  return result > MAX_SAFE_BIG ? Number.MAX_SAFE_INTEGER : Number(result);
}

export function weakRateFor(values, weakId) {
  if (!WEAK_SET.has(weakId)) return 0;
  const key = WEAK_RATE_KEY[WEAK_TIER[weakId]];
  return values[key];
}

export function buffTierValue(values, tier) {
  const key = TIER_ZERO_NAMES[tier];
  return key ? values[key] : 0;
}

export function applyModifier(base, k, s) {
  // The cap pools saturate long before this guard; it only prevents unsafe multiplication
  // if proficiency is carried through an extreme number of battles.
  const bonusPercent = Math.min(1000000000, Math.max(0, k) + Math.max(0, s));
  return base + mulDivFloor(base, bonusPercent, FIXED_SCALE);
}

export function buffWeakRate(values, buffId, weakHit, buff5Mode) {
  if (!WEAK_SET.has(weakHit)) return 0;
  if (buffId === 'buff5') {
    return buff5Mode === 'weak' ? weakRateFor(values, weakHit) : 0;
  }
  const bound = WEAK_BINDINGS[buffId];
  return bound && bound.includes(weakHit) ? weakRateFor(values, weakHit) : 0;
}

export function normalizeAppliedBuffs(buffs, buff5Mode) {
  if (!Array.isArray(buffs)) return [];
  const valid = buffs
    .filter((entry) => entry && BUFF_INDEX[entry.id] && Number.isSafeInteger(entry.tier) && entry.tier > 0 && entry.tier <= 3)
    .filter((entry) => entry.id !== 'buff5' || (buff5Mode === 'body' || buff5Mode === 'weak'))
    .map((entry) => ({ id: entry.id, tier: entry.tier }))
    .sort((a, b) => BUFF_INDEX[a.id] - BUFF_INDEX[b.id]);
  // buff6 always dominates buff4; enforce it here too so the pure calculator
  // cannot accidentally count both even if a caller bypasses directive handling.
  return valid.some((entry) => entry.id === 'buff6')
    ? valid.filter((entry) => entry.id !== 'buff4')
    : valid;
}

/**
 * Pure integer calculation once random factors have been drawn.
 * Rounds down after each multiply/divide step in the documented chain.
 */
export function computeGain(options) {
  const {
    config,
    actionTier = 2,
    s = 0,
    k = 0,
    buffs = [],
    weakHit = 'none',
    buff5Mode = 'none',
    artifactApplied = false,
    actionFactor = 1000,
    buffFactors = [],
    totalFactor = 1000,
  } = options;
  const values = getValues(config);
  const tier = actionTier === 1 || actionTier === 2 || actionTier === 3 ? actionTier : 2;
  const hit = WEAK_SET.has(weakHit) ? weakHit : 'none';
  const mode = buff5Mode === 'body' || buff5Mode === 'weak' ? buff5Mode : 'none';
  const applied = normalizeAppliedBuffs(buffs, mode);

  const actionBase = mulDivFloor(values[ACTION_BASE_KEYS[tier]], actionFactor, 1000);
  const actionAdjusted = applyModifier(actionBase, k, s);
  const actionWeakRate = weakRateFor(values, hit);
  const actionWeakBonus = mulDivFloor(actionAdjusted, actionWeakRate, FIXED_SCALE);

  let buffPoolRaw = 0;
  let weaknessRaw = actionWeakBonus;
  const buffTerms = [];
  let bodyBonus = 0;
  let maxBuffTier = 0;

  for (let index = 0; index < applied.length; index += 1) {
    const entry = applied[index];
    const factor = Number.isSafeInteger(buffFactors[index]) ? buffFactors[index] : 1000;
    const fixed = buffTierValue(values, entry.tier);
    const afterRandom = mulDivFloor(fixed, factor, 1000);
    const adjusted = applyModifier(afterRandom, k, s);
    const rate = buffWeakRate(values, entry.id, hit, mode);
    const weakBonus = mulDivFloor(adjusted, rate, FIXED_SCALE);
    buffPoolRaw += adjusted;
    weaknessRaw += weakBonus;
    maxBuffTier = Math.max(maxBuffTier, entry.tier);
    let termBodyBonus = 0;
    if (entry.id === 'buff5' && mode === 'body') {
      termBodyBonus = values.buff5BodyBonus;
      bodyBonus += termBodyBonus;
    }
    buffTerms.push({
      id: entry.id,
      tier: entry.tier,
      factor,
      fixed,
      afterRandom,
      adjusted,
      weakRate: rate,
      weakBonus,
      bodyBonus: termBodyBonus,
    });
  }
  buffPoolRaw += bodyBonus;

  const actionPoolCapped = Math.min(values.bonusCapCombat, actionAdjusted);
  const weaknessPoolCapped = Math.min(values.bonusCapWeak, weaknessRaw);
  const buffPoolCapped = Math.min(values.bonusCapBuff, buffPoolRaw);
  const beforeTotalCap = actionPoolCapped + weaknessPoolCapped + buffPoolCapped;
  const subtotal = Math.min(values.bonusCapTotal, beforeTotalCap);
  const afterTotalRandom = mulDivFloor(subtotal, totalFactor, 1000);
  const artifactMultiplierApplied = artifactApplied ? values.artifactMultiplier : FIXED_SCALE;
  const gain = mulDivFloor(afterTotalRandom, artifactMultiplierApplied, FIXED_SCALE);

  return {
    action: ACTION_TIERS[tier],
    actionTier: tier,
    intensity: Math.max(tier, maxBuffTier),
    actionFactor,
    actionBase,
    actionAdjusted,
    actionWeakRate,
    actionWeakBonus,
    buffTerms,
    bodyBonus,
    weakHit: hit,
    actionPoolRaw: actionAdjusted,
    weaknessPoolRaw: weaknessRaw,
    buffPoolRaw,
    actionPool: actionPoolCapped,
    weaknessPool: weaknessPoolCapped,
    buffPool: buffPoolCapped,
    subtotal,
    totalFactor,
    afterTotalRandom,
    artifactApplied: Boolean(artifactApplied),
    artifactMultiplier: artifactApplied ? values.artifactMultiplier : FIXED_SCALE,
    gain,
  };
}
