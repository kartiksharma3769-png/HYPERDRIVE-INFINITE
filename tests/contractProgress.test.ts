import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceContractProgress } from '../src/utils/contractProgress';
import { createDefaultProfile } from '../src/utils/storage';
import type { ContractItem, PlayerProfile } from '../src/types/game';

// This pure transaction test creates a default profile outside the browser.
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: () => null },
});

const makeProfile = (): PlayerProfile => ({
  ...createDefaultProfile(),
  credits: 1500,
  contracts: [
    { type: 'distance', title: 'FLY', target: 100, progress: 0, reward: 300 },
    { type: 'cores', title: 'CORE', target: 2, progress: 0, reward: 200 },
    { type: 'ability', title: 'TECH', target: 3, progress: 0, reward: 250 },
  ],
});
const replacement = (): ContractItem => ({
  type: 'nearmiss', title: 'NEAR', target: 3, reward: 400, progress: 0,
});
test('partial progress survives as changed immutable profile, without reward', () => {
  const start = makeProfile();
  const a = advanceContractProgress(start, 'distance', 40, replacement);
  assert.equal(a.updated, true);
  assert.equal(a.reward, 0);
  assert.equal(a.profile.contracts[0].progress, 40);
  assert.equal(start.contracts[0].progress, 0);
  const b = advanceContractProgress(a.profile, 'distance', 40, replacement);
  assert.equal(b.profile.contracts[0].progress, 80);
  assert.equal(b.profile.credits, start.credits);
});
test('award and contract replacement occur exactly at threshold', () => {
  const start = makeProfile();
  const a = advanceContractProgress(start, 'distance', 120, replacement);
  assert.equal(a.reward, 300);
  assert.equal(a.profile.credits, 1800);
  assert.equal(a.profile.contracts[0].type, 'nearmiss');
  const b = advanceContractProgress(a.profile, 'distance', 120, replacement);
  assert.equal(b.updated, false);
  assert.equal(b.profile.credits, 1800);
});
test('invalid or unknown progress never changes credits or contracts', () => {
  const profile = makeProfile();
  for (const amount of [NaN, Infinity, -10, 0]) {
    assert.equal(advanceContractProgress(profile, 'cores', amount, replacement).profile, profile);
  }
});
