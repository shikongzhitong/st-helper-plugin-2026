import { AREA_LABELS, DEFAULTS, NAMESPACE, STATE_LABELS, STATE_NAME_FIELDS } from './constants.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const int = (value) => Number.isSafeInteger(value);

// Numeric settings are stable engine values. Labels are display-only.
export const VALUE_FIELDS = Object.freeze([
  { key: 'threshold', label: '单次高潮触发阈值', group: '递进与循环', min: 1, max: 1000000000 },
  { key: 'orgasmsToSquirt', label: '高潮多少次后潮吹', group: '递进与循环', min: 1, max: 1000 },
  { key: 'squirtsToIncontinence', label: '潮吹多少次后失禁', group: '递进与循环', min: 1, max: 1000 },
  { key: 'baseAhegaoBps', label: '阿黑颜基础概率（万分比）', group: '阿黑颜与寸止', min: 0, max: 10000 },
  { key: 'maxAhegaoBps', label: '阿黑颜概率封顶（万分比）', group: '阿黑颜与寸止', min: 0, max: 10000 },
  { key: 'holdBonusBps', label: '寸止每轮累计加成（万分比）', group: '阿黑颜与寸止', min: 0, max: 10000 },
  { key: 'orgasmBonusBps', label: '高潮超额每次加成（万分比）', group: '阿黑颜与寸止', min: 0, max: 10000 },
  { key: 'squirtBonusBps', label: '潮吹累计每次加成（万分比）', group: '阿黑颜与寸止', min: 0, max: 10000 },
  { key: 'perCharacterAhegaoMax', label: '每人大轮触发次数上限', group: '阿黑颜与寸止', min: 0, max: 20 },
  { key: 'capCombat', label: '动作池封顶', group: '数值与倍率', min: 0, max: 1000000000 },
  { key: 'capWeak', label: '弱点池封顶', group: '数值与倍率', min: 0, max: 1000000000 },
  { key: 'capBuff', label: 'Buff池封顶', group: '数值与倍率', min: 0, max: 1000000000 },
  { key: 'capTotal', label: '三池总封顶', group: '数值与倍率', min: 0, max: 1000000000 },
  { key: 'buff5Body', label: '按摩棒身体固定加成', group: '数值与倍率', min: 0, max: 100000 },
  { key: 'rewardOrgasm', label: '高潮熟练奖励', group: '数值与倍率', min: 0, max: 100000 },
  { key: 'rewardSquirt', label: '潮吹熟练奖励', group: '数值与倍率', min: 0, max: 100000 },
  { key: 'rewardIncontinence', label: '失禁熟练奖励', group: '数值与倍率', min: 0, max: 100000 },
  { key: 'aphrodisiacMultiplier', label: '媚药倍率（100=1倍）', group: '数值与倍率', min: 100, max: 100000 },
  { key: 'wombTattooMultiplier', label: '淫纹倍率（100=1倍）', group: '数值与倍率', min: 100, max: 100000 },
]);
export const VALUE_FIELD_BY_KEY = Object.freeze(Object.fromEntries(VALUE_FIELDS.map((field) => [field.key, field])));

export function defaultConfig() {
  return { ...DEFAULTS, labels: { ...STATE_LABELS } };
}

/** Accept integer settings in their documented ranges and readable display labels. */
export function normalizeConfig(raw) {
  const out = defaultConfig();
  const source = isObject(raw) ? raw : {};
  for (const field of VALUE_FIELDS) {
    const value = source[field.key];
    if (int(value) && value >= field.min && value <= field.max) out[field.key] = value;
  }
  if (out.maxAhegaoBps < out.baseAhegaoBps) out.maxAhegaoBps = out.baseAhegaoBps;
  if (typeof source.seed === 'string' && source.seed.trim() && source.seed.length <= 128) out.seed = source.seed.trim();
  for (const [id] of STATE_NAME_FIELDS) {
    const value = source.labels?.[id];
    if (typeof value === 'string' && value.trim() && value.length <= 40) out.labels[id] = value.trim();
  }
  return out;
}

export function makeDefaultConfig() { return defaultConfig(); }

export function validateSetting(key, rawValue) {
  const field = VALUE_FIELD_BY_KEY[key];
  if (!field) return { ok: false, error: '未知的数值字段。' };
  const text = String(rawValue ?? '').trim();
  if (!/^(0|[1-9]\d*)$/.test(text)) return { ok: false, error: '请输入非负整数。' };
  const value = Number(text);
  if (!int(value) || value < field.min || value > field.max) return { ok: false, error: `允许范围：${field.min} 到 ${field.max}。` };
  return { ok: true, value };
}

export function validateLabel(rawValue) {
  if (typeof rawValue !== 'string') return { ok: false, error: '显示名必须是文字。' };
  const value = rawValue.trim();
  if (!value) return { ok: false, error: '显示名不能为空。' };
  if (value.length > 40 || /[\u0000-\u001f\u007f]/.test(value)) return { ok: false, error: '显示名最多40个字符，不能包含控制字符。' };
  return { ok: true, value };
}

export function validateSeed(rawValue) {
  if (typeof rawValue !== 'string') return { ok: false, error: '种子必须是文字。' };
  const value = rawValue.trim();
  if (!value || value.length > 128 || /[\u0000-\u001f\u007f]/.test(value)) return { ok: false, error: '种子为1到128个字符，不能包含控制字符。' };
  return { ok: true, value };
}

export function normalizeNamespace(raw) {
  const source = isObject(raw) ? raw : {};
  return {
    ...source,
    namespace: NAMESPACE,
    config: normalizeConfig(source.config || source),
    battle_count: int(source.battle_count) && source.battle_count >= 0 ? source.battle_count : 0,
  };
}

/** Normalize in place and report whether host settings need saving. */
export function ensureNamespace(context) {
  if (!isObject(context.extensionSettings)) context.extensionSettings = {};
  const raw = context.extensionSettings[NAMESPACE];
  const namespace = normalizeNamespace(raw);
  const changed = JSON.stringify(raw) !== JSON.stringify(namespace);
  context.extensionSettings[NAMESPACE] = namespace;
  return { namespace, changed };
}

export { AREA_LABELS, NAMESPACE };
