import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlayerProfile } from '../src/types/game';
import { encodeProfileBackup, decodeProfileBackup, MAX_BACKUP_BYTES } from '../src/utils/profileBackup';

const base = (): PlayerProfile => ({
  credits: 1200, highScore: 0, totalDistance: 0,
  unlockedShips: ['VALKYRIE'], selectedShip: 'VALKYRIE',
  unlockedMaps: ['CYBER_GRID', 'DYNAMIC_WARP'], selectedMap: 'CYBER_GRID',
  unlockedLiveries: ['STEALTH', 'ORBITAL'], selectedLivery: 'STEALTH',
  unlockedAbilities: ['EMP'], selectedAbility: 'EMP',
  upgrades: { thrusters: 1, handling: 1, nitro: 1, shield: 1, magnet: 1, telemetry: 1 },
  contracts: [
    { type: 'distance', title: 'DISTANCE', target: 1500, reward: 450, progress: 20 },
    { type: 'cores', title: 'CORES', target: 10, reward: 420, progress: 2 },
    { type: 'ability', title: 'ABILITIES', target: 2, reward: 400, progress: 0 },
  ],
  controlScheme: 'JOYSTICK', sensitivity: 1, musicVolume: 0.8, sfxVolume: 0.85, haptics: true,
  nitroToggleMode: false, showTouchHud: true, claimedAchievements: [],
  lastDailyClaim: 0, starterGrantClaimed: false, tutorialCompleted: false,
});

test('offline backup round trip preserves valid progress', () => {
  const input: PlayerProfile = { ...base(), credits: 4200, selectedShip: 'PHANTOM',
    unlockedShips: ['VALKYRIE', 'PHANTOM'], starterGrantClaimed: true };
  assert.deepEqual(decodeProfileBackup(encodeProfileBackup(input), base()), input);
});

test('invalid game, version, JSON and oversized backup are rejected', () => {
  assert.throws(() => decodeProfileBackup('invalid-json', base()), /Invalid/);
  assert.throws(() => decodeProfileBackup('{"version":1,"profile":{}}', base()), /Unsupported/);
  assert.throws(() => decodeProfileBackup(' '.repeat(MAX_BACKUP_BYTES + 1), base()), /too large/);
});

test('malformed credits, upgrades and fake unlocks are sanitized', () => {
  const obj = JSON.parse(encodeProfileBackup(base()));
  obj.profile.credits = 'infinite';
  obj.profile.selectedShip = 'PHANTOM';
  obj.profile.unlockedShips = ['VALKYRIE', 'UNKNOWN'];
  obj.profile.upgrades.thrusters = 9000;
  const result = decodeProfileBackup(JSON.stringify(obj), base());
  assert.equal(result.credits, 1200);
  assert.equal(result.selectedShip, 'VALKYRIE');
  assert.deepEqual(result.unlockedShips, ['VALKYRIE']);
  assert.equal(result.upgrades.thrusters, 1);
});

test('corrupt mission rewards and negative progress fall back to valid defaults', () => {
  const obj = JSON.parse(encodeProfileBackup(base()));
  obj.profile.contracts[0].reward = 100000000;
  const result = decodeProfileBackup(JSON.stringify(obj), base());
  assert.deepEqual(result.contracts, base().contracts);
});
