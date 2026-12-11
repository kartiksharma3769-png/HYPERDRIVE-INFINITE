import assert from 'node:assert/strict';
import test from 'node:test';
import { clampAudioLevel, musicGainForLevel } from '../src/audio/audioMix';

test('channel levels stay between 0 and 1', () => {
  assert.equal(clampAudioLevel(-2), 0);
  assert.equal(clampAudioLevel(2), 1);
  assert.equal(clampAudioLevel(0.25), 0.25);
  assert.equal(clampAudioLevel(NaN), 0.8);
  assert.equal(clampAudioLevel(Infinity), 0.8);
});
test('music channel preserves safe base gain', () => {
  assert.equal(musicGainForLevel(1), 0.3);
  assert.equal(musicGainForLevel(0.5), 0.15);
  assert.equal(musicGainForLevel(0), 0);
});
