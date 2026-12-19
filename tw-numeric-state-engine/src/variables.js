import {
  ACTION_TIERS,
  EMPTY_NAME,
  NAMES,
  STATE_SCHEMA_VERSION,
  STATE_VAR,
} from './constants.js';
import { getNames, getValues } from './config.js';
import { calculateK } from './engine.js';
import { emptyLastResult } from './result.js';

function displayName(names, key) {
  const value = names?.[key];
  return typeof value === 'string' && value.length > 0 ? value : NAMES[key] ?? key;
}

function weakLabel(names, weakId) {
  return weakId && weakId !== 'none' ? displayName(names, `weak${weakId}`) : EMPTY_NAME;
}

function actionLabel(names, action) {
  if (action === 'weak') return displayName(names, 'actionWeak');
  if (action === 'normal') return displayName(names, 'actionNormal');
  if (action === 'strong') return displayName(names, 'actionStrong');
  return EMPTY_NAME;
}

function buffLabel(names, term) {
  return `${displayName(names, term.id)}·${displayName(names, `buffTier${term.tier}`)}`;
}

function emptyView(config, battleCount) {
  const values = getValues(config);
  return {
    name: EMPTY_NAME,
    s: 0,
    k: calculateK(battleCount, config),
    area: 'A',
    state: 1,
    phase: 1,
    value: 0,
    d: values.retentionStart,
    marks: { m1: 0, m2: 0, m3: 0 },
    consecutive3: 0,
    pending4: false,
    triggers: { 2: 0, 3: 0, 4: 0 },
    buffs: [],
    buff5Mode: 'none',
    skill: { active: false, storedN: 0, storedStreak3: 0 },
    artifactActive: false,
    frozen: false,
    lastResult: emptyLastResult('none', { output: 1, phase: 1 }),
  };
}

function writeSlot(vars, index, character, config, battleCount) {
  const prefix = `p${index}`;
  const names = getNames(config);
  const occupied = Boolean(character);
  const view = character || emptyView(config, battleCount);
  const last = { ...emptyLastResult('none'), ...(view.lastResult || {}) };
  const terms = Array.isArray(last.buffTerms) ? last.buffTerms : [];
  const lastIntensity = Number.isSafeInteger(last.intensity) ? last.intensity : 0;
  const lastIntensityLabel = lastIntensity > 0 ? actionLabel(names, ACTION_TIERS[lastIntensity]) : EMPTY_NAME;
  const buffs = Array.isArray(view.buffs) ? view.buffs : [];
  const buffIds = buffs.map((entry) => entry.id).join(',') || 'none';
  const buffTiers = buffs.map((entry) => `${entry.id}:${entry.tier}`).join(',') || 'none';
  const buffsLabel = buffs.map((entry) => buffLabel(names, entry)).join('、') || '无';
  const weakId = last.weakHit && last.weakHit !== 'none' ? last.weakHit : 'none';
  const action = last.action && last.action !== 'none' ? last.action : 'none';
  const sequence = Array.isArray(last.sequence) && last.sequence.length > 0 ? last.sequence.join(',') : 'none';

  Object.assign(vars, {
    [`${prefix}_present`]: occupied ? 1 : 0,
    [`${prefix}_name`]: occupied ? view.name : EMPTY_NAME,
    [`${prefix}_frozen`]: occupied && view.frozen ? 1 : 0,
    [`${prefix}_s`]: view.s,
    [`${prefix}_k`]: view.k,
    [`${prefix}_value`]: view.value,
    [`${prefix}_area`]: view.area,
    [`${prefix}_area_label`]: displayName(names, `area${view.area}`),
    [`${prefix}_state`]: view.state,
    [`${prefix}_state_label`]: displayName(names, `state${view.state}`),
    [`${prefix}_phase`]: view.phase,
    [`${prefix}_retention`]: view.d,
    [`${prefix}_mark1`]: view.marks.m1,
    [`${prefix}_mark1_label`]: displayName(names, 'mark1'),
    [`${prefix}_mark2`]: view.marks.m2,
    [`${prefix}_mark2_label`]: displayName(names, 'mark2'),
    [`${prefix}_mark3`]: view.marks.m3,
    [`${prefix}_mark3_label`]: displayName(names, 'mark3'),
    [`${prefix}_consecutive3`]: view.consecutive3,
    [`${prefix}_egg_pending`]: view.pending4 ? 1 : 0,
    [`${prefix}_trigger2`]: view.triggers[2],
    [`${prefix}_trigger3`]: view.triggers[3],
    [`${prefix}_trigger4`]: view.triggers[4],
    [`${prefix}_buff_count`]: buffs.length,
    [`${prefix}_buffs`]: buffIds,
    [`${prefix}_buff_tiers`]: buffTiers,
    [`${prefix}_buffs_label`]: buffsLabel,
    [`${prefix}_buff5_mode`]: view.buff5Mode,
    [`${prefix}_intensity`]: lastIntensity,
    [`${prefix}_intensity_label`]: lastIntensityLabel,
    [`${prefix}_skill_active`]: view.skill?.active ? 1 : 0,
    [`${prefix}_skill_stored`]: view.skill?.storedN ?? 0,
    [`${prefix}_skill_streak3`]: view.skill?.storedStreak3 ?? 0,
    [`${prefix}_artifact_active`]: view.artifactActive ? 1 : 0,
    [`${prefix}_last_event`]: last.event,
    [`${prefix}_last_action`]: action,
    [`${prefix}_last_action_label`]: actionLabel(names, action),
    [`${prefix}_last_action_tier`]: last.actionTier,
    [`${prefix}_last_intensity`]: lastIntensity,
    [`${prefix}_last_action_random`]: last.actionFactor,
    [`${prefix}_last_action_base`]: last.actionBase,
    [`${prefix}_last_action_adjusted`]: last.actionAdjusted,
    [`${prefix}_last_buff_terms`]: JSON.stringify(terms),
    [`${prefix}_last_weak_hit`]: weakId,
    [`${prefix}_last_weak_hit_label`]: weakLabel(names, weakId),
    [`${prefix}_last_weak_rate`]: last.actionWeakRate,
    [`${prefix}_last_body_bonus`]: last.bodyBonus,
    [`${prefix}_last_action_pool_raw`]: last.actionPoolRaw,
    [`${prefix}_last_weak_pool_raw`]: last.weaknessPoolRaw,
    [`${prefix}_last_buff_pool_raw`]: last.buffPoolRaw,
    [`${prefix}_last_action_pool`]: last.actionPool,
    [`${prefix}_last_weak_pool`]: last.weaknessPool,
    [`${prefix}_last_buff_pool`]: last.buffPool,
    [`${prefix}_last_subtotal`]: last.subtotal,
    [`${prefix}_last_total_random`]: last.totalFactor,
    [`${prefix}_last_after_total_random`]: last.afterTotalRandom,
    [`${prefix}_last_artifact_applied`]: last.artifactApplied ? 1 : 0,
    [`${prefix}_last_artifact_multiplier`]: last.artifactMultiplier,
    [`${prefix}_last_gain`]: last.gain,
    [`${prefix}_last_output`]: last.output,
    [`${prefix}_last_phase`]: last.phase,
    [`${prefix}_last_sequence`]: sequence,
    [`${prefix}_last_suppressed`]: last.suppressed || 'none',
    [`${prefix}_last_release_n`]: last.releasedN,
    [`${prefix}_last_s_earned`]: last.sEarned,
  });
}

