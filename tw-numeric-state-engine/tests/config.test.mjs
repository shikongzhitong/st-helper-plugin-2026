import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VALUES,
  NAMES,
  NAME_FIELDS,
  VALUE_FIELDS,
} from '../src/constants.js';
import {
  cloneJson,
  formatFieldValue,
  formatFixed,
  makeConfig,
  makeDefaultConfig,
  normalizeConfig,
  normalizeNamespace,
  parseDecimalToFixed,
  parseFieldText,
  validateName,
  validateSeed,
  validateValues,
} from '../src/config.js';
import { buildVariables } from '../src/variables.js';
import { runRounds } from './helpers.mjs';

test('default NAMES covers every required rename category with 30 stable display keys', () => {
  assert.equal(NAME_FIELDS.length, 30);
  assert.equal(new Set(NAME_FIELDS.map((field) => field.key)).size, 30);
  for (const field of NAME_FIELDS) {
    assert.equal(typeof NAMES[field.key], 'string');
    assert.ok(NAMES[field.key].length > 0);
  }
  const groups = new Set(NAME_FIELDS.map((field) => field.group));
  for (const group of ['区间', '状态', '动作档位', 'Buff 档位', '弱点 A1–F6', 'Buff 1–6', '标记', '技能与神器']) {
    assert.ok(groups.has(group));
  }
  for (const category of ['areaA', 'areaB', 'state1', 'state2', 'state3', 'state4', 'mark1', 'mark2', 'mark3', 'skill', 'artifact']) {
    assert.ok(NAME_FIELDS.some((field) => field.key === category));
  }
});

test('default values are all integer fixed/raw values and satisfy cross-field validation', () => {
  const config = makeDefaultConfig();
  assert.equal(Object.keys(config.values).length, Object.keys(DEFAULT_VALUES).length);
  for (const value of Object.values(config.values)) assert.ok(Number.isSafeInteger(value));
  assert.equal(validateValues(config.values), null);
  assert.equal(config.values.actionNormal, 200);
  assert.equal(config.values.artifactMultiplier, 200);
  assert.equal(config.values.thresholdT, 600);
  assert.equal(config.values.randomGap, 50);
  const defaultsAsShown = Object.fromEntries(VALUE_FIELDS.map((field) => [field.key, formatFieldValue(field, config.values[field.key])]));
  assert.equal(defaultsAsShown.thresholdT, '6');
  assert.equal(defaultsAsShown.weakRateSmall, '1.5');
  assert.equal(defaultsAsShown.kStart, '0.5');
  assert.equal(defaultsAsShown.artifactMultiplier, '2');
  assert.equal(defaultsAsShown.consecutive3N, '2');
});

test('decimal config text converts to fixed integers by integer string arithmetic only', () => {
  assert.deepEqual(parseDecimalToFixed('6'), { ok: true, value: 600 });
  assert.deepEqual(parseDecimalToFixed('1.5'), { ok: true, value: 150 });
  assert.deepEqual(parseDecimalToFixed('0.50'), { ok: true, value: 50 });
  assert.deepEqual(parseDecimalToFixed('0'), { ok: true, value: 0 });
  assert.deepEqual(parseDecimalToFixed('25'), { ok: true, value: 2500 });
  assert.deepEqual(parseDecimalToFixed('0.01'), { ok: true, value: 1 });
  for (const bad of ['', '-1', '1.234', '.5', '01', '1e3', 'abc', '1.2.3']) {
    assert.equal(parseDecimalToFixed(bad).ok, false, `${bad} must be rejected`);
  }
  assert.equal(formatFixed(200), '2');
  assert.equal(formatFixed(150), '1.5');
  assert.equal(formatFixed(50), '0.5');
  assert.equal(formatFixed(0), '0');
  assert.equal(formatFixed(105), '1.05');

  const fixedField = VALUE_FIELDS.find((field) => field.key === 'thresholdT');
  const rawField = VALUE_FIELDS.find((field) => field.key === 'consecutive3N');
  assert.deepEqual(parseFieldText(fixedField, '6.00'), { ok: true, value: 600 });
  assert.deepEqual(parseFieldText(rawField, '2'), { ok: true, value: 2 });
  assert.equal(parseFieldText(rawField, '2.0').ok, false);
});

test('normalization fills missing names/values, rejects invalid entries, and preserves unknown fields', () => {
  const normalized = normalizeConfig({
    seed: '  my seed  ',
    futureOption: { keep: true },
    names: { state1: '  潮起  ', state2: '', state3: 7 },
    values: { thresholdT: 700, actionNormal: -5, weakRateSmall: '1.5', futureNumber: 9 },
  });
  assert.equal(normalized.seed, 'my seed');
  assert.deepEqual(normalized.futureOption, { keep: true });
  assert.equal(normalized.names.state1, '潮起');
  assert.equal(normalized.names.state2, NAMES.state2);
  assert.equal(normalized.names.state3, NAMES.state3);
  assert.equal(normalized.values.thresholdT, 700);
  assert.equal(normalized.values.actionNormal, DEFAULT_VALUES.actionNormal);
  assert.equal(normalized.values.weakRateSmall, DEFAULT_VALUES.weakRateSmall);
  assert.equal(normalized.values.futureNumber, 9);

  const crossInvalid = normalizeConfig({ values: { retentionStart: 500, retentionCap: 400 } });
  assert.equal(crossInvalid.values.retentionStart, DEFAULT_VALUES.retentionStart);
  assert.equal(crossInvalid.values.retentionCap, DEFAULT_VALUES.retentionCap);
  const equalRandom = normalizeConfig({ values: { scaleRandomMin: 500, scaleRandomMax: 500 } });
  assert.equal(equalRandom.values.scaleRandomMin, DEFAULT_VALUES.scaleRandomMin);
  assert.equal(equalRandom.values.scaleRandomMax, DEFAULT_VALUES.scaleRandomMax);
});

