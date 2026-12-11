import assert from 'node:assert/strict';
import test from 'node:test';
import { sectorPitchMultiplier } from '../src/audio/sectorSound';
import type { MapId } from '../src/types/game';

test('each rendered sector has a unique, audible-range original pitch theme', () => {
  const sectors: MapId[]=['CYBER_GRID','CRIMSON_FOUNDRY','CRYO_GLACIER','SOLAR_CORONA','QUANTUM_VOID'];
  const multipliers=sectors.map(sectorPitchMultiplier);
  assert.equal(new Set(multipliers).size,5);
  assert.ok(multipliers.every(v=>v>0.7&&v<1.4));
});
test('dynamic warp delegates its sound signature to the resolved biome', () => {
  assert.equal(sectorPitchMultiplier('DYNAMIC_WARP'),sectorPitchMultiplier('CYBER_GRID'));
});
