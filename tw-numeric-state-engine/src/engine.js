import { BUFF_IDS, WEAK_IDS } from './constants.js';
import { cloneJson, getValues } from './config.js';
import { computeGain, normalizeAppliedBuffs } from './calc.js';
import {
  extractMarkers,
  isBuffIdToken,
  isGenericMention,
  isReservedSlotLike,
  isSlotAlias,
  parseActionTier,
  parseBuff5Mode,
  parseBuffId,
  parseBuffOp,
  parseToggle,
  parseWeakId,
} from './markers.js';
import { createRngState, drawFactor } from './prng.js';
import { emptyLastResult } from './result.js';

const BUFF_SET = new Set(BUFF_IDS);
const WEAK_SET = new Set(WEAK_IDS);

export function warning(code, message) {
  return { code, message };
}

export function calculateK(battleCount, config) {
  const values = getValues(config);
  const raw = values.kStart + values.kStep * Math.max(0, battleCount);
  return Math.min(values.kCap, raw);
}

function emptySkill() {
  return { active: false, storedN: 0, storedStreak3: 0 };
}

export function createCharacter(name, options = {}) {
  const { config, battleCount = 0, epoch = 1, round = 0 } = options;
  return {
    name,
    s: 0,
    k: calculateK(battleCount, config),
    area: 'A',
    state: 1,
    phase: 1,
    value: 0,
    d: getValues(config).retentionStart,
    marks: { m1: 0, m2: 0, m3: 0 },
    consecutive3: 0,
    pending4: false,
    triggers: { 2: 0, 3: 0, 4: 0 },
    buffs: [],
    buff5Mode: 'none',
    skill: emptySkill(),
    artifactActive: false,
    frozen: false,
    rng: createRngState(config, name, battleCount, epoch, round),
    lastResult: emptyLastResult('init', { output: 1, phase: 1 }),
  };
}

export function createInitialState() {
  return {
    schemaVersion: 1,
    round: 0,
    nextRngEpoch: 1,
    roster: [],
    lastWarnings: [],
    settledKeys: [],
  };
}

function emptyDirective() {
  return {
    actionTier: null,
    buffOps: [],
    weakHit: null,
    skillUse: false,
    skillEnd: false,
    artifactUse: false,
    artifactEnd: false,
  };
}

function applyBuffArguments(directive, args, warnings, targetName) {
  if (args.length === 0) {
    warnings.push(warning('BUFF_ID_INVALID', `${targetName} 的 BUFF 标记缺少 buff 编号，本轮忽略。`));
    return;
  }
  const id = parseBuffId(args[0]);
  if (!id || !BUFF_SET.has(id)) {
    warnings.push(warning('BUFF_ID_INVALID', `${targetName} 的 buff 编号“${args[0]}”非法，本轮忽略。`));
    return;
  }
  if (args.length < 2) {
    warnings.push(warning('BUFF_OP_INVALID', `${targetName} 的 ${id} 缺少 使用/结束 指令，本轮忽略。`));
    return;
  }
  const op = parseBuffOp(args.slice(1));
  if (!op.op) {
    warnings.push(warning('BUFF_OP_INVALID', `${targetName} 的 ${id} 操作“${args[1]}”非法，本轮忽略。`));
    return;
  }
  if (op.op === 'off') {
    directive.buffOps.push({ type: 'off', id });
    return;
  }
  if (op.missingTier) {
    warnings.push(warning('BUFF_TIER_DEFAULT', `${targetName} 的 ${id} 未写档位，按二档处理。`));
  } else if (op.invalidTier) {
    warnings.push(warning('BUFF_TIER_DEFAULT', `${targetName} 的 ${id} 档位非法，按二档处理。`));
  }
  let mode = null;
  if (id === 'buff5' && args[2] !== undefined) {
    mode = parseBuff5Mode(args[2]);
    if (!mode) warnings.push(warning('BUFF5_MODE_INVALID', `${targetName} 的 buff5 目标“${args[2]}”非法，本次未启用效果。`));
  }
  directive.buffOps.push({ type: 'on', id, tier: op.tier, mode });
}

/**
 * Plan mentions, FIFO roster changes, and directives without touching stored state.
 * The returned roster references existing character objects or newly created ones.
 */
