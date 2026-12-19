import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, settleRound } from '../src/engine.js';
import { cloneJson, makeConfig } from '../src/config.js';
import { fastConfig, runRounds } from './helpers.mjs';

const action = (name, tier = 'normal') => `[ACTION: ${name} | ${tier}]`;
const round = (...names) => `[ROUND: ${names.join(' | ')}]`;
const codes = (settled) => settled.result.warnings.map((entry) => entry.code);
const character = (settled, index = 0) => settled.state.roster[index];

test('missing markers fall back to normal action for the concrete speaker and never throw', () => {
  const config = fastConfig();
  const result = runRounds(['没有标记的普通回复'], config, { speakerName: '阿青' });
  const settled = result.rounds[0];
  const hero = character(settled);
  assert.equal(hero.name, '阿青');
  assert.equal(hero.lastResult.action, 'normal');
  assert.equal(hero.lastResult.actionTier, 2);
  assert.equal(hero.lastResult.artifactApplied, false);
  assert.equal(hero.lastResult.weakHit, 'none');
  assert.equal(hero.buffs.length, 0);
  assert.equal(hero.lastResult.output, 2);
  assert.ok(codes(settled).includes('MISSING_MARKERS_DEFAULT'));
  assert.ok(codes(settled).includes('ACTION_DEFAULT'));

  const empty = settleRound(createInitialState(), { text: '没有名字也没有标记' }, config, 0);
  assert.equal(empty.state.roster.length, 0);
  assert.equal(empty.result.event, 'noop');
  assert.ok(empty.result.warnings.some((entry) => entry.code === 'MISSING_MARKERS_NO_SLOT'));
  assert.equal(empty.state.round, 1);
});

test('illegal or missing directives use defaults, record warnings, and keep explicit invalid values out of state', () => {
  const settled = runRounds([
    `${round('阿青')}\n[ACTION: 阿青 | turbo]\n[BUFF: 阿青 | buff1 | use | 99]\n[WEAK_HIT: Z9]\n[ARTIFACT: 阿青 | explode]\n[SKILL: 阿青 | dance]\n[BUFF5: 阿青 | nowhere]`,
  ], fastConfig()).rounds[0];
  const hero = character(settled);
  assert.equal(hero.lastResult.action, 'normal');
  assert.deepEqual(hero.buffs, [{ id: 'buff1', tier: 2 }]);
  assert.equal(hero.lastResult.weakHit, 'none');
  assert.equal(hero.artifactActive, false);
  assert.equal(hero.skill.active, false);
  assert.equal(hero.buff5Mode, 'none');
  const warningCodes = codes(settled);
  for (const expected of ['ACTION_INVALID', 'ACTION_DEFAULT', 'BUFF_TIER_DEFAULT', 'WEAK_HIT_INVALID', 'ARTIFACT_OP_INVALID', 'SKILL_OP_INVALID', 'BUFF5_MODE_INVALID']) {
    assert.ok(warningCodes.includes(expected), `expected warning ${expected}`);
  }
});

test('P1 and P2 use separate random streams and both output independently in one round', () => {
  const config = fastConfig();
  const settled = runRounds([
    `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'strong')}`,
  ], config).rounds[0];
  const [first, second] = settled.state.roster;
  assert.equal(first.name, '阿青');
  assert.equal(second.name, '小雪');
  assert.notEqual(first.lastResult.actionFactor, second.lastResult.actionFactor);
  assert.notEqual(first.lastResult.totalFactor, second.lastResult.totalFactor);
  assert.equal(first.lastResult.output, 2);
  assert.equal(second.lastResult.output, 2);
  assert.ok(first.lastResult.gain > 0 && second.lastResult.gain > 0);
  assert.notEqual(first.lastResult.gain, second.lastResult.gain);
});

