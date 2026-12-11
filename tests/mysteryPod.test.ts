import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlayerProfile } from '../src/types/game';
import {
  MYSTERY_POD_COST,
  MYSTERY_POD_DROPS,
  purchaseMysteryPod,
  rollMysteryPodDrop,
} from '../src/utils/rewards';

const profileWithCredits = (credits: number) => ({ credits } as PlayerProfile);

test('odds add up to 100% and expected payout is below entry cost', () => {
  assert.equal(MYSTERY_POD_DROPS.reduce((sum, d) => sum + d.oddsPercent, 0), 100);
  const expectedPayout = MYSTERY_POD_DROPS.reduce(
    (sum, d) => sum + (d.oddsPercent * d.rewardCredits) / 100,
    0,
  );
  assert.equal(expectedPayout, 479);
  assert.ok(expectedPayout < MYSTERY_POD_COST);
});

test('roll boundaries always select the advertised tier', () => {
  const cases: Array<[number, string]> = [
    [0, 'COMMON'],
    [0.499999, 'COMMON'],
    [0.5, 'UNCOMMON'],
    [0.819999, 'UNCOMMON'],
    [0.82, 'RARE'],
    [0.969999, 'RARE'],
    [0.97, 'JACKPOT'],
    [0.999999, 'JACKPOT'],
  ];
  for (const [roll, expectedTier] of cases) {
    assert.equal(rollMysteryPodDrop(roll).tier, expectedTier);
  }
});

test('invalid random values cannot select a payout', () => {
  for (const roll of [-1, 1, NaN, Infinity, -Infinity]) {
    assert.throws(() => rollMysteryPodDrop(roll), RangeError);
  }
});

test('purchase deducts cost and applies exactly one reward without mutating profile', () => {
  const original = profileWithCredits(1000);
  const result = purchaseMysteryPod(original, 0);
  assert.ok(result);
  assert.equal(result.drop.tier, 'COMMON');
  assert.equal(result.drop.rewardCredits, 250);
  assert.equal(result.netCredits, -250);
  assert.equal(result.profile.credits, 750);
  assert.equal(original.credits, 1000);
});

test('jackpot payout is net of the purchase cost', () => {
  const result = purchaseMysteryPod(profileWithCredits(500), 0.99);
  assert.ok(result);
  assert.equal(result.drop.rewardCredits, 2500);
  assert.equal(result.netCredits, 2000);
  assert.equal(result.profile.credits, 2500);
});

test('insufficient or invalid balance cannot buy a pod', () => {
  for (const balance of [0, 499, -10, NaN, Infinity]) {
    assert.equal(purchaseMysteryPod(profileWithCredits(balance), 0), null);
  }
  assert.ok(purchaseMysteryPod(profileWithCredits(500), 0));
});

test('back-to-back purchases cannot spend more than the remaining balance', () => {
  const first = purchaseMysteryPod(profileWithCredits(600), 0);
  assert.ok(first);
  assert.equal(first.profile.credits, 350);
  const second = purchaseMysteryPod(first.profile, 0);
  assert.equal(second, null);
  assert.equal(first.profile.credits, 350);
});