function planTurn(state, input, markers, config, battleCount) {
  const warnings = [];
  const roster = state.roster.slice();
  const directives = new Map();
  const mentions = new Set();
  const evicted = [];
  let allExisting = false;
  let globalWeak = null;
  let battleEnd = false;
  let fallback = false;

  const getDirective = (character) => {
    if (!directives.has(character)) directives.set(character, emptyDirective());
    return directives.get(character);
  };
  const addCharacter = (name) => {
    let character = roster.find((entry) => entry.name === name);
    if (character) return character;
    if (roster.length >= 2) {
      const removed = roster.shift();
      evicted.push(removed.name);
    }
    character = createCharacter(name, {
      config,
      battleCount,
      epoch: state.nextRngEpoch,
      round: state.round,
    });
    state.nextRngEpoch += 1;
    roster.push(character);
    return character;
  };
  const mention = (character) => {
    mentions.add(character);
    getDirective(character);
    return character;
  };
  const resolveAlias = (token) => {
    if (!isSlotAlias(token)) return null;
    const index = Number(String(token).slice(-1)) - 1;
    return roster[index] || null;
  };
  const resolveTarget = (token) => {
    const alias = resolveAlias(token);
    if (alias) return mention(alias);
    if (isSlotAlias(token)) {
      warnings.push(warning('TARGET_MISSING', `槽位 ${token} 尚未占用，相关标记已忽略。`));
      return null;
    }
    if (isReservedSlotLike(token)) {
      warnings.push(warning('TARGET_INVALID', `固定槽位只有 P1/P2，“${token}”不是合法目标。`));
      return null;
    }
    return mention(addCharacter(token));
  };
  const allExistingTargets = () => {
    if (roster.length === 0) return [];
    allExisting = true;
    return roster.map((character) => mention(character));
  };
  const currentBroadcastTargets = () => {
    if (mentions.size > 0) return [...mentions].filter((character) => roster.includes(character));
    return allExistingTargets();
  };

  const applyAction = (target, token) => {
    const tier = parseActionTier(token);
    if (tier === null) {
      warnings.push(warning('ACTION_INVALID', `${target.name} 的动作档“${token ?? ''}”非法，按普通档处理。`));
      return;
    }
    getDirective(target).actionTier = tier;
  };

  for (const marker of markers) {
    const { tag, tokens } = marker;
    if (tag === 'BATTLE_END') {
      battleEnd = true;
      continue;
    }

    if (tag === 'ROUND') {
      if (tokens.length === 0) {
        warnings.push(warning('ROUND_EMPTY', 'ROUND 标记没有列出角色；本轮只处理已有标记。'));
        continue;
      }
      for (const token of tokens) {
        if (isGenericMention(token)) {
          allExisting = true;
          for (const character of roster) mention(character);
          continue;
        }
        const alias = resolveAlias(token);
        if (alias) {
          mention(alias);
        } else if (isSlotAlias(token)) {
          warnings.push(warning('TARGET_MISSING', `槽位 ${token} 尚未占用，相关提及已忽略。`));
        } else if (isReservedSlotLike(token)) {
          warnings.push(warning('TARGET_INVALID', `固定槽位只有 P1/P2，“${token}”不是合法字符名。`));
        } else {
          mention(addCharacter(token));
        }
      }
      continue;
    }

    if (tag === 'ACTION') {
      if (tokens.length === 0) {
        warnings.push(warning('ACTION_INVALID', 'ACTION 标记为空，无法指定动作。'));
        continue;
      }
      if (parseActionTier(tokens[0]) !== null) {
        const targets = currentBroadcastTargets();
        if (targets.length === 0) warnings.push(warning('ACTION_TARGET_MISSING', '无目标的 ACTION 标记没有可作用的已登记角色。'));
        for (const target of targets) applyAction(target, tokens[0]);
        continue;
      }
      if (tokens[0] === 'ALL' || isGenericMention(tokens[0])) {
        const targets = allExistingTargets();
        if (targets.length === 0) warnings.push(warning('ACTION_TARGET_MISSING', 'ALL 动作没有可作用的已登记角色。'));
        for (const target of targets) applyAction(target, tokens[1]);
        continue;
      }
      const target = resolveTarget(tokens[0]);
      if (target) applyAction(target, tokens[1]);
      continue;
    }

    if (tag === 'BUFF') {
      if (tokens.length === 0) {
        warnings.push(warning('BUFF_ID_INVALID', 'BUFF 标记为空，已忽略。'));
        continue;
      }
      if (isBuffIdToken(tokens[0])) {
        const targets = currentBroadcastTargets();
        if (targets.length === 0) warnings.push(warning('BUFF_TARGET_MISSING', '无目标的 BUFF 标记没有可作用的已登记角色。'));
        for (const target of targets) applyBuffArguments(getDirective(target), tokens, warnings, target.name);
        continue;
      }
      const target = resolveTarget(tokens[0]);
      if (target) applyBuffArguments(getDirective(target), tokens.slice(1), warnings, target.name);
      continue;
    }

    if (tag === 'BUFF5') {
      if (tokens.length === 0) {
        warnings.push(warning('BUFF5_MODE_INVALID', 'BUFF5 标记为空，本次未启用效果。'));
        continue;
      }
      const firstMode = parseBuff5Mode(tokens[0]);
      if (firstMode) {
        const targets = currentBroadcastTargets();
        if (targets.length === 0) warnings.push(warning('BUFF_TARGET_MISSING', '无目标的 BUFF5 标记没有可作用的已登记角色。'));
        for (const target of targets) getDirective(target).buffOps.push({ type: 'buff5Mode', mode: firstMode });
        continue;
      }
      const target = resolveTarget(tokens[0]);
      if (!target) continue;
      const mode = parseBuff5Mode(tokens[1]);
      if (!mode) {
        warnings.push(warning('BUFF5_MODE_INVALID', `${target.name} 的 buff5 目标“${tokens[1] ?? ''}”非法，本次未启用效果。`));
        continue;
      }
      getDirective(target).buffOps.push({ type: 'buff5Mode', mode });
      continue;
    }

    if (tag === 'WEAK_HIT') {
      if (tokens.length === 0) {
        warnings.push(warning('WEAK_HIT_INVALID', 'WEAK_HIT 标记为空，本轮不计算弱点加成。'));
        continue;
      }
      const firstWeak = parseWeakId(tokens[0]);
      if (firstWeak) {
        globalWeak = firstWeak;
        for (const character of roster) mention(character);
        continue;
      }
      if (tokens.length >= 2) {
        const weak = parseWeakId(tokens[1]);
        const target = resolveTarget(tokens[0]);
        if (!weak) {
          warnings.push(warning('WEAK_HIT_INVALID', `${target ? target.name : tokens[0]} 的弱点“${tokens[1]}”非法，本轮不计算弱点加成。`));
        } else if (target) {
          getDirective(target).weakHit = weak;
        }
        continue;
      }
      warnings.push(warning('WEAK_HIT_INVALID', `弱点“${tokens[0]}”非法，本轮不计算弱点加成。`));
      continue;
    }

    if (tag === 'SKILL' || tag === 'ARTIFACT') {
      const label = tag === 'SKILL' ? 'SKILL' : 'ARTIFACT';
      let targets = [];
      let operationToken;
      const firstToggle = parseToggle(tokens[0]);
      if (firstToggle) {
        targets = currentBroadcastTargets();
        operationToken = tokens[0];
        if (targets.length === 0) warnings.push(warning(`${label}_TARGET_MISSING`, `无目标的 ${label} 标记没有可作用的已登记角色。`));
      } else if (tokens.length > 0) {
        const target = resolveTarget(tokens[0]);
        if (target) targets = [target];
        operationToken = tokens[1];
      }
      if (targets.length === 0) continue;
      const operation = parseToggle(operationToken);
      if (!operation) {
        warnings.push(warning(`${label}_OP_INVALID`, `${targets.map((c) => c.name).join('、')} 的 ${label} 操作“${operationToken ?? ''}”非法，已忽略。`));
        continue;
      }
      for (const target of targets) {
        const directive = getDirective(target);
        if (tag === 'SKILL') {
          if (operation === 'use') directive.skillUse = true;
          else directive.skillEnd = true;
        } else {
          if (operation === 'use') directive.artifactUse = true;
          else directive.artifactEnd = true;
        }
      }
    }
  }

  const hasExplicit = markers.length > 0;
  if (!hasExplicit) {
    fallback = true;
    const speaker = typeof input.speakerName === 'string' ? input.speakerName.trim() : '';
    const speakerUsable = Boolean(speaker) && !isGenericMention(speaker) && !isReservedSlotLike(speaker);
    let targets = [];
    if (speakerUsable) {
      targets = [mention(addCharacter(speaker))];
    } else if (roster.length > 0) {
      targets = roster.filter((character) => !character.frozen);
    }
    if (targets.length === 0) {
      warnings.push(warning('MISSING_MARKERS_NO_SLOT', '本轮没有可解析的标记，也没有可登记的具体角色名；未建立槽位。'));
    } else {
      warnings.push(warning('MISSING_MARKERS_DEFAULT', '本轮没有结构化标记，已有角色按普通档、无加成兜底结算。'));
      for (const target of targets) mention(target);
      for (const target of targets) {
        warnings.push(warning('ACTION_DEFAULT', `${target.name} 未提供合法动作档，按普通档处理。`));
      }
    }
  }

  let active = roster.filter((character) => mentions.has(character) || allExisting);
  if (globalWeak) {
    if (active.length === 0 && roster.length > 0) {
      allExisting = true;
      active = roster.map((character) => mention(character));
    }
    for (const character of active) {
      const directive = getDirective(character);
      if (directive.weakHit === null) directive.weakHit = globalWeak;
    }
  }

  if (hasExplicit) {
    active = roster.filter((character) => mentions.has(character) || allExisting);
    for (const character of active) {
      const directive = getDirective(character);
      if (directive.actionTier === null) {
        warnings.push(warning('ACTION_DEFAULT', `${character.name} 未提供合法动作档，按普通档处理。`));
      }
    }
    if (active.length === 0 && !battleEnd) {
      warnings.push(warning('ROUND_NO_ACTIVE_CHARACTER', '本轮没有活动角色；只递增结算轮次。'));
    }
  }

  return { roster, directives, active: new Set(active), evicted, battleEnd, fallback, hasExplicit, warnings };
}

