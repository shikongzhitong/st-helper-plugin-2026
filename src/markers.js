import { BUFFS, STATES } from './constants.js';
const TAGS = 'ROUND|ACTION|BUFF5|BUFF|WEAK_HIT|SKILL|ARTIFACT|GAG';
const RE = new RegExp(`\\[\\s*(IDLE|BATTLE_END)\\s*\\]|\\[\\s*(?:TW_)?(${TAGS})\\s*:\\s*([^\\]]*)\\]`, 'gi');
export function splitFields(raw) {
  return String(raw ?? '').replace(/^["']|["']$/g, '').split('|').map(s => s.trim()).filter(Boolean);
}
export function directiveText(message) {
  const m = /<数值指令>([\s\S]*?)<\/数值指令>/i.exec(String(message ?? ''));
  return m ? m[1] : '';
}
export function extractMarkers(text) {
  const out = []; RE.lastIndex = 0; let m;
  while ((m = RE.exec(text))) out.push({ tag: (m[1] || m[2]).toUpperCase(), tokens: splitFields(m[3] || ''), raw: m[0] });
  return out;
}
export function actionTier(t) {
  const s = String(t ?? '').trim().toLowerCase();
  if (s === 'weak' || s === '1') return 'weak';
  if (s === 'normal' || s === '2') return 'normal';
  if (s === 'strong' || s === '3') return 'strong';
  return null;
}
export function weakId(t) { const s = String(t ?? '').trim().toUpperCase(); return s === 'A1' || s === 'C3' || s === 'D4' || s === 'E5' || s === 'F6' ? s : null; }
export function buffId(t) { const s = String(t ?? '').trim().toLowerCase(); return BUFFS.includes(s) ? s : null; }
export function toggle(t) { const s = String(t ?? '').trim().toLowerCase(); return ['use','on','start'].includes(s) ? 'use' : ['end','off','stop'].includes(s) ? 'end' : null; }
export function buff5Mode(t) { const s = String(t ?? '').trim().toLowerCase(); return s === 'weak' ? 'weak' : s === 'body' ? 'body' : null; }
export function stateId(t) { return STATES.includes(t) ? t : null; }
