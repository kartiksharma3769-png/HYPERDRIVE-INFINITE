import assert from 'node:assert/strict';
import test from 'node:test';
import { sweptHazardContact } from '../src/engine/collision';

const baseline = {
  previousZ: -3, currentZ: 3,
  previousObstacleX: 0, currentObstacleX: 0,
  previousShipX: 0, currentShipX: 0,
  previousShipY: 1.15, currentShipY: 1.15,
  obstacleHeight: 2.75, hitHalfWidth: 2.35, shipBottomOffset: 0.55,
  halfDepth: 1.85,
};

test('direct impact detected while full-depth crossing skips narrow zone', () => {
  const hit = sweptHazardContact({ ...baseline, previousZ: -30, currentZ: 30 });
  assert.ok(hit);
  assert.equal(hit.hit, true);
  assert.ok(hit.firstContactTime !== null);
});

test('fully cleared obstacle during airborne jump never collides', () => {
  const result = sweptHazardContact({
    ...baseline, previousShipY: 6, currentShipY: 6,
  });
  assert.ok(result);
  assert.equal(result.hit, false);
});

test('descending ship collides inside depth zone AFTER earliest horizontal approach', () => {
  const result = sweptHazardContact({
    ...baseline,
    previousShipY: 6, currentShipY: 1.15,
    previousObstacleX: 0, currentObstacleX: 1.3,
  });
  assert.ok(result);
  assert.equal(result.hit, true);
  assert.ok(result.firstContactTime !== null);
  assert.ok(result.firstContactTime > 0.4);
});

test('ascending ship that clears obstruction before horizontal overlap does not hit', () => {
  const result = sweptHazardContact({
    ...baseline,
    previousShipY: 1.15, currentShipY: 8,
    previousShipX: -8, currentShipX: 0,
    previousObstacleX: 0, currentObstacleX: 0,
  });
  assert.ok(result);
  assert.equal(result.hit, false);
});

test('moving obstacle entering a lane is evaluated over full vertical and depth interval', () => {
  const moving = sweptHazardContact({
    ...baseline, previousObstacleX: -8, currentObstacleX: 8,
    previousShipY: 1.15, currentShipY: 1.15,
  });
  assert.ok(moving);
  assert.equal(moving.hit, true);
});

test('collision outcome remains stable at 30, 60 and 120 FPS for a moving hazard', () => {
  function replay(fps: number, shipY: number): boolean {
    for (let tick = 0; tick < fps; tick++) {
      const start = tick / fps;
      const end = (tick + 1) / fps;
      const result = sweptHazardContact({
        ...baseline,
        previousZ: -40 + 80 * start, currentZ: -40 + 80 * end,
        previousObstacleX: -6 + 12 * start, currentObstacleX: -6 + 12 * end,
        previousShipY: shipY, currentShipY: shipY,
      });
      if (result?.hit) return true;
    }
    return false;
  }
  for (const fps of [30, 60, 120]) {
    assert.equal(replay(fps, 1.15), true);
    assert.equal(replay(fps, 6.5), false);
  }
});

test('invalid height, nonfinite movement and nonpositive hit radius are rejected', () => {
  assert.equal(sweptHazardContact({ ...baseline, previousShipY: NaN }), null);
  assert.equal(sweptHazardContact({ ...baseline, hitHalfWidth: 0 }), null);
  assert.equal(sweptHazardContact({ ...baseline, previousZ: Infinity }), null);
  assert.equal(sweptHazardContact({ ...baseline, obstacleHeight: -1 }), null);
});