function applyBuffDirectives(character, ops, warnings) {
  for (const op of ops) {
    if (op.type === 'off') {
      character.buffs = character.buffs.filter((entry) => entry.id !== op.id);
      if (op.id === 'buff5') character.buff5Mode = 'none';
      continue;
    }
    if (op.type === 'buff5Mode') {
      if (!character.buffs.some((entry) => entry.id === 'buff5')) {
        character.buffs.push({ id: 'buff5', tier: 2 });
        warnings.push(warning('BUFF5_DEFAULT_TIER', `${character.name} 使用 buff5 前未登记档位，按二档处理。`));
      }
      character.buff5Mode = op.mode;
      continue;
    }
    if (op.type !== 'on') continue;
    if (op.id === 'buff4' && character.buffs.some((entry) => entry.id === 'buff6')) {
      warnings.push(warning('BUFF4_BLOCKED_BY_BUFF6', `${character.name} 的 buff4 被已生效的 buff6 顶掉，本轮只保留 buff6。`));
      continue;
    }
    if (op.id === 'buff6') {
      character.buffs = character.buffs.filter((entry) => entry.id !== 'buff4');
    }
    const existing = character.buffs.find((entry) => entry.id === op.id);
    if (existing) existing.tier = op.tier;
    else character.buffs.push({ id: op.id, tier: op.tier });
    if (op.id === 'buff5' && op.mode) character.buff5Mode = op.mode;
  }
  character.buffs.sort((a, b) => BUFF_IDS.indexOf(a.id) - BUFF_IDS.indexOf(b.id));
}

