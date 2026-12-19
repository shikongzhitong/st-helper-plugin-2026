/**
 * Stable identifiers never change when a user renames a display label.
 * All arithmetic in the engine uses the fixed-point integers in DEFAULT_VALUES
 * (100 fixed units = 1.0). The settings panel accepts decimal text and converts
 * it with integer string arithmetic before saving.
 */

export const NAMESPACE = 'tw-numeric-state-engine';
export const STATE_VAR = 'tw_nse_state_v1';
export const STATE_SCHEMA_VERSION = 1;
export const FIXED_SCALE = 100;
export const PANEL_ID = 'tw-nse-settings';
export const LOG_PREFIX = '[tw-numeric-state-engine]';
export const EMPTY_NAME = '未占用';

export const ACTION_TIERS = Object.freeze({ 1: 'weak', 2: 'normal', 3: 'strong' });
export const TIER_ACTIONS = Object.freeze({ weak: 1, normal: 2, strong: 3 });
export const AREAS = Object.freeze(['A', 'B']);
export const STATES = Object.freeze([1, 2, 3, 4]);
export const TIER_ZERO_NAMES = Object.freeze(['buffTier0', 'buffTier1', 'buffTier2', 'buffTier3']);

export const WEAK_IDS = Object.freeze(['A1', 'B2', 'C3', 'D4', 'E5', 'F6']);
export const BUFF_IDS = Object.freeze(['buff1', 'buff2', 'buff3', 'buff4', 'buff5', 'buff6']);

/** Weak points bound to each buff. buff6's three attached points are queried against the current hit. */
export const WEAK_TIER = Object.freeze({
  A1: 'small', B2: 'small',
  C3: 'medium', D4: 'medium',
  E5: 'large', F6: 'large',
});

export const WEAK_BINDINGS = Object.freeze({
  buff1: Object.freeze(['A1']),
  buff2: Object.freeze(['B2']),
  buff3: Object.freeze(['C3']),
  buff4: Object.freeze(['D4']),
  buff5: Object.freeze([]), // special: declared every round as body or weak
  buff6: Object.freeze(['E5', 'F6', 'D4']),
});

export const WEAK_RATE_KEY = Object.freeze({
  small: 'weakRateSmall',
  medium: 'weakRateMedium',
  large: 'weakRateLarge',
});

export const GENERIC_MENTION_TOKENS = Object.freeze(new Set([
  'ALL', '*', '全体', '全员', '大家', '所有人', '二人', '两人', '两女',
]));

/**
 * The complete display-name map. Engine code stores and compares only the keys.
 * UI labels for these fields live in NAME_FIELDS below.
 */
export const NAMES = Object.freeze({
  areaA: 'A',
  areaB: 'B',
  state1: '1',
  state2: '2',
  state3: '3',
  state4: '4',
  actionWeak: '弱',
  actionNormal: '普通',
  actionStrong: '强烈',
  buffTier0: '关',
  buffTier1: '一档',
  buffTier2: '二档',
  buffTier3: '三档',
  weakA1: 'A1',
  weakB2: 'B2',
  weakC3: 'C3',
  weakD4: 'D4',
  weakE5: 'E5',
  weakF6: 'F6',
  buff1: 'buff1',
  buff2: 'buff2',
  buff3: 'buff3',
  buff4: 'buff4',
  buff5: 'buff5',
  buff6: 'buff6',
  mark1: '标记一',
  mark2: '标记二',
  mark3: '标记三',
  skill: '技能',
  artifact: '神器',
});

