import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCKADE_LANES, chooseHazardFormation } from '../src/engine/patterns';
import type { HazardType } from '../src/engine/difficulty';

const collision: Record<HazardType, { width: number; swing: number }> = {
  HURDLE: { width: 4.6, swing: 0 },
  PILLAR: { width: 2.1, swing: 0 },
  CRUSHER: { width: 2.6, swing: 2.5 },
  GATE: { width: 3.2, swing: 0 },
  MINE: { width: 2.8, swing: 0 },
  DRONE: { width: 3.6, swing: 2.4 },
};

test('early flight never places a two-lane blockade', () => {
  for (const dist of [0, 400, 1200, 1799]) {
    const row = chooseHazardFormation(dist, 1, false, 0, 0, 0.8, 0.5);
    assert.equal(row.kind, 'SINGLE');
    assert.equal(row.hazards.length, 1);
  }
});

test('late-game formation variants still leave exactly one fixed clear lane', () => {
  const a = chooseHazardFormation(2500, 1, false, 0, 0.99, 0, 0.5);
  const b = chooseHazardFormation(2500, 1, false, 0, 0.99, 0.8, 0.5);
  assert.equal(a.kind, 'TWIN_PILLARS');
  assert.equal(b.kind, 'MIXED_BLOCKADE');
  assert.deepEqual(a.hazards.map((h) => h.type), ['PILLAR', 'PILLAR']);
  assert.deepEqual(b.hazards.map((h) => h.type), ['GATE', 'MINE']);
  assert.equal(a.safeLaneIndex, 2);
  assert.ok(b.hazards.every((h) => h.x !== BLOCKADE_LANES[b.safeLaneIndex]));
});

test('blockades cannot occur in consecutive rows and safe lane stays stable after one', () => {
  const double = chooseHazardFormation(5000, 0, false, 0, 0.999, 0.7, 0);
  assert.equal(double.hazards.length, 2);
  const recovery = chooseHazardFormation(5000, double.safeLaneIndex, true, 0, 0, 0.3, 0);
  assert.equal(recovery.hazards.length, 1);
  assert.equal(recovery.safeLaneIndex, double.safeLaneIndex);
});

test('formations never require a jump of more than one lane at each row', () => {
  for (const previous of [0, 1, 2]) {
    for (const safeRoll of [0, 0.25, 0.5, 0.75, 0.99999]) {
      const row = chooseHazardFormation(3000, previous, false, 0, safeRoll, 0.25, 0);
      assert.ok(Math.abs(row.safeLaneIndex - previous) <= 1);
    }
  }
});

test('all obstacle widths and moving hazard swings preserve the designated corridor', () => {
  let lastSafe = 1;
  let wasDouble = false;
  for (let index = 0; index < 5000; index++) {
    const threatDistance = index * 13;
    const a = (index * 0.6180339887) % 1;
    const b = (index * 0.4142135623) % 1;
    const c = (index * 0.7320508075) % 1;
    const d = (index * 0.2718281828) % 1;
    const row = chooseHazardFormation(threatDistance, lastSafe, wasDouble, a, b, c, d);
    const safeX = BLOCKADE_LANES[row.safeLaneIndex];
    assert.ok(row.hazards.length >= 1 && row.hazards.length <= 2);
    assert.equal(new Set(row.hazards.map((h) => h.x)).size, row.hazards.length);
    for (const hazard of row.hazards) {
      const { width, swing } = collision[hazard.type];
      // Ship collision half-width 0.95; worst-case dynamic motion must not
      // intrude into the selected adjacent escape lane.
      assert.ok(Math.abs(hazard.x - safeX) - swing > width / 2 + 0.95,
        `Blocked corridor at step ${index}, type ${hazard.type}`);
    }
    if (wasDouble) assert.equal(row.safeLaneIndex, lastSafe);
    lastSafe = row.safeLaneIndex;
    wasDouble = row.hazards.length === 2;
  }
});

test('invalid random and stale safe-lane state are rejected', () => {
  assert.throws(() => chooseHazardFormation(2200, 3, false, 0, 0, 0, 0), RangeError);
  assert.throws(() => chooseHazardFormation(2200, 1, false, NaN, 0, 0, 0), RangeError);
  assert.throws(() => chooseHazardFormation(2200, 1, false, 0, -1, 0, 0), RangeError);
});

test('blockade warning always identifies a real navigable lane', async () => {
  const { describeClearLane } = await import('../src/engine/patterns');
  assert.deepEqual([0, 1, 2].map(describeClearLane), ['LEFT', 'CENTER', 'RIGHT']);
  assert.throws(() => describeClearLane(3), RangeError);
});
