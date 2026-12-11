import assert from 'node:assert/strict';
import test from 'node:test';
import { claimPointer, isPointerOwner } from '../src/utils/pointerOwner';

test('first finger owns a control until it releases', () => {
  let owner: number | null = null;
  owner = claimPointer(owner, 15);
  assert.equal(owner, 15);
  owner = claimPointer(owner, 16);
  assert.equal(owner, 15);
  assert.equal(isPointerOwner(owner, 16), false);
  assert.equal(isPointerOwner(owner, 15), true);
});

test('a second finger cannot release or steal an active control', () => {
  let owner: number | null = claimPointer(null, 0);
  assert.equal(isPointerOwner(owner, 42), false);
  if (isPointerOwner(owner, 42)) owner = null;
  assert.equal(owner, 0);
  if (isPointerOwner(owner, 0)) owner = null;
  assert.equal(owner, null);
  assert.equal(claimPointer(owner, 42), 42);
});

test('different controls can be owned simultaneously', () => {
  const joystick = claimPointer(null, 4);
  const nitro = claimPointer(null, 9);
  assert.equal(isPointerOwner(joystick, 4), true);
  assert.equal(isPointerOwner(nitro, 9), true);
  assert.equal(isPointerOwner(joystick, 9), false);
});