export const NAME_FIELDS = Object.freeze([
  { key: 'areaA', group: '区间', label: '区间 A 的显示名' },
  { key: 'areaB', group: '区间', label: '区间 B 的显示名' },
  { key: 'state1', group: '状态', label: '状态 1 的显示名' },
  { key: 'state2', group: '状态', label: '状态 2 的显示名' },
  { key: 'state3', group: '状态', label: '状态 3 的显示名' },
  { key: 'state4', group: '状态', label: '状态 4 的显示名' },
  { key: 'actionWeak', group: '动作档位', label: '弱档显示名' },
  { key: 'actionNormal', group: '动作档位', label: '普通档显示名' },
  { key: 'actionStrong', group: '动作档位', label: '强烈档显示名' },
  { key: 'buffTier0', group: 'Buff 档位', label: '关档显示名' },
  { key: 'buffTier1', group: 'Buff 档位', label: '一档显示名' },
  { key: 'buffTier2', group: 'Buff 档位', label: '二档显示名' },
  { key: 'buffTier3', group: 'Buff 档位', label: '三档显示名' },
  { key: 'weakA1', group: '弱点 A1–F6', label: 'A1 的显示名' },
  { key: 'weakB2', group: '弱点 A1–F6', label: 'B2 的显示名' },
  { key: 'weakC3', group: '弱点 A1–F6', label: 'C3 的显示名' },
  { key: 'weakD4', group: '弱点 A1–F6', label: 'D4 的显示名' },
  { key: 'weakE5', group: '弱点 A1–F6', label: 'E5 的显示名' },
  { key: 'weakF6', group: '弱点 A1–F6', label: 'F6 的显示名' },
  { key: 'buff1', group: 'Buff 1–6', label: 'buff1 的显示名' },
  { key: 'buff2', group: 'Buff 1–6', label: 'buff2 的显示名' },
  { key: 'buff3', group: 'Buff 1–6', label: 'buff3 的显示名' },
  { key: 'buff4', group: 'Buff 1–6', label: 'buff4 的显示名' },
  { key: 'buff5', group: 'Buff 1–6', label: 'buff5 的显示名' },
  { key: 'buff6', group: 'Buff 1–6', label: 'buff6 的显示名' },
  { key: 'mark1', group: '标记', label: '标记一的显示名' },
  { key: 'mark2', group: '标记', label: '标记二的显示名' },
  { key: 'mark3', group: '标记', label: '标记三的显示名' },
  { key: 'skill', group: '技能与神器', label: '技能显示名' },
  { key: 'artifact', group: '技能与神器', label: '神器显示名' },
]);

export const DEFAULT_VALUES = Object.freeze({
  actionWeak: 100,
  actionNormal: 200,
  actionStrong: 500,
  buffTier0: 0,
  buffTier1: 100,
  buffTier2: 200,
  buffTier3: 500,
  thresholdT: 600,
  retentionStart: 200,
  retentionStep: 100,
  retentionCap: 400,
  bMin: 300,
  markThreshold3: 1,
  markThreshold4: 1,
  consecutive3N: 2,
  bonusCapCombat: 1500,
  bonusCapWeak: 500,
  bonusCapBuff: 500,
  bonusCapTotal: 2500,
  weakRateSmall: 150,
  weakRateMedium: 300,
  weakRateLarge: 500,
  kStart: 50,
  kStep: 50,
  kCap: 100,
  sReward2: 100,
  sReward3: 300,
  sReward4: 500,
  buff5BodyBonus: 100,
  artifactMultiplier: 200,
  scaleRandomMin: 500,
  scaleRandomMax: 1000,
  totalRandomMin: 700,
  totalRandomMax: 1000,
  randomGap: 50,
});

const maxSafe = Number.MAX_SAFE_INTEGER;
const cap = (n) => (n === null ? maxSafe : n);

/**
 * UI metadata and validation bounds. `fixed` fields use 100 = 1.0; counts are raw integers.
 * Defaults are the fixed/raw internal values above.
 */
