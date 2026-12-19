import {
  BUFF_IDS,
  GENERIC_MENTION_TOKENS,
  TIER_ACTIONS,
  WEAK_IDS,
} from './constants.js';

const MARKER_PATTERN = /\[\s*(?:TW_)?BATTLE_END\s*\]|\[\s*(?:TW_)?(ROUND|ACTION|BUFF5|BUFF|WEAK_HIT|SKILL|ARTIFACT)\s*:\s*([^\]]*)\]/gi;
const BUFF_ID_SET = new Set(BUFF_IDS);
const WEAK_ID_SET = new Set(WEAK_IDS);

function unquote(token) {
  const value = String(token ?? '').trim();
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) return value.slice(1, -1).trim();
  }
  return value;
}

/**
 * Pipe form keeps names with spaces intact. Without pipes we accept quoted names,
 * commas, and whitespace for the compact forms shown in the README.
 */
export function splitFields(content) {
  const raw = String(content ?? '');
  if (raw.includes('|')) return raw.split('|').map(unquote).map((part) => part.trim()).filter(Boolean);
  const tokens = [];
  const pattern = /"([^"]+)"|'([^']+)'|([^\s,]+)/g;
  let match;
  while ((match = pattern.exec(raw)) !== null) tokens.push((match[1] ?? match[2] ?? match[3]).trim());
  return tokens.filter(Boolean);
}

/** Extract only structured bracket markers. Ordinary prose is never inspected as a directive. */
export function extractMarkers(text) {
  const source = String(text ?? '');
  const markers = [];
  MARKER_PATTERN.lastIndex = 0;
  let match;
  while ((match = MARKER_PATTERN.exec(source)) !== null) {
    if (match[1] === undefined) {
      markers.push({ tag: 'BATTLE_END', content: '', tokens: [], raw: match[0] });
    } else {
      const tag = match[1].toUpperCase();
      const content = match[2] ?? '';
      markers.push({ tag, content, tokens: splitFields(content), raw: match[0] });
    }
  }
  return markers;
}

export function parseActionTier(token) {
  const value = String(token ?? '').trim().toLowerCase();
  if (value === 'weak' || value === '1') return 1;
  if (value === 'normal' || value === '2') return 2;
  if (value === 'strong' || value === '3') return 3;
  return null;
}

export function actionTierId(tier) {
  return TIER_ACTIONS && Object.keys(TIER_ACTIONS).find((key) => TIER_ACTIONS[key] === tier) || 'none';
}

export function parseBuffId(token) {
  const value = String(token ?? '').trim().toLowerCase();
  if (BUFF_ID_SET.has(value)) return value;
  if (/^[1-6]$/.test(value)) return `buff${value}`;
  return null;
}

export function isBuffIdToken(token) {
  return parseBuffId(token) !== null && !/^[1-6]$/.test(String(token ?? '').trim());
}

/** Returns { op: 'on'|'off', tier?: 1|2|3, missingTier?: boolean, invalidTier?: boolean }. */
export function parseBuffOp(args) {
  const rawOp = String(args[0] ?? '').trim().toLowerCase();
  const onOps = new Set(['on', 'use', 'add', '使用', '启用', '开启']);
  const offOps = new Set(['off', 'end', 'remove', 'cancel', '取消', '结束', '关闭', '移除']);
  let op = null;
  if (onOps.has(rawOp)) op = 'on';
  else if (offOps.has(rawOp)) op = 'off';
  else return { op: null };

  if (op === 'off') return { op: 'off' };
  if (args.length <= 1) return { op: 'on', tier: 2, missingTier: true };

  const rawTier = String(args[1]).trim().toLowerCase();
  if (rawTier === '0' || rawTier === 't0' || rawTier === 'off') return { op: 'off' };
  if (['1', '2', '3', 't1', 't2', 't3'].includes(rawTier)) return { op: 'on', tier: Number(rawTier.slice(-1)) };
  return { op: 'on', tier: 2, invalidTier: true };
}

export function parseBuff5Mode(token) {
  const value = String(token ?? '').trim().toLowerCase();
  if (['body', '身体', '攻击身体', '打身体'].includes(value)) return 'body';
  if (['weak', '弱点', '刺激弱点', '打弱点'].includes(value)) return 'weak';
  return null;
}

export function parseWeakId(token) {
  const value = String(token ?? '').trim().toUpperCase();
  return WEAK_ID_SET.has(value) ? value : null;
}

export function parseToggle(token) {
  const value = String(token ?? '').trim().toLowerCase();
  if (['use', 'on', 'start', 'cast', '使用', '启用', '开启'].includes(value)) return 'use';
  if (['end', 'off', 'stop', 'cancel', '结束', '取消', '关闭', '停用'].includes(value)) return 'end';
  return null;
}

export function isGenericMention(token) {
  const value = String(token ?? '').trim();
  return GENERIC_MENTION_TOKENS.has(value) || GENERIC_MENTION_TOKENS.has(value.toUpperCase());
}

export function isSlotAlias(token) {
  return /^P[12]$/i.test(String(token ?? '').trim());
}

export function isReservedSlotLike(token) {
  return /^P\d+$/i.test(String(token ?? '').trim());
}