function advanceMachine(character, calc, config, skillUsing, warnings) {
  const values = getValues(config);
  const prevPhase = character.phase;
  const strong = calc.intensity === 3;
  let output = 1;
  let sequence = [];
  let suppressed = 'none';
  let releasedN = 0;

  const enter3 = () => {
    character.phase = 3;
    character.area = 'B';
    character.value = Math.max(character.value, values.bMin);
    character.marks.m1 = 0;
    character.marks.m2 = 0;
    character.consecutive3 = prevPhase === 3 ? character.consecutive3 + 1 : 1;
    if (character.consecutive3 >= values.consecutive3N && character.marks.m3 >= values.markThreshold4) {
      character.pending4 = true;
    }
    character.triggers[3] += 1;
    output = 3;
    sequence = [3];
  };
  const enter2 = (preserveB = false) => {
    character.phase = 2;
    character.area = preserveB ? 'B' : 'A';
    character.value = preserveB ? Math.max(character.d, values.bMin) : character.d;
    character.d = Math.min(values.retentionCap, character.d + values.retentionStep);
    character.marks.m1 += 1;
    character.pending4 = false;
    character.consecutive3 = 0;
    character.triggers[2] += 1;
    output = 2;
    sequence = [2];
  };

  if (character.pending4) {
    character.pending4 = false;
    character.state = 4;
    character.phase = 4;
    character.area = 'B';
    character.value = Math.max(character.value, values.bMin);
    character.marks = { m1: 0, m2: 0, m3: 0 };
    character.consecutive3 = 0;
    character.triggers[4] += 1;
    output = 4;
    sequence = [4];
  } else {
    if (prevPhase === 2 && strong) character.marks.m2 += 1;
    if (prevPhase === 3 && strong) character.marks.m3 += 1;
    if (!strong) character.consecutive3 = 0;

    const directAfter2 = prevPhase === 2 && strong
      && (character.marks.m1 >= values.markThreshold3 || character.marks.m2 >= values.markThreshold3);
    const directAfter3 = prevPhase === 3 && strong
      && (character.marks.m3 >= values.markThreshold4 || character.marks.m2 >= values.markThreshold4);
    const fallbackAfter3 = prevPhase === 3 && !strong;

    if (directAfter2 || directAfter3) {
      enter3();
    } else if (fallbackAfter3) {
      // A weak/normal interruption of an active-3 chain falls back to a real 2
      // while retaining the B area and its minimum value.
      enter2(true);
    } else if (character.value >= values.thresholdT) {
      if (character.marks.m1 >= values.markThreshold3 || character.marks.m2 >= values.markThreshold3) enter3();
      else enter2();
    } else {
      character.state = 1;
      character.phase = 1;
      character.consecutive3 = 0;
      output = 1;
      sequence = [1];
    }
  }

  character.state = output;

  if (skillUsing && output === 2) {
    // The trigger happened mechanically, but its output and contribution are stored.
    character.triggers[2] -= 1;
    character.state = 1;
    character.phase = 2;
    character.consecutive3 = 0;
    character.pending4 = false;
    character.skill.storedN += 1;
    character.skill.storedStreak3 = 0;
    suppressed = '2';
    output = 1;
    sequence = [];
  } else if (skillUsing && output === 3) {
    character.triggers[3] -= 1;
    character.pending4 = false;
    character.consecutive3 = 0;
    character.skill.storedN += 1;
    character.skill.storedStreak3 += 1;
    if (character.skill.storedStreak3 >= values.consecutive3N) {
      const n = character.skill.storedN;
      character.state = 4;
      character.phase = 4;
      character.area = 'B';
      character.value = Math.max(character.value, values.bMin);
      character.marks = { m1: 0, m2: 0, m3: 0 };
      character.pending4 = false;
      character.consecutive3 = 0;
      character.triggers[2] += n;
      character.triggers[3] += n;
      character.triggers[4] += 1;
      character.skill.active = false;
      character.skill.storedN = 0;
      character.skill.storedStreak3 = 0;
      releasedN = n;
      suppressed = 'none';
      output = 4;
      sequence = [];
      for (let index = 0; index < n; index += 1) sequence.push(2);
      for (let index = 0; index < n; index += 1) sequence.push(3);
      sequence.push(4);
    } else {
      character.state = 1;
      character.phase = 3;
      suppressed = '3';
      output = 1;
      sequence = [];
    }
  }

  return { output, sequence, suppressed, releasedN };
}

