import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceTutorialProgress, TUTORIAL_ACTIONS } from '../src/utils/tutorial';

test('tutorial progresses only after the correct action at each step', () => {
  let step = 0;
  for (const action of TUTORIAL_ACTIONS) {
    step = advanceTutorialProgress(step, action);
  }
  assert.equal(step, 4);
});

test('out-of-order actions do not skip required steps', () => {
  assert.equal(advanceTutorialProgress(0, 'jump'), 0);
  assert.equal(advanceTutorialProgress(1, 'nitro'), 1);
  assert.equal(advanceTutorialProgress(2, 'steer'), 2);
  assert.equal(advanceTutorialProgress(3, 'nitro'), 3);
});

test('completed tutorials stay completed', () => {
  assert.equal(advanceTutorialProgress(4, 'steer'), 4);
  assert.equal(advanceTutorialProgress(-1, 'steer'), 4);
});