test('unmentioned characters freeze completely and generic mention wakes every existing slot', () => {
  const config = fastConfig();
  const firstTwo = runRounds([
    `${round('阿青', '小雪')}\n[ACTION: normal]`,
  ], config).rounds[0];
  const frozenBefore = cloneJson(firstTwo.state.roster[1]);
  const second = runRounds([
    `${round('阿青')}\n${action('阿青', 'weak')}`,
  ], config, { initialState: firstTwo.state });
  const [active, frozen] = second.state.roster;
  assert.equal(active.frozen, false);
  assert.equal(active.lastResult.gain > 0, true);
  assert.equal(frozen.frozen, true);
  assert.equal(frozen.lastResult.event, 'frozen');
  assert.equal(frozen.lastResult.gain, 0);
  for (const key of ['value', 'state', 'phase', 'area', 'd', 'marks', 'triggers', 'consecutive3', 'buffs', 's', 'k']) {
    assert.deepEqual(frozen[key], frozenBefore[key], `${key} must pause while frozen`);
  }
  assert.deepEqual(frozen.rng, frozenBefore.rng, 'frozen rounds draw no random numbers');

  const all = runRounds([
    `${round('两人')}\n[ACTION: weak]`,
  ], config, { initialState: second.state });
  const [woken, resumed] = all.state.roster;
  assert.equal(woken.frozen, false);
  assert.equal(resumed.frozen, false);
  assert.equal(resumed.lastResult.event, 'round');
  assert.ok(resumed.value > frozenBefore.value);
  assert.ok(resumed.lastResult.gain > 0);
});

test('generic mention never creates a slot in an empty chat', () => {
  for (const generic of ['两人', '二人', '两女', 'ALL']) {
    const settled = runRounds([`${round(generic)}\n[ACTION: weak]`], fastConfig()).rounds[0];
    assert.equal(settled.state.roster.length, 0);
    assert.ok(codes(settled).includes('ROUND_NO_ACTIVE_CHARACTER'));
  }
});

test('third concrete name evicts the oldest slot; surviving P2 shifts to P1 and old state is discarded', () => {
  const config = fastConfig();
  let state = runRounds([
    `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'strong')}\n[BUFF: 小雪 | buff1 | use | 2]\n[ARTIFACT: 小雪 | use]`,
  ], config).state;
  state.roster[0].s = 333;
  const oldP2 = cloneJson(state.roster[1]);
  const shifted = runRounds([
    `${round('阿青', '小雪', '小雨')}\n[ACTION: weak]`,
  ], config, { initialState: state });
  assert.deepEqual(shifted.rounds[0].result.evicted, ['阿青']);
  assert.deepEqual(shifted.state.roster.map((entry) => entry.name), ['小雪', '小雨']);
  const newP1 = shifted.state.roster[0];
  const newP2 = shifted.state.roster[1];
  assert.deepEqual(newP1.buffs, [{ id: 'buff1', tier: 2 }]);
  assert.equal(newP1.artifactActive, true);
  assert.equal(newP1.s, 0);
  assert.ok(newP1.value > oldP2.value, 'the surviving P2 kept its own state instead of the evicted P1 state');
  assert.equal(newP2.s, 0);
  assert.equal(newP2.lastResult.output, 2);
  assert.equal(shifted.state.roster.some((entry) => entry.name === '阿青' && entry.s === 333), false);

  const readded = runRounds([
    `${round('小雨', '阿青')}\n[ACTION: normal]`,
  ], config, { initialState: shifted.state });
  assert.deepEqual(readded.rounds[0].result.evicted, ['小雪']);
  assert.deepEqual(readded.state.roster.map((entry) => entry.name), ['小雨', '阿青']);
  assert.equal(readded.state.roster[1].s, 0);
  assert.equal(readded.state.roster[1].buffs.length, 0);
});

