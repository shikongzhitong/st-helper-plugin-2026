import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeState } from '../src/state-store.js';
import { makeDefaultConfig } from '../src/config.js';
import { createCharacter } from '../src/engine.js';

const config = makeDefaultConfig();

test('missing state creates a fresh schema-1 state and is not treated as corruption', () => {
  for (const raw of [undefined, null, '']) {
    const decoded = decodeState(raw, config, 0);
    assert.equal(decoded.created, true);
    assert.equal(decoded.recovered, false);
    assert.equal(decoded.state.round, 0);
    assert.deepEqual(decoded.state.roster, []);
  }
});

test('wrong JSON, schema, or roster shape recovers without throwing', () => {
  for (const raw of ['{bad', '[]', 'null', 7, JSON.stringify({ schemaVersion: 2, roster: [] }), JSON.stringify({ schemaVersion: 1, roster: {} })]) {
    const decoded = decodeState(raw, config, 0);
    assert.equal(decoded.recovered, true, `should recover for ${String(raw)}`);
    assert.equal(decoded.state.round, 0);
    assert.deepEqual(decoded.state.roster, []);
  }
});

test('valid persisted character state hydrates integer fields, filters bad buffs, and keeps only the newest two unique names', () => {
  const raw = {
    schemaVersion: 1,
    round: 9,
    nextRngEpoch: 4,
    settledKeys: ['a', 'b', 3],
    lastWarnings: [{ code: 'X', message: 'kept' }, { bad: true }, 'junk'],
    roster: [
      { ...createCharacter('旧角色', { config }), s: 400, value: 320 },
      { ...createCharacter('阿青', { config }), s: 100, area: 'B', state: 3, phase: 3, value: 450, d: 300, marks: { m1: 0, m2: 0, m3: 1 }, consecutive3: 1, pending4: true, buffs: [{ id: 'buff4', tier: 2 }, { id: 'buff4', tier: 3 }, { id: 'bad', tier: 2 }, { id: 'buff6', tier: 9 }, { id: 'buff1', tier: 2 }], artifactActive: true },
      { ...createCharacter('阿青', { config }), s: 999 },
      { ...createCharacter('小雪', { config }), s: -1, k: 'bad', value: 12.5, d: undefined, state: 9, phase: 0, marks: { m1: -1, m2: 2, m3: 'x' }, triggers: { 2: -1, 3: 2, 4: 1 }, buffs: [{ id: 'buff5', tier: 10 }], skill: { active: 1, storedN: -2, storedStreak3: 1 } },
    ],
  };
  const decoded = decodeState(JSON.stringify(raw), config, 0);
  assert.equal(decoded.created, false);
  assert.equal(decoded.recovered, true, 'invalid roster entries/duplicates are flagged');
  assert.equal(decoded.state.round, 9);
  assert.equal(decoded.state.nextRngEpoch, 4);
  assert.deepEqual(decoded.state.settledKeys, ['a', 'b']);
  assert.deepEqual(decoded.state.lastWarnings, [{ code: 'X', message: 'kept' }]);
  assert.deepEqual(decoded.state.roster.map((entry) => entry.name), ['阿青', '小雪']);
  const hero = decoded.state.roster[0];
  assert.equal(hero.s, 100);
  assert.equal(hero.area, 'B');
  assert.equal(hero.state, 3);
  assert.equal(hero.pending4, true);
  assert.deepEqual(hero.buffs, [{ id: 'buff1', tier: 2 }, { id: 'buff4', tier: 2 }]);
  assert.equal(hero.artifactActive, true);
  assert.equal(hero.k, 50);
  const second = decoded.state.roster[1];
  assert.equal(second.s, 0);
  assert.equal(second.value, 0);
  assert.equal(second.state, 1);
  assert.equal(second.phase, 1);
  assert.deepEqual(second.marks, { m1: 0, m2: 2, m3: 0 });
  assert.deepEqual(second.triggers, { 2: 0, 3: 2, 4: 1 });
  assert.deepEqual(second.buffs, []);
  assert.deepEqual(second.skill, { active: false, storedN: 0, storedStreak3: 1 });
  assert.equal(second.d, 200);
});
