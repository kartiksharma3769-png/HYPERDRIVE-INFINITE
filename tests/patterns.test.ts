import assert from 'node:assert/strict';
import test from 'node:test';
import { BLOCKADE_LANES, selectBlockadeLanes } from '../src/engine/patterns';

test('no blockades spawn during early tutorial-speed sections', () => {
  assert.equal(selectBlockadeLanes(0, 0, 0), null);
  assert.equal(selectBlockadeLanes(1799, 0, 0), null);
});

test('every formation has two blocked lanes and one unobstructed lane', () => {
  for (const gapRoll of [0, 0.3, 0.34, 0.66, 0.67, 0.999]) {
    const blocked = selectBlockadeLanes(2000, 0, gapRoll);
    assert.ok(blocked);
    assert.equal(blocked.length, 2);
    assert.equal(BLOCKADE_LANES.filter((lane) => !blocked.includes(lane)).length, 1);
    assert.ok(blocked.every((x) => BLOCKADE_LANES.includes(x as -5.5 | 0 | 5.5)));
  }
});

test('pattern frequency is bounded and does not replace every hazard', () => {
  assert.equal(selectBlockadeLanes(1800, 0.17, 0.5)?.length, 2);
  assert.equal(selectBlockadeLanes(1800, 0.18, 0.5), null);
  assert.equal(selectBlockadeLanes(10000, 0.299, 0.5)?.length, 2);
  assert.equal(selectBlockadeLanes(10000, 0.3, 0.5), null);
});

test('invalid random inputs are rejected', () => {
  assert.throws(() => selectBlockadeLanes(2000, 1, 0.5), RangeError);
  assert.throws(() => selectBlockadeLanes(2000, 0, NaN), RangeError);
});
