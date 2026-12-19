const UINT32_RANGE = 4294967296;

/** FNV-1a over UTF-16 code units; all operations stay in unsigned 32-bit integers. */
export function hash32(text) {
  const input = String(text);
  let hash = 2166136261;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** mulberry32 step using integer-only imul and shifts. */
export function nextUint32(state) {
  const nextState = (state + 0x6d2b79f5) >>> 0;
  let mixed = nextState;
  mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
  return { state: nextState, value: (mixed ^ (mixed >>> 14)) >>> 0 };
}

export function deriveSeed(material) {
  const value = hash32(material);
  return value === 0 ? 0x9e3779b9 : value;
}

export function createRngState(config, characterName, battleCount, epoch, round = 0) {
  const base = `${config.seed}|${characterName}|${battleCount}|${epoch}|${round}`;
  return {
    seedUsed: config.seed,
    scaleState: deriveSeed(`${base}|scale`),
    totalState: deriveSeed(`${base}|total`),
    prevScale: null,
    prevTotal: null,
  };
}

function uniformCandidate(state, min, max) {
  const range = max - min + 1;
  const limit = UINT32_RANGE - (UINT32_RANGE % range);
  let current = state;
  for (;;) {
    const step = nextUint32(current);
    current = step.state;
    if (step.value < limit) return { state: current, candidate: min + (step.value % range) };
  }
}

/**
 * Draw one bounded integer factor. Candidates are uniform before quality filtering;
 * a candidate is redrawn when it equals the previous accepted value or differs by
 * less than `gap`. Rejected attempts are counted for test traces.
 */
export function drawFactor(rng, stream, min, max, gap) {
  const stateKey = stream === 'total' ? 'totalState' : 'scaleState';
  const prevKey = stream === 'total' ? 'prevTotal' : 'prevScale';
  let state = rng[stateKey] >>> 0;
  const previous = rng[prevKey];
  let attempts = 0;
  for (;;) {
    const result = uniformCandidate(state, min, max);
    state = result.state;
    attempts += 1;
    const candidate = result.candidate;
    const acceptable = previous === null
      || (candidate !== previous && Math.abs(candidate - previous) >= gap);
    if (acceptable) {
      rng[stateKey] = state;
      rng[prevKey] = candidate;
      return { value: candidate, attempts };
    }
  }
}
