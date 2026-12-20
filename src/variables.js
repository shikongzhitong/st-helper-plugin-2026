import { AREA_LABELS, BUFF_LABELS, DEFAULTS, NAMESPACE, STATE_LABELS, STATE_VAR, WEAK_LABELS, ARTIFACT_LABELS } from './constants.js';
import { hash32 } from './engine.js';
export function buildVariables(state, cfg = DEFAULTS) {
  const v = { tw_schema: 1, tw_round: state.round, battle_count: state.battle_count, tw_battle_count: state.battle_count, tw_last_event: state.last_event, tw_warning_count: state.warnings.length, tw_warnings: JSON.stringify(state.warnings.map(w => w.code)), tw_state_labels: JSON.stringify(cfg.labels || STATE_LABELS), tw_buff_labels: JSON.stringify(BUFF_LABELS), tw_artifact_labels: JSON.stringify(ARTIFACT_LABELS) };
  for (let i = 0; i < 2; i++) {
    const c = state.roster[i], p = `p${i + 1}`; const empty = !c;
    const x = c || { name: '未占用', state: 'calm', area: 'normal', frozen: false, progress: 0, orgasmCount: 0, squirtCount: 0, buffs: {}, buff5Mode: 'none', skill: {}, artifacts: {}, gagActive: false, ahegaoActive: false, lastAhegao: false, ahegaoCount: 0, s: 0, k: 50, last: {} };
    Object.assign(v, {
      [`${p}_present`]: empty ? 0 : 1, [`${p}_name`]: x.name, [`${p}_state`]: x.state, [`${p}_state_label`]: cfg.labels?.[x.state] || STATE_LABELS[x.state], [`${p}_area`]: x.area, [`${p}_area_label`]: cfg.labels?.[x.area] || AREA_LABELS[x.area], [`${p}_frozen`]: x.frozen ? 1 : 0, [`${p}_progress`]: x.progress, [`${p}_orgasm_count`]: x.orgasmCount, [`${p}_squirt_count`]: x.squirtCount,
      [`${p}_buffs`]: Object.keys(x.buffs).join(',') || 'none', [`${p}_buffs_label`]: Object.entries(x.buffs).map(([id, t]) => `${BUFF_LABELS[id]}·${t === 1 ? '一档' : t === 2 ? '二档' : '三档'}`).join('、') || '无', [`${p}_buff_tiers`]: Object.entries(x.buffs).map(([id, t]) => `${id}:${t}`).join(',') || 'none', [`${p}_buff5_mode`]: x.buff5Mode,
      [`${p}_skill_active`]: x.skill?.active ? 1 : 0, [`${p}_skill_stored`]: x.skill?.stored || 0, [`${p}_skill_held_rounds`]: x.skill?.heldRounds || 0,
      [`${p}_aphrodisiac_active`]: x.artifacts?.aphrodisiac ? 1 : 0, [`${p}_womb_tattoo_active`]: x.artifacts?.womb_tattoo ? 1 : 0, [`${p}_gag_active`]: x.gagActive ? 1 : 0,
      [`${p}_ahegao_active`]: x.ahegaoActive ? 1 : 0, [`${p}_last_ahegao`]: x.lastAhegao ? 1 : 0, [`${p}_ahegao_count`]: x.ahegaoCount,
      [`${p}_s`]: x.s, [`${p}_k`]: x.k,
      [`${p}_last_event`]: x.last?.event || 'none', [`${p}_last_sequence`]: Array.isArray(x.last?.sequence) && x.last.sequence.length ? x.last.sequence.join(',') : 'none', [`${p}_last_release_n`]: x.last?.released || 0, [`${p}_last_gain`]: x.last?.gain || 0, [`${p}_last_artifact_applied`]: x.last?.multiplier || 100, [`${p}_last_artifacts`]: (x.last?.artifactsApplied || []).join(',') || 'none', [`${p}_last_weak_hit`]: x.last?.weakHit && x.last.weakHit !== 'none' ? WEAK_LABELS[x.last.weakHit] : '未命中'
    });
  }
  return v;
}
export function applySnapshot(meta, state, cfg = DEFAULTS) { if (!meta || typeof meta !== 'object') return; if (!meta.variables || typeof meta.variables !== 'object') meta.variables = {}; Object.assign(meta.variables, buildVariables(state, cfg)); meta.variables[STATE_VAR] = JSON.stringify(state); return meta.variables; }
