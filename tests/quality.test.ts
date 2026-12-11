import assert from 'node:assert/strict';
import test from 'node:test';
import { recommendInitialQuality } from '../src/engine/quality';

const mobile = { softwareRenderer: false, viewportWidth: 390, viewportHeight: 844, devicePixelRatio: 3 };

test('software renderer always uses LOW', () => {
  assert.equal(recommendInitialQuality({ ...mobile, softwareRenderer: true }), 'LOW');
});

test('unknown mobile hardware starts at HIGH rather than ULTRA', () => {
  assert.equal(recommendInitialQuality(mobile), 'HIGH');
});

test('limited memory or CPU starts at LOW', () => {
  assert.equal(recommendInitialQuality({ ...mobile, deviceMemoryGb: 2 }), 'LOW');
  assert.equal(recommendInitialQuality({ ...mobile, hardwareConcurrency: 2 }), 'LOW');
});

test('high-end phone can start at ULTRA while desktop defaults to ULTRA', () => {
  assert.equal(recommendInitialQuality({ ...mobile, deviceMemoryGb: 8, hardwareConcurrency: 8 }), 'ULTRA');
  assert.equal(recommendInitialQuality({ ...mobile, viewportWidth: 1440, viewportHeight: 900 }), 'ULTRA');
});
