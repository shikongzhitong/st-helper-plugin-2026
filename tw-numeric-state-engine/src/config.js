import {
  DEFAULT_SEED,
  DEFAULT_VALUES,
  NAMES,
  NAME_FIELDS,
  VALUE_FIELD_BY_KEY,
  VALUE_FIELDS,
  FIXED_SCALE,
  STATE_SCHEMA_VERSION,
} from './constants.js';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isInt = (value) => Number.isSafeInteger(value);

export function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

export function makeDefaultNames() {
  return Object.fromEntries(NAME_FIELDS.map((field) => [field.key, NAMES[field.key]]));
}

export function makeDefaultConfig() {
  return {
    seed: DEFAULT_SEED,
    names: makeDefaultNames(),
    values: { ...DEFAULT_VALUES },
  };
}

/** Test/development helper: start from defaults and replace supplied fixed/raw fields. */
export function makeConfig({ seed, names, values } = {}) {
  const base = makeDefaultConfig();
  if (seed !== undefined) base.seed = String(seed);
  if (names && isObject(names)) Object.assign(base.names, names);
  if (values && isObject(values)) Object.assign(base.values, values);
  return normalizeConfig(base);
}

export function validateName(value) {
  if (typeof value !== 'string') return '显示名必须是文字。';
  const text = value.trim();
  if (!text) return '显示名不能为空。';
  if (text.length > 80) return '显示名最多 80 个字符。';
  if (/[\u0000-\u001f\u007f]/.test(text)) return '显示名不能包含控制字符。';
  return null;
}

export function validateSeed(value) {
  if (typeof value !== 'string') return '种子必须是文字或数字。';
  const text = value.trim();
  if (!text) return '种子不能为空。';
  if (text.length > 128) return '种子最多 128 个字符。';
  if (/[\u0000-\u001f\u007f]/.test(text)) return '种子不能包含控制字符。';
  return null;
}

/** Validate internal fixed/raw integer values, not the decimal text shown by the panel. */
export function validateValueField(key, value) {
  const field = VALUE_FIELD_BY_KEY[key];
  if (!field) return '未知的数值字段。';
  if (!isInt(value)) return '请输入安全范围内的整数定点值。';
  if (value < field.min || value > field.max) return `允许范围：${field.min} 到 ${field.max}。`;
  return null;
}

/** Validate cross-field relationships after individual fields have been checked. */
export function validateValues(values) {
  for (const field of VALUE_FIELDS) {
    const error = validateValueField(field.key, values[field.key]);
    if (error) return `${field.label}：${error}`;
  }
  if (values.retentionCap < values.retentionStart) return '保留 d 的封顶不能小于起点。';
  if (values.kCap < values.kStart) return '战斗系数 k 的上限不能小于首场系数。';
  if (values.scaleRandomMin >= values.scaleRandomMax) return '动作 / Buff 随机上限必须大于下限，才能保证相邻不同值。';
  if (values.totalRandomMin >= values.totalRandomMax) return '总随机上限必须大于下限，才能保证相邻不同值。';
  if (values.randomGap > values.scaleRandomMax - values.scaleRandomMin) return '相邻最小差值不能大于动作 / Buff 的随机跨度。';
  if (values.randomGap > values.totalRandomMax - values.totalRandomMin) return '相邻最小差值不能大于总随机的随机跨度。';
  return null;
}

export function parseDecimalToFixed(text, digits = 2) {
  const raw = String(text ?? '').trim();
  if (!raw) return { ok: false, error: '请输入数字。' };
  if (raw.length > 32) return { ok: false, error: '数字过长。' };
  const scale = 10 ** digits;
  const match = new RegExp(`^(0|[1-9]\\d*)(?:\\.(\\d{1,${digits}}))?$`).exec(raw);
  if (!match) return { ok: false, error: `请输入非负数字，最多 ${digits} 位小数。` };
  const whole = Number(match[1]);
  const fraction = Number((match[2] || '').padEnd(digits, '0') || '0');
  if (!Number.isSafeInteger(whole) || !Number.isSafeInteger(whole * scale + fraction)) {
    return { ok: false, error: '数字超出安全范围。' };
  }
  return { ok: true, value: whole * scale + fraction };
}

export function formatFixed(value, digits = 2) {
  if (!isInt(value)) return '';
  const scale = 10 ** digits;
  const whole = Math.floor(value / scale);
  let fraction = String(value % scale).padStart(digits, '0').replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

export function formatFieldValue(field, value) {
  return field.fixed ? formatFixed(value) : String(value);
}

export function parseFieldText(field, text) {
  if (field.fixed) return parseDecimalToFixed(text);
  const raw = String(text ?? '').trim();
  if (!/^(0|[1-9]\d*)$/.test(raw) || raw.length > 16) {
    return { ok: false, error: '请输入非负整数。' };
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value)) return { ok: false, error: '数字超出安全范围。' };
  return { ok: true, value };
}

/**
 * Merge saved config with defaults without replacing unknown user fields.
 * Saved config values are internal integers. Invalid individual entries fall back
 * to defaults; cross-field violations fall back the whole values block to defaults.
 */
export function normalizeConfig(raw) {
  const source = isObject(raw) ? raw : {};
  const defaultConfig = makeDefaultConfig();
  const rawNames = isObject(source.names) ? source.names : {};
  const names = { ...rawNames };
  for (const field of NAME_FIELDS) {
    names[field.key] = validateName(rawNames[field.key]) === null ? rawNames[field.key].trim() : defaultConfig.names[field.key];
  }
  const rawValues = isObject(source.values) ? source.values : {};
  const values = { ...rawValues };
  for (const field of VALUE_FIELDS) {
    const candidate = rawValues[field.key];
    values[field.key] = validateValueField(field.key, candidate) === null ? candidate : DEFAULT_VALUES[field.key];
  }
  if (validateValues(values) !== null) {
    for (const field of VALUE_FIELDS) values[field.key] = DEFAULT_VALUES[field.key];
  }
  const seed = validateSeed(source.seed) === null ? source.seed.trim() : defaultConfig.seed;
  return { ...source, schemaVersion: STATE_SCHEMA_VERSION, seed, names, values };
}

export function normalizeNamespace(raw) {
  const source = isObject(raw) ? raw : {};
  const config = normalizeConfig(source.config);
  const battleCount = isInt(source.battle_count) && source.battle_count >= 0 ? source.battle_count : 0;
  return {
    ...source,
    schemaVersion: STATE_SCHEMA_VERSION,
    battle_count: battleCount,
    config,
  };
}

export function getNames(config) {
  return config?.names && isObject(config.names) ? config.names : makeDefaultNames();
}

export function getValues(config) {
  return config?.values && isObject(config.values) ? config.values : { ...DEFAULT_VALUES };
}

export { FIXED_SCALE };
