import test from 'node:test';
import assert from 'node:assert/strict';
import { makeConfig } from '../src/config.js';
import { createRngState, drawFactor, hash32, nextUint32 } from '../src/prng.js';

test('fixed seed and material reproduce the exact same sequence', () => {
  const config = makeConfig({ seed: 'reproducible-seed' });
  const left = createRngState(config, '阿青', 0, 7, 1);
  const right = createRngState(config, '阿青', 0, 7, 1);
  const leftValues = [];
  const rightValues = [];
  for (let index = 0; index < 80; index += 1) {
    leftValues.push(drawFactor(left, 'scale', 500, 1000, 50).value);
    rightValues.push(drawFactor(right, 'scale', 500, 1000, 50).value);
  }
  assert.deepEqual(leftValues, rightValues);
  assert.deepEqual(left, right);
  assert.ok(leftValues.some((value, index) => index > 0 && value !== leftValues[index - 1]));
});

test('different characters, seeds and streams use independent states', () => {
  const config = makeConfig({ seed: 'independent-seed' });
  const p1 = createRngState(config, '阿青', 0, 1, 1);
  const p2 = createRngState(config, '小雪', 0, 1, 1);
  const otherSeed = createRngState(makeConfig({ seed: 'other-seed' }), '阿青', 0, 1, 1);
  assert.notEqual(p1.scaleState, p2.scaleState);
  assert.notEqual(p1.scaleState, p1.totalState);
  assert.notEqual(p1.scaleState, otherSeed.scaleState);
  const p1Values = Array.from({ length: 12 }, () => drawFactor(p1, 'scale', 500, 1000, 50).value);
  const p2Values = Array.from({ length: 12 }, () => drawFactor(p2, 'scale', 500, 1000, 50).value);
  assert.notDeepEqual(p1Values, p2Values);
});

test('scale and total draws stay in range with adjacent difference and repetition constraints', () => {
  const rng = createRngState(makeConfig({ seed: 'quality-seed' }), '阿青', 0, 3, 2);
  let previousScale = null;
  let previousTotal = null;
  let redrawSeen = false;
  for (let index = 0; index < 1200; index += 1) {
    const scale = drawFactor(rng, 'scale', 500, 1000, 50);
    const total = drawFactor(rng, 'total', 700, 1000, 50);
    assert.ok(Number.isInteger(scale.value) && scale.value >= 500 && scale.value <= 1000);
    assert.ok(Number.isInteger(total.value) && total.value >= 700 && total.value <= 1000);
    if (previousScale !== null) {
      assert.notEqual(scale.value, previousScale);
      assert.ok(Math.abs(scale.value - previousScale) >= 50);
    }
    if (previousTotal !== null) {
      assert.notEqual(total.value, previousTotal);
      assert.ok(Math.abs(total.value - previousTotal) >= 50);
    }
    if (scale.attempts > 1 || total.attempts > 1) redrawSeen = true;
    previousScale = scale.value;
    previousTotal = total.value;
  }
  assert.equal(rng.prevScale, previousScale);
  assert.equal(rng.prevTotal, previousTotal);
  assert.equal(redrawSeen, true, 'the quality filter should actually reject some candidates in 1200 draws');
});

test('u32 primitives are deterministic and hash text without floating math', () => {
  assert.equal(hash32('same'), hash32('same'));
  assert.notEqual(hash32('same'), hash32('other'));
  assert.equal(hash32('') >>> 0, 2166136261);
  let state = 123456789;
  const seen = new Set();
  for (let index = 0; index < 100; index += 1) {
    const step = nextUint32(state);
    assert.ok(Number.isInteger(step.value) && step.value >= 0 && step.value <= 4294967295);
    assert.ok(Number.isInteger(step.state) && step.state >= 0 && step.state <= 4294967295);
    seen.add(step.value);
    state = step.state;
  }
  assert.ok(seen.size > 95);
});
