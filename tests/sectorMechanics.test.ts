import assert from 'node:assert/strict';
import test from 'node:test';
import { getSectorMechanics } from '../src/engine/sectorMechanics';
import type { MapId } from '../src/types/game';

const maps: MapId[] = [
  'CYBER_GRID', 'DYNAMIC_WARP', 'CRIMSON_FOUNDRY',
  'CRYO_GLACIER', 'SOLAR_CORONA', 'QUANTUM_VOID',
];

test('all sector modifiers remain positive and within conservative handling limits', () => {
  for (const map of maps) {
    const m = getSectorMechanics(map);
    for (const value of Object.values(m)) {
      assert.ok(Number.isFinite(value) && value > 0, `${map}: invalid gameplay modifier`);
      assert.ok(value >= 0.85 && value <= 1.2, `${map}: extreme gameplay modifier`);
    }
  }
});

test('Cyber Grid defaults to balanced flight', () => {
  assert.deepEqual(getSectorMechanics('CYBER_GRID'), {
    speedMultiplier: 1,
    handlingMultiplier: 1,
    nitroBurnMultiplier: 1,
    nitroRegenMultiplier: 1,
    obstacleSpacingMultiplier: 1,
  });
});

test('Foundry adds more debris, Glacier changes grip and regeneration', () => {
  assert.ok(getSectorMechanics('CRIMSON_FOUNDRY').obstacleSpacingMultiplier < 1);
  assert.ok(getSectorMechanics('CRYO_GLACIER').handlingMultiplier < 1);
  assert.ok(getSectorMechanics('CRYO_GLACIER').nitroRegenMultiplier > 1);
});

test('Solar Corona raises speed and nitro heat, Void speeds flight', () => {
  const solar = getSectorMechanics('SOLAR_CORONA');
  assert.ok(solar.speedMultiplier > 1);
  assert.ok(solar.nitroBurnMultiplier > 1);
  assert.ok(getSectorMechanics('QUANTUM_VOID').speedMultiplier > 1);
});