/**
 * Build one complete macro-facing snapshot. Every documented field is always
 * present; labels come only from config.names while IDs and logic stay internal.
 */
export function buildVariables(state, config, battleCount) {
  const warnings = Array.isArray(state.lastWarnings) ? state.lastWarnings : [];
  const warningCodes = warnings.map((entry) => (typeof entry === 'string' ? entry : entry.code || 'warning'));
  const warningMessages = warnings.map((entry) => (typeof entry === 'string' ? entry : entry.message || entry.code || ''));
  const summary = {
    event: state.lastEvent || (warnings.length > 0 ? 'round' : 'init'),
    round: state.round,
    battle_count: battleCount,
    warnings: warningCodes,
    characters: Object.fromEntries((state.roster || []).map((character) => {
      const last = { ...emptyLastResult('none'), ...(character.lastResult || {}) };
      return [character.name, {
        state: character.state,
        area: character.area,
        value: character.value,
        gain: last.gain,
        output: last.output,
        sequence: Array.isArray(last.sequence) ? last.sequence : [],
        frozen: Boolean(character.frozen),
        skill_active: Boolean(character.skill?.active),
        artifact_active: Boolean(character.artifactActive),
      }];
    })),
  };

  const vars = {
    tw_schema: STATE_SCHEMA_VERSION,
    tw_round: state.round,
    battle_count: battleCount,
    tw_battle_count: battleCount,
    tw_last_event: summary.event,
    tw_warning_count: warnings.length,
    tw_warnings: JSON.stringify(warningCodes),
    tw_warning_messages: JSON.stringify(warningMessages),
    tw_last_result: JSON.stringify(summary),
    tw_skill_label: displayName(getNames(config), 'skill'),
    tw_artifact_label: displayName(getNames(config), 'artifact'),
  };
  for (let index = 0; index < 2; index += 1) {
    writeSlot(vars, index + 1, state.roster?.[index] || null, config, battleCount);
  }
  return vars;
}

/**
 * Write synchronously to the host's chat metadata table, preserving unrelated
 * variables. Internal state is a compact JSON string in the same table.
 */
export function applySnapshot(chatMetadata, state, config, battleCount) {
  if (!chatMetadata || typeof chatMetadata !== 'object') return null;
  if (!chatMetadata.variables || typeof chatMetadata.variables !== 'object' || Array.isArray(chatMetadata.variables)) {
    chatMetadata.variables = {};
  }
  Object.assign(chatMetadata.variables, buildVariables(state, config, battleCount));
  chatMetadata.variables[STATE_VAR] = JSON.stringify(state);
  return chatMetadata.variables;
}
