import { makeConfig } from '../src/config.js';
import { createInitialState, settleRound } from '../src/engine.js';

/** Small thresholds make trigger paths reachable in a few rounds; arithmetic stays in fixed units. */
export function fastConfig(values = {}, extra = {}) {
  return makeConfig({
    ...extra,
    values: {
      thresholdT: 1,
      kStart: 0,
      kStep: 0,
      kCap: 0,
      ...values,
    },
  });
}

export function runRounds(texts, config, options = {}) {
  let state = options.initialState || createInitialState();
  let battleCount = options.battleCount || 0;
  const rounds = [];
  for (const text of texts) {
    const settled = settleRound(state, { text, speakerName: options.speakerName }, config, battleCount);
    state = settled.state;
    battleCount = settled.battleCount;
    rounds.push(settled);
  }
  return { state, battleCount, rounds };
}