export const VALUE_FIELDS = Object.freeze([
  { key: 'actionWeak', group: '基础增量', label: '动作：弱档', fixed: true, min: 0, max: 100000 },
  { key: 'actionNormal', group: '基础增量', label: '动作：普通档', fixed: true, min: 0, max: 100000 },
  { key: 'actionStrong', group: '基础增量', label: '动作：强烈档', fixed: true, min: 0, max: 100000 },
  { key: 'buffTier0', group: '基础增量', label: 'Buff：关档', fixed: true, min: 0, max: 100000 },
  { key: 'buffTier1', group: '基础增量', label: 'Buff：一档', fixed: true, min: 0, max: 100000 },
  { key: 'buffTier2', group: '基础增量', label: 'Buff：二档', fixed: true, min: 0, max: 100000 },
  { key: 'buffTier3', group: '基础增量', label: 'Buff：三档', fixed: true, min: 0, max: 100000 },
  { key: 'thresholdT', group: '状态阈值与保留', label: '进 2 阈值 T', fixed: true, min: 1, max: 1000000000 },
  { key: 'retentionStart', group: '状态阈值与保留', label: '保留 d 起点', fixed: true, min: 0, max: 1000000000 },
  { key: 'retentionStep', group: '状态阈值与保留', label: '每次进 2 后 d 增量', fixed: true, min: 0, max: 1000000000 },
  { key: 'retentionCap', group: '状态阈值与保留', label: '保留 d 封顶', fixed: true, min: 0, max: 1000000000 },
  { key: 'bMin', group: '状态阈值与保留', label: 'B 区间最低值', fixed: true, min: 0, max: 1000000000 },
  { key: 'markThreshold3', group: '状态阈值与保留', label: '进 3 所需标记数（标记一/二）', fixed: false, min: 1, max: 1000 },
  { key: 'markThreshold4', group: '状态阈值与保留', label: '进 4 所需标记数（标记三/二）', fixed: false, min: 1, max: 1000 },
  { key: 'consecutive3N', group: '状态阈值与保留', label: '彩蛋所需连续 3 的次数 N', fixed: false, min: 1, max: 1000 },
  { key: 'bonusCapCombat', group: '加成配额', label: '动作池封顶（战斗修正 + 熟练度）', fixed: true, min: 0, max: 1000000000 },
  { key: 'bonusCapWeak', group: '加成配额', label: '弱点加成封顶', fixed: true, min: 0, max: 1000000000 },
  { key: 'bonusCapBuff', group: '加成配额', label: 'Buff 加成封顶（含 buff5 身体）', fixed: true, min: 0, max: 1000000000 },
  { key: 'bonusCapTotal', group: '加成配额', label: '总封顶', fixed: true, min: 0, max: 1000000000 },
  { key: 'weakRateSmall', group: '弱点、战斗与熟练度', label: '弱点加成率：小（A1/B2）', fixed: true, min: 0, max: 100000 },
  { key: 'weakRateMedium', group: '弱点、战斗与熟练度', label: '弱点加成率：中（C3/D4）', fixed: true, min: 0, max: 100000 },
  { key: 'weakRateLarge', group: '弱点、战斗与熟练度', label: '弱点加成率：大（E5/F6）', fixed: true, min: 0, max: 100000 },
  { key: 'kStart', group: '弱点、战斗与熟练度', label: '首场战斗系数 k', fixed: true, min: 0, max: 100000 },
  { key: 'kStep', group: '弱点、战斗与熟练度', label: '每结束一场 k 的增量', fixed: true, min: 0, max: 100000 },
  { key: 'kCap', group: '弱点、战斗与熟练度', label: '战斗系数 k 上限', fixed: true, min: 0, max: 100000 },
  { key: 'sReward2', group: '弱点、战斗与熟练度', label: '触发 2 的熟练度贡献', fixed: true, min: 0, max: 100000000 },
  { key: 'sReward3', group: '弱点、战斗与熟练度', label: '触发 3 的熟练度贡献', fixed: true, min: 0, max: 100000000 },
  { key: 'sReward4', group: '弱点、战斗与熟练度', label: '触发 4 的熟练度贡献', fixed: true, min: 0, max: 100000000 },
  { key: 'buff5BodyBonus', group: '弱点、战斗与熟练度', label: 'buff5 攻击身体的固定加成', fixed: true, min: 0, max: 100000 },
  { key: 'artifactMultiplier', group: '弱点、战斗与熟练度', label: '神器最终倍率', fixed: true, min: 100, max: 100000 },
  { key: 'scaleRandomMin', group: '随机与质量约束', label: '动作 / Buff 随机下限', fixed: true, min: 1, max: 1000000 },
  { key: 'scaleRandomMax', group: '随机与质量约束', label: '动作 / Buff 随机上限', fixed: true, min: 1, max: 1000000 },
  { key: 'totalRandomMin', group: '随机与质量约束', label: '总随机下限', fixed: true, min: 1, max: 1000000 },
  { key: 'totalRandomMax', group: '随机与质量约束', label: '总随机上限', fixed: true, min: 1, max: 1000000 },
  { key: 'randomGap', group: '随机与质量约束', label: '相邻两次的最小差值（严格小于则重取）', fixed: true, min: 0, max: 1000000 },
].map((field) => Object.freeze(field)));

export const VALUE_FIELD_BY_KEY = Object.freeze(Object.fromEntries(VALUE_FIELDS.map((f) => [f.key, f])));

export const DEFAULT_SEED = 'tw-nse-2026';

export const EVENT_TYPES = Object.freeze({
  APP_READY: 'app_ready',
  MESSAGE_RECEIVED: 'message_received',
  CHAT_CHANGED: 'chat_id_changed',
});

export const MAX_SETTLED_KEYS = 32;

/** Convert a bounded integer to a plain decimal parameter for documentation/tests. */
export function fixedToDecimal(value, digits = 2) {
  const base = 10 ** digits;
  const whole = Math.floor(value / base);
  const rest = String(value % base).padStart(digits, '0');
  return `${whole}.${rest}`;
}

export { maxSafe, cap };
