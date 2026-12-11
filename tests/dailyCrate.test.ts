import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlayerProfile } from '../src/types/game';
import { claimDailyCrate, DAILY_CRATE_CREDITS } from '../src/utils/rewards';

const profile = (credits: number, day: number) => ({ credits, lastDailyClaim: day } as PlayerProfile);

test('one daily crate gives exactly one reward per UTC day', () => {
  const first = profile(100, 0);
  const claimed = claimDailyCrate(first, 20700);
  assert.equal(claimed.credits, 100 + DAILY_CRATE_CREDITS);
  assert.equal(claimed.lastDailyClaim, 20700);
  assert.equal(claimDailyCrate(claimed, 20700), claimed);
  assert.equal(first.credits, 100);
});

test('next day permits one more claim without resetting saved credits', () => {
  const initial = profile(1600, 20700);
  const next = claimDailyCrate(initial, 20701);
  assert.equal(next.credits, 1600 + DAILY_CRATE_CREDITS);
  assert.equal(claimDailyCrate(next, 20701), next);
});

test('invalid and previous dates cannot grant rewards', () => {
  const initial = profile(1600, 20700);
  for (const day of [20700, 20699, -1, NaN, Infinity, 0]) {
    assert.equal(claimDailyCrate(initial, day), initial);
  }
});
