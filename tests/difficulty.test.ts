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
