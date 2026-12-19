import { BUFF_IDS, MAX_SETTLED_KEYS, STATE_VAR } from './constants.js';
import { getValues } from './config.js';
import { calculateK, createCharacter, createInitialState } from './engine.js';
import { emptyLastResult } from './result.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonNeg = (value, fallback = 0) => (Number.isSafeInteger(value) && value >= 0 ? value : fallback);
const bool = (value) => value === true;
const BUFF_SET = new Set(BUFF_IDS);

function hydrateCharacter(raw, config, battleCount) {
  if (!isObject(raw) || typeof raw.name !== 'string' || !raw.name.trim()) return null;
  const name = raw.name.trim();
  const base = createCharacter(name, { config, battleCount, epoch: 1, round: 0 });
  const marks = isObject(raw.marks) ? raw.marks : {};
  const triggers = isObject(raw.triggers) ? raw.triggers : {};
  const skill = isObject(raw.skill) ? raw.skill : {};
  const buffs = [];
  if (Array.isArray(raw.buffs)) {
    for (const entry of raw.buffs) {
      if (!isObject(entry) || !BUFF_SET.has(entry.id) || !Number.isSafeInteger(entry.tier) || entry.tier < 1 || entry.tier > 3) continue;
      if (buffs.some((item) => item.id === entry.id)) continue;
      buffs.push({ id: entry.id, tier: entry.tier });
    }
    buffs.sort((a, b) => BUFF_IDS.indexOf(a.id) - BUFF_IDS.indexOf(b.id));
  }
  const rng = isObject(raw.rng)
    && typeof raw.rng.seedUsed === 'string'
    && Number.isSafeInteger(raw.rng.scaleState) && raw.rng.scaleState >= 0
    && Number.isSafeInteger(raw.rng.totalState) && raw.rng.totalState >= 0
    ? {
        seedUsed: raw.rng.seedUsed,
        scaleState: raw.rng.scaleState >>> 0,
        totalState: raw.rng.totalState >>> 0,
        prevScale: (Number.isSafeInteger(raw.rng.prevScale) && raw.rng.prevScale >= 0) || raw.rng.prevScale === null ? raw.rng.prevScale : null,
        prevTotal: (Number.isSafeInteger(raw.rng.prevTotal) && raw.rng.prevTotal >= 0) || raw.rng.prevTotal === null ? raw.rng.prevTotal : null,
      }
    : null;
  const lastRaw = isObject(raw.lastResult) ? raw.lastResult : {};
  const lastResult = { ...emptyLastResult('init'), ...lastRaw };
  if (!Array.isArray(lastResult.buffTerms)) lastResult.buffTerms = [];
  if (!Array.isArray(lastResult.sequence)) lastResult.sequence = [];

  return {
    ...base,
    s: nonNeg(raw.s),
    k: nonNeg(raw.k, calculateK(battleCount, config)),
    area: raw.area === 'B' ? 'B' : 'A',
    state: [1, 2, 3, 4].includes(raw.state) ? raw.state : 1,
    phase: [1, 2, 3, 4].includes(raw.phase) ? raw.phase : 1,
    value: nonNeg(raw.value),
    d: nonNeg(raw.d, getValues(config).retentionStart),
    marks: { m1: nonNeg(marks.m1), m2: nonNeg(marks.m2), m3: nonNeg(marks.m3) },
    consecutive3: nonNeg(raw.consecutive3),
    pending4: bool(raw.pending4),
    triggers: { 2: nonNeg(triggers[2]), 3: nonNeg(triggers[3]), 4: nonNeg(triggers[4]) },
    buffs,
    buff5Mode: raw.buff5Mode === 'body' || raw.buff5Mode === 'weak' ? raw.buff5Mode : 'none',
    skill: {
      active: bool(skill.active),
      storedN: nonNeg(skill.storedN),
      storedStreak3: nonNeg(skill.storedStreak3),
    },
    artifactActive: bool(raw.artifactActive),
    frozen: bool(raw.frozen),
    rng,
    lastResult,
  };
}

/**
 * Decode the per-chat JSON state variable. Missing state creates a fresh state;
 * unreadable or wrong-shaped state recovers to initial with a caller-visible flag.
 */
export function decodeState(raw, config, battleCount = 0) {
  if (raw === undefined || raw === null || raw === '') {
    return { state: createInitialState(), created: true, recovered: false };
  }
  let parsed;
  try {
    parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return { state: createInitialState(), created: false, recovered: true };
  }
  if (!isObject(parsed) || parsed.schemaVersion !== 1 || !Array.isArray(parsed.roster)) {
    return { state: createInitialState(), created: false, recovered: true };
  }
  const unique = [];
  for (const entry of parsed.roster) {
    const character = hydrateCharacter(entry, config, battleCount);
    if (character && !unique.some((item) => item.name === character.name)) unique.push(character);
  }
  const roster = unique.slice(-2);
  const warnings = Array.isArray(parsed.lastWarnings)
    ? parsed.lastWarnings.filter((entry) => isObject(entry) && typeof entry.code === 'string').map((entry) => ({ code: entry.code, message: String(entry.message || '') }))
    : [];
  const settledKeys = Array.isArray(parsed.settledKeys)
    ? parsed.settledKeys.filter((key) => typeof key === 'string').slice(-MAX_SETTLED_KEYS)
    : [];
  return {
    state: {
      schemaVersion: 1,
      round: nonNeg(parsed.round),
      nextRngEpoch: Math.max(1, nonNeg(parsed.nextRngEpoch, 1)),
      roster,
      lastWarnings: warnings,
      settledKeys,
      lastEvent: typeof parsed.lastEvent === 'string' ? parsed.lastEvent : 'init',
    },
    created: false,
    recovered: unique.length !== parsed.roster.length || roster.length !== parsed.roster.length,
  };
}

export { STATE_VAR };
