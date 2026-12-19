import test from 'node:test';
import assert from 'node:assert/strict';
import { fastConfig, runRounds } from './helpers.mjs';

const action = (name, tier = 'normal') => `[ROUND: ${name}]\n[ACTION: ${name} | ${tier}]`;

test('main path enters 2 at the threshold, returns to A with retained d, and grows d to the cap', () => {
  const config = fastConfig();
  const result = runRounds([
    action('阿青'),
    action('阿青', 'weak'),
    action('阿青', 'weak'),
    action('阿青', 'weak'),
    action('阿青', 'weak'),
  ], config);
  const characters = result.rounds.map((round) => round.state.roster[0]);
  assert.deepEqual(characters.map((c) => c.lastResult.output), [2, 3, 2, 3, 2]);
  assert.equal(characters[0].d, 300);
  assert.equal(characters[0].value, 200, 'first enter-2 retains the original d=200');
  assert.equal(characters[0].area, 'A');
  assert.equal(characters[0].marks.m1, 1);
  assert.equal(characters[0].triggers[2], 1);

  assert.equal(characters[1].value >= 300, true, 'enter-3 raises the value to at least the B minimum');
  assert.equal(characters[1].area, 'B');
  assert.equal(characters[1].marks.m1, 0);
  assert.equal(characters[1].marks.m2, 0);
  assert.equal(characters[1].consecutive3, 1);

  assert.equal(characters[2].value, 300, 'second enter-2 retains d=300');
  assert.equal(characters[2].d, 400);
  assert.equal(characters[3].d, 400);
  assert.equal(characters[4].value, 400, 'third enter-2 uses capped d=400');
  assert.equal(characters[4].d, 400);
});

test('enter 3 has priority when mark one is present; marks one/two clear on enter 3', () => {
  const result = runRounds([
    action('阿青', 'normal'),
    action('阿青', 'weak'),
  ], fastConfig());
  const second = result.rounds[1].state.roster[0];
  assert.equal(second.lastResult.output, 3);
  assert.equal(second.marks.m1, 0);
  assert.equal(second.marks.m2, 0);
  assert.equal(second.area, 'B');
  assert.equal(second.triggers[2], 1);
  assert.equal(second.triggers[3], 1);
});

test('continuous strong after 2 gives consecutive 3 outputs and only then the egg 4', () => {
  const result = runRounds([
    action('阿青', 'normal'),
    action('阿青', 'strong'),
    action('阿青', 'strong'),
    action('阿青', 'weak'),
  ], fastConfig());
  const characters = result.rounds.map((round) => round.state.roster[0]);
  assert.deepEqual(characters.map((c) => c.lastResult.output), [2, 3, 3, 4]);
  assert.deepEqual(characters.map((c) => c.lastResult.sequence), [[2], [3], [3], [4]]);
  assert.equal(characters[1].marks.m2, 0, 'mark two is consumed entering 3');
  assert.equal(characters[2].marks.m3, 1);
  assert.equal(characters[2].consecutive3, 2);
  assert.equal(characters[2].pending4, true);
  assert.equal(characters[2].triggers[4], 0, 'the second 3 arms 4 for the next active round');
  assert.equal(characters[2].state, 3);
  assert.equal(characters[3].lastResult.output, 4);
  assert.equal(characters[3].state, 4);
  assert.equal(characters[3].pending4, false);
  assert.equal(characters[3].marks.m3, 0);
  assert.equal(characters[3].consecutive3, 0);
  assert.equal(characters[3].area, 'B');
  assert.deepEqual(characters[3].triggers, { 2: 1, 3: 2, 4: 1 });
});

test('quiet weak/normal rounds never reach 4 without a stored or consecutive-3 channel', () => {
  const result = runRounds(Array.from({ length: 24 }, () => action('阿青', 'weak')), fastConfig());
  const characters = result.rounds.map((round) => round.state.roster[0]);
  assert.equal(characters.some((c) => c.lastResult.output === 4), false);
  assert.ok(characters.filter((c) => c.lastResult.output === 3).length >= 6);
  assert.equal(characters.every((c) => c.consecutive3 <= 1), true);
});

test('no strong continuation does not retain consecutive-3 credit after a weaker round', () => {
  const characters = runRounds([
    action('阿青', 'normal'),
    action('阿青', 'strong'),
    action('阿青', 'weak'),
  ], fastConfig()).rounds.map((round) => round.state.roster[0]);
  assert.deepEqual(characters.map((c) => c.lastResult.output), [2, 3, 2]);
  assert.equal(characters[2].consecutive3, 0);
  assert.equal(characters[2].pending4, false);
  assert.equal(characters[2].state, 2, 'weak interruption falls back to an actual 2');
  assert.equal(characters[2].phase, 2);
  assert.equal(characters[2].area, 'B', 'the fallback keeps the B area and its minimum');
  assert.equal(characters[2].value >= 300, true);
  assert.equal(characters[2].marks.m1, 1);
});

test('N is configurable: three consecutive 3 outputs are needed when N=3', () => {
  const result = runRounds([
    action('阿青', 'normal'),
    action('阿青', 'strong'),
    action('阿青', 'strong'),
    action('阿青', 'strong'),
    action('阿青', 'weak'),
  ], fastConfig({ consecutive3N: 3 }));
  assert.deepEqual(result.rounds.map((round) => round.state.roster[0].lastResult.output), [2, 3, 3, 3, 4]);
});

test('default threshold 600 requires actual accumulation before enter 2', () => {
  const config = fastConfig({ thresholdT: 600 });
  let state = runRounds([], config).state;
  let stateBefore = null;
  let entered = null;
  for (let index = 0; index < 30; index += 1) {
    const before = state.roster[0]?.value || 0;
    const step = runRounds([action('阿青', 'weak')], config, { initialState: state });
    state = step.state;
    const output = state.roster[0].lastResult.output;
    if (output === 2) {
      stateBefore = before;
      entered = state.roster[0];
      break;
    }
  }
  assert.ok(entered, 'weak normal accumulation should eventually reach the default threshold');
  assert.ok(stateBefore < 600, 'the round starts below T');
  assert.equal(entered.lastResult.output, 2);
  assert.equal(entered.value, 200);
});

test('buff tier feeds this round intensity: a tier-3 buff with a weak action counts as strong', () => {
  const result = runRounds([
    action('阿青', 'normal'),
    `[ROUND: 阿青]\n[ACTION: 阿青 | weak]\n[BUFF: 阿青 | buff1 | use | 3]`,
    `[ROUND: 阿青]\n[ACTION: 阿青 | weak]\n[BUFF: 阿青 | buff1 | use | 3]`,
    `[ROUND: 阿青]\n[ACTION: 阿青 | weak]\n[BUFF: 阿青 | buff1 | use | 3]`,
  ], fastConfig());
  const characters = result.rounds.map((round) => round.state.roster[0]);
  assert.equal(characters[1].lastResult.actionTier, 1);
  assert.equal(characters[1].lastResult.intensity, 3);
  assert.deepEqual(characters.map((c) => c.lastResult.output), [2, 3, 3, 4]);
});
