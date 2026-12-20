import { ACTIONS, AREAS, ARTIFACT_LABELS, BUFF_BINDINGS, BUFFS, BUFF_LABELS, DEFAULTS, FIXED_SCALE, STATE_LABELS, STATES, TIERS, WEAK_LABELS, WEAK_RATES } from './constants.js';
import { actionTier, buff5Mode, buffId, directiveText, extractMarkers, toggle, weakId } from './markers.js';
const clone = x => JSON.parse(JSON.stringify(x));
const floor = n => Math.max(0, Math.floor(n));
const warn = (code, message) => ({ code, message });
export function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
export function createState() { return { schemaVersion: 1, round: 0, battle_count: 0, roster: [], last_event: 'init', warnings: [], settled: [] }; }
export function createCharacter(name) {
  return { name, state: 'calm', area: 'normal', frozen: false, progress: 0, orgasmCount: 0, squirtCount: 0, battleTriggers: { orgasm: 0, squirt: 0, incontinence: 0 }, buffs: {}, buff5Mode: 'none', skill: { active: false, stored: 0, heldRounds: 0 }, artifacts: { aphrodisiac: false, womb_tattoo: false }, gagActive: false, ahegaoActive: false, lastAhegao: false, ahegaoCount: 0, s: 0, k: 50, last: { event: 'init', gain: 0, sequence: [], released: 0, artifactsApplied: [], multiplier: 100 } };
}
export function kValue(count, cfg = DEFAULTS) { return Math.min(100, 50 + 50 * Math.max(0, count)); }
function buffWeakBonus(adjusted, hit) { return hit ? floor(adjusted * WEAK_RATES[hit] / 100) : 0; }
export function computeGain(c, action, hit, cfg = DEFAULTS) {
  const mod = c.k + c.s;
  let actionAdjusted = floor(ACTIONS[action] * (1 + mod / 100));
  let combat = Math.min(cfg.capCombat, actionAdjusted);
  let weak = hit ? floor(actionAdjusted * WEAK_RATES[hit] / 100) : 0;
  let buffRaw = 0, terms = [];
  for (const id of BUFFS) {
    const tier = c.buffs[id]; if (!tier) continue;
    let adjusted = floor(TIERS[tier] * (1 + mod / 100));
    let wr = 0;
    if (hit && (BUFF_BINDINGS[id].includes(hit) || (id === 'buff5' && c.buff5Mode === 'weak'))) { wr = WEAK_RATES[hit]; weak += floor(adjusted * wr / 100); }
    if (id === 'buff5' && c.buff5Mode === 'body') adjusted += cfg.buff5Body;
    buffRaw += adjusted; terms.push({ id, tier, adjusted, weakRate: wr });
  }
  combat = Math.min(cfg.capCombat, combat); weak = Math.min(cfg.capWeak, weak); buffRaw = Math.min(cfg.capBuff, buffRaw);
  let subtotal = Math.min(cfg.capTotal, combat + weak + buffRaw);
  // Deterministic local variation: independent of ahegao stream, bounded -5%..+5%.
  const variation = 950 + (hash32(`${cfg.seed}|gain|${c.name}|${c.battle_count}|${c.s}|${c.k}`) % 101);
  subtotal = floor(subtotal * variation / 1000);
  const applied = [];
  for (const id of ['aphrodisiac', 'womb_tattoo']) if (c.artifacts[id]) applied.push(id);
  const multiplier = applied.length ? applied.reduce((n, id) => n + (id === 'aphrodisiac' ? cfg.aphrodisiacMultiplier : cfg.wombTattooMultiplier), 0) : 100;
  const gain = floor(subtotal * multiplier / 100);
  return { gain, subtotal, variation, terms, applied, multiplier, combat, weak, buff: buffRaw };
}
function clearCycle(c) { c.orgasmCount = 0; c.squirtCount = 0; c.area = 'normal'; }
function releaseOne(c, cfg) {
  if (c.orgasmCount < cfg.orgasmsToSquirt) { c.orgasmCount++; c.state = 'orgasm'; c.area = 'pre_orgasm'; return 'orgasm'; }
  if (c.squirtCount < cfg.squirtsToIncontinence) { c.squirtCount++; c.state = 'squirt'; c.area = 'pre_orgasm'; return 'squirt'; }
  c.state = 'incontinence'; c.area = 'pre_orgasm'; clearCycle(c); return 'incontinence';
}
export function settleRound(stateInput, input, cfg = DEFAULTS) {
  cfg = { ...DEFAULTS, ...cfg };
  const s = clone(stateInput), warnings = [], seq = [];
  s.round++; s.warnings = []; s.last_event = 'idle';
  const markers = extractMarkers(directiveText(input.text));
  if (!markers.length) warnings.push(warn('NO_DIRECTIVE', '未找到数值指令；本轮不结算，不自动累加。'));
  const idle = markers.some(m => m.tag === 'IDLE');
  const battleEnd = markers.some(m => m.tag === 'BATTLE_END');
  const ds = new Map(); const getD = n => { if (!ds.has(n)) ds.set(n, { action: null, hit: null, ops: [], skillUse: false, skillEnd: false, gag: null, artifacts: [] }); return ds.get(n); };
  const find = n => s.roster.find(c => c.name === n);
  const touch = n => { let c = find(n); if (!c) { if (s.roster.length >= 2) s.roster.shift(); c = createCharacter(n); c.k = kValue(s.battle_count, cfg); s.roster.push(c); } getD(n); return c; };
  for (const m of markers) {
    if (m.tag === 'IDLE' || m.tag === 'BATTLE_END') continue;
    const a = m.tokens;
    if (m.tag === 'ROUND') { for (const n of a) if (n !== 'ALL') touch(n); else for (const c of s.roster) getD(c.name); continue; }
    if (m.tag === 'ACTION') { if (a[0] === 'ALL') { for (const c of s.roster) getD(c.name).action = actionTier(a[1]); } else { touch(a[0]).last; const d = getD(a[0]); d.action = actionTier(a[1]); if (!d.action) warnings.push(warn('ACTION_INVALID', `${a[0]} 动作档非法。`)); } continue; }
    if (m.tag === 'WEAK_HIT') { const c = touch(a[0]); const w = weakId(a[1]); if (w) getD(c.name).hit = w; else warnings.push(warn('WEAK_INVALID', `${a[0]} 的弱点只能是 A1/C3/D4/E5/F6。`)); continue; }
    if (m.tag === 'BUFF') { const c = touch(a[0]); const id = buffId(a[1]); if (!id) { warnings.push(warn('BUFF_INVALID', `${a[0]} 的Buff不存在；buff2已合并到buff1。`)); continue; } const op = toggle(a[2]); if (!op) { warnings.push(warn('BUFF_OP_INVALID', `${a[0]} 的Buff操作非法。`)); continue; } let tier = 2; if (op === 'use') { if (a[3] === '1' || a[3] === '2' || a[3] === '3') tier = Number(a[3]); else warnings.push(warn('BUFF_TIER_DEFAULT', `${a[0]} ${id} 未给合法档位，暂按2。`)); } getD(c.name).ops.push({ id, op, tier }); continue; }
    if (m.tag === 'BUFF5') { const c = touch(a[0]); const mode = buff5Mode(a[1]); if (!mode) { warnings.push(warn('BUFF5_MODE_INVALID', `${a[0]} buff5路线只能是weak/body。`)); continue; } getD(c.name).ops.push({ id: 'buff5', op: 'mode', mode }); continue; }
    if (m.tag === 'SKILL') { const c = touch(a[0]); const op = toggle(a[1]); if (op === 'use') getD(c.name).skillUse = true; else if (op === 'end') getD(c.name).skillEnd = true; else warnings.push(warn('SKILL_OP_INVALID', `${a[0]} 的技能操作非法。`)); continue; }
    if (m.tag === 'GAG') { const c = touch(a[0]); const v = String(a[1]).toLowerCase(); if (v === 'on' || v === 'off') getD(c.name).gag = v; else warnings.push(warn('GAG_OP_INVALID', `${a[0]} 的口球操作只能是on/off。`)); continue; }
    if (m.tag === 'ARTIFACT') { const c = touch(a[0]); const id = a[1], op = toggle(a[2]); if (!(id === 'aphrodisiac' || id === 'womb_tattoo') || !op) { warnings.push(warn('ARTIFACT_INVALID', `${a[0]} 的神器应为 aphrodisiac/womb_tattoo + use/end。`)); continue; } getD(c.name).artifacts.push({ id, op }); }
  }
  const activeNames = new Set(); if (idle || !markers.length) { warnings.push(warn('IDLE', '本轮无活动：不抽随机、不累加、不改变冻结或道具登记。')); }
  else { for (const m of markers) if (m.tag === 'ROUND' || m.tag === 'ACTION' || m.tag === 'WEAK_HIT' || m.tag === 'BUFF' || m.tag === 'BUFF5' || m.tag === 'SKILL' || m.tag === 'GAG' || m.tag === 'ARTIFACT') { if (m.tokens[0] && m.tokens[0] !== 'ALL') activeNames.add(m.tokens[0]); } for (const d of ds.keys()) if (!activeNames.has(d)) activeNames.add(d); s.last_event = activeNames.size ? 'round' : 'idle'; }
  if (s.last_event === 'round') for (const c of s.roster) {
    if (!activeNames.has(c.name)) { c.frozen = true; c.buff5Mode = 'none'; c.last = { event: 'frozen', gain: 0, sequence: [], released: 0, artifactsApplied: [], multiplier: 100 }; continue; }
    c.frozen = false; c.buff5Mode = 'none';
    const d = ds.get(c.name) || { action: null, hit: null, ops: [], skillUse: false, skillEnd: false, gag: null, artifacts: [] };
    // End of previous ahegao pulse and cooldown: a hit last settlement suppresses this settlement's roll.
    const cooldown = c.ahegaoActive === true; c.ahegaoActive = false; c.lastAhegao = false;
    if (d.gag === 'on') c.gagActive = true; if (d.gag === 'off') c.gagActive = false;
    for (const op of d.ops) {
      if (op.op === 'mode') { if (!c.buffs.buff5) c.buffs.buff5 = 2; c.buff5Mode = op.mode; }
      else if (op.op === 'end') delete c.buffs[op.id];
      else if (op.id === 'buff3' && c.buffs.buff6) warnings.push(warn('BUFF3_BLOCKED_BY_BUFF6', `${c.name}：buff6占位，不能同时启用buff3。`));
      else { if (op.id === 'buff6') { delete c.buffs.buff3; warnings.push(warn('BUFF6_DOMINATES_BUFF3', `${c.name}：buff6已顶掉buff3，buff4可共存。`)); } c.buffs[op.id] = op.tier; }
    }
    for (const a of d.artifacts) c.artifacts[a.id] = a.op === 'use';
    const wasHolding = c.skill.active;
    if (!d.skillEnd && d.skillUse) c.skill.active = true;
    let action = d.action || 'normal'; if (!d.action) warnings.push(warn('ACTION_DEFAULT', `${c.name}：动作档缺省按normal。`));
    const calc = computeGain(c, action, d.hit, cfg);
    c.progress += calc.gain;
    let released = 0; seq.length = 0;
    const candidate = c.progress >= cfg.threshold;
    if (candidate) c.progress = 0;
    const continuingHold = !d.skillEnd && d.skillUse;
    const releaseOnEnd = d.skillEnd && (wasHolding || c.skill.stored > 0 || candidate);
    const releaseOnOmission = wasHolding && !d.skillUse && !d.skillEnd;
    const heldForProbability = c.skill.heldRounds;
    if (continuingHold) {
      c.skill.active = true;
      if (candidate) { c.skill.stored++; c.skill.heldRounds++; warnings.push(warn('CLIMAX_STORED', `${c.name}：一次释放候选被寸止储存。`)); }
      c.state = 'calm'; c.lastAhegao = false;
    } else {
      const pending = c.skill.stored + (candidate ? 1 : 0);
      if ((releaseOnEnd || releaseOnOmission) && pending > 0) {
        for (let i = 0; i < pending; i++) { const ev = releaseOne(c, cfg); seq.push(ev); c.battleTriggers[ev]++; }
        released = pending;
        if (releaseOnOmission) warnings.push(warn('SKILL_RELEASED_ON_OMISSION', `${c.name}：本轮未继续声明寸止，回合结束前按序释放 ${pending} 次候选。`));
      } else if (pending > 0) {
        const ev = releaseOne(c, cfg); seq.push(ev); c.battleTriggers[ev]++; released = 1;
      } else c.state = 'calm';
      c.skill = { active: false, stored: 0, heldRounds: 0 };
    }
    // Ahegao: independent per-character deterministic pulse for the next reply.
    if (!cooldown && c.ahegaoCount < cfg.perCharacterAhegaoMax && (c.state === 'squirt' || c.state === 'incontinence')) {
      // Whole-battle cumulative counts; ordinary calm rounds do not reset them.
      const heldBonusRounds = Math.min(5, Math.max(heldForProbability, c.skill.heldRounds));
      let bps = cfg.baseAhegaoBps + cfg.holdBonusBps * heldBonusRounds + cfg.orgasmBonusBps * Math.max(0, c.orgasmCount - 1) + cfg.squirtBonusBps * c.squirtCount;
      bps = Math.min(cfg.maxAhegaoBps, bps);
      const roll = hash32(`${cfg.seed}|ahegao|${c.name}|${s.battle_count}|${s.round}`) % 10000;
      if (roll < bps) { c.ahegaoActive = true; c.lastAhegao = true; c.ahegaoCount++; }
    }
    c.last = { event: 'round', gain: calc.gain, sequence: [...seq], released, artifactsApplied: calc.applied, multiplier: calc.multiplier, buffTerms: calc.terms, weakHit: d.hit || 'none', action, afterTotalRandom: calc.subtotal, beforeArtifacts: calc.subtotal };
  }
  if (battleEnd) {
    s.battle_count++; let earnedTotal = 0;
    for (const c of s.roster) {
      if (c.last.event === 'battle_end') continue;
      const t = c.battleTriggers || { orgasm: 0, squirt: 0, incontinence: 0 };
      const earned = t.orgasm * cfg.rewardOrgasm + t.squirt * cfg.rewardSquirt + t.incontinence * cfg.rewardIncontinence;
      c.s += earned; earnedTotal += earned; c.k = kValue(s.battle_count, cfg); c.state = 'calm'; c.area = 'normal'; c.progress = 0; c.orgasmCount = 0; c.squirtCount = 0; c.battleTriggers = { orgasm: 0, squirt: 0, incontinence: 0 }; c.buffs = {}; c.buff5Mode = 'none'; c.skill = { active: false, stored: 0, heldRounds: 0 }; c.artifacts = { aphrodisiac: false, womb_tattoo: false }; c.gagActive = false; c.ahegaoActive = false; c.lastAhegao = false; c.ahegaoCount = 0; c.frozen = false; c.last = { event: 'battle_end', gain: 0, sequence: [], released: 0, artifactsApplied: [], multiplier: 100, sEarned: earned };
    }
    s.last_event = 'battle_end';
  }
  s.warnings = warnings; return { state: s, result: { event: s.last_event, warnings, activeNames: [...activeNames], round: s.round, battleCount: s.battle_count } };
}