test('namespace normalization keeps global battle_count safe and unknown extension-owned fields intact', () => {
  const ns = normalizeNamespace({ battle_count: 7, unknownTop: 'keep', config: { seed: 'abc' } });
  assert.equal(ns.battle_count, 7);
  assert.equal(ns.unknownTop, 'keep');
  assert.equal(ns.config.seed, 'abc');
  assert.equal(ns.config.values.thresholdT, DEFAULT_VALUES.thresholdT);
  assert.equal(normalizeNamespace({ battle_count: -4 }).battle_count, 0);
  assert.equal(normalizeNamespace({ battle_count: 1.5 }).battle_count, 0);
  assert.equal(normalizeNamespace(null).battle_count, 0);
});

test('name and seed validation rejects blanks, controls, and overlength', () => {
  assert.equal(validateName('新名字'), null);
  assert.notEqual(validateName(''), null);
  assert.notEqual(validateName('   '), null);
  assert.notEqual(validateName('a\nb'), null);
  assert.notEqual(validateName('x'.repeat(81)), null);
  assert.equal(validateSeed('seed-1'), null);
  assert.notEqual(validateSeed(''), null);
  assert.notEqual(validateSeed('a\u0000b'), null);
  assert.notEqual(validateSeed('x'.repeat(129)), null);
});

test('renaming changes only label fields; engine state, IDs, and arithmetic are identical', () => {
  const texts = [
    '[ROUND: 阿青 | 小雪]\n[ACTION: 阿青 | normal]\n[ACTION: 小雪 | strong]\n[BUFF: 小雪 | buff6 | use | 3]\n[WEAK_HIT: 小雪 | D4]\n[ARTIFACT: 小雪 | use]',
    '[ROUND: 两人]\n[ACTION: 阿青 | strong]\n[ACTION: 小雪 | strong]\n[SKILL: 小雪 | use]',
  ];
  const base = makeConfig({ seed: 'rename-seed', values: { thresholdT: 1 } });
  const custom = cloneJson(base);
  custom.names.state2 = '潮起';
  custom.names.state3 = '浪尖';
  custom.names.state4 = '满潮';
  custom.names.areaB = '深水区';
  custom.names.buff6 = '海潮礼装';
  custom.names.weakD4 = '后颈';
  custom.names.skill = '蓄潮';
  custom.names.artifact = '潮汐核心';
  const plainRun = runRounds(texts, base);
  const renamedRun = runRounds(texts, custom);
  assert.deepEqual(plainRun.state, renamedRun.state, 'stored state contains no display labels');
  assert.equal(NAMES.state2, '2', 'the exported default map is not mutated');
  assert.equal(NAMES.buff6, 'buff6');

  const plainVars = buildVariables(plainRun.state, base, 0);
  const renamedVars = buildVariables(renamedRun.state, custom, 0);
  for (const key of ['p1_state', 'p1_area', 'p1_buffs', 'p1_buff_tiers', 'p1_last_action', 'p1_last_weak_hit', 'p2_last_gain', 'p2_last_sequence']) {
    assert.deepEqual(renamedVars[key], plainVars[key], `${key} is internal and unchanged`);
  }
  assert.equal(renamedVars.p1_state_label, custom.names[`state${renamedVars.p1_state}`]);
  assert.equal(renamedVars.p1_state_label, '浪尖');
  assert.notEqual(renamedVars.p1_state_label, plainVars.p1_state_label);
  assert.equal(renamedVars.p1_area_label, '深水区');
  assert.match(renamedVars.p2_buffs_label, /海潮礼装/);
  const renamedFirst = buildVariables(renamedRun.rounds[0].state, custom, 0);
  const plainFirst = buildVariables(plainRun.rounds[0].state, base, 0);
  assert.equal(renamedFirst.p2_last_weak_hit, 'D4');
  assert.equal(renamedFirst.p2_last_weak_hit_label, '后颈');
  assert.notEqual(renamedFirst.p2_last_weak_hit_label, plainFirst.p2_last_weak_hit_label);
  assert.equal(renamedVars.tw_skill_label, '蓄潮');
  assert.equal(renamedVars.tw_artifact_label, '潮汐核心');
  assert.equal(plainVars.tw_skill_label, '技能');

  const rawState = JSON.stringify(renamedRun.state);
  for (const label of ['潮起', '浪尖', '满潮', '深水区', '海潮礼装', '后颈', '蓄潮', '潮汐核心']) {
    assert.equal(rawState.includes(label), false, `${label} must not leak into stored state`);
  }
});
