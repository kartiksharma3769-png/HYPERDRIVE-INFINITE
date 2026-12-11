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

test('environment and star budgets scale with quality preset', async () => {
  const { environmentPropBudget, starVertexBudget } = await import('../src/engine/quality');
  assert.deepEqual(['LOW', 'HIGH', 'ULTRA'].map((q) => environmentPropBudget(q as 'LOW'|'HIGH'|'ULTRA')), [10, 16, 20]);
  assert.deepEqual(['LOW', 'HIGH', 'ULTRA'].map((q) => starVertexBudget(q as 'LOW'|'HIGH'|'ULTRA')), [300, 500, 700]);
});

test('persistent low frame rate downgrades after warmup, not after brief stalls', async () => {
  const { AdaptiveQualityGuard } = await import('../src/engine/quality');
  const guard = new AdaptiveQualityGuard();
  let downgrade = null;
  for(let i=0;i<26;i++) downgrade=guard.observe('HIGH', 20, 0.5, true) ?? downgrade;
  assert.equal(downgrade, null);
  for(let i=0;i<4;i++) downgrade=guard.observe('HIGH', 20, 0.5, true) ?? downgrade;
  assert.equal(downgrade,'LOW');
});

test('manual selection and software renderer paths never auto-downgrade', async () => {
  const { AdaptiveQualityGuard } = await import('../src/engine/quality');
  const guard = new AdaptiveQualityGuard();
  for(let i=0;i<80;i++) assert.equal(guard.observe('ULTRA', 5, 0.5, false), null);
  guard.reset();
  for(let i=0;i<80;i++) assert.equal(guard.observe('LOW', 5, 0.5, true), null);
});

test('stable FPS and reset do not cause oscillating quality', async () => {
  const { AdaptiveQualityGuard } = await import('../src/engine/quality');
  const guard = new AdaptiveQualityGuard();
  for(let i=0;i<80;i++) assert.equal(guard.observe('ULTRA', 55, 0.5, true),null);
  guard.reset();
  for(let i=0;i<12;i++) assert.equal(guard.observe('HIGH', 19, 0.5, true),null);
});
