import test from 'node:test';
import assert from 'node:assert/strict';
import { makeConfig } from '../src/config.js';
import { applyModifier, computeGain, mulDivFloor } from '../src/calc.js';

const baseOptions = {
  config: makeConfig({
    values: {
      kStart: 0, kStep: 0, kCap: 0,
    },
  }),
  actionTier: 2,
  s: 0,
  k: 0,
  buffs: [],
  weakHit: 'none',
  buff5Mode: 'none',
  artifactApplied: false,
  actionFactor: 1000,
  buffFactors: [],
  totalFactor: 1000,
};

const withOptions = (overrides) => ({ ...baseOptions, ...overrides });

test('integer multiply/divide floors and addition stays integer', () => {
  assert.equal(mulDivFloor(155, 777, 1000), 120);
  assert.equal(mulDivFloor(999999999999, 999999, 1000), 999998999999000);
  assert.equal(applyModifier(155, 50, 0), 232);
  assert.ok(Number.isInteger(applyModifier(155, 50, 0)));
});

test('action base, combat/proficiency modifier, random total and artifact apply in order', () => {
  const normal = computeGain(withOptions({ actionTier: 2, k: 50 }));
  assert.equal(normal.actionBase, 200);
  assert.equal(normal.actionAdjusted, 300);
  assert.equal(normal.actionPool, 300);
  assert.equal(normal.subtotal, 300);
  assert.equal(normal.gain, 300);
  assert.equal(normal.intensity, 2);

  const artifact = computeGain(withOptions({ actionTier: 2, k: 50, artifactApplied: true }));
  assert.equal(artifact.gain, 600);
  assert.equal(artifact.artifactMultiplier, 200);

  const lowTotal = computeGain(withOptions({ actionTier: 2, k: 50, totalFactor: 700 }));
  assert.equal(lowTotal.afterTotalRandom, 210);
  assert.equal(lowTotal.gain, 210);

  const weak = computeGain(withOptions({ actionTier: 1 }));
  assert.equal(weak.actionBase, 100);
  assert.equal(weak.actionAdjusted, 100);
  assert.equal(weak.gain, 100);
  const strong = computeGain(withOptions({ actionTier: 3 }));
  assert.equal(strong.actionBase, 500);
  assert.equal(strong.gain, 500);
});

test('rounding is performed at each documented integer step', () => {
  const result = computeGain(withOptions({ actionTier: 2, actionFactor: 777, k: 50, totalFactor: 833 }));
  assert.equal(result.actionBase, 155);
  assert.equal(result.actionAdjusted, 232);
  assert.equal(result.afterTotalRandom, 193);
  assert.equal(result.gain, 193);
  const artifact = computeGain(withOptions({ actionTier: 2, actionFactor: 777, k: 50, totalFactor: 833, artifactApplied: true }));
  assert.equal(artifact.gain, 386);
});

test('weakness bonus rates add 150/300/500 percent and the weakness pool caps at 500', () => {
  const small = computeGain(withOptions({ weakHit: 'A1' }));
  assert.equal(small.actionWeakRate, 150);
  assert.equal(small.actionWeakBonus, 300);
  assert.equal(small.weaknessPoolRaw, 300);
  assert.equal(small.gain, 500);

  const medium = computeGain(withOptions({ weakHit: 'D4' }));
  assert.equal(medium.actionWeakRate, 300);
  assert.equal(medium.weaknessPoolRaw, 600);
  assert.equal(medium.weaknessPool, 500);
  assert.equal(medium.gain, 700);

  const large = computeGain(withOptions({ weakHit: 'F6' }));
  assert.equal(large.actionWeakRate, 500);
  assert.equal(large.weaknessPool, 500);
  assert.equal(large.gain, 700);
});

test('weakness-bound buffs use their own weak point and ordinary buffs skip weakness', () => {
  const hitA1 = computeGain(withOptions({
    buffs: [{ id: 'buff1', tier: 2 }],
    buffFactors: [1000],
    weakHit: 'A1',
  }));
  assert.equal(hitA1.actionWeakBonus, 300);
  assert.equal(hitA1.buffTerms[0].adjusted, 200);
  assert.equal(hitA1.buffTerms[0].weakRate, 150);
  assert.equal(hitA1.buffTerms[0].weakBonus, 300);
  assert.equal(hitA1.weaknessPoolRaw, 600);
  assert.equal(hitA1.gain, 200 + 500 + 200);

  const hitC3 = computeGain(withOptions({
    buffs: [{ id: 'buff1', tier: 2 }],
    buffFactors: [1000],
    weakHit: 'C3',
  }));
  assert.equal(hitC3.buffTerms[0].weakRate, 0);
  assert.equal(hitC3.buffTerms[0].weakBonus, 0);
  assert.equal(hitC3.buffPoolRaw, 200);
  assert.equal(hitC3.gain, 200 + 500 + 200);
});