function processActiveCharacter(character, directive, context) {
  const { state, config, battleCount, round, warnings } = context;
  const values = getValues(config);

  character.frozen = false;
  character.buff5Mode = 'none';
  applyBuffDirectives(character, directive.buffOps, warnings);

  let skillUsing = false;
  if (directive.skillEnd) {
    if (directive.skillUse) warnings.push(warning('SKILL_END_DOMINATES', `${character.name} 同时写了技能使用和结束，结束优先。`));
    if (character.skill.storedN > 0) warnings.push(warning('SKILL_END_DISCARDS', `${character.name} 在未释放时结束技能，储存的 ${character.skill.storedN} 次触发已丢弃。`));
    character.skill = emptySkill();
  } else if (directive.skillUse) {
    character.skill.active = true;
    skillUsing = true;
  } else if (character.skill.active) {
    warnings.push(warning('SKILL_LAPSED', `${character.name} 的技能处于开启状态但本轮未声明使用，技能中断，未释放的储存已丢弃。`));
    character.skill = emptySkill();
  }

  if (directive.artifactEnd) {
    if (directive.artifactUse) warnings.push(warning('ARTIFACT_CANCEL_DOMINATES', `${character.name} 同时写了神器使用和结束，取消优先，当轮不生效。`));
    character.artifactActive = false;
  } else if (directive.artifactUse) {
    character.artifactActive = true;
  }

  if (!character.rng || character.rng.seedUsed !== config.seed) {
    character.rng = createRngState(config, character.name, battleCount, state.nextRngEpoch, round);
    state.nextRngEpoch += 1;
  }

  const actionTier = directive.actionTier === null ? 2 : directive.actionTier;
  const weakHit = directive.weakHit && WEAK_SET.has(directive.weakHit) ? directive.weakHit : 'none';
  const applied = normalizeAppliedBuffs(character.buffs, character.buff5Mode);
  const actionFactor = drawFactor(character.rng, 'scale', values.scaleRandomMin, values.scaleRandomMax, values.randomGap);
  const buffFactors = applied.map(() => drawFactor(character.rng, 'scale', values.scaleRandomMin, values.scaleRandomMax, values.randomGap).value);
  const totalFactor = drawFactor(character.rng, 'total', values.totalRandomMin, values.totalRandomMax, values.randomGap);

  const calc = computeGain({
    config,
    actionTier,
    s: character.s,
    k: character.k,
    buffs: character.buffs,
    weakHit,
    buff5Mode: character.buff5Mode,
    artifactApplied: Boolean(character.artifactActive),
    actionFactor: actionFactor.value,
    buffFactors,
    totalFactor: totalFactor.value,
  });
  character.value += calc.gain;

  const machine = advanceMachine(character, calc, config, skillUsing, warnings);
  character.lastResult = {
    ...calc,
    event: 'round',
    output: machine.output,
    phase: character.phase,
    sequence: machine.sequence,
    suppressed: machine.suppressed,
    releasedN: machine.releasedN,
    sEarned: 0,
  };
  return {
    actionFactorAttempts: actionFactor.attempts,
    totalFactorAttempts: totalFactor.attempts,
  };
}