test('buff6 removes buff4, blocks buff4 while present, and contributes only one buff6 term', () => {
  const config = fastConfig();
  const strongHit = `[WEAK_HIT: 阿青 | D4]`;
  const result = runRounds([
    `${round('阿青')}\n[ACTION: normal]\n[BUFF: 阿青 | buff1 | use | 2]\n[BUFF: 阿青 | buff4 | use | 2]\n${strongHit}`,
    `${round('阿青')}\n[ACTION: normal]\n[BUFF: 阿青 | buff6 | use | 3]\n${strongHit}`,
    `${round('阿青')}\n[ACTION: normal]\n[BUFF: 阿青 | buff4 | use | 3]\n${strongHit}`,
    `${round('阿青')}\n[ACTION: normal]\n[BUFF: 阿青 | buff6 | off]\n[BUFF: 阿青 | buff4 | use | 2]\n${strongHit}`,
  ], config);
  const characters = result.rounds.map((entry) => character(entry));
  assert.deepEqual(characters[0].buffs.map((entry) => entry.id), ['buff1', 'buff4']);
  assert.deepEqual(characters[0].lastResult.buffTerms.map((entry) => entry.id), ['buff1', 'buff4']);

  assert.deepEqual(characters[1].buffs.map((entry) => entry.id), ['buff1', 'buff6']);
  assert.deepEqual(characters[1].lastResult.buffTerms.map((entry) => entry.id), ['buff1', 'buff6']);
  assert.equal(characters[1].lastResult.buffTerms.filter((entry) => entry.id === 'buff6').length, 1);
  assert.equal(characters[1].lastResult.buffTerms.find((entry) => entry.id === 'buff6').weakRate, 300);

  assert.deepEqual(characters[2].buffs.map((entry) => entry.id), ['buff1', 'buff6']);
  assert.ok(codes(result.rounds[2]).includes('BUFF4_BLOCKED_BY_BUFF6'));
  assert.equal(characters[2].lastResult.buffTerms.some((entry) => entry.id === 'buff4'), false);

  assert.deepEqual(characters[3].buffs.map((entry) => entry.id), ['buff1', 'buff4']);
  assert.equal(characters[3].lastResult.buffTerms.some((entry) => entry.id === 'buff6'), false);
});

test('buff5 must be declared every active round, persists when unused, and supports body / weak / cancel', () => {
  const config = fastConfig();
  const result = runRounds([
    `${round('阿青')}\n[ACTION: weak]\n[BUFF: 阿青 | buff5 | use | 1]\n[BUFF5: 阿青 | 身体]\n[WEAK_HIT: 阿青 | A1]`,
    `${round('阿青')}\n[ACTION: weak]\n[WEAK_HIT: 阿青 | A1]`,
    `${round('阿青')}\n[ACTION: weak]\n[BUFF5: 阿青 | 弱点]\n[WEAK_HIT: 阿青 | A1]`,
    `${round('阿青')}\n[ACTION: weak]\n[BUFF: 阿青 | buff5 | off]`,
  ], config);
  const characters = result.rounds.map((entry) => character(entry));
  assert.equal(characters[0].buff5Mode, 'body');
  assert.equal(characters[0].lastResult.bodyBonus, 100);
  assert.equal(characters[0].lastResult.buffTerms.length, 1);
  assert.equal(characters[0].lastResult.buffTerms[0].weakRate, 0);
  assert.deepEqual(characters[0].buffs, [{ id: 'buff5', tier: 1 }]);

  assert.deepEqual(characters[1].buffs, [{ id: 'buff5', tier: 1 }], 'persistent membership remains');
  assert.equal(characters[1].buff5Mode, 'none');
  assert.equal(characters[1].lastResult.buffTerms.length, 0);
  assert.equal(characters[1].lastResult.bodyBonus, 0);

  assert.equal(characters[2].buff5Mode, 'weak');
  assert.equal(characters[2].lastResult.buffTerms.length, 1);
  assert.equal(characters[2].lastResult.buffTerms[0].weakRate, 150);
  assert.equal(characters[2].lastResult.bodyBonus, 0);

  assert.equal(characters[3].buffs.length, 0);
  assert.equal(characters[3].lastResult.buffTerms.length, 0);

  const implicit = runRounds([
    `${round('阿青')}\n[ACTION: weak]\n[BUFF5: 阿青 | 身体]`,
  ], config).rounds[0];
  assert.deepEqual(character(implicit).buffs, [{ id: 'buff5', tier: 2 }]);
  assert.ok(codes(implicit).includes('BUFF5_DEFAULT_TIER'));
});

