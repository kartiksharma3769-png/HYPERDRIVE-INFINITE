import assert from 'node:assert/strict';
import test from 'node:test';
import { getSectorPropPose } from '../src/engine/sectorVisuals';

const sectors = ['CYBER_GRID', 'CRIMSON_FOUNDRY', 'CRYO_GLACIER',
  'SOLAR_CORONA', 'QUANTUM_VOID'];

test('all sector poses are finite and remain bounded across 30 minutes', () => {
  for (const sector of sectors) {
    for (const index of [0, 7, 19]) {
      for (const seconds of [0, 30, 180, 600, 1800]) {
        const pose = getSectorPropPose(sector, index, seconds);
        assert.ok(Object.values(pose).every(Number.isFinite), sector);
        assert.ok(Math.abs(pose.bob) <= 0.61);
        assert.ok(pose.scale >= 0.94 && pose.scale <= 1.06);
        assert.ok(Math.abs(pose.yaw) <= 550);
        assert.ok(Math.abs(pose.roll) <= 350);
        assert.ok(Math.abs(pose.pitch) <= 150);
      }
    }
  }
});
test('sector visual signatures differ while preserving geometry budget', () => {
  const signatures = sectors.map(s => JSON.stringify(getSectorPropPose(s, 3, 7)));
  assert.equal(new Set(signatures).size, 5);
  assert.equal(getSectorPropPose('CYBER_GRID', 3, 7).scale, 1);
});
test('same timestamp and index produce stable poses independent of FPS', () => {
  assert.deepEqual(getSectorPropPose('QUANTUM_VOID', 4, 123.45),
    getSectorPropPose('QUANTUM_VOID', 4, 123.45));
});
test('unexpected input does not introduce NaN into the 3D camera scene', () => {
  const pose = getSectorPropPose(null, -10, NaN);
  assert.ok(Object.values(pose).every(Number.isFinite));
});