function resetForNewBattle(character, config, battleCount, round, sEarned) {
  character.s += sEarned;
  character.k = calculateK(battleCount, config);
  character.area = 'A';
  character.state = 1;
  character.phase = 1;
  character.value = 0;
  character.d = getValues(config).retentionStart;
  character.marks = { m1: 0, m2: 0, m3: 0 };
  character.consecutive3 = 0;
  character.pending4 = false;
  character.triggers = { 2: 0, 3: 0, 4: 0 };
  character.buffs = [];
  character.buff5Mode = 'none';
  character.skill = emptySkill();
  character.artifactActive = false;
  character.frozen = false;
  character.rng = null;
  character.lastResult = emptyLastResult('battle_end', { output: 1, phase: 1, sEarned });
}

/**
 * Settle one assistant turn. Pure with respect to its inputs: returns a new state
 * and the global battle counter. No host APIs, timers, or logging live here.
 */
export function settleRound(stateInput, input, config, globalBattleCount = 0) {
  const state = cloneJson(stateInput);
  state.round += 1;
  const markers = extractMarkers(input?.text ?? '');
  const plan = planTurn(state, input ?? {}, markers, config, globalBattleCount);
  const warnings = plan.warnings;
  let battleCount = globalBattleCount;
  let event = 'noop';
  state.roster = plan.roster;

  if (plan.active.size > 0) {
    event = 'round';
    for (const character of state.roster) {
      if (!plan.active.has(character)) {
        character.frozen = true;
        character.buff5Mode = 'none';
        character.lastResult = emptyLastResult('frozen', {
          output: character.state,
          phase: character.phase,
          artifactMultiplier: 100,
        });
        continue;
      }
      const directive = plan.directives.get(character) || emptyDirective();
      processActiveCharacter(character, directive, {
        state,
        config,
        battleCount,
        round: state.round,
        warnings,
      });
    }
  }

  let battleEnded = false;
  if (plan.battleEnd) {
    battleCount += 1;
    battleEnded = true;
    for (const character of state.roster) {
      const earned = character.triggers[2] * getValues(config).sReward2
        + character.triggers[3] * getValues(config).sReward3
        + character.triggers[4] * getValues(config).sReward4;
      resetForNewBattle(character, config, battleCount, state.round, earned);
    }
    event = 'battle_end';
  } else if (event !== 'round') {
    event = 'noop';
  }

  state.lastWarnings = warnings;
  state.lastEvent = event;
  return {
    state,
    battleCount,
    result: {
      event,
      round: state.round,
      battleCount,
      warnings,
      evicted: plan.evicted,
      fallback: plan.fallback,
      activeNames: [...plan.active].map((character) => character.name),
      battleEnded,
    },
  };
}

export { BUFF_SET };