test('ordinary versus weakness-bound buffs follow the binding lookup in an actual round', () => {
  const withBindings = runRounds([
    `${round('阿青')}\n[ACTION: normal]\n[BUFF: 阿青 | buff1 | use | 2]\n[BUFF: 阿青 | buff2 | use | 2]\n[WEAK_HIT: 阿青 | A1]`,
  ], fastConfig()).rounds[0];
  const terms = character(withBindings).lastResult.buffTerms;
  assert.deepEqual(terms.map((term) => ({ id: term.id, weakRate: term.weakRate })), [
    { id: 'buff1', weakRate: 150 },
    { id: 'buff2', weakRate: 0 },
  ]);
});

test('artifact is persistent per character, never stacks, doubles after caps/random, and cancellation wins that round', () => {
  const config = fastConfig();
  const texts = [
    `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'normal')}`,
    `${round('阿青', '小雪')}\n${action('阿青', 'strong')}\n${action('小雪', 'strong')}`,
  ];
  const plain = runRounds(texts, config);
  const artifactRound1 = `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'normal')}\n[ARTIFACT: P1 使用]\n[ARTIFACT: P1 | 使用]`;
  const artifactRound2 = `${round('阿青', '小雪')}\n${action('阿青', 'strong')}\n${action('小雪', 'strong')}`;
  const withArtifact = runRounds([artifactRound1, artifactRound2], config);
  const plain1 = character(plain.rounds[0]);
  const artifact1 = character(withArtifact.rounds[0]);
  assert.equal(artifact1.lastResult.subtotal, plain1.lastResult.subtotal);
  assert.equal(artifact1.lastResult.artifactApplied, true);
  assert.equal(artifact1.lastResult.artifactMultiplier, 200);
  assert.equal(artifact1.lastResult.gain, plain1.lastResult.gain * 2);
  assert.equal(artifact1.artifactActive, true);
  assert.equal(character(withArtifact.rounds[0], 1).lastResult.gain, character(plain.rounds[0], 1).lastResult.gain, 'P2 is unaffected');

  const plain2 = character(plain.rounds[1]);
  const artifact2 = character(withArtifact.rounds[1]);
  assert.equal(artifact2.lastResult.gain, plain2.lastResult.gain * 2, 'still only one doubling on the next round');
  assert.equal(artifact2.lastResult.artifactApplied, true);
  assert.equal(character(withArtifact.rounds[1], 1).artifactActive, false);

  const cancelled = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[ARTIFACT: 阿青 | use]`,
    `${round('阿青')}\n${action('阿青', 'normal')}\n[ARTIFACT: 阿青 | end]`,
  ], config);
  const cancelRound = character(cancelled.rounds[1]);
  const normalReference = character(runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}`,
    `${round('阿青')}\n${action('阿青', 'normal')}`,
  ], config).rounds[1]);
  assert.equal(cancelRound.artifactActive, false);
  assert.equal(cancelRound.lastResult.artifactApplied, false);
  assert.equal(cancelRound.lastResult.artifactMultiplier, 100);
  assert.equal(cancelRound.lastResult.gain, normalReference.lastResult.gain);

  const conflict = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[ARTIFACT: 阿青 | use]\n[ARTIFACT: 阿青 | end]`,
  ], config).rounds[0];
  assert.equal(character(conflict).artifactActive, false);
  assert.equal(character(conflict).lastResult.artifactApplied, false);
  assert.ok(codes(conflict).includes('ARTIFACT_CANCEL_DOMINATES'));
});

test('skill suppresses trigger 2, then suppresses the mark-one trigger 3, keeping output state 1 while storing both', () => {
  const config = fastConfig();
  const first = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[SKILL: 阿青 | use]`,
  ], config).rounds[0];
  const hero = character(first);
  assert.equal(hero.lastResult.output, 1);
  assert.equal(hero.state, 1, 'actual output stays 1');
  assert.equal(hero.phase, 2, 'mechanical phase advanced as if triggered');
  assert.equal(hero.value, 200);
  assert.equal(hero.d, 300);
  assert.equal(hero.marks.m1, 1);
  assert.deepEqual(hero.skill, { active: true, storedN: 1, storedStreak3: 0 });
  assert.equal(hero.lastResult.suppressed, '2');
  assert.deepEqual(hero.lastResult.sequence, []);
  assert.deepEqual(hero.triggers, { 2: 0, 3: 0, 4: 0 });

  const second = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[SKILL: 阿青 | use]`,
  ], config, { initialState: first.state }).rounds[0];
  assert.equal(character(second).lastResult.output, 1, 'trigger 3 is also held while skill use continues');
  assert.equal(character(second).lastResult.suppressed, '3');
  assert.equal(character(second).phase, 3, 'mark one still made the mechanical trigger enter 3');
  assert.equal(character(second).skill.active, true);
  assert.deepEqual(character(second).skill, { active: true, storedN: 2, storedStreak3: 1 });
  assert.deepEqual(character(second).triggers, { 2: 0, 3: 0, 4: 0 });
});

test('skill must be declared each round; omission lapses and discards storage, explicit end also discards', () => {
  const config = fastConfig();
  const stored = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[SKILL: 阿青 | use]`,
  ], config).state;
  const lapsed = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}`,
  ], config, { initialState: stored }).rounds[0];
  assert.ok(codes(lapsed).includes('SKILL_LAPSED'));
  assert.deepEqual(character(lapsed).skill, { active: false, storedN: 0, storedStreak3: 0 });
  assert.equal(character(lapsed).lastResult.output, 3);

  const ended = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[SKILL: 阿青 | end]`,
  ], config, { initialState: stored }).rounds[0];
  assert.ok(codes(ended).includes('SKILL_END_DISCARDS'));
  assert.deepEqual(character(ended).skill, { active: false, storedN: 0, storedStreak3: 0 });

  const conflict = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n[SKILL: 阿青 | use]\n[SKILL: 阿青 | end]`,
  ], config, { initialState: stored }).rounds[0];
  assert.ok(codes(conflict).includes('SKILL_END_DOMINATES'));
  assert.equal(character(conflict).skill.active, false);
});

test('skill release emits n twos, n threes, then 4 and credits all released triggers for battle-end proficiency', () => {
  const config = fastConfig();
  const built = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}`,
    `${round('阿青')}\n${action('阿青', 'strong')}`,
  ], config);
  assert.equal(built.state.roster[0].lastResult.output, 3);
  assert.equal(built.state.roster[0].phase, 3);
  const stored = runRounds([
    `${round('阿青')}\n${action('阿青', 'strong')}\n[SKILL: 阿青 | use]`,
    `${round('阿青')}\n${action('阿青', 'strong')}\n[SKILL: 阿青 | use]`,
  ], config, { initialState: built.state });
  const firstStore = character(stored.rounds[0]);
  assert.equal(firstStore.lastResult.output, 1);
  assert.equal(firstStore.lastResult.suppressed, '3');
  assert.deepEqual(firstStore.skill, { active: true, storedN: 1, storedStreak3: 1 });
  assert.deepEqual(firstStore.triggers, { 2: 1, 3: 1, 4: 0 }, 'the earlier real triggers remain; the suppressed one is not credited yet');

  const release = character(stored.rounds[1]);
  assert.equal(release.lastResult.output, 4);
  assert.equal(release.state, 4);
  assert.deepEqual(release.lastResult.sequence, [2, 2, 3, 3, 4], 'n=2 gives two 2s, two 3s, then 4');
  assert.equal(release.lastResult.releasedN, 2);
  assert.equal(release.lastResult.suppressed, 'none');
  assert.deepEqual(release.skill, { active: false, storedN: 0, storedStreak3: 0 });
  assert.equal(release.d, 300, 'release does not advance retention a second time');
  assert.deepEqual(release.triggers, { 2: 3, 3: 3, 4: 1 });
  assert.equal(release.s, 0, 'pending contribution is settled at BATTLE_END, not immediately');

  const ended = runRounds(['[BATTLE_END]'], config, { initialState: stored.state, battleCount: 0 }).rounds[0];
  const settledHero = character(ended);
  assert.equal(settledHero.s, 3 * config.values.sReward2 + 3 * config.values.sReward3 + 1 * config.values.sReward4);
  assert.deepEqual(settledHero.triggers, { 2: 0, 3: 0, 4: 0 });
  assert.equal(settledHero.lastResult.sEarned, settledHero.s);
});

