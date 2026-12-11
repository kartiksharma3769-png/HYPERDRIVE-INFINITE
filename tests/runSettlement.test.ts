import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeFlightCredits } from '../src/engine/runSettlement';

test('early exit pays out once, then no duplicate credit grant', () => {
  const first = consumeFlightCredits('PAUSED', 275.9);
  assert.deepEqual(first, { payout: 275, remaining: 0 });
  const duplicate = consumeFlightCredits('PAUSED', first.remaining);
  assert.equal(duplicate.payout, 0);
});
test('menu/gameover cannot claim unconsumed flight credits again', () => {
  assert.equal(consumeFlightCredits('MENU', 500).payout, 0);
  assert.equal(consumeFlightCredits('GAMEOVER', 500).payout, 0);
});
test('invalid or negative credits cannot create payouts', () => {
  for (const n of [NaN, -100, Infinity, 0]) {
    assert.equal(consumeFlightCredits('PLAYING', n).payout, 0);
  }
});
