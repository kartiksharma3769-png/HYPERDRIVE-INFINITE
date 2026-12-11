import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeededRandom, generateLocalRunSeed } from '../src/engine/seededRandom';
import { chooseHazardFormation } from '../src/engine/patterns';

test('same seed produces identical long random sequences', () => {
  const a = createSeededRandom(42);
  const b = createSeededRandom(42);
  for (let i = 0; i < 1000; i++) {
    assert.equal(a(), b());
  }
});

test('independent seeds produce different results and always stay in [0, 1)', () => {
  const a = createSeededRandom(1), b = createSeededRandom(2);
  let different = 0;
  for (let i = 0; i < 1000; i++) {
    const x = a(), y = b();
    assert.ok(x >= 0 && x < 1 && y >= 0 && y < 1);
    if (x !== y) different++;
  }
  assert.ok(different > 900);
});

test('formations are repeatable for a fixed seed and distance progression', () => {
  const simulate = () => {
    const random = createSeededRandom(12345);
    let safeLane = 1, lastDouble = false;
    const formations = [];
    for (let i = 0; i < 250; i++) {
      const row = chooseHazardFormation(i * 26, safeLane, lastDouble,
        random(), random(), random(), random());
      formations.push(row);
      safeLane = row.safeLaneIndex;
      lastDouble = row.hazards.length > 1;
    }
    return formations;
  };
  assert.deepEqual(simulate(), simulate());
});

test('invalid seeds are rejected and local seeds fit unsigned 32-bit range', () => {
  for (const seed of [-1, 1.5, NaN, Infinity, 0x100000000]) {
    assert.throws(() => createSeededRandom(seed), RangeError);
  }
  const seed = generateLocalRunSeed();
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff);
});
