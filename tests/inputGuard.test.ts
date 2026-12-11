import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptsFlightInput, clampAnalogSteer } from '../src/engine/inputGuard';
import type { PlayMode } from '../src/types/game';

test('only active gameplay accepts held inputs', () => {
  const modes: PlayMode[] = ['MENU', 'PAUSED', 'GAMEOVER'];
  assert.equal(acceptsFlightInput('PLAYING'), true);
  for (const mode of modes) assert.equal(acceptsFlightInput(mode), false);
});

test('steering accepts valid analog input and caps overdrive', () => {
  assert.equal(clampAnalogSteer(0.4), 0.4);
  assert.equal(clampAnalogSteer(-0.8), -0.8);
  assert.equal(clampAnalogSteer(5), 1.25);
  assert.equal(clampAnalogSteer(-5), -1.25);
});

test('invalid or corrupted steering input cannot produce NaN movement', () => {
  for (const v of [NaN, Infinity, -Infinity]) {
    assert.equal(clampAnalogSteer(v), 0);
  }
});
