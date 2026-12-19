import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialState, settleRound } from '../src/engine.js';
import { fastConfig } from './helpers.mjs';
import { applySnapshot } from '../src/variables.js';

test('six hundred seeded rounds of malformed and mixed markers never throw, produce unsafe integers, or leave blank variables', () => {
  const config = fastConfig({ thresholdT: 600, kStart: 50, kStep: 50, kCap: 100 });
  const names = ['阿青', '小雪', '小雨', 'P1', 'P2', 'P3', 'ALL', '两人', '', 'A1'];
  const tags = ['ROUND', 'ACTION', 'BUFF', 'BUFF5', 'WEAK_HIT', 'SKILL', 'ARTIFACT', 'BATTLE_END', 'UNKNOWN'];
  const args = ['weak', 'normal', 'strong', 'turbo', 'buff1', 'buff4', 'buff6', 'buff5', 'buff9', 'use', 'end', 'on', 'off', 'body', 'weak', 'A1', 'D4', 'F6', 'Z9', '1', '2', '3', '0', '99', '身体', '弱点', 'x', '-1', '9007199254740991'];
  let state = createInitialState();
  let battleCount = 0;
  let random = 2166136261;
  const rnd = () => {
    random = (Math.imul(random ^ (random >>> 15), 2246822519) + 0x9e3779b9) >>> 0;
    return random;
  };
  const pick = (items) => items[rnd() % items.length];
  const events = new Set();
  let warnings = 0;

  for (let round = 0; round < 600; round += 1) {
    const parts = [];
    const markerCount = 1 + rnd() % 8;
    for (let index = 0; index < markerCount; index += 1) {
      if (rnd() % 5 === 0) {
        parts.push(`[${rnd() % 2 ? 'TW_' : ''}BATTLE_END]`);
        continue;
      }
      const tag = pick(tags.slice(0, 7));
      const fields = [];
      const fieldCount = 1 + rnd() % 5;
      for (let field = 0; field < fieldCount; field += 1) fields.push(rnd() % 2 === 0 ? pick(names) : pick(args));
      parts.push(`[${rnd() % 2 ? 'TW_' : ''}${tag}${rnd() % 8 === 0 ? '' : `: ${fields.join(rnd() % 2 ? ' | ' : ' ')}`}]`);
    }
    if (rnd() % 7 === 0) parts.push('普通文本 {{getvar::p1_state}} 777');
    const speakerName = rnd() % 2 ? pick(names) : undefined;
    const settled = settleRound(state, { text: parts.join('\n'), speakerName }, config, battleCount);
    state = settled.state;
    battleCount = settled.battleCount;
    events.add(settled.result.event);
    warnings += settled.result.warnings.length;

    const variables = applySnapshot({}, state, config, battleCount);
    for (const [key, value] of Object.entries(variables)) {
      assert.notEqual(value, undefined, `${key} must be defined at round ${round}`);
      assert.notEqual(value, null, `${key} must not be null at round ${round}`);
      assert.notEqual(value, '', `${key} must not be blank at round ${round}`);
    }
    for (const character of state.roster) {
      for (const key of ['s', 'k', 'value', 'd', 'consecutive3']) {
        assert.ok(Number.isSafeInteger(character[key]) && character[key] >= 0, `${key} must remain a non-negative safe integer`);
      }
      for (const key of ['state', 'phase']) assert.ok([1, 2, 3, 4].includes(character[key]));
      for (const key of ['2', '3', '4']) assert.ok(Number.isSafeInteger(character.triggers[key]) && character.triggers[key] >= 0);
    }
    assert.doesNotThrow(() => JSON.stringify(state));
  }
  assert.equal(state.round, 600);
  assert.ok(warnings > 500);
  assert.deepEqual([...events].sort(), ['battle_end', 'noop', 'round']);
});
