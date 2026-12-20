import { AREA_LABELS, ARTIFACT_LABELS, BUFF_LABELS, DEFAULTS, STATE_LABELS, STATE_VAR, WEAK_LABELS } from './constants.js';

const NO_CHARACTER = Object.freeze({ name: '未占用', state: 'calm', area: 'normal', frozen: false, progress: 0, orgasmCount: 0, squirtCount: 0, buffs: {}, buff5Mode: 'none', skill: {}, artifacts: {}, gagActive: false, ahegaoActive: false, lastAhegao: false, ahegaoCount: 0, s: 0, k: 50, last: {} });

/**
 * Convert engine state to complete, stable chat-local variables. Every field is
 * always present, including when both character slots are empty.
 */
export function buildVariables(state, cfg = DEFAULTS) {
  const warnings = Array.isArray(state.warnings) ? state.warnings : [];
  const labels = cfg.labels || STATE_LABELS;
  const v = {
    tw_schema: 1,
    tw_round: state.round,
    battle_count: state.battle_count,
    tw_battle_count: state.battle_count,
    tw_last_event: state.last_event,
    tw_warning_count: warnings.length,
    tw_warnings: JSON.stringify(warnings.map((w) => w.code)),
    tw_warning_messages: JSON.stringify(warnings.map((w) => w.message || '')),
    tw_state_labels: JSON.stringify(labels),
    tw_buff_labels: JSON.stringify(BUFF_LABELS),
    tw_artifact_labels: JSON.stringify(ARTIFACT_LABELS),
  };
  for (let i = 0; i < 2; i++) {
    const p = `p${i + 1}`;
    const c = state.roster[i];
    const empty = !c;
    const x = c || NO_CHARACTER;
    const buffEntries = Object.entries(x.buffs || {});
    const last = x.last || {};
    const artifacts = x.artifacts || {};
    const skill = x.skill || {};
    Object.assign(v, {
      [`${p}_present`]: empty ? 0 : 1,
      [`${p}_name`]: x.name,
      [`${p}_state`]: x.state,
      [`${p}_state_label`]: labels[x.state] || STATE_LABELS[x.state],
      [`${p}_area`]: x.area,
      [`${p}_area_label`]: AREA_LABELS[x.area] || AREA_LABELS.normal,
      [`${p}_frozen`]: x.frozen ? 1 : 0,
      [`${p}_progress`]: x.progress,
      [`${p}_orgasm_count`]: x.orgasmCount,
      [`${p}_squirt_count`]: x.squirtCount,
      [`${p}_buffs`]: buffEntries.map(([id]) => id).join(',') || 'none',
      [`${p}_buffs_label`]: buffEntries.map(([id, tier]) => `${BUFF_LABELS[id]}·${tier === 1 ? '一档' : tier === 2 ? '二档' : '三档'}`).join('、') || '无',
      [`${p}_buff_tiers`]: buffEntries.map(([id, tier]) => `${id}:${tier}`).join(',') || 'none',
      [`${p}_buff5_mode`]: x.buff5Mode,
      [`${p}_skill_active`]: skill.active ? 1 : 0,
      [`${p}_skill_stored`]: skill.stored || 0,
      [`${p}_skill_held_rounds`]: skill.heldRounds || 0,
      [`${p}_aphrodisiac_active`]: artifacts.aphrodisiac ? 1 : 0,
      [`${p}_womb_tattoo_active`]: artifacts.womb_tattoo ? 1 : 0,
      [`${p}_gag_active`]: x.gagActive ? 1 : 0,
      [`${p}_ahegao_active`]: x.ahegaoActive ? 1 : 0,
      [`${p}_last_ahegao`]: x.lastAhegao ? 1 : 0,
      [`${p}_ahegao_count`]: x.ahegaoCount,
      [`${p}_s`]: x.s,
      [`${p}_k`]: x.k,
      [`${p}_last_event`]: last.event || 'none',
      [`${p}_last_sequence`]: Array.isArray(last.sequence) && last.sequence.length ? last.sequence.join(',') : 'none',
      [`${p}_last_release_n`]: last.released || 0,
      [`${p}_last_gain`]: last.gain || 0,
      [`${p}_last_artifact_applied`]: last.multiplier || 100,
      [`${p}_last_artifacts`]: (last.artifactsApplied || []).join(',') || 'none',
      [`${p}_last_weak_hit`]: last.weakHit && last.weakHit !== 'none' ? WEAK_LABELS[last.weakHit] : '未命中',
    });
  }
  return v;
}

/** Synchronously update the shared chatMetadata.variables object used by macros. */
export function applySnapshot(meta, state, cfg = DEFAULTS) {
  if (!meta || typeof meta !== 'object') return null;
  if (!meta.variables || typeof meta.variables !== 'object') meta.variables = {};
  Object.assign(meta.variables, buildVariables(state, cfg));
  meta.variables[STATE_VAR] = JSON.stringify(state);
  return meta.variables;
}
