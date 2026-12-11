import assert from 'node:assert/strict';
import test from 'node:test';
import { claimStarterGrant, STARTER_GRANT_CREDITS } from '../src/utils/rewards';
import { createDefaultProfile, loadProfile, saveProfile, SAVE_KEY } from '../src/utils/storage';

const data = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => { data.clear(); },
  },
});

test('new profiles may claim exactly once without mutating the original', () => {
  data.clear();
  const initial = createDefaultProfile();
  assert.equal(initial.starterGrantClaimed, false);
  const claimed = claimStarterGrant(initial);
  assert.equal(claimed.credits, initial.credits + STARTER_GRANT_CREDITS);
  assert.equal(claimed.starterGrantClaimed, true);
  assert.equal(initial.starterGrantClaimed, false);
  assert.equal(claimStarterGrant(claimed), claimed);
  assert.equal(claimStarterGrant(claimed).credits, claimed.credits);
});

test('claimed grant survives saving and reloading', () => {
  data.clear();
  saveProfile(claimStarterGrant(createDefaultProfile()));
  const restored = loadProfile();
  assert.equal(restored.starterGrantClaimed, true);
  assert.equal(restored.credits, 1200 + STARTER_GRANT_CREDITS);
  assert.equal(claimStarterGrant(restored).credits, restored.credits);
});

test('legacy saves preserve credits and become eligible for one claim', () => {
  data.clear();
  const legacy = { ...createDefaultProfile(), credits: 4800 };
  delete (legacy as { starterGrantClaimed?: boolean }).starterGrantClaimed;
  data.set(SAVE_KEY, JSON.stringify(legacy));
  const restored = loadProfile();
  assert.equal(restored.credits, 4800);
  assert.equal(restored.starterGrantClaimed, false);
  assert.equal(claimStarterGrant(restored).credits, 4800 + STARTER_GRANT_CREDITS);
});

test('non-boolean claim markers are ignored on reload', () => {
  data.clear();
  data.set(SAVE_KEY, JSON.stringify({ ...createDefaultProfile(), starterGrantClaimed: 'true' }));
  assert.equal(loadProfile().starterGrantClaimed, false);
});

test('corrupt localStorage values cannot create infinite credits or invalid ship state', () => {
  data.clear();
  const malformed = {
    ...createDefaultProfile(),
    credits: 'unlimited',
    highScore: -10,
    selectedShip: 'NONEXISTENT',
    unlockedShips: ['UNKNOWN_SHIP'],
    upgrades: { ...createDefaultProfile().upgrades, thrusters: 900 },
    contracts: [{ type: 'cores', title: 'CHEAT', target: 0, reward: 1000000, progress: 0 }],
  };
  data.set(SAVE_KEY, JSON.stringify(malformed));
  const loaded = loadProfile();
  assert.equal(loaded.credits, 1200);
  assert.equal(loaded.highScore, 0);
  assert.equal(loaded.selectedShip, 'VALKYRIE');
  assert.equal(loaded.upgrades.thrusters, 1);
  assert.equal(loaded.contracts.length, 3);
});

test('invalid or null JSON profile gracefully falls back to defaults', () => {
  data.clear();
  data.set(SAVE_KEY, 'null');
  assert.equal(loadProfile().credits, 1200);
  data.set(SAVE_KEY, '{notjson');
  assert.equal(loadProfile().selectedShip, 'VALKYRIE');
});
