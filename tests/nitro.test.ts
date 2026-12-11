import assert from 'node:assert/strict';
import test from 'node:test';
import { getActiveShipStats, SHIPS_CATALOG } from '../src/data/catalogs';
import { nitroFillPercent } from '../src/utils/flightMath';
import type { PlayerProfile } from '../src/types/game';

const upgrades = { thrusters: 1, handling: 1, nitro: 1, shield: 1, magnet: 1, telemetry: 1 };

test('each ship retains the nitro capacity advertised by its catalog', () => {
  for (const ship of SHIPS_CATALOG) {
    const profile = { selectedShip: ship.id, upgrades } as PlayerProfile;
    assert.equal(getActiveShipStats(profile).maxNitro, ship.nitroCap);
    assert.ok(ship.nitroCap >= 100);
  }
});

test('HUD nitro progress is relative to ship capacity, not a hard-coded 100', () => {
  assert.equal(nitroFillPercent(100, 150), 100 / 150 * 100);
  assert.equal(nitroFillPercent(150, 150), 100);
  assert.equal(nitroFillPercent(0, 135), 0);
});

test('HUD nitro progress handles invalid and over-capacity values safely', () => {
  for (const value of [NaN, Infinity, -Infinity]) assert.equal(nitroFillPercent(value, 100), 0);
  assert.equal(nitroFillPercent(150, 100), 100);
  assert.equal(nitroFillPercent(-5, 100), 0);
  assert.equal(nitroFillPercent(25, 0), 0);
});