test('buff6 checks E5, F6 and D4, applies once, and buff4 is excluded from applied terms', () => {
  const buff6 = { id: 'buff6', tier: 3 };
  for (const [hit, rate] of [['E5', 500], ['F6', 500], ['D4', 300], ['A1', 0]]) {
    const result = computeGain(withOptions({ buffs: [buff6], buffFactors: [1000], weakHit: hit }));
    assert.equal(result.buffTerms.length, 1);
    assert.equal(result.buffTerms[0].id, 'buff6');
    assert.equal(result.buffTerms[0].weakRate, rate);
    assert.equal(result.buffTerms[0].weakBonus, mulDivFloor(500, rate, 100));
  }
  const buff4 = { id: 'buff4', tier: 2 };
  const both = computeGain(withOptions({
    buffs: [buff4, buff6],
    buffFactors: [1000, 1000],
    weakHit: 'D4',
  }));
  assert.equal(both.buffTerms.length, 1);
  assert.equal(both.buffTerms[0].id, 'buff6');
});

test('buff5 is excluded unless used, body adds fixed +100 to buff pool, weak mode uses the hit rate', () => {
  const buffs = [{ id: 'buff5', tier: 1 }];
  const unused = computeGain(withOptions({ actionTier: 1, buffs, buffFactors: [1000] }));
  assert.equal(unused.buffTerms.length, 0);
  assert.equal(unused.buffPoolRaw, 0);
  assert.equal(unused.gain, 100);

  const body = computeGain(withOptions({
    actionTier: 1, buffs, buffFactors: [1000], weakHit: 'A1', buff5Mode: 'body',
  }));
  assert.equal(body.buffTerms.length, 1);
  assert.equal(body.bodyBonus, 100);
  assert.equal(body.buffTerms[0].weakRate, 0);
  assert.equal(body.buffPoolRaw, 200);
  assert.equal(body.gain, 100 + 150 + 200);
  assert.equal(body.intensity, 1);

  const weak = computeGain(withOptions({
    actionTier: 1, buffs, buffFactors: [1000], weakHit: 'F6', buff5Mode: 'weak',
  }));
  assert.equal(weak.buffTerms[0].weakRate, 500);
  assert.equal(weak.buffTerms[0].weakBonus, 500);
  assert.equal(weak.bodyBonus, 0);
  assert.equal(weak.gain, 100 + 500 + 100);

  const intensity = computeGain(withOptions({
    actionTier: 1, buffs: [{ id: 'buff5', tier: 3 }], buffFactors: [1000], buff5Mode: 'body',
  }));
  assert.equal(intensity.intensity, 3);
});

test('each segment caps independently, total caps at 2500, artifact doubles outside the cap', () => {
  const buffs = [
    { id: 'buff1', tier: 3 },
    { id: 'buff2', tier: 3 },
    { id: 'buff3', tier: 3 },
  ];
  const capped = computeGain(withOptions({
    actionTier: 3,
    k: 100,
    s: 100000,
    buffs,
    buffFactors: [1000, 1000, 1000],
    weakHit: 'F6',
  }));
  assert.ok(capped.actionPoolRaw > 1500);
  assert.ok(capped.weaknessPoolRaw > 500);
  assert.ok(capped.buffPoolRaw > 500);
  assert.equal(capped.actionPool, 1500);
  assert.equal(capped.weaknessPool, 500);
  assert.equal(capped.buffPool, 500);
  assert.equal(capped.subtotal, 2500);
  assert.equal(capped.gain, 2500);

  const doubled = computeGain(withOptions({
    actionTier: 3, k: 100, s: 100000, buffs, buffFactors: [1000, 1000, 1000], weakHit: 'F6', artifactApplied: true,
  }));
  assert.equal(doubled.subtotal, 2500);
  assert.equal(doubled.gain, 5000);

  const lowRoll = computeGain(withOptions({
    actionTier: 3, k: 100, s: 100000, buffs, buffFactors: [1000, 1000, 1000], weakHit: 'F6', totalFactor: 700, artifactApplied: true,
  }));
  assert.equal(lowRoll.afterTotalRandom, 1750);
  assert.equal(lowRoll.gain, 3500);
});

test('intensity is max of action tier and applied buff tiers', () => {
  assert.equal(computeGain(withOptions({ actionTier: 1, buffs: [{ id: 'buff6', tier: 3 }], buffFactors: [1000] })).intensity, 3);
  assert.equal(computeGain(withOptions({ actionTier: 3, buffs: [{ id: 'buff1', tier: 1 }], buffFactors: [1000] })).intensity, 3);
  assert.equal(computeGain(withOptions({ actionTier: 2, buffs: [{ id: 'buff1', tier: 2 }], buffFactors: [1000] })).intensity, 2);
});
