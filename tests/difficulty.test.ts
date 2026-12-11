import assert from 'node:assert/strict';
import test from 'node:test';
import { getThreatLevel, getObstacleSpacing, pickHazardType } from '../src/engine/difficulty';

test('threat level ramps every 600 meters and stays capped', () => {
  assert.equal(getThreatLevel(0), 1);
  assert.equal(getThreatLevel(599), 1);
  assert.equal(getThreatLevel(600), 2);
  assert.equal(getThreatLevel(1800), 4);
  assert.equal(getThreatLevel(500000), 8);
  assert.equal(getThreatLevel(-20), 1);
});

test('spawn spacing becomes denser but remains bounded', () => {
  assert.equal(getObstacleSpacing(0), 56);
  assert.equal(getObstacleSpacing(600), 52);
  assert.equal(getObstacleSpacing(99999), 28);
});

test('hazard variety unlocks progressively', () => {
  assert.equal(pickHazardType(0, 0.1), 'HURDLE');
  assert.equal(pickHazardType(0, 0.9), 'PILLAR');
  assert.equal(pickHazardType(600, 0.9), 'GATE');
  assert.equal(pickHazardType(1800, 0.84), 'DRONE');
  assert.equal(pickHazardType(1800, 0.70), 'MINE');
});

test('invalid obstacle roll values are rejected', () => {
  for (const roll of [-0.1, 1, NaN, Infinity]) {
    assert.throws(() => pickHazardType(1000, roll), RangeError);
  }
});

test('obstacle rows remain readable even at high ship speeds and nitro', async () => {
  const { MIN_OBSTACLE_REACTION_SECONDS, getSpeedAdjustedObstacleSpacing } =
    await import('../src/engine/difficulty');
  for (const distance of [0, 1800, 5000, 50000]) {
    for (const speed of [40, 60, 100, 140, 200, 260]) {
      for (const multiplier of [0.92, 1, 1.2]) {
        const spacing = getSpeedAdjustedObstacleSpacing(distance, speed, multiplier);
        assert.ok(spacing / speed >= MIN_OBSTACLE_REACTION_SECONDS - 1e-10,
          `unfair spawn at distance ${distance} speed ${speed}`);
        assert.ok(spacing >= getObstacleSpacing(distance) * multiplier);
      }
    }
  }
});

test('spacing reacts to speed while remaining finite on late sectors', async () => {
  const { getSpeedAdjustedObstacleSpacing } = await import('../src/engine/difficulty');
  assert.equal(getSpeedAdjustedObstacleSpacing(0, 50), 56);
  assert.equal(getSpeedAdjustedObstacleSpacing(4800, 200, 0.92), 100);
  assert.ok(getSpeedAdjustedObstacleSpacing(4800, 200) < getSpeedAdjustedObstacleSpacing(4800, 300));
});

test('invalid speed and map spacing are rejected rather than corrupt spawn timer', async () => {
  const { getSpeedAdjustedObstacleSpacing } = await import('../src/engine/difficulty');
  for (const speed of [0, -1, NaN, Infinity]) {
    assert.throws(() => getSpeedAdjustedObstacleSpacing(2000, speed), RangeError);
  }
  for (const multiplier of [0, -2, NaN, Infinity, 3]) {
    assert.throws(() => getSpeedAdjustedObstacleSpacing(2000, 100, multiplier), RangeError);
  }
});
