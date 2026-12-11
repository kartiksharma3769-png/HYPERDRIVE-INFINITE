import assert from 'node:assert/strict';
import test from 'node:test';
import { getTiltSteering } from '../src/engine/gyroMath';

test('recalibrated neutral and normal sensor noise do not drift', () => {
  assert.equal(getTiltSteering(18, 18, 1).steering, 0);
  for (const angle of [16, 17, 19, 20]) {
    assert.equal(getTiltSteering(angle, 18, 1).steering, 0);
  }
});
test('positive and negative tilt give symmetric bounded steering', () => {
  const left = getTiltSteering(-24, 0, 1);
  const right = getTiltSteering(24, 0, 1);
  assert.equal(left.steering, -1);
  assert.equal(right.steering, 1);
  assert.equal(getTiltSteering(90, 0, 1.8).steering, 1.25);
  assert.equal(getTiltSteering(-90, 0, 1.8).steering, -1.25);
});
test('corrupt gyro events never produce NaN steering', () => {
  for (const angle of [NaN, Infinity, -Infinity]) {
    assert.deepEqual(getTiltSteering(angle, 0, 1), { deltaDegrees: 0, steering: 0 });
  }
});
test('sensitivity scales below saturation without exceeding bounds', () => {
  assert.ok(getTiltSteering(10, 0, 0.8).steering < getTiltSteering(10, 0, 1.8).steering);
  assert.ok(getTiltSteering(10, 0, 1.8).steering > 0);
});
