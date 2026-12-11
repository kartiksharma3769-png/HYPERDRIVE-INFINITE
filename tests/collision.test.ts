import assert from 'node:assert/strict';
import test from 'node:test';
import { sweptZoneProximity } from '../src/engine/collision';

const standard = {
  previousZ: -50,
  currentZ: 50,
  previousObstacleX: 0,
  currentObstacleX: 0,
  previousShipX: 0,
  currentShipX: 0,
  halfDepth: 1.85,
};

test('a high-speed obstacle crossing the full player zone is detected', () => {
  const hit = sweptZoneProximity(standard);
  assert.ok(hit);
  assert.equal(hit.minHorizontalGap, 0);
  assert.ok(hit.closestTime >= 0 && hit.closestTime <= 1);
});

test('objects outside the swept depth interval do not collide', () => {
  assert.equal(sweptZoneProximity({ ...standard, currentZ: -20 }), null);
  assert.equal(sweptZoneProximity({ ...standard, previousZ: 20, currentZ: 40 }), null);
});

test('fast horizontal ship crossing is checked during depth overlap', () => {
  const hit = sweptZoneProximity({
    ...standard,
    previousShipX: -8,
    currentShipX: 8,
  });
  assert.ok(hit);
  assert.equal(hit.minHorizontalGap, 0);
});

test('moving drone crossing the player lane is swept, not just sampled at frame end', () => {
  const hit = sweptZoneProximity({
    ...standard,
    previousObstacleX: -8,
    currentObstacleX: 8,
  });
  assert.ok(hit);
  assert.equal(hit.minHorizontalGap, 0);
});

test('distant horizontal offset remains a miss', () => {
  const gap = sweptZoneProximity({
    ...standard,
    previousObstacleX: 10,
    currentObstacleX: 10,
  });
  assert.ok(gap);
  assert.equal(gap.minHorizontalGap, 10);
});

test('invalid input is rejected without throwing in gameplay', () => {
  assert.equal(sweptZoneProximity({ ...standard, previousZ: NaN }), null);
  assert.equal(sweptZoneProximity({ ...standard, halfDepth: -1 }), null);
});

test('stationary obstacles are supported when already within the depth zone', () => {
  const result = sweptZoneProximity({ ...standard, previousZ: 0, currentZ: 0 });
  assert.ok(result);
  assert.equal(result.minHorizontalGap, 0);
});