test('interruption of a stored-3 streak resets the stored consecutive count and can start over', () => {
  const config = fastConfig();
  const built = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}`,
    `${round('阿青')}\n${action('阿青', 'strong')}`,
    `${round('阿青')}\n${action('阿青', 'strong')}\n[SKILL: 阿青 | use]`,
  ], config);
  assert.deepEqual(character(built.rounds[2]).skill, { active: true, storedN: 1, storedStreak3: 1 });
  const afterWeak = runRounds([
    `${round('阿青')}\n${action('阿青', 'weak')}\n[SKILL: 阿青 | use]`,
  ], config, { initialState: built.state }).rounds[0];
  const hero = character(afterWeak);
  assert.equal(hero.lastResult.output, 1);
  assert.equal(hero.lastResult.suppressed, '2');
  assert.deepEqual(hero.skill, { active: true, storedN: 2, storedStreak3: 0 });
});

test('BATTLE_END settles every character, including frozen ones, and resets only runtime state', () => {
  const config = fastConfig({ kStart: 50, kStep: 50, kCap: 100 });
  const played = runRounds([
    `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'strong')}\n[BUFF: 阿青 | buff6 | use | 3]\n[BUFF: 小雪 | buff1 | use | 2]\n[ARTIFACT: 阿青 | use]\n[ARTIFACT: 小雪 | use]`,
    `${round('阿青')}\n${action('阿青', 'strong')}\n[SKILL: 阿青 | use]`,
  ], config);
  assert.equal(played.battleCount, 0);
  assert.equal(character(played.rounds[1], 1).frozen, true);
  assert.equal(character(played.rounds[1], 1).artifactActive, true);
  const before = cloneJson(played.state);
  const end = runRounds(['[BATTLE_END]'], config, { initialState: played.state, battleCount: played.battleCount });
  assert.equal(end.battleCount, 1);
  assert.equal(end.rounds[0].result.event, 'battle_end');
  assert.equal(end.rounds[0].result.fallback, false);
  assert.deepEqual(end.rounds[0].result.warnings, []);
  assert.equal(codes(end.rounds[0]).includes('MISSING_MARKERS_DEFAULT'), false);
  assert.equal(end.state.round, 3);

  const expectedS = [before.roster[0].triggers[2] * 100 + before.roster[0].triggers[3] * 300, before.roster[1].triggers[2] * 100];
  assert.ok(expectedS[0] > 0 && expectedS[1] > 0);
  for (let index = 0; index < 2; index += 1) {
    const hero = end.state.roster[index];
    const old = before.roster[index];
    assert.equal(hero.name, old.name);
    assert.equal(hero.s, expectedS[index]);
    assert.equal(hero.k, 100, 'second battle k rises to 100');
    assert.equal(hero.lastResult.sEarned, expectedS[index]);
    assert.equal(hero.lastResult.event, 'battle_end');
    assert.equal(hero.area, 'A');
    assert.equal(hero.state, 1);
    assert.equal(hero.phase, 1);
    assert.equal(hero.value, 0);
    assert.equal(hero.d, 200);
    assert.deepEqual(hero.marks, { m1: 0, m2: 0, m3: 0 });
    assert.equal(hero.consecutive3, 0);
    assert.deepEqual(hero.triggers, { 2: 0, 3: 0, 4: 0 });
    assert.deepEqual(hero.buffs, []);
    assert.deepEqual(hero.skill, { active: false, storedN: 0, storedStreak3: 0 });
    assert.equal(hero.artifactActive, false);
    assert.equal(hero.frozen, false);
    assert.equal(hero.rng, null);
  }

  const nextBattle = runRounds([
    `${round('阿青', '小雪', '小雨')}\n${action('小雪', 'weak')}\n${action('小雨', 'normal')}`,
  ], config, { initialState: end.state, battleCount: end.battleCount });
  const [veteran, newcomer] = nextBattle.state.roster;
  assert.equal(nextBattle.battleCount, 1, 'normal rounds do not increment the battle counter');
  assert.deepEqual(nextBattle.rounds[0].result.evicted, ['阿青']);
  assert.equal(veteran.name, '小雪', 'the surviving P2 shifts to P1 with its inherited s');
  assert.equal(veteran.s, expectedS[1], 's is inherited');
  assert.equal(veteran.k, 100);
  assert.equal(newcomer.name, '小雨');
  assert.equal(newcomer.s, 0);
  assert.equal(newcomer.k, 100);
  assert.equal(veteran.rng === null, false);
  assert.equal(veteran.lastResult.artifactApplied, false);
  assert.equal(veteran.lastResult.event, 'round');
});

test('BATTLE_END in the same message settles that one turn first, then resets, with global count incrementing once', () => {
  const config = fastConfig();
  const settled = runRounds([
    `${round('阿青')}\n${action('阿青', 'normal')}\n${action('阿青', 'strong')}\n[BATTLE_END]\n[BATTLE_END]`,
  ], config).rounds[0];
  assert.equal(settled.battleCount, 1);
  assert.equal(character(settled).s, 100, 'a fresh state enters 2 once in its only turn; repeated directive lines do not create extra turns');
  assert.equal(character(settled).lastResult.event, 'battle_end');
  assert.deepEqual(character(settled).triggers, { 2: 0, 3: 0, 4: 0 });
});

test('identical inputs are deterministic and settleRound never mutates its input state', () => {
  const config = fastConfig();
  const texts = [
    `${round('阿青', '小雪')}\n${action('阿青', 'normal')}\n${action('小雪', 'strong')}\n[BUFF: 小雪 | buff1 | use | 2]\n[WEAK_HIT: 小雪 | A1]`,
    `${round('阿青', '小雪')}\n${action('阿青', 'strong')}\n${action('小雪', 'strong')}\n[ARTIFACT: 阿青 | use]`,
  ];
  const first = runRounds(texts, config);
  const second = runRounds(texts, config);
  assert.deepEqual(first.state, second.state);
  assert.deepEqual(first.rounds.map((entry) => entry.result), second.rounds.map((entry) => entry.result));

  const initial = cloneJson(first.rounds[0].state);
  const snapshot = cloneJson(initial);
  settleRound(initial, { text: texts[1] }, config, 0);
  assert.deepEqual(initial, snapshot);
});

test('changing the fixed seed changes future factors but the same config remains reproducible', () => {
  const a = makeConfig({ seed: 'seed-a', values: { thresholdT: 1, kStart: 0, kStep: 0, kCap: 0 } });
  const b = makeConfig({ seed: 'seed-b', values: { thresholdT: 1, kStart: 0, kStep: 0, kCap: 0 } });
  const text = `${round('阿青')}\n${action('阿青', 'normal')}`;
  const first = character(runRounds([text], a).rounds[0]);
  const repeat = character(runRounds([text], a).rounds[0]);
  const other = character(runRounds([text], b).rounds[0]);
  assert.deepEqual(first.lastResult, repeat.lastResult);
  assert.notEqual(first.lastResult.actionFactor, other.lastResult.actionFactor);
});
